# Escuadrón Dui en Google Play

Guía de publicación de la app Android (`android/`, paquete `cl.danieleduardo.escuadrondui`).
Todo lo que aparece aquí como «verificar en dispositivo» o «pendiente» todavía no se ha
probado: el proyecto se preparó sin compilar ni instalar.

## 1. Las dos ediciones

| | APK de descarga directa | Bundle de Google Play |
|---|---|---|
| Comando | `npm run android:apk` | `npm run android:aab -- --version-code=5 --version-name=1.4` |
| Tarea Gradle | `assembleRelease` | `bundleRelease` |
| Archivo | `android/app/build/outputs/apk/release/app-release.apk` | `android/app/build/outputs/bundle/release/app-release.aab` |
| Web empaquetada | edición completa | edición de tienda (`VITE_TIENDA=1`) |
| Modo GORE +18 | disponible | **no existe en el binario** |
| versionCode | el de `app/build.gradle.kts` o `--version-code` | obligatorio en cada subida |

- El script revisa primero que exista el archivo de firma
  (`ESCUADRON_KEYSTORE_PROPERTIES` o `~/.android/escuadron-dui-keystore.properties`) y
  se detiene si falta. Gradle también falla con un mensaje claro si se pide una tarea
  de release sin firma.
- `--aab` siempre recompila la web y no admite `--sin-web`, para que nunca se empaquete
  por error la edición con +18.
- Después de un `android:aab`, la carpeta `dist/` queda en edición de tienda. Hay que
  correr `npm run build` otra vez antes de publicar el sitio.
- **Dependencia con el código del juego:** el bundle solo queda sin +18 cuando el juego
  lea `import.meta.env.VITE_TIENDA` (constante `GORE_DISPONIBLE`, hallazgo 10 de la
  auditoría). Antes de subir a Play hay que abrir la app de tienda y comprobar que el
  interruptor GORE y el aviso +18 no aparecen en Ajustes ni en el menú de pausa.

## 2. Decisiones del autor antes de subir

1. **Firma (Play App Signing).** Al crear la app, Play Console pregunta qué clave
   firmará lo que reciben los usuarios.
   - *Usar la clave actual* (subir el keystore con la herramienta PEPK que entrega la
     consola): quien instaló el APK de la web puede actualizar a la versión de Play sin
     perder su partida.
   - *Dejar que Google genere una clave nueva* (opción por defecto): el APK de la web y
     la versión de Play quedan con firmas distintas; para pasar de uno a otra hay que
     desinstalar, y se pierde el guardado local. El keystore actual queda solo como
     clave de subida.
2. **Clasificación.** Esta guía asume la edición de tienda sin gore. Si se prefiere
   publicar con el modo +18, hay que responder el cuestionario con violencia gráfica y
   sangre, y la app queda en 18+ en casi todos los países.
3. **Personas reales.** Antes de publicar: permiso escrito de Naxo y Ñelo para usar su
   apodo y caricatura, y decidir qué hacer con «Vecina Margarita» si corresponde a una
   persona real (hallazgo 14). La ficha de abajo no nombra a ninguno de los dos pilotos.
4. **Política de privacidad.** La URL que pide Play es
   `https://danieleduardo.cl/privacidad#escuadron-dui`. Esa sección todavía hay que
   escribirla en el sitio (hallazgo 11) y debe estar publicada antes de enviar la ficha.
5. **Cuenta nueva de desarrollador personal.** Las cuentas personales creadas desde
   noviembre de 2023 deben hacer una prueba cerrada con al menos 12 testers durante
   14 días seguidos antes de poder pedir acceso a producción. Conviene confirmar el
   requisito vigente en Play Console al crear la app.

## 3. Ficha de la tienda (español de Chile, es-419 o es-ES como idioma principal)

**Nombre de la app** (máx. 30)

```
Escuadrón Dui
```

**Descripción breve** (máx. 80)

```
Aviones pixel art contra ratones: oleadas, misiles de colores y una jefa brava.
```

**Descripción completa** (máx. 4000)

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

PENSADO PARA EL TELÉFONO
• Funciona sin conexión: todo el juego viene dentro de la app.
• Sin publicidad, sin compras y sin cuentas.
• No recopila datos: tu progreso se guarda solo en tu teléfono.
• Controles táctiles a elección: pantalla dividida, joystick, tocar hacia dónde volar o inclinar el teléfono.
• Aprovecha pantallas de 90 y 120 Hz cuando el teléfono lo permite.

Escuadrón Dui es una obra de ficción y humor; los personajes son caricaturas. Los nombres de aeronaves y armamento se usan solo como referencia histórica y descriptiva: no hay afiliación, patrocinio ni respaldo de fabricantes ni fuerzas armadas.

Hecho en San Antonio, Chile, por Daniel Aguilera Campusano.
```

Antes de pegarla, revisar que cada línea siga siendo cierta en la versión que se sube
(pilotos, tipos de control, jefes). El juego todavía no lee mandos: no ofrecer
mando en la ficha hasta que exista ese soporte. Reglas para cualquier cambio:

- No usar designaciones ni marcas reales de aviones o armas en título, descripciones
  ni capturas (hallazgo 15); solo los apodos propios del juego.
- No escribir «el mejor», «n.º 1», «gratis» ni nombres de otros juegos: Play lo rechaza
  como metadatos engañosos.
- No prometer 120 fps fijos: depende del teléfono.

**Otros campos**

| Campo | Valor |
|---|---|
| Tipo | Juego |
| Categoría | Arcade (alternativa: Acción) |
| Etiquetas | Arcade, Disparos, Pixelado, Un jugador, Sin conexión |
| Correo de contacto | el del desarrollador (queda público) |
| Sitio web | `https://danieleduardo.cl/` |
| Política de privacidad | `https://danieleduardo.cl/privacidad#escuadron-dui` |
| Precio | Gratis |
| Anuncios | No contiene anuncios |
| Compras en la app | No |

## 4. Clasificación de contenido (cuestionario IARC)

Se responde por el contenido máximo al que se puede llegar dentro del binario, no por
el modo por defecto. Por eso el bundle de Play se compila sin el modo GORE +18: con él
dentro (sangre, desmembramiento, gritos), la app completa sería 18+ aunque venga
apagado, y declararlo de menos es causa de suspensión.

Respuestas para la **edición de tienda**:

| Pregunta | Respuesta |
|---|---|
| Categoría | Juego |
| Violencia | Sí: violencia de caricatura o fantasía contra personajes no humanos (ratones) y vehículos; explosiones. No realista. |
| Sangre o vísceras | No (comprobar en la app de tienda que no queda ningún efecto de sangre) |
| Miedo u horror | No |
| Sexualidad o desnudez | No |
| Lenguaje | Humor y garabatos suaves, censurados con símbolos. Marcar lenguaje soez leve si el cuestionario lo pregunta. |
| Drogas, alcohol o tabaco | No (revisar diálogos y cinemáticas antes de contestar) |
| Apuestas, reales o simuladas | No |
| Interacción entre usuarios, chat o contenido compartido | No |
| Comparte la ubicación | No |
| Compras digitales | No |
| Navegación web sin restricción | No (los enlaces externos se abren en el navegador del teléfono) |

El resultado lo calcula el sistema; lo esperable es una clasificación para mayores de
7 a 10 años según el país (PEGI 7, ESRB E10+ o similar). Si sale más alta, revisar las
respuestas en vez de forzarlas.

**Público objetivo:** marcar 13 años o más (13-15, 16-17 y 18+). No marcar menores de
13 ni inscribir la app en «Diseñado para familias»: el juego no está dirigido a niños
y esa política agrega exigencias (y restringe el futuro inicio de sesión).
En «¿Podría atraer a menores sin querer?» contestar que sí, porque es pixel art con
animales; Play muestra entonces la etiqueta «No diseñada para niños».

## 5. Seguridad de los datos

Válido solo mientras la app siga sin permiso de red (el manifiesto no declara
`INTERNET`; el único permiso es `VIBRATE`).

| Pregunta | Respuesta |
|---|---|
| ¿La app recopila o comparte datos de usuario de los tipos exigidos? | No |
| ¿Los datos se cifran en tránsito? | No aplica: no se transmite nada |
| ¿Se puede pedir la eliminación de datos? | No aplica: no hay cuentas; el progreso se borra desinstalando o con «Borrar datos» en los ajustes de Android |
| ID de publicidad | La app no lo usa (declarar «No») |

Notas:

- El progreso, los ajustes y las preferencias viven solo en el almacenamiento del
  WebView dentro del teléfono. Eso no cuenta como recopilación, porque no sale del
  dispositivo.
- `android:allowBackup="true"` deja que la copia de seguridad de Android del propio
  usuario incluya esos datos. Es un servicio del sistema, no una recopilación del
  desarrollador, pero conviene decirlo en la política de privacidad.
- El botón que lleva a danieleduardo.cl abre el navegador; lo que pase ahí lo cubre la
  política del sitio.
- **Rehacer esta declaración** el día que se agregue inicio de sesión con Google,
  personajes sincronizados, analítica o el permiso `INTERNET`. Ese día también habrá
  que ofrecer eliminación de cuenta dentro de la app y en una página web.

## 6. Material gráfico

| Recurso | Requisito | Estado |
|---|---|---|
| Ícono de la ficha | 512 × 512 px, PNG de 32 bits, máx. 1 MB, sin esquinas redondeadas (Play las aplica) | `public/aviones-512.png` sirve; revisar que pese menos de 1 MB |
| Gráfico de funciones | 1024 × 500 px, JPG o PNG de 24 bits sin transparencia | **falta**; componerlo con el logo y el avión de la Dui, escalado por vecino más cercano |
| Capturas de teléfono | de 2 a 8; horizontales 16:9; lado corto de 1080 px o más (1920 × 1080 recomendado) | **faltan** |
| Capturas de tablet de 7" | hasta 8, horizontales 16:9 | recomendadas |
| Capturas de tablet de 10" | hasta 8, horizontales 16:9, 1080 px o más de lado corto | recomendadas |
| Capturas de Chromebook | de 4 a 8, horizontales | opcional |
| Video promocional | enlace de YouTube, público o no listado, sin anuncios | opcional |

Para que Play pueda destacar el juego conviene subir al menos tres capturas
horizontales 16:9 de 1920 × 1080.

Capturas sugeridas, en este orden:

1. Combate en pleno vuelo con varios misiles y sus estelas de colores en pantalla.
2. Un jefe gigante (el portaaviones) ocupando el fondo.
3. El enemigo fijado en la mira, justo antes de disparar.
4. Selección de piloto.
5. Hangar, en una vista donde **no** se lean nombres reales de aviones ni armas.
6. Tarjeta entre oleadas con los refuerzos.
7. Una escena de noche o de atardecer, para mostrar la variedad del cielo.
8. Una cinemática de la historia.

Reglas: capturas reales del juego, sin marcos de teléfono con marcas, sin texto
que prometa cosas que no están, sin el modo +18 y sin nombres comerciales de
aeronaves. Tomarlas desde la app de tienda (por ejemplo con
`adb exec-out screencap -p > captura.png`) para que no aparezca nada que el bundle
no trae.

El ícono del lanzador ya es adaptativo: `mipmap-anydpi-v26/ic_launcher.xml` usa la
capa `drawable-nodpi/ic_launcher_adaptive.png`, que se regenera con
`node android/icono-adaptativo.mjs` a partir de `aviones_icono.png`. No tiene capa
monocroma, así que no cambia con los «íconos temáticos» de Android 13; hacerla
requiere dibujar una silueta del avión a un color.

## 7. Pasos en Play Console

1. **Cuenta.** Entrar a `https://play.google.com/console`, pagar la inscripción única
   y completar la verificación de identidad. Una cuenta personal muestra el nombre
   legal y el país del desarrollador en la ficha.
2. **Crear app.** *Crear app* → nombre «Escuadrón Dui», idioma predeterminado español,
   tipo *Juego*, *Gratis*; aceptar las declaraciones.
3. **Configurar la app** (panel → *Configura tu app*):
   - *Política de privacidad*: la URL de la sección 3.
   - *Acceso a la app*: «Todas las funciones están disponibles sin acceso especial».
   - *Anuncios*: no contiene.
   - *Clasificación de contenido*: cuestionario de la sección 4.
   - *Público objetivo y contenido*: sección 4.
   - *Seguridad de los datos*: sección 5.
   - *ID de publicidad*: no.
   - *Apps gubernamentales*, *funciones financieras*, *salud* y *noticias*: no.
4. **Ficha de Play Store principal** (*Presencia en Google Play Store*): textos de la
   sección 3, categoría, datos de contacto y material de la sección 6.
5. **Generar el bundle** en el computador:
   `npm run android:aab -- --version-code=5 --version-name=1.4`
   (usar siempre un `--version-code` mayor que el último subido; el 4 ya se usó en el
   APK de la web).
6. **Prueba interna.** *Pruebas → Prueba interna → Crear versión*. En la primera
   subida la consola pide configurar **Play App Signing**: elegir según la decisión 1
   de la sección 2. Subir `app-release.aab`, escribir las notas de la versión y
   agregar el correo propio como tester. Instalar desde el enlace de prueba.
7. **Revisar en el teléfono** la lista de la sección 8.
8. **Prueba cerrada.** Si la cuenta lo exige (sección 2, punto 5): crear la pista
   cerrada, sumar al menos 12 testers que acepten la invitación y mantenerla 14 días.
   Después, *Panel → Solicitar acceso a producción*.
9. **Producción.** *Producción → Países o regiones* (Chile como mínimo) → *Crear
   versión* → promover el bundle probado → *Enviar a revisión*. La primera revisión
   puede tardar varios días.
10. **Después de publicar.** Revisar *Android vitals* (ANR, cierres, cuadros lentos) y
    el informe previo al lanzamiento, que prueba el bundle en teléfonos reales.

**Notas de la versión** (máx. 500, primera publicación)

```
Primera versión en Google Play: el juego completo sin conexión, con controles táctiles y soporte para pantallas de alta tasa de refresco.
```

## 8. Lista de verificación en dispositivo

Nada de esto se ha probado todavía en un teléfono.

- [ ] La app abre en horizontal, a pantalla completa, y las barras del sistema vuelven
      a ocultarse solas después de deslizar.
- [ ] No aparecen el interruptor GORE ni el aviso +18 (edición de tienda).
- [ ] En un teléfono de 90 o 120 Hz el juego corre sobre 60 fps. La Activity pide el
      modo más rápido de la pantalla (`preferredDisplayModeId` y
      `preferredRefreshRate`, y en Android 15+ `requestedFrameRate` alto sobre el
      WebView). Probar con «Mostrar frecuencia de actualización» en las opciones de
      desarrollador y con el ahorro de batería apagado.
- [ ] Si un teléfono con Android 15 o superior deja la app en 60 Hz, revisar la «tasa de
      cuadros por defecto para juegos» del fabricante: se aplica a las apps declaradas
      como juego (`android:appCategory="game"`).
- [ ] La vibración funciona (permiso `VIBRATE`) y respeta la preferencia del juego.
- [ ] En un teléfono con cámara perforada, el HUD no queda debajo del recorte. Si
      `env(safe-area-inset-*)` da 0 en ese WebView, agregar el respaldo descrito en el
      hallazgo 8 (no se hizo a ciegas).
- [ ] El botón atrás pausa el juego y un segundo toque sale.
- [ ] El enlace de privacidad y el botón al sitio abren el navegador.
- [ ] Al volver de segundo plano, el juego sigue en pausa y el audio vuelve al reanudar.
- [ ] El ícono se ve bien en lanzadores con máscara redonda y cuadrada.
- [ ] Tablet y plegable: el juego sigue en horizontal y no se corta.
- [ ] Teclado y mouse responden (Chromebook o teclado Bluetooth).

## 9. Qué cambió en `android/` para esta preparación

- `build-apk.mjs`: modo `--aab`, `--version-code`, `--version-name`, comprobación de la
  firma al inicio y edición de tienda (`VITE_TIENDA=1`) solo para el bundle.
- `app/build.gradle.kts`: versionCode y versionName por variable de entorno, error
  claro si falta la firma en una tarea de release, bundle sin división por idioma ni
  densidad.
- `AndroidManifest.xml`: permiso `VIBRATE`; pantalla táctil marcada como no obligatoria
  para que Play no oculte el juego en Chromebooks (se juega con teclado y mouse).
- `MainActivity.kt`: pide el modo de mayor tasa de refresco, puente
  `AppAndroid.vibrar(ms)`, `AppAndroid.vibrarPatron("40,60,40")` y
  `AppAndroid.tasaPantalla()`, y conserva el `#ancla` al abrir enlaces del sitio.
- Ícono adaptativo a sangre (`ic_launcher_adaptive.png`, `icono-adaptativo.mjs`).

Pendiente del lado del juego (`src/vuelo/`, otro equipo): leer `VITE_TIENDA`, usar
`appAndroid.vibrar` y ampliar el tipo `PuenteAndroid`, enlazar la política de
privacidad desde Ajustes y Créditos.
