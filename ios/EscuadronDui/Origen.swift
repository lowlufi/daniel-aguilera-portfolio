import Foundation

/// Where the bundled game lives inside the app. The page runs at
/// `escuadrondui://juego/aviones`, served from the bundle by `ServidorRecursos`.
/// Never change the scheme or host after a release: the saved game (localStorage)
/// is keyed by this origin.
enum Origen {
    static let esquema = "escuadrondui"
    static let anfitrion = "juego"
    static let inicio = URL(string: "escuadrondui://juego/aviones")!
    static let sitio = "https://danieleduardo.cl"

    private static let rutasJuego: Set<String> = ["", "/", "/aviones", "/aviones/", "/index.html"]
    private static let esquemasExternos: Set<String> = ["https", "http", "mailto"]

    /// A URL of the bundled site (any path).
    static func esPropia(_ url: URL) -> Bool {
        url.scheme?.lowercased() == esquema && url.host?.lowercased() == anfitrion
    }

    /// The game's own screens; every other route of the site opens in the browser.
    static func esRutaDelJuego(_ ruta: String) -> Bool {
        rutasJuego.contains(ruta)
    }

    /// What to hand to the system browser: a URL of the app maps to the same page
    /// on the real site, and only web and mail links are let through.
    static func externa(_ url: URL) -> URL? {
        if esPropia(url) {
            var destino = sitio + (url.path.isEmpty ? "/" : url.path)
            if let consulta = url.query, !consulta.isEmpty { destino += "?" + consulta }
            if let ancla = url.fragment, !ancla.isEmpty { destino += "#" + ancla }
            return URL(string: destino)
        }
        guard let esquema = url.scheme?.lowercased(), esquemasExternos.contains(esquema) else { return nil }
        return url
    }
}
