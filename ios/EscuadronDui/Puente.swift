import Foundation

/// The JavaScript side of the app: runs before the page's own scripts.
enum Puente {
    /// `window.webkit.messageHandlers.EscuadronApple`
    static let nombre = "EscuadronApple"

    /// Asks the page to send its saved game to the app (see `Respaldo`).
    static let pedirRespaldo = "window.__appAppleRespaldar && window.__appAppleRespaldar();"

    /// Back to the game when the SPA router wandered to another screen of the site.
    static let volverAlJuego = "history.length > 1 ? history.back() : location.replace('/aviones');"

    /// `hz` is the screen's top refresh rate (120 on ProMotion), 0 when unknown.
    static func scriptInicio(respaldo: String, hz: Int) -> String {
        plantilla
            .replacingOccurrences(of: "__HZ__", with: String(hz))
            .replacingOccurrences(of: "__RESPALDO__", with: respaldo)
    }

    /*
     * - `window.AppApple` is the bridge. The game today looks for `window.AppAndroid`
     *   (same methods), so the same object is published under that name too: it
     *   makes the game open the portfolio in the browser, and skip the «install the
     *   web app» button and the service worker, exactly as in the Android app.
     * - `navigator.vibrate` doesn't exist in WebKit; here it becomes native haptics.
     * - The saved game is restored from the app's copy when the web view's storage
     *   comes up empty, and copied back whenever the app goes to the background.
     */
    private static let plantilla = #"""
(function () {
  if (window.__appApple) return;
  window.__appApple = true;
  var enviar = function (m) {
    try { window.webkit.messageHandlers.EscuadronApple.postMessage(m); } catch (e) {}
  };

  var vibrar = function (patron) {
    var ms = 0;
    if (typeof patron === 'number') ms = patron;
    else if (patron && patron.length) { for (var i = 0; i < patron.length; i += 2) ms += Number(patron[i]) || 0; }
    if (ms > 0) enviar({ tipo: 'vibrar', ms: ms });
    return true;
  };

  // Same surface as the Android bridge (MainActivity.PuenteJs), so game code written
  // against `AppAndroid` never finds a missing method here. There is no «exit» on
  // iOS, and the page still measures the real refresh rate itself (0 = unknown).
  var puente = {
    plataforma: 'apple',
    abrirExterno: function (url) { enviar({ tipo: 'abrir', url: String(url) }); },
    salir: function () {},
    vibrar: function (ms) { vibrar(Number(ms) || 0); },
    vibrarPatron: function (csv) { vibrar(String(csv).split(',').map(Number)); },
    tasaPantalla: function () { return __HZ__; }
  };
  window.AppApple = puente;
  if (!window.AppAndroid) window.AppAndroid = puente;
  try {
    Object.defineProperty(Navigator.prototype, 'vibrate', { value: vibrar, configurable: true, writable: true });
  } catch (e) {
    try { navigator.vibrate = vibrar; } catch (e2) {}
  }

  var PREFIJOS = ['vuelo-', 'escuadron-dui-'];
  var propia = function (k) {
    for (var i = 0; i < PREFIJOS.length; i++) if (k && k.indexOf(PREFIJOS[i]) === 0) return true;
    return false;
  };
  var claves = function () {
    var ks = [];
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (propia(k)) ks.push(k); }
    return ks;
  };
  try {
    var respaldo = __RESPALDO__;
    if (respaldo && claves().length === 0) {
      for (var k in respaldo) {
        if (Object.prototype.hasOwnProperty.call(respaldo, k) && propia(k) && typeof respaldo[k] === 'string') {
          localStorage.setItem(k, respaldo[k]);
        }
      }
    }
  } catch (e) {}
  window.__appAppleRespaldar = function () {
    try {
      var datos = {};
      var ks = claves();
      for (var i = 0; i < ks.length; i++) datos[ks[i]] = String(localStorage.getItem(ks[i]));
      enviar({ tipo: 'respaldo', datos: datos });
    } catch (e) {}
  };
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') window.__appAppleRespaldar();
  });
  window.addEventListener('pagehide', window.__appAppleRespaldar);

  // No pinch or double-tap zoom, no long-press callout over the game.
  document.addEventListener('DOMContentLoaded', function () {
    var v = document.querySelector('meta[name="viewport"]');
    if (v && !/user-scalable/.test(v.content)) v.content += ', maximum-scale=1, user-scalable=no';
    var s = document.createElement('style');
    s.textContent = 'html{-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;overscroll-behavior:none}';
    document.head.appendChild(s);
  });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
})();
"""#
}
