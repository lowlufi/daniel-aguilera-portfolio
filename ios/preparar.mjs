// npm run ios:preparar — builds the web game in its store edition, copies it into the
// app's resources (ios/EscuadronDui/www) and generates the Xcode project with XcodeGen.
// Compiling and uploading happen in Xcode afterwards: see docs/tiendas/app-store.md.
//
//   --sin-web        skip `vite build` and reuse the current dist/ (only when that
//                    dist/ is already a store-edition build)
//   --sin-xcodegen   only copy the game; don't regenerate EscuadronDui.xcodeproj
//   --con-gore       development only: bundle the full edition, with the +18 mode.
//                    Never upload such a build: the App Store age rating in the guide
//                    assumes the store edition.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ios = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.dirname(ios);
const dist = path.join(raiz, 'dist');
const www = path.join(ios, 'EscuadronDui/www');

// Not needed by the game: portfolio videos, hosting config, SEO files, and the
// service worker (the app already has every file offline). Same list as the Android app.
const EXCLUIR = new Set([
  'videos', '_headers', '_redirects', '404.html', 'robots.txt', 'sitemap.xml',
  'og-image.png', 'og-image.svg', 'aviones-sw.js',
]);

const args = process.argv.slice(2);
const sinWeb = args.includes('--sin-web');
const sinXcodegen = args.includes('--sin-xcodegen');
const conGore = args.includes('--con-gore');

const fallar = (msg) => {
  console.error(`\n${msg}\n`);
  process.exit(1);
};

const env = { ...process.env };
// Read by the game as import.meta.env.VITE_TIENDA: the +18 gore mode stays out of
// the binary sent to the App Store.
if (conGore) delete env.VITE_TIENDA;
else env.VITE_TIENDA = '1';

if (sinWeb && !conGore) {
  console.warn('Ojo: --sin-web reutiliza dist/ tal como está. Úsalo solo si ese dist/ se compiló en edición de tienda.');
}

const correr = (cmd, a, cwd) => execFileSync(cmd, a, { cwd, env, stdio: 'inherit' });

if (!sinWeb) correr('npx', ['vite', 'build'], raiz);
if (!existsSync(path.join(dist, 'index.html'))) fallar('dist/index.html no existe: falta el build web.');

rmSync(www, { recursive: true, force: true });
cpSync(dist, www, {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(dist, src);
    return !rel || !EXCLUIR.has(rel.split(path.sep)[0]);
  },
});
// Which edition is inside, for whoever opens the folder later. Not read by the app.
writeFileSync(path.join(www, 'EDICION.txt'), `${conGore ? 'completa (con modo +18): NO subir a la tienda' : 'tienda (sin modo +18)'}\n`);

const pesar = (dir) =>
  readdirSync(dir, { withFileTypes: true }).reduce((total, e) => {
    const f = path.join(dir, e.name);
    return total + (e.isDirectory() ? pesar(f) : statSync(f).size);
  }, 0);
console.log(`\nJuego copiado a ${www} (${(pesar(www) / 1024 / 1024).toFixed(2)} MB), edición ${conGore ? 'completa' : 'de tienda'}.`);

if (!sinXcodegen) {
  const tiene = spawnSync('xcodegen', ['--version'], { stdio: 'ignore' });
  if (tiene.error || tiene.status !== 0) {
    console.log('XcodeGen no está instalado: `brew install xcodegen` y luego `cd ios && xcodegen generate`.');
  } else {
    correr('xcodegen', ['generate', '--spec', path.join(ios, 'project.yml'), '--project', ios], ios);
    console.log(`Proyecto generado: ${path.join(ios, 'EscuadronDui.xcodeproj')}`);
  }
}

if (!conGore && !sinWeb) {
  // dist/ now holds the store edition; the site must not be deployed from it.
  console.log('Ojo: dist/ quedó en edición de tienda (sin modo +18). Vuelve a correr `npm run build` antes de publicar la web.');
}
if (conGore) console.log('Edición completa empaquetada: solo para pruebas locales, no la subas a App Store Connect.');
