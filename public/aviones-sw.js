/*
 * Service worker for the game «Escuadrón Dui», which is the site's home page (/).
 * Its scope is the whole site, but it only steps in for the game:
 * - The game page (/ and /aviones): network first, so a new deploy shows up; the cached
 *   copy when offline, or when the network hangs (a weak signal) for more than a few seconds.
 *   Every other page (/isla, /clasico, /privacidad, the 404s, the APK…) and anything under
 *   /api/ goes straight to the network, untouched.
 * - The game's built assets (/assets/*, hashed names), sounds and icons: cache first.
 *   Chunks of the island and the classic site are not the game's, so they are left alone.
 * - On install it precaches everything the game needs (code, fonts, sounds), so the installed
 *   app opens offline even if some part never got loaded online. The build
 *   (vite.config.ts) fills PRECACHE and derives VERSION from it and from the contents of
 *   the files whose names don't change (sounds, icons); in dev both stay as is.
 * - The game's code is required: if one of those files fails, the install fails and the
 *   browser retries on the next visit, with the previous worker (and its full cache) still
 *   in charge. Fonts, sounds and icons are best effort.
 * Old caches are dropped once a page of the new version has loaded, so a tab still running
 * the previous version can keep loading its own chunks until then.
 */
const VERSION = 'escuadron-dui-v1';
const PRECACHE = [];
const PAGINA = '/';
/** The URLs that show the game. Both answer with the same HTML, cached under PAGINA. */
const PAGINAS_JUEGO = ['/', '/aviones'];
const ICONOS = ['/aviones-192.png', '/aviones-512.png', '/aviones-maskable-512.png', '/aviones-apple.png'];
/** How long the page waits for the network before falling back to the cached copy. */
const ESPERA_RED = 3500;

const DEL_JUEGO = new Set(PRECACHE);
const esCodigo = (u) => u.startsWith('/assets/') && /\.(js|css)$/.test(u);
/** Files whose name stays the same between deploys must skip the HTTP cache to be fresh. */
const fresco = (u) => new Request(u, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then(async (c) => {
        /** Hashed files never change: reuse the copy an earlier version already downloaded. */
        const hashed = async (u) => {
          const hit = await caches.match(u);
          if (hit && hit.ok) await c.put(u, hit);
          else await c.add(u);
        };
        const opcional = (p) => p.catch(() => {});
        // Required: the page and the game's code. A failure here rejects the install.
        await c.add(fresco(PAGINA));
        await Promise.all(PRECACHE.filter(esCodigo).map(hashed));
        // Best effort, one by one, so a single failed file doesn't throw the install away.
        await Promise.all([
          ...PRECACHE.filter((u) => !esCodigo(u)).map((u) => opcional(u.startsWith('/assets/') ? hashed(u) : c.add(fresco(u)))),
          ...ICONOS.map((u) => opcional(c.add(fresco(u)))),
        ]);
      })
      .then(() => self.skipWaiting()),
  );
});

/** Drops the caches of earlier versions. */
const limpiar = () =>
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('escuadron-dui-') && k !== VERSION).map((k) => caches.delete(k))));

self.addEventListener('activate', (e) => {
  e.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      // With no tab open nothing can still need the old chunks.
      .then((cs) => (cs.length ? undefined : limpiar()))
      .then(() => self.clients.claim()),
  );
});

/** Keeps the worker alive for a background task. The event may already be over (the page
 *  was answered from the cache while the network was still stalling): the task runs anyway. */
const mantener = (e, p) => {
  try {
    e.waitUntil(p);
  } catch {}
};

/** This version's copy first; hashed assets may also come from an older cache. */
const enCache = (req, tambienViejas) =>
  caches
    .open(VERSION)
    .then((c) => c.match(req))
    .then((hit) => hit || (tambienViejas ? caches.match(req) : undefined));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Sign-in redirects and anything with a session must never go through a cache.
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    // Only the game page is ours; other pages load as if there were no worker.
    if (!PAGINAS_JUEGO.includes(url.pathname)) return;
    // The game page: fresh when online, cached when not (or when the network stalls).
    const red = fetch(req).then((res) => {
      if (res.ok) {
        const copia = res.clone();
        // A fresh page means this version's files are the ones in use from now on.
        mantener(
          e,
          caches
            .open(VERSION)
            .then((c) => c.put(PAGINA, copia))
            .then(limpiar)
            .catch(() => {}),
        );
      }
      return res;
    });
    e.respondWith(
      new Promise((resolve, reject) => {
        let listo = false;
        const usar = (r) => {
          if (!listo && r) {
            listo = true;
            resolve(r);
          }
        };
        const desdeCache = () => enCache(PAGINA, false);
        const t = setTimeout(() => desdeCache().then(usar), ESPERA_RED);
        red.then(
          (res) => {
            clearTimeout(t);
            usar(res);
          },
          () => {
            clearTimeout(t);
            desdeCache().then((hit) => (hit ? usar(hit) : listo || reject(new Error('offline'))));
          },
        );
      }),
    );
    return;
  }

  // The game's hashed bundles, its sounds and icons: cache first.
  const hashed = url.pathname.startsWith('/assets/');
  // /aviones-sw.js is this file; the browser checks it for updates on its own.
  const fijo = url.pathname.startsWith('/sonidos/') || (url.pathname.startsWith('/aviones-') && url.pathname !== '/aviones-sw.js');
  if ((hashed && DEL_JUEGO.has(url.pathname)) || fijo) {
    e.respondWith(
      enCache(req, hashed).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            // 206 (a ranged sound request) can't be stored; only whole answers are kept.
            if (res.status === 200) {
              const copia = res.clone();
              mantener(
                e,
                caches
                  .open(VERSION)
                  .then((c) => c.put(req, copia))
                  .catch(() => {}),
              );
            }
            return res;
          }),
      ),
    );
  }
});
