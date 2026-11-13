import UIKit
import WebKit

/// One full-screen web view running the web build of the game, bundled in the app
/// (`www/`) and served from `escuadrondui://juego` by `ServidorRecursos`, offline.
/// Same approach as `MainActivity.kt` in the Android app.
final class JuegoViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, UIScrollViewDelegate {

    /// The game's own backdrop colour (#120c24), shown until the first frame.
    static let fondo = UIColor(red: 0x12 / 255.0, green: 0x0c / 255.0, blue: 0x24 / 255.0, alpha: 1)

    private var webView: WKWebView!
    private var observadorUrl: NSKeyValueObservation?
    private let impactos: [UIImpactFeedbackGenerator] = [
        UIImpactFeedbackGenerator(style: .light),
        UIImpactFeedbackGenerator(style: .medium),
        UIImpactFeedbackGenerator(style: .heavy),
    ]

    // MARK: - Screen

    override var prefersStatusBarHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var shouldAutorotate: Bool { true }
    // The first swipe from an edge only shows the home indicator; the second one
    // leaves the game. Thumbs live on the screen edges here.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = JuegoViewController.fondo

        let vista = WKWebView(frame: view.bounds, configuration: configuracion())
        vista.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        vista.navigationDelegate = self
        vista.uiDelegate = self
        vista.isOpaque = false
        vista.backgroundColor = JuegoViewController.fondo
        vista.underPageBackgroundColor = JuegoViewController.fondo
        vista.allowsBackForwardNavigationGestures = false
        vista.allowsLinkPreview = false

        // Edge to edge: the page handles the notch itself with env(safe-area-inset-*).
        let desplazamiento = vista.scrollView
        desplazamiento.contentInsetAdjustmentBehavior = .never
        desplazamiento.backgroundColor = JuegoViewController.fondo
        desplazamiento.bounces = false
        desplazamiento.alwaysBounceVertical = false
        desplazamiento.alwaysBounceHorizontal = false
        desplazamiento.bouncesZoom = false
        desplazamiento.showsVerticalScrollIndicator = false
        desplazamiento.showsHorizontalScrollIndicator = false
        desplazamiento.delaysContentTouches = false
        desplazamiento.pinchGestureRecognizer?.isEnabled = false
        desplazamiento.delegate = self

        #if DEBUG
        if #available(iOS 16.4, macCatalyst 16.4, *) { vista.isInspectable = true }
        #endif

        view.addSubview(vista)
        webView = vista

        /*
         * The SPA moves between screens with history.pushState, which never reaches
         * the navigation delegate. Any screen outside the game opens in the browser
         * instead, and the page steps back to the game.
         */
        observadorUrl = vista.observe(\.url, options: [.new]) { [weak self] web, _ in
            guard let url = web.url, Origen.esPropia(url), !Origen.esRutaDelJuego(url.path) else { return }
            self?.abrirExterno(url)
            web.evaluateJavaScript(Puente.volverAlJuego, completionHandler: nil)
        }

        if FileManager.default.fileExists(atPath: raiz.appendingPathComponent("index.html").path) {
            vista.load(URLRequest(url: Origen.inicio))
        } else {
            // A build made before `npm run ios:preparar`: say so instead of a blank screen.
            let aviso = UILabel(frame: view.bounds)
            aviso.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            aviso.text = "Falta el juego dentro de la app.\nCorre «npm run ios:preparar» y vuelve a compilar."
            aviso.numberOfLines = 0
            aviso.textAlignment = .center
            aviso.textColor = .white
            view.addSubview(aviso)
        }
    }

    /// The built site, copied into the app's resources by `ios/preparar.mjs`.
    private var raiz: URL {
        (Bundle.main.resourceURL ?? Bundle.main.bundleURL).appendingPathComponent("www", isDirectory: true)
    }

    private func configuracion() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(ServidorRecursos(raiz: raiz), forURLScheme: Origen.esquema)
        config.websiteDataStore = .default()

        // Sound from the first frame, without waiting for a tap.
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsAirPlayForMediaPlayback = false
        config.allowsPictureInPictureMediaPlayback = false
        config.preferences.javaScriptCanOpenWindowsAutomatically = false

        let contenido = config.userContentController
        contenido.addUserScript(WKUserScript(
            source: Puente.scriptInicio(respaldo: Respaldo.comoJavaScript(), hz: UIScreen.main.maximumFramesPerSecond),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        contenido.add(ReceptorDebil(self), name: Puente.nombre)
        return config
    }

    /// Asks the page for a copy of the saved game (it answers through the bridge).
    func respaldar() {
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
        case "vibrar":
            if let ms = cuerpo["ms"] as? Double { vibrar(ms) }
        case "respaldo":
            if let datos = cuerpo["datos"] as? [String: String] { Respaldo.guardar(datos) }
        default:
            break
        }
    }

    private func abrirExterno(_ url: URL) {
        guard let destino = Origen.externa(url) else { return }
        UIApplication.shared.open(destino, options: [:], completionHandler: nil)
    }

    /// `navigator.vibrate(ms)` from the page: the longer the buzz, the heavier the tap.
    private func vibrar(_ ms: Double) {
        let generador = impactos[ms < 15 ? 0 : (ms < 40 ? 1 : 2)]
        generador.impactOccurred()
        generador.prepare()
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
        if !principal, url.scheme?.lowercased() == "about" {
            decisionHandler(.allow)
            return
        }
        abrirExterno(url)
        decisionHandler(.cancel)
    }

    /// `window.open` and `target="_blank"` links go to the system browser.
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
        // Hardware keyboard (Mac, iPad) reaches the game without a first click.
        webView.becomeFirstResponder()
    }

    /// The web process died (out of memory): load the game again instead of a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: Origen.inicio))
    }

    // MARK: - No zoom

    func scrollViewWillBeginZooming(_ scrollView: UIScrollView, with view: UIView?) {
        scrollView.pinchGestureRecognizer?.isEnabled = false
    }
}

/// The content controller keeps its handlers alive; this breaks the cycle with the view controller.
private final class ReceptorDebil: NSObject, WKScriptMessageHandler {
    private weak var destino: JuegoViewController?

    init(_ destino: JuegoViewController) {
        self.destino = destino
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        destino?.recibir(message)
    }
}
