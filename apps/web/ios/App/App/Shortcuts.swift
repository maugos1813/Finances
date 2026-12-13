import AppIntents
import Capacitor
import UIKit

/// Enlace pendiente que dejó Siri o un atajo: la web lo recoge al abrirse (o al instante si ya estaba abierta).
/// Se guarda en vez de abrirse directo porque, si la app estaba cerrada, la web aún no está lista para recibirlo.
enum PendingLink {
    static let key = "finanzas.pendingLink"
    static let notification = Notification.Name("FinanzasPendingLink")

    static func store(_ url: URL) {
        UserDefaults.standard.set(url.absoluteString, forKey: key)
        NotificationCenter.default.post(name: notification, object: nil)
    }

    static func take() -> String? {
        let value = UserDefaults.standard.string(forKey: key)
        UserDefaults.standard.removeObject(forKey: key)
        return value
    }
}

@objc(QuickLinkPlugin)
final class QuickLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "QuickLinkPlugin"
    let jsName = "QuickLink"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)]

    override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(arrived), name: PendingLink.notification, object: nil)
    }

    @objc private func arrived() {
        notifyListeners("pending", data: [:], retainUntilConsumed: true)
    }

    @objc func take(_ call: CAPPluginCall) {
        if let url = PendingLink.take() { call.resolve(["url": url]) } else { call.resolve([:]) }
    }
}

/// «Registrar gasto»: abre Finanzas con el gasto nuevo ya rellenado.
/// Pensado para la automatización de Atajos «Al pagar con Wallet» (importe y comercio de la compra)
/// y para Siri («Registrar gasto en Finanzas»).
struct RegistrarGasto: AppIntent {
    static var title: LocalizedStringResource = "Registrar gasto"
    static var description = IntentDescription("Abre Finanzas con un gasto nuevo ya rellenado. Úsalo en la automatización «Transacción» de Atajos para anotar cada pago con Apple Pay: la app sugiere la categoría según el comercio.")
    static var openAppWhenRun = true

    @Parameter(title: "Importe") var importe: String?
    @Parameter(title: "Comercio") var comercio: String?
    @Parameter(title: "Categoría") var categoria: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Registrar gasto de \(\.$importe) en \(\.$comercio)") {
            \.$categoria
        }
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        var url = URLComponents()
        url.scheme = "finanzaswidget"
        url.host = "gasto"
        let fields: [(String, String?)] = [("importe", importe), ("comercio", comercio), ("categoria", categoria)]
        url.queryItems = fields.compactMap { name, value in
            guard let text = value?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
            return URLQueryItem(name: name, value: text)
        }
        if let link = url.url { PendingLink.store(link) }
        return .result()
    }
}

struct FinanzasShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: RegistrarGasto(),
            phrases: [
                "Registrar gasto en \(.applicationName)",
                "Anotar gasto en \(.applicationName)",
                "Nuevo gasto en \(.applicationName)",
            ]
        )
    }
}
