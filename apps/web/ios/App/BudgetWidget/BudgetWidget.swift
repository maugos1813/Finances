import AppIntents
import SwiftUI
import WidgetKit

struct DailyAmount: Codable {
    let today, excess, spentToday, balance: Int
    let tomorrow: Int?
}

struct CategoryBudget: Codable {
    let name: String
    /// Presupuesto del mes; 0 = sin presupuesto (versiones anteriores no lo guardaban).
    let budget: Int?
    let days: [DailyAmount]
    var budgeted: Bool { (budget ?? 1) > 0 && !days.isEmpty }
}

struct BudgetSnapshot: Codable {
    let month, currency: String
    let digits: Int
    let categories: [CategoryBudget]

    static func read() -> Self? {
        guard let json = UserDefaults(suiteName: "group.com.maugos.finanzas")?.string(forKey: "snapshot") else { return nil }
        return try? JSONDecoder().decode(Self.self, from: Data(json.utf8))
    }
}

struct BudgetCategory: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Categoría"
    static var defaultQuery = CategoryQuery()
    let id: String
    var budgeted = true
    var displayRepresentation: DisplayRepresentation {
        budgeted ? DisplayRepresentation(title: "\(id)") : DisplayRepresentation(title: "\(id)", subtitle: "Sin presupuesto este mes")
    }
}

struct CategoryQuery: EntityQuery {
    func suggestedEntities() async throws -> [BudgetCategory] {
        BudgetSnapshot.read()?.categories.map { BudgetCategory(id: $0.name, budgeted: $0.budgeted) } ?? []
    }
    func entities(for identifiers: [String]) async throws -> [BudgetCategory] {
        identifiers.map { BudgetCategory(id: $0) }
    }
}

struct ChooseBudget: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Presupuesto diario"
    @Parameter(title: "Categoría") var category: BudgetCategory?
    // Tamaños grande y extra grande: una categoría por fila, elegida a mano
    @Parameter(title: "Fila 1") var row1: BudgetCategory?
    @Parameter(title: "Fila 2") var row2: BudgetCategory?
    @Parameter(title: "Fila 3") var row3: BudgetCategory?
    @Parameter(title: "Fila 4") var row4: BudgetCategory?
    @Parameter(title: "Fila 5") var row5: BudgetCategory?
    @Parameter(title: "Fila 6") var row6: BudgetCategory?
    @Parameter(title: "Fila 7 (extra grande)") var row7: BudgetCategory?
    @Parameter(title: "Fila 8 (extra grande)") var row8: BudgetCategory?

    var rows: [String?] { [row1, row2, row3, row4, row5, row6, row7, row8].map { $0?.id } }

    /// En pequeño y mediano solo se pide la categoría; en grande y extra grande, las filas.
    static var parameterSummary: some ParameterSummary {
        When(widgetFamily: .equalTo, .systemLarge) {
            Summary {
                \.$row1
                \.$row2
                \.$row3
                \.$row4
                \.$row5
                \.$row6
            }
        } otherwise: {
            When(widgetFamily: .equalTo, .systemExtraLarge) {
                Summary {
                    \.$row1
                    \.$row2
                    \.$row3
                    \.$row4
                    \.$row5
                    \.$row6
                    \.$row7
                    \.$row8
                }
            } otherwise: {
                Summary { \.$category }
            }
        }
    }
}

/// Una fila del widget grande.
struct BudgetRow: Identifiable {
    let id: Int
    let category: String
    let amount: DailyAmount?
    let budget: Int
    let budgeted: Bool
}

struct BudgetEntry: TimelineEntry {
    let date: Date
    let category: String?
    let amount: DailyAmount?
    var budgeted = true
    let currency: String
    let digits: Int
    var rows: [BudgetRow] = []
    /// true si el usuario aún no eligió ninguna fila (se muestran sus categorías con presupuesto)
    var rowsAutomatic = false
}

struct BudgetProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> BudgetEntry {
        let sample = [("Comida", 32500, 600, 25000), ("Transporte", 6000, 200, 4100), ("Gustos personales", 10000, 500, 10000), ("Casa", 8000, 260, 7000), ("Salud", 4000, 130, 4000), ("Ropa", 5000, 160, 2500)]
        return BudgetEntry(date: .now, category: "Comida", amount: DailyAmount(today: 600, excess: 0, spentToday: 400, balance: 29600, tomorrow: 1021), currency: "EUR", digits: 2,
                           rows: sample.enumerated().map { i, r in BudgetRow(id: i, category: r.0, amount: DailyAmount(today: r.2, excess: 0, spentToday: 0, balance: r.3, tomorrow: nil), budget: r.1, budgeted: true) })
    }
    func snapshot(for configuration: ChooseBudget, in context: Context) async -> BudgetEntry {
        if context.isPreview { return placeholder(in: context) }
        return entry(configuration, .now, BudgetSnapshot.read())
    }
    private var calendar: Calendar { Calendar(identifier: .gregorian) }
    private func entry(_ configuration: ChooseBudget, _ date: Date, _ snapshot: BudgetSnapshot?) -> BudgetEntry {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        let month = String(format: "%04d-%02d", c.year!, c.month!)
        let category = configuration.category?.id
        let found = snapshot?.categories.first { $0.name == category }
        let days = found?.days
        let index = c.day! - 1
        let sameMonth = month == snapshot?.month
        let amount = sameMonth && days?.indices.contains(index) == true ? days?[index] : nil
        // Filas: las elegidas a mano; si no hay ninguna, las categorías con presupuesto
        let chosen = configuration.rows
        let automatic = chosen.allSatisfy { $0 == nil }
        let names: [String?] = automatic ? (snapshot?.categories.filter(\.budgeted).map(\.name) ?? []).map { Optional($0) } : chosen
        let rows = names.enumerated().compactMap { i, name -> BudgetRow? in
            guard let name else { return nil }
            let cat = snapshot?.categories.first { $0.name == name }
            let day = sameMonth && cat?.days.indices.contains(index) == true ? cat?.days[index] : nil
            return BudgetRow(id: i, category: name, amount: day, budget: cat?.budget ?? 0, budgeted: cat?.budgeted ?? false)
        }
        return BudgetEntry(date: date, category: category, amount: amount, budgeted: found?.budgeted ?? true, currency: snapshot?.currency ?? "EUR", digits: snapshot?.digits ?? 2,
                           rows: rows, rowsAutomatic: automatic)
    }
    func timeline(for configuration: ChooseBudget, in context: Context) async -> Timeline<BudgetEntry> {
        let now = Date()
        let snapshot = BudgetSnapshot.read()
        let next = calendar.startOfDay(for: calendar.date(byAdding: .day, value: 1, to: now)!)
        return Timeline(entries: [entry(configuration, now, snapshot), entry(configuration, next, snapshot)], policy: .after(next))
    }
}

struct BudgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: BudgetEntry

    func money(_ amount: Int) -> String {
        (Double(amount) / pow(10, Double(entry.digits))).formatted(.currency(code: entry.currency).precision(.fractionLength(entry.digits)))
    }
    var link: URL? {
        var url = URLComponents()
        url.scheme = "finanzaswidget"
        url.host = entry.amount == nil ? "presupuestos" : "gasto"
        if let category = entry.category { url.queryItems = [URLQueryItem(name: "categoria", value: category)] }
        return url.url
    }
    var body: some View {
        Group {
            if family == .systemLarge || family == .systemExtraLarge { list } else { single }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .privacySensitive()
        .containerBackground(.background, for: .widget)
    }

    func gastoURL(_ category: String) -> URL {
        var url = URLComponents()
        url.scheme = "finanzaswidget"
        url.host = "gasto"
        url.queryItems = [URLQueryItem(name: "categoria", value: category)]
        return url.url!
    }

    /// Grande / extra grande: una fila por categoría (hasta 6 o 8).
    var list: some View {
        let limit = family == .systemExtraLarge ? 8 : 6
        let rows = Array(entry.rows.prefix(limit))
        let columns = family == .systemExtraLarge ? [GridItem(.flexible(), spacing: 16), GridItem(.flexible(), spacing: 16)] : [GridItem(.flexible())]
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Presupuesto de hoy").font(.headline)
                Spacer()
                Link(destination: URL(string: "finanzaswidget://presupuestos")!) {
                    Image(systemName: "chart.pie.fill").foregroundStyle(.secondary)
                }
            }
            if rows.isEmpty {
                Text("Mantén pulsado el widget, toca «Editar widget» y elige una categoría para cada fila.").font(.caption).foregroundStyle(.secondary)
            } else {
                LazyVGrid(columns: columns, alignment: .leading, spacing: 6) {
                    ForEach(rows) { row in
                        Link(destination: gastoURL(row.category)) { rowView(row) }
                    }
                }
                if entry.rowsAutomatic {
                    Text("Elige cada fila en «Editar widget».").font(.caption2).foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 0)
        }
    }

    func rowView(_ row: BudgetRow) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .firstTextBaseline) {
                Text(row.category).font(.subheadline.weight(.semibold)).lineLimit(1)
                Spacer(minLength: 4)
                if let a = row.amount {
                    Text(money(a.today)).font(.subheadline.bold()).monospacedDigit()
                        .foregroundStyle(a.excess > 0 ? .orange : .primary)
                } else {
                    Text(row.budgeted ? "—" : "Sin presupuesto").font(.caption).foregroundStyle(.secondary)
                }
            }
            if let a = row.amount, row.budget > 0 {
                let spent = row.budget - a.balance
                ProgressView(value: Double(min(max(spent, 0), row.budget)), total: Double(row.budget))
                    .tint(spent > row.budget ? .red : Double(spent) >= Double(row.budget) * 0.8 ? .orange : .green)
                Text("Quedan \(money(a.balance)) de \(money(row.budget)) este mes")
                    .font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
            }
        }
        .padding(.vertical, 2)
    }

    var single: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(entry.category ?? "Presupuesto diario").font(.headline).lineLimit(1)
            if let amount = entry.amount {
                HStack {
                    VStack(alignment: .leading) {
                        Text("Hoy te quedan").font(.caption)
                        Text(money(amount.today)).font(.title.bold()).minimumScaleFactor(0.55).lineLimit(1)
                    }
                    if family == .systemMedium {
                        Spacer()
                        VStack(alignment: .leading, spacing: 3) {
                            Text("Gastado hoy · " + money(amount.spentToday))
                            Text("Saldo del mes · " + money(amount.balance))
                            if let average = amount.tomorrow { Text("Desde mañana · " + money(average) + "/día") }
                            if amount.excess > 0 { Text("Sobre lo previsto · " + money(amount.excess)).foregroundStyle(.orange) }
                        }.font(.caption)
                    }
                }
                Spacer(minLength: 0)
                Label("Gasto", systemImage: "plus.circle.fill").font(.subheadline.bold()).foregroundStyle(.teal)
            } else {
                Text(entry.category == nil ? "Mantén pulsado el widget, toca «Editar widget» y elige una categoría."
                     : !entry.budgeted ? "Sin presupuesto este mes. Toca para asignarle uno."
                     : "Abre Finanzas para consultar el presupuesto de este mes.").font(.caption)
            }
        }
        .widgetURL(link)
    }
}

struct DailyBudgetWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "DailyBudget", intent: ChooseBudget.self, provider: BudgetProvider()) { BudgetView(entry: $0) }
            .configurationDisplayName("Presupuesto diario")
            .description("Consulta cuánto puedes gastar hoy en la categoría que elijas. En tamaño grande, elige una categoría por fila.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
    }
}

/// Pantalla de bloqueo: un toque y se abre «Nuevo gasto».
struct QuickExpenseEntry: TimelineEntry { let date: Date }

struct QuickExpenseProvider: TimelineProvider {
    func placeholder(in context: Context) -> QuickExpenseEntry { QuickExpenseEntry(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (QuickExpenseEntry) -> Void) { completion(QuickExpenseEntry(date: .now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<QuickExpenseEntry>) -> Void) {
        completion(Timeline(entries: [QuickExpenseEntry(date: .now)], policy: .never))
    }
}

struct QuickExpenseView: View {
    @Environment(\.widgetFamily) var family
    var body: some View {
        Group {
            if family == .accessoryRectangular {
                HStack(spacing: 8) {
                    Image(systemName: "plus.circle.fill").font(.title)
                    VStack(alignment: .leading, spacing: 0) {
                        Text("Nuevo gasto").font(.headline)
                        Text("Finanzas").font(.caption)
                    }
                    Spacer(minLength: 0)
                }
            } else {
                ZStack {
                    AccessoryWidgetBackground()
                    Image(systemName: "plus").font(.title2.weight(.bold))
                }
            }
        }
        .widgetURL(URL(string: "finanzaswidget://gasto"))
        .containerBackground(.clear, for: .widget)
    }
}

struct QuickExpenseWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "QuickExpense", provider: QuickExpenseProvider()) { _ in QuickExpenseView() }
            .configurationDisplayName("Nuevo gasto")
            .description("Anota un gasto con un toque desde la pantalla de bloqueo.")
            .supportedFamilies([.accessoryCircular, .accessoryRectangular])
    }
}

@main
struct FinanzasWidgets: WidgetBundle {
    var body: some Widget {
        DailyBudgetWidget()
        QuickExpenseWidget()
    }
}
