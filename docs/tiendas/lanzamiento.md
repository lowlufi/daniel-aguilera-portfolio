# Escuadrón Dui: lista de verificación de lanzamiento

Lista general para publicar el juego en la web, Google Play, App Store (iPhone y iPad) y Mac.
El detalle de la ficha de Play está en `docs/tiendas/google-play.md`.

Marcas usadas: **[hecho]** está en el repo; **[verificar]** está escrito pero no se ha
compilado ni probado en un dispositivo; **[dueño]** solo lo puede hacer Daniel en persona;
**[pendiente]** falta escribirlo.

Nada de esta preparación se ha desplegado. La última compilación de `dist/` es anterior a
estos cambios.

---

## 1. Lo que debe hacer el dueño en persona

Estas tareas necesitan identidad, pago o una decisión, y bloquean todo lo demás.

| # | Tarea | Costo / plazo | Bloquea |
|---|---|---|---|
| 1 | Cuenta de desarrollador de **Google Play** (play.google.com/console), con verificación de identidad | 25 USD, una vez; la verificación puede tardar días | Play |
| 2 | Cuenta del **Apple Developer Program** (developer.apple.com/programs) | 99 USD al año; una sola cuenta sirve para iOS y Mac | App Store, Mac |
| 3 | Un Mac con Xcode actual, y un iPhone o iPad real para probar | — | App Store, Mac |
| 4 | **Cliente OAuth de Google** (console.cloud.google.com → APIs y servicios → Credenciales). Ver la sección 6 | gratis | Inicio de sesión, personaje propio |
| 5 | Secretos en Cloudflare Pages (`wrangler pages secret put ...`) para el inicio de sesión. Nunca en el repo | — | Inicio de sesión |
| 6 | **Capturas reales** del juego (sección 7). Deben salir del juego ya con el balance difícil | — | Play, App Store, manifest web |
| 7 | **Permiso escrito de Naxo y Ñelo** para usar su apodo y su caricatura en un producto publicado, y decisión sobre «Vecina Margarita» si corresponde a una persona real | — | Todas las tiendas |
| 8 | Decidir la firma de Play (usar la clave actual o dejar que Google genere una). Ver `google-play.md`, sección 2 | — | Play |
| 9 | Guardar una copia del keystore de Android y sus claves fuera del computador. Si se pierde, no se puede actualizar el APK de la web | — | Android |
| 10 | Reclutar 12 testers para la prueba cerrada de 14 días que Play exige a las cuentas personales nuevas | 14 días | Producción en Play |
| 11 | Responder los cuestionarios de clasificación por edad (IARC en Play, edades en App Store) | — | Play, App Store |
| 12 | Leer y aprobar `/privacidad` y `/terminos`: son textos legales firmados con su nombre | — | Todo |

---

## 2. Web (versión principal, danieleduardo.cl)

### Hecho en el repo

- **[hecho]** El juego es la portada (`/`), con canonical, Open Graph y Twitter propios
  (`public/og-escuadron-dui.png`, 1200 × 630) y JSON-LD `VideoGame` además del `Person`.
- **[hecho]** Manifest y `apple-touch-icon` estáticos en `index.html`, para que los
  empaquetadores (PWABuilder, Bubblewrap) los lean sin ejecutar JavaScript.
- **[hecho]** `public/aviones.webmanifest`: `scope: "/"`, `start_url: "/?app=1"`,
  `id: "/aviones"` (se mantiene para que las instalaciones existentes se actualicen),
  `display: fullscreen` con `display_override`, orientación horizontal e icono maskable
  propio (`aviones-maskable-512.png`).
- **[hecho]** Service worker (`public/aviones-sw.js`) con alcance `/`: solo atiende `/` y
  `/aviones` (red primero, caché a los 3,5 s o sin conexión), los archivos del juego
  (caché primero) y deja pasar `/api/`, las demás páginas y el APK. El código es
  obligatorio en la instalación; fuentes, sonidos e iconos van en mejor esfuerzo y se
  piden con `cache: 'reload'`.
- **[hecho]** `vite.config.ts`: la versión del SW incluye el contenido de los sonidos y
  los iconos, así un deploy que solo cambia un mp3 genera un SW nuevo. `build.target`
  es `es2022`.
- **[hecho]** Portada de carga pintada desde el HTML (`index.html` + `public/arranque.js`).
- **[hecho]** Límite de errores (`src/LimiteErrores.tsx`) con «Reintentar» y una recarga
  automática única cuando falla un chunk (`vite:preloadError`).
- **[hecho]** `public/_headers`: `/assets/*` inmutable por un año; HTML, SW y manifest
  con `no-cache`; iconos, sonidos y páginas legales con su propia regla.
- **[hecho]** Páginas estáticas `public/privacidad.html` y `public/terminos.html`
  (con `public/legal.css`), en el sitemap. Cloudflare Pages las sirve en `/privacidad`
  y `/terminos` sin pasar por React.

### Pendiente antes de publicar la web

- **[pendiente] Registro antiguo del SW.** `src/vuelo/VueloGame.tsx` (función
  `usarWebApp`) todavía registra el SW con `{ scope: '/aviones' }` y vuelve a insertar el
  `<link rel="manifest">` y el `apple-touch-icon`. Hay que:
  1. quitar esa línea de registro (ya lo hace `src/pwa.ts` con alcance `/`);
  2. no duplicar manifest ni icono: reutilizar los de `index.html` y no borrarlos al salir;
  3. poner `QUITAR_REGISTRO_ANTIGUO = true` en `src/pwa.ts`, que entonces da de baja el
     registro `/aviones` en los navegadores que ya visitaron.
  Mientras no se haga, en `/aviones` manda el SW antiguo y hay dos cachés en paralelo.
- **[pendiente] theme-color del juego.** `index.html` deja `#000000` (lo comparten la isla
  y el clásico). `usarWebApp` debería poner `#3a2a6a` mientras el juego está abierto y
  restaurarlo al salir.
- **[pendiente] Enlaces legales dentro del juego.** Añadir en Ajustes o en el menú enlaces
  a `/privacidad` y `/terminos` (en las apps, con el puente que abre el navegador), y en
  el aviso +18 un enlace a `/terminos#mas18`.
- **[pendiente] `/privacidad` duplicada.** La página estática gana en la carga directa,
  pero la navegación interna del portafolio (`ClassicSite.tsx`) sigue mostrando su versión
  React, que dice «no recopilo datos». Conviene que ese enlace sea una navegación real
  (`<a href="/privacidad">` sin `preventDefault`) y retirar la ruta de React, para tener
  un solo texto.
- **[pendiente] Capturas en el manifest.** Faltan `screenshots` (sección 7). No se
  añadieron entradas porque los archivos no existen.
- **[pendiente] Guardado.** Módulo `src/vuelo/guardado.ts` (aviso «Tu navegador no deja
  guardar el progreso», `navigator.storage.persist()`, exportar e importar). Va junto con
  el inicio de sesión.
- **[pendiente] Carga inicial.** Diferir `Cinematica`/`escenas` y `audio-batalla`, separar
  del juego el código de la isla (`dulce` → `world` → `data`) y partir el CSS. Medir antes
  y después con Lighthouse móvil.
- **[pendiente, opcional] Metas por ruta en el build** (`isla.html`, `clasico.html`, …)
  para que las redes muestren la tarjeta del portafolio en esas rutas. Hay que quitar
  esas rutas de `public/_redirects` al hacerlo.

### Verificación antes y después del deploy

1. `npx tsc --noEmit` y `npm run build` sin errores.
2. En `dist/aviones-sw.js`: `VERSION` distinto de `escuadron-dui-v1` y `PRECACHE` con los
   chunks del juego, el CSS, las fuentes y los 13 mp3.
3. En `dist/_headers`: una línea `Link:` bajo `/`, `/aviones`, `/isla` y `/clasico`.
4. Existen `dist/privacidad.html`, `dist/terminos.html`, `dist/legal.css`, `dist/404.html`.
5. Si antes se corrió `npm run android:aab`, `dist/` quedó en edición de tienda:
   compilar de nuevo antes de publicar el sitio.
6. Con `npm run preview` (o en la URL de vista previa de Pages), en Chrome:
   - DevTools → Application → Manifest sin errores e «Instalable».
   - Service Workers: uno solo, con alcance `/`.
   - Cargar, activar «Offline» y recargar `/`: el juego abre y suena.
   - `/isla`, `/clasico`, `/privacidad` y una URL inexistente cargan su propia página,
     no el juego (la inexistente con estado 404).
   - Publicar una segunda versión y recargar: aparece la nueva sin borrar datos a mano,
     y se conservan la partida y los desbloqueos.
7. Lighthouse móvil en `/`: anotar LCP, TBT y peso transferido como línea base.
8. Tarjetas sociales: pegar `https://danieleduardo.cl/` en WhatsApp y en el depurador de
   Facebook (developers.facebook.com/tools/debug); debe salir la imagen de Escuadrón Dui.
   Las redes guardan la imagen anterior: hay que pedir «volver a extraer».
9. Datos estructurados: search.google.com/test/rich-results con la URL, sin errores en
   `VideoGame`.
10. Instalación real: Android (Chrome), iPhone (Safari → Compartir → Añadir a pantalla
    de inicio), Mac (Safari → Archivo → Añadir al Dock; Chrome → Instalar) y Windows
    (Edge o Chrome). En cada una: abre a pantalla completa, en horizontal, y funciona
    en modo avión.
11. Rendimiento: 60 s de juego en una oleada avanzada en un Android de gama media, un
    iPhone y un Mac con pantalla de 120 Hz; anotar los fps que muestra el juego.

---

## 3. Google Play (Android)

Detalle completo en `docs/tiendas/google-play.md`. Resumen:

- **[verificar]** `npm run android:aab -- --version-code=N --version-name=X.Y` genera el
  bundle firmado, en edición de tienda (sin modo +18).
- **[dueño]** Cuenta de desarrollador, decisión de firma, prueba cerrada con 12 testers
  durante 14 días.
- **[dueño]** Ficha: nombre, descripciones, icono de 512 × 512, gráfico de funciones de
  1024 × 500, capturas (sección 7).
- **[hecho]** URL de política de privacidad para la ficha:
  `https://danieleduardo.cl/privacidad#escuadron-dui` (debe estar publicada antes de
  enviar la ficha).
- **[dueño]** Formulario «Seguridad de los datos»: hoy, «no se recopilan datos». Al
  activar el inicio de sesión cambia a nombre, correo e identificador de usuario,
  recopilados para la función de la app, con opción de pedir el borrado; hay que indicar
  además la URL de eliminación de cuenta (`https://danieleduardo.cl/privacidad#borrado`).
- **[verificar]** Abrir el bundle instalado y confirmar que no aparecen el interruptor
  GORE ni el aviso +18.
- **[pendiente]** `public/.well-known/assetlinks.json` y `related_applications` en el
  manifest: solo cuando exista la ficha y se conozca la huella SHA-256 de la firma (la
  muestra Play Console → Integridad de la app). No inventar valores.

---

## 4. App Store (iPhone y iPad)

En `ios/` hay un contenedor nativo (Swift + WKWebView, proyecto descrito en
`ios/project.yml`, preparación con `ios/preparar.mjs`). **[verificar]**: no se ha
compilado.

- **[dueño]** Apple Developer Program, y en App Store Connect: identificador de paquete,
  certificados y perfil de distribución (Xcode los gestiona con firma automática).
- **[verificar]** Compilar en Xcode, probar en un iPhone y un iPad reales: pantalla
  completa en horizontal, zonas seguras (isla dinámica y barra de inicio), audio tras el
  primer toque, controles táctiles, guardado que sobrevive a cerrar la app, 120 fps en
  equipos ProMotion (requiere `CADisableMinimumFrameDurationOnPhone` en `Info.plist`).
- **[verificar]** Edición de tienda sin modo +18, igual que en Play. Apple rechaza
  contenido que se desbloquea saltándose la clasificación declarada.
- **[verificar]** `PrivacyInfo.xcprivacy` declara el uso de almacenamiento local y ningún
  rastreo.
- **[dueño]** «Privacidad de la app» en App Store Connect: hoy «No se recopilan datos».
  Con inicio de sesión: nombre, correo e identificador de usuario, vinculados a la
  persona, sin rastreo.
- **[dueño]** URL de privacidad `https://danieleduardo.cl/privacidad` y URL de soporte
  `https://danieleduardo.cl/clasico`.
- **Regla 4.8:** si la app ofrece inicio con Google, debe ofrecer también «Iniciar sesión
  con Apple». **Regla 5.1.1(v):** si hay cuentas, la app debe permitir eliminarlas desde
  dentro.
- **Regla 4.2:** una app que es solo una web empaquetada puede ser rechazada. Ayuda que
  funcione sin conexión, tenga vibración y pantalla completa nativas y no muestre
  enlaces a descargar el APK ni a otras tiendas.
- **[dueño]** Probar con TestFlight antes de enviar a revisión.
- **[dueño]** Capturas (sección 7) y clasificación por edad.

---

## 5. Mac

Dos caminos; el primero no cuesta nada y ya funciona con la web.

1. **Web instalada.** Safari → Archivo → Añadir al Dock, o Chrome/Edge → Instalar. Usa
   el manifest y el SW de la sección 2. **[verificar]** en una pantalla de 120 Hz.
2. **Mac App Store.** Con la misma cuenta de Apple:
   - opción rápida: marcar en Xcode «Mac (Designed for iPad)» en los Mac con Apple Silicon;
   - opción completa: destino Mac Catalyst o macOS nativo con el mismo WKWebView, App
     Sandbox activado, ventana redimensionable con el juego escalado por enteros, teclado
     y mouse como control principal, menú con «Pantalla completa» y Cmd+Q.
   - **[verificar]** mando de juego, cambio entre ventana y pantalla completa, y que
     el guardado persista.
   - Para repartirlo fuera de la tienda haría falta firmar con Developer ID y notarizar.

---

## 6. Inicio de sesión con Google y personaje propio

No está implementado. El diseño acordado es OAuth por redirección con Pages Functions
(`functions/api/...`), sin cargar scripts de Google y sin cambiar la CSP.

### Lo que crea el dueño en Google Cloud

1. Proyecto nuevo y **pantalla de consentimiento**: tipo externo, nombre «Escuadrón Dui»,
   correo de asistencia, dominio autorizado `danieleduardo.cl`, enlaces a `/privacidad` y
   `/terminos`, permisos `openid`, `email` y `profile` (no requieren verificación
   especial). Pasarla a «En producción».
2. **Cliente OAuth tipo «Aplicación web»**: URI de redirección
   `https://danieleduardo.cl/api/auth/google/callback` (y la de la vista previa de Pages
   si se quiere probar ahí). Entrega un ID de cliente y un secreto.
3. **Cliente tipo «Android»**: paquete `cl.danieleduardo.escuadrondui` y la huella SHA-1
   de la firma (la de Play App Signing si Google firma; además la del keystore propio
   para el APK de la web).
4. **Cliente tipo «iOS»**: identificador de paquete de la app de Apple.
5. En Apple Developer: activar «Sign in with Apple» para el identificador de la app.

### Secretos en Cloudflare Pages (nunca en el repo ni en el chat)

`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y una clave para firmar la sesión, con
`wrangler pages secret put NOMBRE`. Además, crear la base D1 (`usuarios`, `personajes`,
guardado) y enlazarla al proyecto.

### Lo que falta programar

- Functions de autenticación (`state`, PKCE y `nonce`; validación del `id_token`; cookie
  `__Host-sesion`; comprobación de `Origin`; `Cache-Control: no-store`; límite de tasa).
- Tabla `usuarios` con `proveedor` + `sub`, para admitir Apple sin migrar.
- Guardado en la nube con fusión determinista (`src/vuelo/guardado.ts`).
- Editor de personaje propio: solo índices de paleta y partes de una lista cerrada, y un
  nombre filtrado que se dibuja con `fillText`.
- Botón y endpoint «Eliminar mi cuenta».
- Canje nativo del token en Android (`/api/auth/nativo`) e iOS (`ASWebAuthenticationSession`).
- Al activarlo: quitar de `/privacidad` y `/terminos` las frases «todavía no está
  disponible» y «cuando exista», actualizar la fecha, y rehacer los formularios de datos
  de Play y App Store.

---

## 7. Capturas y material gráfico que faltan

Todas deben ser capturas reales, en pixel art nítido (sin suavizado al escalar), sin
marcos de teléfono y sin los pilotos Naxo y Ñelo mientras no haya permiso escrito.

| Para | Cantidad | Tamaño | Nombre sugerido |
|---|---|---|---|
| Manifest web, `form_factor: "wide"` | 2 o 3 | 1280 × 720 PNG | `public/capturas/ancha-1.png` … |
| Manifest web, `form_factor: "narrow"` | 1 | 720 × 1280 PNG (el juego es horizontal: sirve el menú o la selección de piloto en vertical) | `public/capturas/angosta-1.png` |
| Google Play, teléfono | 2 a 8 | 1920 × 1080 | ver `google-play.md`, sección 6 |
| Google Play, gráfico de funciones | 1 | 1024 × 500 | — |
| Google Play, tablets de 7" y 10" | hasta 8 c/u | 16:9, lado corto ≥ 1080 px | — |
| App Store, iPhone de 6,9" | 3 a 10 | 2868 × 1320 (o 2796 × 1290) | — |
| App Store, iPad de 13" | 3 a 10 | 2752 × 2064 (o 2732 × 2048) | — |
| Mac App Store | 1 a 10 | 2880 × 1800 o 2560 × 1600 | — |
| Icono de App Store | 1 | 1024 × 1024, sin transparencia ni esquinas redondeadas | — |

Escenas sugeridas: combate con estelas de colores y misiles, la jefa Margarita, la
selección de pilotos, el hangar con las mejoras, una oleada avanzada con cazas enemigos.

Cuando existan las del manifest, añadir a `public/aviones.webmanifest`:

```json
"screenshots": [
  { "src": "/capturas/ancha-1.png", "sizes": "1280x720", "type": "image/png", "form_factor": "wide", "label": "Combate aéreo sobre el mar" },
  { "src": "/capturas/ancha-2.png", "sizes": "1280x720", "type": "image/png", "form_factor": "wide", "label": "La jefa Margarita" },
  { "src": "/capturas/angosta-1.png", "sizes": "720x1280", "type": "image/png", "form_factor": "narrow", "label": "Elige a tu piloto" }
]
```

y en `public/_headers` una regla `/capturas/*` con `Cache-Control: public, max-age=604800`.

---

## 8. Orden recomendado

1. Cerrar los pendientes de la sección 2, compilar, verificar y publicar la web.
2. Tomar las capturas con el balance definitivo; añadirlas al manifest.
3. Permisos de Naxo y Ñelo; aprobación de los textos legales.
4. Play: cuenta, prueba cerrada de 14 días, producción.
5. Apple: cuenta, compilar `ios/`, TestFlight, revisión; luego Mac.
6. Inicio de sesión y personaje propio, con «Iniciar sesión con Apple» y eliminación de
   cuenta, y una actualización en todas las plataformas.
