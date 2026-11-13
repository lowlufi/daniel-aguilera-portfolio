import Foundation

/// Maps a request path to a file of the built site bundled in `www/`, like the
/// real host does: files by path, and `index.html` for any route that isn't a
/// file (`/`, `/aviones`), since the SPA picks its screen from `location.pathname`.
/// Same job as `ServidorAssets.kt` in the Android app.
struct Recursos {
    struct Respuesta {
        let estado: Int
        let cabeceras: [String: String]
        let cuerpo: Data
    }

    let raiz: URL

    func responder(ruta: String) -> Respuesta {
        let partes = ruta.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        if partes.contains("..") || partes.contains(".") { return Recursos.noEncontrado }
        let ultimo = partes.last ?? ""
        let esRuta = partes.isEmpty || ruta.hasSuffix("/") || !ultimo.contains(".")
        let archivo = esRuta ? "index.html" : partes.joined(separator: "/")

        let destino = raiz.appendingPathComponent(archivo).standardizedFileURL
        guard destino.path.hasPrefix(raiz.standardizedFileURL.path + "/"),
              let datos = try? Data(contentsOf: destino, options: .mappedIfSafe)
        else { return Recursos.noEncontrado }

        var mime = Recursos.mime(de: archivo)
        if mime.hasPrefix("text/") || mime.hasSuffix("json") || mime.hasSuffix("xml") { mime += "; charset=utf-8" }
        return Respuesta(
            estado: 200,
            cabeceras: [
                "Content-Type": mime,
                "Content-Length": String(datos.count),
                "Cache-Control": archivo.hasPrefix("assets/") ? "public, max-age=31536000, immutable" : "no-cache",
                "Access-Control-Allow-Origin": "*",
                "X-Content-Type-Options": "nosniff",
            ],
            cuerpo: datos
        )
    }

    // A real 404 so a missing file fails at once instead of hanging the request.
    static let noEncontrado = Respuesta(
        estado: 404,
        cabeceras: ["Content-Type": "text/plain; charset=utf-8", "Content-Length": "0", "Cache-Control": "no-cache"],
        cuerpo: Data()
    )

    static func mime(de archivo: String) -> String {
        let ext = archivo.split(separator: ".").last.map { $0.lowercased() } ?? ""
        switch ext {
        case "html", "htm": return "text/html"
        case "js", "mjs": return "text/javascript"
        case "css": return "text/css"
        case "json", "map": return "application/json"
        case "webmanifest": return "application/manifest+json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "gif": return "image/gif"
        case "ico": return "image/x-icon"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "ttf": return "font/ttf"
        case "mp3": return "audio/mpeg"
        case "ogg": return "audio/ogg"
        case "wav": return "audio/wav"
        case "mp4": return "video/mp4"
        case "webm": return "video/webm"
        case "wasm": return "application/wasm"
        case "txt": return "text/plain"
        case "xml": return "application/xml"
        default: return "application/octet-stream"
        }
    }
}
