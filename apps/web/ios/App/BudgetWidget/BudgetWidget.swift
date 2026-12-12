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
}

struct BudgetEntry: TimelineEntry {
    let date: Date
    let category: String?
    let amount: DailyAmount?
    var budgeted = true
    let currency: String
    let digits: Int
}

struct BudgetProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> BudgetEntry {
        BudgetEntry(date: .now, category: "Comida", amount: DailyAmount(today: 600, excess: 0, spentToday: 400, balance: 29600, tomorrow: 1021), currency: "EUR", digits: 2)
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
        let amount = month == snapshot?.month && days?.indices.contains(index) == true ? days?[index] : nil
        return BudgetEntry(date: date, category: category, amount: amount, budgeted: found?.budgeted ?? true, currency: snapshot?.currency ?? "EUR", digits: snapshot?.digits ?? 2)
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
        .frame(maxWidth: .infinity, alignment: .leading)
        .privacySensitive()
        .containerBackground(.background, for: .widget)
        .widgetURL(link)
    }
}

@main
struct DailyBudgetWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "DailyBudget", intent: ChooseBudget.self, provider: BudgetProvider()) { BudgetView(entry: $0) }
            .configurationDisplayName("Presupuesto diario")
            .description("Consulta cuánto puedes gastar hoy en la categoría que elijas.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
