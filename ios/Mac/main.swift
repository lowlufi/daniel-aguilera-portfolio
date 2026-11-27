import AppKit
import WebKit

// Native Mac app (AppKit) built without Xcode, with the Command Line Tools only:
// `npm run mac:app` (see ios/mac-app.mjs). It shares Origen, Recursos,
// ServidorRecursos, Puente and Respaldo with the iOS / Catalyst app, so the game
// runs the same way: served from the bundle at escuadrondui://juego, offline.
// This build is for playing on this Mac; the App Store build is the Catalyst one.

final class Juego: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    static let fondo = NSColor(red: 0x12 / 255.0, green: 0x0c / 255.0, blue: 0x24 / 255.0, alpha: 1)

    private var ventana: NSWindow!
    private var webView: WKWebView!
    private var observadorUrl: NSKeyValueObservation?

    private var raiz: URL {
        (Bundle.main.resourceURL ?? Bundle.main.bundleURL).appendingPathComponent("www", isDirectory: true)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        armarMenu()

        let marco = NSRect(x: 0, y: 0, width: 1280, height: 720)
        ventana = NSWindow(
            contentRect: marco,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        ventana.title = "Escuadrón Dui"
        ventana.titlebarAppearsTransparent = true
        ventana.titleVisibility = .hidden
        ventana.backgroundColor = Juego.fondo
        ventana.minSize = NSSize(width: 640, height: 360)
        ventana.collectionBehavior = [.fullScreenPrimary]
        ventana.delegate = self
        ventana.setFrameAutosaveName("EscuadronDuiVentana")
        if !ventana.setFrameUsingName("EscuadronDuiVentana") { ventana.center() }

        let vista = WKWebView(frame: marco, configuration: configuracion())
        vista.autoresizingMask = [.width, .height]
        vista.navigationDelegate = self
        vista.uiDelegate = self
        vista.setValue(false, forKey: "drawsBackground")
        vista.underPageBackgroundColor = Juego.fondo
        vista.allowsBackForwardNavigationGestures = false
        vista.allowsMagnification = false
        #if DEBUG
        vista.isInspectable = true
        #endif
        ventana.contentView = vista
        webView = vista

        // The SPA changes screens with pushState: anything outside the game opens in the browser.
        observadorUrl = vista.observe(\.url, options: [.new]) { [weak self] web, _ in
            guard let url = web.url, Origen.esPropia(url), !Origen.esRutaDelJuego(url.path) else { return }
            self?.abrirExterno(url)
            web.evaluateJavaScript(Puente.volverAlJuego, completionHandler: nil)
        }

        if FileManager.default.fileExists(atPath: raiz.appendingPathComponent("index.html").path) {
            vista.load(URLRequest(url: Origen.inicio))
        } else {
            vista.loadHTMLString("<body style='background:#120c24;color:#fff;font:16px -apple-system;display:grid;place-items:center;height:100vh;margin:0'>Falta el juego dentro de la app. Corre «npm run mac:app».</body>", baseURL: nil)
        }

        ventana.makeKeyAndOrderFront(nil)
        ventana.makeFirstResponder(vista)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func configuracion() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(ServidorRecursos(raiz: raiz), forURLScheme: Origen.esquema)
        config.websiteDataStore = .default()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.javaScriptCanOpenWindowsAutomatically = false

        let hz = NSScreen.main?.maximumFramesPerSecond ?? 0
        let contenido = config.userContentController
        contenido.addUserScript(WKUserScript(
            source: Puente.scriptInicio(respaldo: Respaldo.comoJavaScript(), hz: hz),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        contenido.add(ReceptorDebil(self), name: Puente.nombre)
        return config
    }

    private func armarMenu() {
        let barra = NSMenu()
        let app = NSMenuItem()
        barra.addItem(app)
        let menuApp = NSMenu()
        menuApp.addItem(withTitle: "Acerca de Escuadrón Dui", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        menuApp.addItem(.separator())
        menuApp.addItem(withTitle: "Ocultar Escuadrón Dui", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        menuApp.addItem(.separator())
        menuApp.addItem(withTitle: "Salir de Escuadrón Dui", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        app.submenu = menuApp

        let ver = NSMenuItem()
        barra.addItem(ver)
        let menuVer = NSMenu(title: "Ver")
        let completa = menuVer.addItem(withTitle: "Pantalla completa", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        completa.keyEquivalentModifierMask = [.control, .command]
        ver.submenu = menuVer

        let ventanaItem = NSMenuItem()
        barra.addItem(ventanaItem)
        let menuVentana = NSMenu(title: "Ventana")
        menuVentana.addItem(withTitle: "Minimizar", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        menuVentana.addItem(withTitle: "Cerrar", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        ventanaItem.submenu = menuVentana
        NSApp.windowsMenu = menuVentana

        NSApp.mainMenu = barra
    }

    // MARK: - Saved game

    func applicationWillResignActive(_ notification: Notification) { respaldar() }
    func applicationWillTerminate(_ notification: Notification) { respaldar() }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func windowWillClose(_ notification: Notification) { respaldar() }

    private func respaldar() {
        webView?.evaluateJavaScript(Puente.pedirRespaldo, completionHandler: nil)
    }

    // MARK: - Bridge (window.AppApple)

    fileprivate func recibir(_ mensaje: WKScriptMessage) {
        guard mensaje.frameInfo.isMainFrame,
              mensaje.frameInfo.securityOrigin.protocol == Origen.esquema,
              let cuerpo = mensaje.body as? [String: Any],
              let tipo = cuerpo["tipo"] as? String
        else { return }
        switch tipo {
        case "abrir":
            if let texto = cuerpo["url"] as? String, let url = URL(string: texto) { abrirExterno(url) }
        case "respaldo":
            if let datos = cuerpo["datos"] as? [String: String] { Respaldo.guardar(datos) }
        default:
            break // "vibrar": a Mac has no vibration motor.
        }
    }

    private func abrirExterno(_ url: URL) {
        guard let destino = Origen.externa(url) else { return }
        NSWorkspace.shared.open(destino)
    }

    // MARK: - Navigation

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        let principal = navigationAction.targetFrame?.isMainFrame ?? true
        if Origen.esPropia(url), !principal || Origen.esRutaDelJuego(url.path) {
            decisionHandler(.allow)
            return
        }
        if !principal || url.scheme?.lowercased() == "about" {
            decisionHandler(.allow)
            return
        }
        abrirExterno(url)
        decisionHandler(.cancel)
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url { abrirExterno(url) }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ventana.makeFirstResponder(webView)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: Origen.inicio))
    }
}

private final class ReceptorDebil: NSObject, WKScriptMessageHandler {
    private weak var destino: Juego?

    init(_ destino: Juego) {
        self.destino = destino
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        destino?.recibir(message)
    }
}

let app = NSApplication.shared
let juego = Juego()
app.delegate = juego
app.setActivationPolicy(.regular)
app.run()
