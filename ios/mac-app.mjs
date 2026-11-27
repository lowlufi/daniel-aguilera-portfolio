// npm run mac:app — builds «Escuadrón Dui.app» for this Mac with the Command Line
// Tools only (no Xcode): compiles ios/Mac/main.swift together with the shared
// Swift files of the iOS app, bundles the web game, the icon, and signs it ad hoc.
// The result is in ios/build/ and, with --instalar, copied to ~/Applications.
// This build is for playing on a Mac; the App Store build is the Catalyst one
// (npm run ios:preparar + Xcode, see docs/tiendas/app-store.md).
//
//   --sin-web    reuse the current dist/ instead of running `vite build`
//   --tienda     store edition of the game (no +18 mode), like the App Store build
//   --instalar   also copy the app to ~/Applications
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ios = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.dirname(ios);
const dist = path.join(raiz, 'dist');
const args = process.argv.slice(2);
const sinWeb = args.includes('--sin-web');
const tienda = args.includes('--tienda');
const instalar = args.includes('--instalar');

const VERSION = '1.6.1';
const COMPILACION = '8';
const NOMBRE = 'Escuadrón Dui';
const app = path.join(ios, 'build', `${NOMBRE}.app`);
const contenido = path.join(app, 'Contents');
const recursos = path.join(contenido, 'Resources');

// Same exclusions as the Android and iOS apps: portfolio videos, hosting files, SEO, service worker.
const EXCLUIR = new Set([
  'videos', '_headers', '_redirects', '404.html', 'robots.txt', 'sitemap.xml',
  'og-image.png', 'og-image.svg', 'aviones-sw.js', 'escuadron-dui.apk',
]);

const correr = (cmd, a, opciones = {}) => execFileSync(cmd, a, { stdio: 'inherit', cwd: raiz, ...opciones });

if (!sinWeb) {
  const env = { ...process.env };
  if (tienda) env.VITE_TIENDA = '1';
  else delete env.VITE_TIENDA;
  correr('npx', ['vite', 'build'], { env });
}
if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('\nNo hay dist/index.html: corre sin --sin-web.\n');
  process.exit(1);
}

rmSync(app, { recursive: true, force: true });
mkdirSync(path.join(contenido, 'MacOS'), { recursive: true });
mkdirSync(path.join(recursos, 'www'), { recursive: true });

for (const nombre of readdirSync(dist)) {
  if (EXCLUIR.has(nombre)) continue;
  cpSync(path.join(dist, nombre), path.join(recursos, 'www', nombre), { recursive: true });
}

// Icon: the same PNGs as the iOS asset catalog, as an .icns.
const fuente = path.join(ios, 'EscuadronDui/Assets.xcassets/AppIcon.appiconset');
const iconset = path.join(ios, 'build', 'AppIcon.iconset');
rmSync(iconset, { recursive: true, force: true });
mkdirSync(iconset, { recursive: true });
const ICONOS = {
  'icon_16x16.png': 'mac-16.png', 'icon_16x16@2x.png': 'mac-32.png',
  'icon_32x32.png': 'mac-32.png', 'icon_32x32@2x.png': 'mac-64.png',
  'icon_128x128.png': 'mac-128.png', 'icon_128x128@2x.png': 'mac-256.png',
  'icon_256x256.png': 'mac-256.png', 'icon_256x256@2x.png': 'mac-512.png',
  'icon_512x512.png': 'mac-512.png', 'icon_512x512@2x.png': 'icono-1024.png',
};
for (const [destino, origen] of Object.entries(ICONOS)) cpSync(path.join(fuente, origen), path.join(iconset, destino));
correr('iconutil', ['-c', 'icns', iconset, '-o', path.join(recursos, 'AppIcon.icns')]);
rmSync(iconset, { recursive: true, force: true });

writeFileSync(path.join(contenido, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>${NOMBRE}</string>
  <key>CFBundleDisplayName</key><string>${NOMBRE}</string>
  <key>CFBundleIdentifier</key><string>cl.danieleduardo.escuadrondui.mac</string>
  <key>CFBundleExecutable</key><string>EscuadronDui</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${COMPILACION}</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleDevelopmentRegion</key><string>es</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.arcade-games</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>© Daniel Aguilera</string>
</dict>
</plist>
`);

const fuentes = ['Origen', 'Recursos', 'ServidorRecursos', 'Puente', 'Respaldo'].map((n) => path.join(ios, 'EscuadronDui', `${n}.swift`));
correr('swiftc', [
  '-O', '-swift-version', '5', '-target', `${process.arch === 'arm64' ? 'arm64' : 'x86_64'}-apple-macos13.0`,
  '-framework', 'AppKit', '-framework', 'WebKit',
  path.join(ios, 'Mac', 'main.swift'), ...fuentes,
  '-o', path.join(contenido, 'MacOS', 'EscuadronDui'),
]);

// Ad hoc signature: enough to run on this Mac (Apple Silicon refuses unsigned code).
correr('codesign', ['--force', '--deep', '--sign', '-', app]);

console.log(`\nApp lista: ${app} (edición ${tienda ? 'de tienda' : 'completa'})`);
if (instalar) {
  const destino = path.join(homedir(), 'Applications', `${NOMBRE}.app`);
  mkdirSync(path.dirname(destino), { recursive: true });
  rmSync(destino, { recursive: true, force: true });
  cpSync(app, destino, { recursive: true, verbatimSymlinks: true });
  console.log(`Instalada en ${destino}`);
}
if (tienda) console.log('Ojo: dist/ quedó en edición de tienda. Corre `npm run build` antes de publicar la web.');
