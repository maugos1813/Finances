import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        FinanzasBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Sin el "rebote" elástico de iOS: al llegar al final de una pantalla y seguir arrastrando,
/// la página ya no se desplaza, así la barra inferior y el encabezado se quedan en su lugar
/// respetando la isla dinámica y la barra de inicio.
final class FinanzasBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(BudgetWidgetPlugin())
        bridge?.registerPluginInstance(FeedbackPlugin())
        bridge?.registerPluginInstance(QuickLinkPlugin())
        bridge?.registerPluginInstance(ReceiptScannerPlugin())
        guard let scrollView = webView?.scrollView else { return }
        scrollView.bounces = false
        scrollView.alwaysBounceVertical = false
        scrollView.alwaysBounceHorizontal = false
        // Nunca hacer zoom: ni al escribir en un campo ni al pellizcar
        scrollView.minimumZoomScale = 1
        scrollView.maximumZoomScale = 1
        scrollView.pinchGestureRecognizer?.isEnabled = false
    }
}

import WidgetKit

@objc(BudgetWidgetPlugin)
final class BudgetWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "BudgetWidgetPlugin"
    let jsName = "BudgetWidget"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "store", returnType: CAPPluginReturnPromise)]

    @objc func store(_ call: CAPPluginCall) {
        guard let defaults = UserDefaults(suiteName: "group.com.maugos.finanzas"),
              let owner = call.getString("owner") else { call.reject("Widget no disponible"); return }
        let changedOwner = defaults.string(forKey: "owner") != owner
        if changedOwner {
            defaults.removeObject(forKey: "snapshot")
            defaults.set(owner, forKey: "owner")
        }
        let json = call.getString("snapshot")
        let updated = json != nil && json != defaults.string(forKey: "snapshot")
        if updated { defaults.set(json, forKey: "snapshot") }
        if changedOwner || updated { WidgetCenter.shared.reloadTimelines(ofKind: "DailyBudget") }
        call.resolve()
    }
}

/// Vibración háptica del iPhone (Taptic Engine) para confirmar acciones: registrar, marcar, borrar.
@objc(FeedbackPlugin)
final class FeedbackPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "FeedbackPlugin"
    let jsName = "Feedback"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTheme", returnType: CAPPluginReturnPromise),
    ]

    /// Tema elegido en la app (Sistema / Claro / Oscuro): fija la barra de estado y los controles nativos.
    @objc func setTheme(_ call: CAPPluginCall) {
        let mode = call.getString("mode") ?? "system"
        DispatchQueue.main.async {
            let style: UIUserInterfaceStyle = mode == "dark" ? .dark : mode == "light" ? .light : .unspecified
            self.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = style
            call.resolve()
        }
    }

    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "light"
        DispatchQueue.main.async {
            switch kind {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            case "select": UISelectionFeedbackGenerator().selectionChanged()
            case "medium": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
            call.resolve()
        }
    }
}
