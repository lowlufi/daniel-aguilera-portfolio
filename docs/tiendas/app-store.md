# Escuadrón Dui en el App Store (iPhone, iPad y Mac)

Guía de publicación de la app de Apple (`ios/`, identificador
`cl.danieleduardo.escuadrondui`). **El proyecto se escribió en un Mac sin Xcode: no se
ha compilado ni probado en ningún dispositivo.** Todo lo que aquí dice «verificar» es
trabajo pendiente, y lo normal es que la primera compilación pida algún ajuste menor.

## 1. Qué hay en `ios/`

Una sola app universal: iPhone, iPad y Mac (Mac Catalyst, con interfaz «optimizada
para Mac» para que el pixel art se vea 1:1 y no escalado). Es el mismo enfoque que la
app Android: un `WKWebView` a pantalla completa que carga el juego ya compilado desde
los recursos de la app, sin red.

| Archivo | Para qué sirve |
|---|---|
| `project.yml` | Definición del proyecto para XcodeGen. El `.xcodeproj` se genera; no se edita a mano ni se guarda en git. |
| `preparar.mjs` | `npm run ios:preparar`: compila la web en edición de tienda, la copia a `EscuadronDui/www` y corre XcodeGen. |
| `Config/Info.plist` | Horizontal, pantalla completa, 120 Hz en iPhone (`CADisableMinimumFrameDurationOnPhone`), categoría de juego, sin cifrado propio. |
| `Config/Base.xcconfig` | Versión (`MARKETING_VERSION`) y número de build (`CURRENT_PROJECT_VERSION`). |
| `Config/EscuadronDui.entitlements` | Sandbox del Mac App Store, sin permiso de red. |
| `EscuadronDui/JuegoViewController.swift` | La pantalla: WebView sin rebote ni zoom, audio sin gesto previo, enlaces externos al navegador, háptica. |
| `EscuadronDui/ServidorRecursos.swift`, `Recursos.swift` | Sirven `www/` bajo el origen propio `escuadrondui://juego` (equivale a `ServidorAssets.kt`). |
| `EscuadronDui/Puente.swift` | Script que corre antes del juego: puente `window.AppApple`, `navigator.vibrate` convertido en háptica nativa, respaldo de la partida. |
| `EscuadronDui/Respaldo.swift` | Copia del guardado en Application Support, por si iOS purga el almacenamiento del WebView. |
| `EscuadronDui/PrivacyInfo.xcprivacy` | Manifiesto de privacidad: no recopila nada ni usa APIs con motivo obligatorio. |
| `EscuadronDui/Assets.xcassets` | Ícono (1024 px y tamaños de Mac) y color de la pantalla de inicio. |

Decisiones tomadas en el código que conviene conocer:

- **Origen `escuadrondui://juego`.** La partida (localStorage) queda ligada a ese
  origen. No cambiar el esquema ni el host después de publicar: se perderían los
  guardados.
- **Service worker.** En un esquema propio WebKit no registra service workers. El
  juego ya ignora ese fallo y la app no lo necesita (todo viene dentro). Verificar en
  la consola de Safari que no quede un error visible.
- **Puente.** El juego hoy busca `window.AppAndroid`; la app de Apple publica el mismo
  objeto con ese nombre (y como `window.AppApple`, con `plataforma: 'apple'`), así el
  botón al sitio abre Safari y no se ofrece «instalar la web app». `salir()` no hace
  nada: en iOS una app no se cierra sola.
- **Edición de tienda.** `preparar.mjs` compila con `VITE_TIENDA=1`: el modo GORE +18
  no va en el binario. `--con-gore` existe solo para pruebas locales.

## 2. Requisitos

1. **Mac con Xcode** (versión actual del Mac App Store; son varios GB). Después de
   instalarlo: `sudo xcode-select -s /Applications/Xcode.app` y abrirlo una vez para
   aceptar la licencia e instalar la plataforma iOS.
2. **XcodeGen**: `brew install xcodegen`.
3. **Apple Developer Program** (cuenta de pago anual, `https://developer.apple.com/programs/`).
   Como persona natural, la ficha muestra el nombre legal del titular. La inscripción
   pide verificación de identidad y puede tardar unos días.
4. **Un iPhone real**, idealmente uno con ProMotion (120 Hz), y si se puede un iPad.
   El simulador no sirve para medir fps ni háptica.
5. La **política de privacidad** publicada en
   `https://danieleduardo.cl/privacidad#escuadron-dui` (la escribe otro equipo; debe
   estar en línea antes de enviar a revisión).

## 3. Compilar y probar

```bash
# 1. Compila el juego en edición de tienda, lo copia a ios/EscuadronDui/www
#    y genera ios/EscuadronDui.xcodeproj
npm run ios:preparar

# 2. Equipo de firma (una vez). El archivo no va a git.
echo 'DEVELOPMENT_TEAM = XXXXXXXXXX' > ios/Config/Firma.local.xcconfig

# 3. Abrir en Xcode
open ios/EscuadronDui.xcodeproj
```

El identificador del equipo (10 caracteres) aparece en
`https://developer.apple.com/account` → *Membership details*. En Xcode: iniciar sesión
en *Settings → Accounts*, elegir el iPhone conectado como destino y *Run*. Para el Mac,
elegir el destino *My Mac (Mac Catalyst)*.

Después de `ios:preparar`, la carpeta `dist/` queda en edición de tienda: correr
`npm run build` antes de publicar el sitio web.

Para depurar: en un build *Debug* el WebView es inspeccionable desde Safari del Mac
(*Desarrollo → nombre del dispositivo*), con consola, red y la pestaña de rendimiento.

### Lista de verificación en dispositivo

Nada de esto se ha probado.

- [ ] Compila sin errores para iPhone, iPad y Mac Catalyst.
- [ ] Abre en horizontal y a pantalla completa; no rota a vertical.
- [ ] El HUD y los botones no quedan bajo la isla dinámica ni la barra de inicio
      (`env(safe-area-inset-*)`; el WebView va de borde a borde).
- [ ] No hay rebote al arrastrar, ni zoom con pellizco o doble toque, ni menú al
      mantener el dedo.
- [ ] Deslizar desde un borde no saca al jugador del juego al primer intento.
- [ ] El audio suena desde el menú sin un toque previo, y vuelve al regresar de
      segundo plano. Probar también con el interruptor de silencio: por defecto un
      WebView respeta el modo silencio; decidir si eso es lo que se quiere.
- [ ] **Fps reales.** En iPhone ProMotion, medir con la pestaña de rendimiento de
      Safari o con Instruments. `CADisableMinimumFrameDurationOnPhone` es condición
      necesaria, pero WebKit puede dejar `requestAnimationFrame` en 60 Hz según la
      versión de iOS, el modo de bajo consumo o la temperatura. **No prometer 120 fps
      en la ficha hasta medirlos.** Si queda en 60, revisar en *Ajustes → Safari →
      Avanzado → Feature Flags* si existe la opción «Prefer Page Rendering Updates
      near 60fps» y cómo se comporta el WKWebView de la versión de iOS objetivo.
- [ ] El lote WebGL funciona y no se pierde el contexto al volver de segundo plano.
- [ ] La vibración se siente (háptica nativa) y respeta la opción de Ajustes.
- [ ] La partida sigue ahí después de cerrar la app, reiniciar el teléfono y
      actualizar a un build nuevo.
- [ ] No aparecen el interruptor GORE ni el aviso +18.
- [ ] El botón al sitio y el enlace de privacidad abren Safari; el juego sigue en
      pausa al volver.
- [ ] No se ofrece «instalar la app web» ni la descarga del APK.
- [ ] Mac: teclado y mouse responden sin hacer clic antes, la ventana se puede
      agrandar y poner a pantalla completa, y el pixel art se ve nítido.
- [ ] iPad con teclado o trackpad: los controles de teclado funcionan.
- [ ] Consumo de memoria estable en una partida larga (el sistema mata el proceso web
      si se pasa; la app lo recarga, pero se pierde la oleada en curso).

## 4. Subir a App Store Connect

1. **Crear el identificador y la app.** En `https://appstoreconnect.apple.com` →
   *Apps → +  → Nueva app*: plataformas iOS y macOS, nombre «Escuadrón Dui», idioma
   principal español (México) o español (España), ID de paquete
   `cl.danieleduardo.escuadrondui`, SKU libre (por ejemplo `escuadron-dui`). Si el
   identificador no aparece en la lista, Xcode lo registra solo al firmar con
   *Automatically manage signing*, o se crea en *Certificates, IDs & Profiles*.
2. **Número de build.** Cada subida necesita un `CURRENT_PROJECT_VERSION` mayor:
   editar `ios/Config/Base.xcconfig`. `MARKETING_VERSION` es la versión visible (1.3
   hoy, igual que Android).
3. **Archivar iOS.** En Xcode, destino *Any iOS Device (arm64)* → *Product → Archive*.
   Al terminar se abre el *Organizer* → *Distribute App → App Store Connect → Upload*.
4. **Archivar Mac.** Destino *My Mac (Mac Catalyst)* → *Product → Archive* → mismo
   camino. Es un build aparte dentro de la misma app (compra universal).
5. **TestFlight.** Cuando el build termine de procesarse, agregarse como tester
   interno e instalar desde la app TestFlight. Repasar la lista de la sección 3 con
   ese build, que es el que verá el revisor.
6. **Completar la ficha** (secciones 5 a 8), elegir el build en cada plataforma y
   *Añadir para revisión*.
7. **Notas para el revisor** (*App Review Information*):

   ```
   Juego de un jugador, completo y sin conexión. No requiere cuenta ni inicio de sesión. No tiene compras, anuncios ni contenido descargado: todo el código y los recursos van dentro de la app. Controles: táctiles en iPhone y iPad; teclado y mouse en Mac (flechas o WASD para pilotear, Espacio misil, K bomba, L bengalas, Esc pausa).
   ```

Alternativa por línea de comandos, una vez que funcione en Xcode:

```bash
xcodebuild -project ios/EscuadronDui.xcodeproj -scheme EscuadronDui \
  -destination 'generic/platform=iOS' -archivePath ios/build/EscuadronDui.xcarchive \
  CURRENT_PROJECT_VERSION=2 archive
```

y luego `xcodebuild -exportArchive` con un `ExportOptions.plist` de método
`app-store-connect`. No se dejó ese plist escrito porque depende del equipo de firma.

## 5. Ficha en español

**Nombre** (máx. 30)

```
Escuadrón Dui
```

**Subtítulo** (máx. 30)

```
Aviones pixel art y ratones
```

**Texto promocional** (máx. 170, se puede cambiar sin revisión)

```
Los ratones se tomaron el barrio. Despega con la Dui, cuida cada misil y sobrevive oleada tras oleada en un juego de aviones pixel art que funciona sin conexión.
```

**Descripción** (máx. 4000)

```
Los ratones se tomaron el barrio. Tienen tanques, lanchas, cazas y una vecina furiosa con portaaviones propio. La Dui y su escuadrón no piensan dejárselo.

Escuadrón Dui es un juego de aviones en 2D con pixel art pastel al estilo de las consolas de 16 bits. Despega, sobrevive oleada tras oleada y vuelve a la pista con el avión entero.

CÓMO SE JUEGA
• Vuela a mano: acelera, frena, haz piruetas y cuida la altura.
• Cada arma cuenta: llevas pocos misiles, pocas bombas y pocas bengalas. Los refuerzos que sueltan los enemigos son la diferencia entre volver o no.
• Fija al enemigo en la mira antes de disparar el misil y suelta bengalas cuando te fijen a ti.
• Las oleadas crecen: más cazas, más blindados y jefes gigantes mientras más avanzas.

LO QUE TRAE
• Varios pilotos, cada uno con su propio avión.
• Un hangar con aviones y armamento para ir abriendo.
• Jefes enormes, de día, al atardecer y de noche.
• Misiles con estelas de colores, chispas y explosiones dibujadas pixel a pixel.
• Música y efectos hechos para el juego.
• Historia con cinemáticas y harto humor chileno.

HECHO PARA JUGAR EN CUALQUIER PARTE
• Funciona sin conexión: todo el juego viene dentro de la app.
• Sin publicidad, sin compras y sin cuentas.
• No recopila datos: tu progreso se guarda solo en tu dispositivo.
• Controles táctiles a elección en iPhone y iPad; teclado y mouse en Mac.

Escuadrón Dui es una obra de ficción y humor; los personajes son caricaturas. Los nombres de aeronaves y armamento se usan solo como referencia histórica y descriptiva: no hay afiliación, patrocinio ni respaldo de fabricantes ni fuerzas armadas.

Hecho en San Antonio, Chile, por Daniel Aguilera Campusano.
```

**Palabras clave** (máx. 100, separadas por coma, sin repetir las del nombre)

```
avion,arcade,pixel,retro,disparos,misiles,vuelo,combate,ratones,oleadas,sin conexion,chile
```

**Novedades de esta versión**

```
Primera versión en el App Store: el juego completo sin conexión para iPhone, iPad y Mac.
```

| Campo | Valor |
|---|---|
| Categoría principal | Juegos → Acción (secundaria: Arcade) |
| Precio | Gratis |
| URL de soporte | `https://danieleduardo.cl/` (debe mostrar una forma de contacto) |
| URL de marketing | `https://danieleduardo.cl/` |
| URL de política de privacidad | `https://danieleduardo.cl/privacidad#escuadron-dui` |
| Copyright | `2026 Daniel Aguilera Campusano` |
| Derechos de contenido | Declarar que no usa contenido de terceros, salvo los audios CC0 acreditados en el juego |

Reglas al editar estos textos:

- Revisar que cada línea siga siendo cierta en el build que se sube (pilotos,
  controles, jefes). No ofrecer mando ni Game Center hasta que existan.
- No usar designaciones ni marcas reales de aviones o armas en nombre, subtítulo,
  palabras clave, descripción ni capturas; solo los apodos propios del juego.
- No prometer 120 fps: depende del dispositivo y todavía no se ha medido.
- No mencionar Android, Google Play ni el APK: Apple rechaza metadatos que nombran
  otras plataformas (regla 2.3.10).
- No nombrar a Naxo ni a Ñelo en la ficha mientras no exista su autorización escrita.

**Capturas** (reales, del build de tienda, horizontales, sin el modo +18 y sin nombres
comerciales de aeronaves a la vista):

| Dispositivo | Tamaño | Estado |
|---|---|---|
| iPhone 6,9" | 2868 × 1320 o 2796 × 1290 px | faltan (obligatorias, de 1 a 10) |
| iPad 13" | 2752 × 2064 o 2732 × 2048 px | faltan (obligatorias si la app corre en iPad) |
| Mac | 2880 × 1800, 2560 × 1600, 1440 × 900 o 1280 × 800 px | faltan (obligatorias para la versión Mac) |

Los tamaños exigidos cambian con cada generación de dispositivos: confirmar los
vigentes en App Store Connect al subirlas. Mismo orden sugerido que en
`google-play.md` (combate con estelas, jefe, enemigo en la mira, pilotos, hangar,
refuerzos, escena nocturna, cinemática).

## 6. Clasificación por edad y el modo GORE

Apple, igual que IARC, clasifica por el contenido máximo al que se puede llegar dentro
del binario. El modo GORE +18 (sangre, desmembramiento, gritos) convertiría toda la app
en 18+ aunque venga apagado y detrás de un aviso; la autodeclaración de dos casillas no
cuenta como verificación de edad. Declarar menos de lo que el binario contiene es
causa de rechazo o retiro (regla 2.3.6).

**Decisión aplicada:** el build del App Store se compila sin ese modo
(`VITE_TIENDA=1` en `ios/preparar.mjs`). La web y el APK de descarga directa lo
conservan.

**Dependencia con el código del juego (otro equipo):** esto solo se cumple cuando
`src/vuelo/` lea `import.meta.env.VITE_TIENDA` (constante `GORE_DISPONIBLE`), oculte
los dos interruptores y el aviso +18, y haga que `setGore` ignore un `vuelo-gore=1`
heredado. Antes de subir, abrir el build y comprobar que el modo no se puede activar
de ninguna forma. Un modo oculto que se pueda encender después es, además, una
infracción de la regla 2.3.1 (funciones ocultas).

Respuestas del cuestionario para la **edición de tienda**:

| Pregunta | Respuesta |
|---|---|
| Violencia de dibujos animados o fantasía | Frecuente o intensa (todo el juego es combate contra ratones y vehículos) |
| Violencia realista | Ninguna |
| Violencia realista prolongada, gráfica o sádica | Ninguna |
| Blasfemias o humor vulgar | Infrecuente o leve (garabatos censurados con símbolos) |
| Temas para adultos o sugerentes | Ninguno |
| Terror o miedo | Ninguno |
| Contenido sexual o desnudez | Ninguno |
| Alcohol, tabaco o drogas | Ninguno (revisar diálogos y cinemáticas antes de contestar) |
| Información médica o de tratamientos | Ninguna |
| Apuestas simuladas, apuestas reales, concursos | No |
| Armas | Si el cuestionario vigente lo pregunta: sí, armamento de caricatura |
| Acceso web sin restricciones | No (los enlaces se abren en Safari) |
| Contenido generado por usuarios, mensajería, chat | No |
| Cajas de botín, publicidad | No |
| Controles parentales o verificación de edad dentro de la app | No |

El resultado lo calcula Apple; con estas respuestas lo esperable es 9+ en la escala
actual (4+, 9+, 13+, 16+, 18+). Si sale más alto, revisar las respuestas en vez de
forzarlas. **No** marcar «Hecho para niños» (categoría Kids): el juego no está
dirigido a menores y esa categoría prohíbe enlaces externos sin barrera parental.

Si el autor prefiere publicar con el modo GORE: compilar sin `VITE_TIENDA`, responder
violencia realista y gráfica «frecuente o intensa», y aceptar la clasificación 18+,
que recorta mucho el público y saca la app de varias vitrinas.

## 7. Etiquetas de privacidad

Válidas solo mientras la app siga sin código de red y cargue el juego desde sus
propios recursos.

| Pregunta de App Store Connect | Respuesta |
|---|---|
| ¿Tú o tus socios externos recopilan datos de esta app? | **No** → etiqueta «No se recopilan datos» |
| Seguimiento (App Tracking Transparency) | No hay; no se pide el permiso |

Fundamento:

- El progreso, los ajustes y las preferencias viven en el almacenamiento del WebView y
  en una copia local (`Application Support/respaldo-partida.json`). No salen del
  dispositivo, así que no cuentan como recopilación. Sí entran en la copia de
  seguridad de iCloud o del computador del propio usuario; conviene decirlo en la
  política.
- La app no tiene SDK de terceros, publicidad ni analítica. `PrivacyInfo.xcprivacy`
  declara lo mismo.
- El botón al sitio abre Safari; lo que pase ahí lo cubre la política del sitio.

Esto **deja de ser cierto** y hay que rehacer etiquetas, manifiesto y política si:

- la app pasa a cargar `https://danieleduardo.cl` en línea en vez de los recursos
  empaquetados (pasaría por Cloudflare Web Analytics);
- se agrega inicio de sesión, personajes sincronizados, tablas de puntaje o analítica.

## 8. Riesgo de la regla 4.2 (funcionalidad mínima)

Apple rechaza las apps que son «un sitio web empaquetado» (4.2 y 4.2.2). Es el riesgo
principal de este proyecto, porque técnicamente es un WebView.

A favor, ya hecho:

- **Funciona sin conexión.** Todo el juego va dentro de la app; no carga ninguna URL
  remota. Un revisor en modo avión ve el juego completo. Es el argumento más fuerte.
- **Es un juego, no un sitio.** No hay navegación web, barra de direcciones ni
  contenido que cambie sin pasar por revisión.
- **Háptica nativa** en lugar de `navigator.vibrate` (que en iOS no existe).
- **Comportamiento de app nativa:** pantalla completa, horizontal, sin rebote ni zoom,
  bordes que no sacan del juego, pantalla que no se apaga, pausa al salir, respaldo
  del guardado.
- **App de Mac** con ventana propia, teclado y mouse.

Para sumar, en orden de costo y beneficio (todo requiere Xcode y dispositivo):

1. **Mando.** La Gamepad API web ya funciona en WKWebView; con leerla en el juego
   sirve también para la web y Android. En Apple permite declarar «compatible con
   mandos», que pesa en la revisión de juegos.
2. **Game Center.** Tabla de puntajes por oleada y algunos logros, con GameKit, a
   través del puente (`window.AppApple`). Es la señal más clara de «juego nativo».
3. **Guardado en iCloud** (`NSUbiquitousKeyValueStore`) para llevar el progreso entre
   iPhone, iPad y Mac. Cambia las etiquetas de privacidad solo si los datos llegan a
   servidores propios; iCloud del usuario no cuenta.
4. **Háptica más fina** con Core Haptics (explosiones largas, fijado del misil).

Si llega un rechazo por 4.2: responder en el *Resolution Center* con hechos concretos
(«el juego completo está incluido en el binario y funciona sin conexión; no muestra
contenido web; usa háptica nativa y tiene versión de Mac»), y ofrecer un video corto
en modo avión. Si insisten, agregar Game Center antes de reenviar suele bastar.

Otras reglas que tocan a este proyecto:

- **4.8 y 5.1.1(v).** El día que se agregue inicio de sesión con Google habrá que
  ofrecer también Sign in with Apple, y eliminación de cuenta dentro de la app. El
  login no puede ocurrir dentro del WebView: Google lo bloquea. En Apple se usa
  AuthenticationServices (Sign in with Apple nativo y `ASWebAuthenticationSession`
  para Google). La cuenta debe ser opcional: el juego y el creador de personaje tienen
  que funcionar sin ella, y así el revisor no necesita credenciales.
- **5.2 (propiedad intelectual).** Nombres comerciales de aviones y armas: no ponerlos
  en la ficha ni en capturas; dentro del juego va el aviso de no afiliación.
- **1.1 y 5.1 (personas reales).** Antes de publicar: autorización escrita de Naxo y
  Ñelo para usar apodo, caricatura, oficio y barrio, y decidir qué se hace con
  «Vecina Margarita» si corresponde a una persona real. Apple rechaza contenido
  difamatorio o burlesco contra personas reales identificables.
- **2.1 (app completa).** No enviar builds con textos de «en desarrollo» ni funciones
  a medio hacer a la vista.

## 9. Pendientes

Del autor:

- Instalar Xcode y XcodeGen, compilar y recorrer la lista de la sección 3.
- Inscribirse en el Apple Developer Program.
- Medir fps reales en un iPhone ProMotion y en el Mac.
- Tomar capturas de iPhone, iPad y Mac.
- Conseguir las autorizaciones de las personas retratadas.
- Decidir si se suma Game Center o mando antes del primer envío, para bajar el riesgo
  de la regla 4.2.
- Llenar los formularios de App Store Connect.

Del código del juego (`src/vuelo/`, otros equipos):

- Leer `VITE_TIENDA` para dejar el modo GORE fuera del build de tienda.
- Enlazar la política de privacidad desde Ajustes y Créditos.
- Ocultar en la app de Apple lo que solo aplica a Android (por ejemplo un botón
  «Salir» o textos que digan «Android»): el puente se publica como `AppAndroid`, y
  `window.AppApple.plataforma === 'apple'` permite distinguirlas.
- Publicar la sección `#escuadron-dui` de la política de privacidad en el sitio.
