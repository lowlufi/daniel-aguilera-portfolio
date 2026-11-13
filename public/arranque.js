/*
 * Runs before the first paint (index.html loads it in <head>; the CSP forbids inline
 * scripts). index.html is the same file for every route, so this marks the game's URLs:
 * the static loading cover in index.html only shows when <html> has «ruta-juego», and
 * the island and the classic site keep their own first screen.
 * (/index.html is how the Android app opens the packaged game.)
 */
(function () {
  var p = location.pathname;
  if (p === '/' || p === '/aviones' || p === '/index.html') document.documentElement.classList.add('ruta-juego');
})();
