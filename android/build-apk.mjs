// npm run android:apk — builds the web game, bundles it into the Android app's
// assets and produces the signed release APK (the direct download on the site).
// npm run android:aab — same, but the store edition as a signed Android App Bundle
// for Google Play.
//
//   --aab                          Google Play build: `bundleRelease`, store edition
//                                  of the web game (VITE_TIENDA=1, no +18 gore mode)
//                                  and a mandatory version code
//   --version-code=N               versionCode (or ESCUADRON_VERSION_CODE); Play needs
//                                  a higher one on every upload
//   --version-name=X.Y             versionName (or ESCUADRON_VERSION_NAME)
//   --sin-web                      skip `vite build` and reuse the current dist/
//                                  (APK only: the bundle always rebuilds the web)
//   ESCUADRON_KEYSTORE_PROPERTIES  signing properties (default ~/.android/escuadron-dui-keystore.properties)
//   JAVA_HOME / ANDROID_HOME       default to the Homebrew JDK 21 and Android command-line tools
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const android = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.dirname(android);
const dist = path.join(raiz, 'dist');
const www = path.join(android, 'app/src/main/assets/www');

// Not needed by the game: portfolio videos, hosting config, SEO files, and the
// service worker (the app already has every file offline).
const EXCLUIR = new Set([
  'videos', '_headers', '_redirects', '404.html', 'robots.txt', 'sitemap.xml',
  'og-image.png', 'og-image.svg', 'aviones-sw.js',
]);

const args = process.argv.slice(2);
const opcion = (nombre) => args.find((a) => a.startsWith(`--${nombre}=`))?.slice(nombre.length + 3);
const aab = args.includes('--aab');
const sinWeb = args.includes('--sin-web');

const env = { ...process.env };
env.JAVA_HOME ??= '/opt/homebrew/opt/openjdk@21';
env.ANDROID_HOME ??= env.ANDROID_SDK_ROOT ?? '/opt/homebrew/share/android-commandlinetools';
if (opcion('version-code')) env.ESCUADRON_VERSION_CODE = opcion('version-code');
if (opcion('version-name')) env.ESCUADRON_VERSION_NAME = opcion('version-name');

const fallar = (msg) => {
  console.error(`\n${msg}\n`);
  process.exit(1);
};

// Checked before the slow part. Only that the file exists: it is never read here.
const firma = env.ESCUADRON_KEYSTORE_PROPERTIES ?? path.join(homedir(), '.android/escuadron-dui-keystore.properties');
if (!existsSync(firma)) {
  fallar(`Falta el archivo de firma: ${firma}\nIndica otra ruta con ESCUADRON_KEYSTORE_PROPERTIES.`);
}

if (env.ESCUADRON_VERSION_CODE && !/^[1-9]\d{0,8}$/.test(env.ESCUADRON_VERSION_CODE)) {
  fallar('El versionCode debe ser un entero positivo (--version-code=5).');
}

if (aab) {
  // The store edition and the download edition are different web builds, so the
  // bundle never reuses a dist/ of unknown origin.
  if (sinWeb) fallar('--aab no admite --sin-web: el bundle de Play siempre recompila la web en edición de tienda.');
  if (!env.ESCUADRON_VERSION_CODE) {
    fallar(
      'Google Play rechaza un versionCode repetido: indica uno mayor que el último subido.\n' +
        'Ejemplo: npm run android:aab -- --version-code=5 --version-name=1.4',
    );
  }
  // Read by the game as import.meta.env.VITE_TIENDA: the +18 gore mode stays out.
  env.VITE_TIENDA = '1';
} else {
  // A stray variable must not turn the site's APK into the store edition.
  delete env.VITE_TIENDA;
}

const correr = (cmd, a, cwd) => execFileSync(cmd, a, { cwd, env, stdio: 'inherit' });

if (!sinWeb) correr('npx', ['vite', 'build'], raiz);
if (!existsSync(path.join(dist, 'index.html'))) throw new Error('dist/index.html no existe: falta el build web');

rmSync(www, { recursive: true, force: true });
cpSync(dist, www, {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(dist, src);
    return !rel || !EXCLUIR.has(rel.split(path.sep)[0]);
  },
});

const salida = path.join(
  android,
  aab ? 'app/build/outputs/bundle/release/app-release.aab' : 'app/build/outputs/apk/release/app-release.apk',
);
// A leftover from an earlier run must not pass for this build's result.
rmSync(salida, { force: true });

correr(path.join(android, 'gradlew'), ['--no-daemon', aab ? 'bundleRelease' : 'assembleRelease'], android);

if (!existsSync(salida)) throw new Error(`No se generó ${path.basename(salida)} (revisa la salida de Gradle)`);
const mb = (statSync(salida).size / 1024 / 1024).toFixed(2);
const version = env.ESCUADRON_VERSION_CODE
  ? `versionCode ${env.ESCUADRON_VERSION_CODE}${env.ESCUADRON_VERSION_NAME ? `, versionName ${env.ESCUADRON_VERSION_NAME}` : ''}`
  : 'versionCode por defecto de app/build.gradle.kts';
console.log(`\n${aab ? 'AAB (Google Play, edición de tienda)' : 'APK (descarga directa)'}: ${salida} (${mb} MB) — ${version}`);
if (aab) {
  // dist/ and assets/www now hold the store edition; the site must not be deployed from it.
  console.log('Ojo: dist/ quedó en edición de tienda (sin modo +18). Vuelve a correr `npm run build` antes de publicar la web.');
}
