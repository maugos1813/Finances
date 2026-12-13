import Capacitor
import UIKit
import Vision
import VisionKit

/// Lee tickets en el propio iPhone: escáner de documentos de iOS + reconocimiento de texto (Vision).
/// La foto no sale del teléfono para leerla; solo se sube si eliges guardarla como comprobante.
@objc(ReceiptScannerPlugin)
final class ReceiptScannerPlugin: CAPPlugin, CAPBridgedPlugin, VNDocumentCameraViewControllerDelegate {
    let identifier = "ReceiptScannerPlugin"
    let jsName = "ReceiptScanner"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recognize", returnType: CAPPluginReturnPromise),
    ]
    private var pending: CAPPluginCall?

    /// Abre el escáner de documentos (recorta y endereza el ticket solo).
    @objc func scan(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard VNDocumentCameraViewController.isSupported else { call.reject("Este iPhone no puede escanear documentos"); return }
            self.pending = call
            let scanner = VNDocumentCameraViewController()
            scanner.delegate = self
            self.bridge?.viewController?.present(scanner, animated: true)
        }
    }

    /// Lee una foto ya hecha (base64), por ejemplo elegida de la fototeca.
    @objc func recognize(_ call: CAPPluginCall) {
        guard let base64 = call.getString("image"), let data = Data(base64Encoded: base64), let image = UIImage(data: data) else {
            call.reject("No se pudo abrir la imagen")
            return
        }
        process([image], call)
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
        let images = (0..<scan.pageCount).map { scan.imageOfPage(at: $0) }
        controller.dismiss(animated: true)
        guard let call = pending else { return }
        pending = nil
        process(images, call)
    }

    func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
        controller.dismiss(animated: true)
        pending?.resolve(["cancelled": true])
        pending = nil
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) {
        controller.dismiss(animated: true)
        pending?.reject(error.localizedDescription)
        pending = nil
    }

    /// Devuelve cada trozo de texto con su posición (0–1, desde arriba a la izquierda) para rearmar las filas del ticket.
    private func process(_ images: [UIImage], _ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            var lines: [[String: Any]] = []
            for (page, original) in images.enumerated() {
                // Redibujar deja la imagen derecha (sin rotación EXIF) y de un tamaño razonable
                guard let image = Self.resized(original, maxSide: 2400).cgImage else { continue }
                let request = VNRecognizeTextRequest()
                request.recognitionLevel = .accurate
                request.usesLanguageCorrection = false
                let supported = (try? request.supportedRecognitionLanguages()) ?? []
                let wanted = ["es-ES", "en-US"].filter { supported.contains($0) }
                if !wanted.isEmpty { request.recognitionLanguages = wanted }
                try? VNImageRequestHandler(cgImage: image, orientation: .up, options: [:]).perform([request])
                for observation in request.results ?? [] {
                    guard let text = observation.topCandidates(1).first?.string else { continue }
                    let box = observation.boundingBox
                    lines.append(["text": text, "page": page, "x": box.minX, "y": 1 - box.maxY, "w": box.width, "h": box.height])
                }
            }
            let photo = images.first.flatMap { Self.resized($0, maxSide: 1600).jpegData(compressionQuality: 0.7) }?.base64EncodedString() ?? ""
            call.resolve(["lines": lines, "photo": photo])
        }
    }

    private static func resized(_ image: UIImage, maxSide: CGFloat) -> UIImage {
        let scale = min(1, maxSide / max(image.size.width, image.size.height))
        let size = CGSize(width: (image.size.width * scale).rounded(), height: (image.size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
    }
}
