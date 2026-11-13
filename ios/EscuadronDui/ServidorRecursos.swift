import Foundation
import WebKit

/// Serves the bundled site to the web view under the app's own scheme, so the page
/// has a stable origin (localStorage, fetch, ES modules) without touching the network.
final class ServidorRecursos: NSObject, WKURLSchemeHandler {
    private let recursos: Recursos

    init(raiz: URL) {
        recursos = Recursos(raiz: raiz)
    }

    // Answers synchronously, so there is never a pending task for `stop` to cancel
    // (WebKit raises an exception if a stopped task is answered later).
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        let metodo = urlSchemeTask.request.httpMethod?.uppercased() ?? "GET"
        let respuesta = Origen.esPropia(url) && (metodo == "GET" || metodo == "HEAD")
            ? recursos.responder(ruta: url.path)
            : Recursos.noEncontrado
        guard let http = HTTPURLResponse(
            url: url, statusCode: respuesta.estado, httpVersion: "HTTP/1.1", headerFields: respuesta.cabeceras
        ) else {
            urlSchemeTask.didFailWithError(URLError(.badServerResponse))
            return
        }
        urlSchemeTask.didReceive(http)
        if metodo != "HEAD" { urlSchemeTask.didReceive(respuesta.cuerpo) }
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}
