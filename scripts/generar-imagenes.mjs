// node scripts/generar-imagenes.mjs — draws the store/social images that derive from
// the game's icon (public/aviones-icono.svg), with no dependencies and no smoothing:
//   public/aviones-maskable-512.png  the icon with the whole plane inside the maskable
//                                    safe zone (circle of radius 40 %), backdrop to full bleed
//   public/og-escuadron-dui.png      1200x630 card for WhatsApp, X, Facebook…
// Every pixel is a whole block (nearest neighbour), so the pixel art stays crisp.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pub = (f) => path.join(raiz, 'public', f);

// ---- minimal RGB canvas + PNG writer ----
function lienzo(w, h) {
  const px = new Uint8Array(w * h * 3);
  const rect = (x, y, rw, rh, hex) => {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(w, Math.round(x + rw)), y1 = Math.min(h, Math.round(y + rh));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const o = (j * w + i) * 3;
      px[o] = r; px[o + 1] = g; px[o + 2] = b;
    }
  };
  return { w, h, px, rect };
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function trozo(tipo, datos) {
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
  const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}
/** Writes the canvas as a PNG, each logical pixel blown up to `escala` real pixels. */
function guardar(archivo, c, escala = 1) {
  const W = c.w * escala, H = c.h * escala;
  const filas = Buffer.alloc(H * (W * 3 + 1));
  for (let y = 0; y < H; y++) {
    const fila = y * (W * 3 + 1);
    const sy = Math.floor(y / escala);
    for (let x = 0; x < W; x++) {
      const s = (sy * c.w + Math.floor(x / escala)) * 3;
      const d = fila + 1 + x * 3;
      filas[d] = c.px[s]; filas[d + 1] = c.px[s + 1]; filas[d + 2] = c.px[s + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  writeFileSync(archivo, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', ihdr), trozo('IDAT', deflateSync(filas, { level: 9 })), trozo('IEND', Buffer.alloc(0)),
  ]));
  console.log(`${path.relative(raiz, archivo)}  ${W}x${H}`);
}

// ---- the icon's rectangles, read from the SVG so both stay in sync ----
const svg = readFileSync(pub('aviones-icono.svg'), 'utf8');
const rects = [...svg.matchAll(/<rect\s+([^>]*?)\/>/g)].map((m) => {
  const a = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((k) => [k[1], k[2]]));
  return { x: +(a.x ?? 0), y: +(a.y ?? 0), w: +a.width, h: +a.height, fill: a.fill };
});
const FONDO = rects[0].fill;
/** Full-width horizontal bands (sky stripe, sunset, sea), in icon units. */
const bandas = rects.slice(1).filter((r) => r.w === 32);
/** Sun, stars, sea glints: backdrop details. They come before the plane in the file. */
const iPrimeroAvion = rects.findIndex((r) => r.fill === '#ffe48a');
const detalles = rects.slice(1, iPrimeroAvion).filter((r) => r.w !== 32);
const avion = rects.slice(iPrimeroAvion);

/** Draws the icon scene with `u` pixels per icon unit and the icon's origin at (ox, oy). */
function escena(c, u, ox, oy, { conDetalles = true } = {}) {
  c.rect(0, 0, c.w, c.h, FONDO);
  for (const b of bandas) c.rect(0, oy + b.y * u, c.w, b.y + b.h >= 32 ? c.h : b.h * u, b.fill);
  if (conDetalles) for (const r of detalles) c.rect(ox + r.x * u, oy + r.y * u, r.w * u, r.h * u, r.fill);
}
function dibujarAvion(c, u, ox, oy) {
  for (const r of avion) c.rect(ox + r.x * u, oy + r.y * u, r.w * u, r.h * u, r.fill);
}

// ---- maskable icon: 12 px per unit, plane centred (its box is x 1..30, y 9..20) ----
{
  const c = lienzo(512, 512);
  const u = 12, ox = 256 - 15.5 * u, oy = 256 - 14.5 * u;
  escena(c, u, ox, oy);
  // A few more stars and glints for the area the wider backdrop adds.
  for (const [x, y] of [[-4, 1], [-2, -4], [6, -3], [21, -5], [33, 0], [31, -4], [35, 9]]) c.rect(ox + x * u, oy + y * u, u, u, '#fff8e7');
  for (const [x, y, w] of [[-5, 29, 5], [28, 27, 6], [8, 32, 7], [30, 33, 5], [-3, 34, 6]]) c.rect(ox + x * u, oy + y * u, w * u, u, '#9ad8ff');
  dibujarAvion(c, u, ox, oy);
  guardar(pub('aviones-maskable-512.png'), c);
}

// ---- social card: 240x126 logical pixels, x5 ----
const LETRAS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};
function texto(c, s, x, y, e, color) {
  for (const ch of s) {
    const g = LETRAS[ch === 'Ó' ? 'O' : ch];
    g.forEach((fila, j) => [...fila].forEach((b, i) => b === '1' && c.rect(x + i * e, y + j * e, e, e, color)));
    if (ch === 'Ó') { c.rect(x + 3 * e, y - 3 * e, e, e, color); c.rect(x + 2 * e, y - 2 * e, e, e, color); }
    x += 6 * e;
  }
}
const ancho = (s, e) => s.length * 6 * e - e;
function titulo(c, s, y, e, color, sombra) {
  const x = Math.round((c.w - ancho(s, e)) / 2);
  texto(c, s, x + e, y + e, e, sombra);
  texto(c, s, x, y, e, color);
}
{
  const c = lienzo(240, 126);
  const u = 3, ox = 75, oy = 30;
  // Bands in card proportions (the icon's 16/6/4/6 split of the height).
  c.rect(0, 0, 240, 126, FONDO);
  c.rect(0, 66, 240, 22, '#5a3a8a');
  c.rect(0, 88, 240, 16, '#e8742a');
  c.rect(0, 104, 240, 22, '#2a3a78');
  for (const [x, y] of [[9, 8], [30, 40], [52, 22], [18, 58], [204, 9], [226, 34], [188, 52], [232, 60], [120, 48], [64, 52], [150, 6], [96, 4]]) c.rect(x, y, 2, 2, '#fff8e7');
  for (const [x, y, w] of [[12, 108, 22], [20, 120, 26], [196, 121, 28], [186, 109, 20]]) c.rect(x, y, w, 2, '#9ad8ff');
  // Sun on the horizon, behind the plane (same shape as the icon's).
  c.rect(141, 80, 15, 18, '#ffd84a');
  c.rect(138, 83, 21, 12, '#ffd84a');
  // Coloured ribbons trailing behind the plane, waving.
  const cintas = ['#ff9ad0', '#ffd84a', '#9ad8ff', '#a8f0b0'];
  for (let x = 0; x < 80; x += 2) {
    const onda = Math.round(2.4 * Math.sin(x / 6));
    cintas.forEach((col, k) => c.rect(x, 70 + k * 3 + onda - Math.round((80 - x) / 20) * (k - 1.5), 2, 3, col));
  }
  // An incoming missile with its sparkling trail.
  const chispas = ['#ffe48a', '#ff9a3c', '#ff9ad0', '#fff8e7', '#9ad8ff'];
  for (let k = 0; k < 13; k++) c.rect(206 + k * 3, 54 - k * 2 + (k % 2 ? 1 : -1), 2, 2, chispas[k % chispas.length]);
  c.rect(194, 55, 10, 4, '#fff8e7');
  c.rect(191, 56, 3, 2, '#d01a34');
  c.rect(202, 53, 3, 2, '#d01a34');
  c.rect(202, 59, 3, 2, '#d01a34');
  dibujarAvion(c, u, ox, oy);
  titulo(c, 'ESCUADRÓN DUI', 14, 2, '#ffd84a', '#1a1428');
  titulo(c, 'JUEGO DE AVIONES', 36, 1, '#fff8e7', '#1a1428');
  titulo(c, 'DANIELEDUARDO.CL', 112, 1, '#fff8e7', '#1a1428');
  guardar(pub('og-escuadron-dui.png'), c, 5);
}
