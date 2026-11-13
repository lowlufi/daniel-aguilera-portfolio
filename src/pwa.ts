/*
 * The game's service worker (public/aviones-sw.js): offline play and a safety net on
 * weak signals. The game is the home page, so the worker's scope is the whole site;
 * it only handles the game's own page and files (see the comment in the worker).
 */

/**
 * Earlier versions registered the worker with the scope /aviones. That registration
 * still wins on /aviones (longest scope) in browsers that visited before, so it has to
 * go once nothing registers it again.
 * It stays off while src/vuelo/VueloGame.tsx (usarWebApp) still registers that scope:
 * removing it here would only make the game install it afresh, sounds and all, on
 * every visit. Turn it on when that line is gone.
 */
const QUITAR_REGISTRO_ANTIGUO = false;

async function registrar() {
  await navigator.serviceWorker.register('/aviones-sw.js', { scope: '/' });
  if (!QUITAR_REGISTRO_ANTIGUO) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.filter((r) => new URL(r.scope).pathname === '/aviones').map((r) => r.unregister()));
}

/**
 * Registers the worker when the visit lands on the game, once the page has loaded so it
 * doesn't compete with the game's own download. Other landing pages don't install it:
 * someone reading the portfolio shouldn't download the whole game in the background.
 */
export function registrarJuegoSW() {
  // Dev has no built files to precache, and a cache-first worker gets in the way there.
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const p = location.pathname;
  if (p !== '/' && p !== '/aviones') return;
  // The Android app serves the packaged game without a worker file: the failure is expected.
  const ir = () => void registrar().catch(() => {});
  if (document.readyState === 'complete') ir();
  else window.addEventListener('load', ir, { once: true });
}
