import AppIntents
import Capacitor
import UIKit
import UserNotifications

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

/// Pagos guardados por «Anotar pago» que aún no se registraron como gasto.
/// Se escriben aunque el teléfono esté bloqueado y se muestran en la app hasta que los anotes o descartes.
enum PendingPayments {
    static let key = "finanzas.pendingPayments"
    static let changed = Notification.Name("FinanzasPaymentsChanged")

    static func all() -> [[String: String]] {
        UserDefaults.standard.array(forKey: key) as? [[String: String]] ?? []
    }

    static func add(_ payment: [String: String]) {
        UserDefaults.standard.set(Array((all() + [payment]).suffix(30)), forKey: key)
        NotificationCenter.default.post(name: changed, object: nil)
    }

    static func remove(_ id: String) {
        UserDefaults.standard.set(all().filter { $0["id"] != id }, forKey: key)
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
        NotificationCenter.default.post(name: changed, object: nil)
    }
}

/// Al tocar la notificación «Anota tu pago» se abre el gasto ya rellenado.
final class NotificationHandler: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationHandler()

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if let text = response.notification.request.content.userInfo["url"] as? String, let url = URL(string: text) {
            DispatchQueue.main.async { PendingLink.store(url) }
        }
        completionHandler()
    }
}

@objc(QuickLinkPlugin)
final class QuickLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "QuickLinkPlugin"
    let jsName = "QuickLink"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "payments", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dismissPayment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "notificationStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestNotifications", returnType: CAPPluginReturnPromise),
    ]

    override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(arrived), name: PendingLink.notification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(paymentsChanged), name: PendingPayments.changed, object: nil)
    }

    @objc private func arrived() {
        notifyListeners("pending", data: [:], retainUntilConsumed: true)
    }

    @objc private func paymentsChanged() {
        notifyListeners("payments", data: [:])
    }

    @objc func take(_ call: CAPPluginCall) {
        if let url = PendingLink.take() { call.resolve(["url": url]) } else { call.resolve([:]) }
    }

    @objc func payments(_ call: CAPPluginCall) {
        call.resolve(["payments": PendingPayments.all()])
    }

    @objc func dismissPayment(_ call: CAPPluginCall) {
        if let id = call.getString("id") { PendingPayments.remove(id) }
        call.resolve()
    }

    /// granted | denied | undetermined
    @objc func notificationStatus(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            let status: String
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral: status = "granted"
            case .denied: status = "denied"
            default: status = "undetermined"
            }
            call.resolve(["status": status])
        }
    }

    @objc func requestNotifications(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
            call.resolve(["status": granted ? "granted" : "denied"])
        }
    }
}

/// «Registrar gasto»: abre Finanzas con el gasto nuevo ya rellenado.
/// Pensado para la automatización de Atajos «Al pagar con Wallet» (importe y comercio de la compra)
/// y para Siri («Registrar gasto en Finanzas»).
struct RegistrarGasto: AppIntent {
    static var title: LocalizedStringResource = "Registrar gasto"
    static var description = IntentDescription("Abre Finanzas con un gasto nuevo ya rellenado con el importe y el comercio. La app sugiere la categoría según dónde compraste antes.")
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

/// «Anotar pago»: para la automatización de pagos. No abre la app (funciona con el teléfono bloqueado):
/// guarda el pago y avisa con una notificación; al tocarla se abre el gasto ya rellenado.
struct AnotarPago: AppIntent {
    static var title: LocalizedStringResource = "Anotar pago"
    static var description = IntentDescription("Guarda el pago sin abrir la app, aunque el teléfono esté bloqueado, y te avisa para anotarlo. Al tocar el aviso eliges la categoría y listo.")
    static var openAppWhenRun = false

    @Parameter(title: "Importe") var importe: String?
    @Parameter(title: "Comercio") var comercio: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Anotar pago de \(\.$importe) en \(\.$comercio)")
    }

    func perform() async throws -> some IntentResult {
        let amount = importe?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let merchant = comercio?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let id = UUID().uuidString
        let day = DateFormatter()
        day.calendar = Calendar(identifier: .gregorian)
        day.locale = Locale(identifier: "en_US_POSIX")
        day.dateFormat = "yyyy-MM-dd"
        let date = day.string(from: Date())

        var link = URLComponents()
        link.scheme = "finanzaswidget"
        link.host = "gasto"
        link.queryItems = [("importe", amount), ("comercio", merchant), ("fecha", date), ("pago", id)]
            .filter { !$0.1.isEmpty }
            .map { URLQueryItem(name: $0.0, value: $0.1) }
        guard let url = link.url else { return .result() }
        PendingPayments.add(["id": id, "url": url.absoluteString, "importe": amount, "comercio": merchant, "fecha": date])

        let content = UNMutableNotificationContent()
        content.title = "Anota tu pago"
        let what = [amount, merchant.isEmpty ? "" : "en \(merchant)"].filter { !$0.isEmpty }.joined(separator: " ")
        content.body = (what.isEmpty ? "Tienes un pago nuevo" : what) + ". Toca para elegir la categoría."
        content.sound = .default
        content.userInfo = ["url": url.absoluteString, "pago": id]
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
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
