// node android/icono-adaptativo.mjs — rebuilds the adaptive launcher icon layer
// from the square game icon (drawable-nodpi/aviones_icono.png).
//
// An adaptive icon is a 108dp canvas of which the launcher shows a 72dp window cut
// to its own shape (circle, squircle…). The square art is kept at its 72dp size in
// the middle and its border pixels are repeated outwards, so the sky and the sea
// reach the edge of the canvas whatever the mask is. No resampling: every source
// pixel is copied as-is, so the pixel art stays exact.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const res = path.join(path.dirname(fileURLToPath(import.meta.url)), 'app/src/main/res/drawable-nodpi');
const origen = path.join(res, 'aviones_icono.png');
const destino = path.join(res, 'ic_launcher_adaptive.png');

const FIRMA = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function leerPng(buf) {
  if (!buf.subarray(0, 8).equals(FIRMA)) throw new Error('no es un PNG');
  let ancho = 0, alto = 0;
  const idat = [];
  for (let p = 8; p < buf.length;) {
    const largo = buf.readUInt32BE(p);
    const tipo = buf.toString('latin1', p + 4, p + 8);
    const datos = buf.subarray(p + 8, p + 8 + largo);
    if (tipo === 'IHDR') {
      ancho = datos.readUInt32BE(0);
      alto = datos.readUInt32BE(4);
      if (datos[8] !== 8 || datos[9] !== 6 || datos[12] !== 0) throw new Error('se espera PNG RGBA de 8 bits sin entrelazado');
    } else if (tipo === 'IDAT') idat.push(datos);
    p += 12 + largo;
  }
  const crudo = inflateSync(Buffer.concat(idat));
  const fila = ancho * 4;
  const px = Buffer.alloc(fila * alto);
  for (let y = 0; y < alto; y++) {
    const filtro = crudo[y * (fila + 1)];
    for (let i = 0; i < fila; i++) {
      const x = crudo[y * (fila + 1) + 1 + i];
      const a = i >= 4 ? px[y * fila + i - 4] : 0;
      const b = y > 0 ? px[(y - 1) * fila + i] : 0;
      const c = i >= 4 && y > 0 ? px[(y - 1) * fila + i - 4] : 0;
      let v = x;
      if (filtro === 1) v = x + a;
      else if (filtro === 2) v = x + b;
      else if (filtro === 3) v = x + ((a + b) >> 1);
      else if (filtro === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      px[y * fila + i] = v & 255;
    }
  }
  return { ancho, alto, px };
}

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function trozo(tipo, datos) {
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
  const out = Buffer.alloc(cuerpo.length + 8);
  out.writeUInt32BE(datos.length, 0);
  cuerpo.copy(out, 4);
  out.writeUInt32BE(crc(cuerpo), cuerpo.length + 4);
  return out;
}
function escribirPng({ ancho, alto, px }) {
  const fila = ancho * 4;
  const crudo = Buffer.alloc((fila + 1) * alto);
  for (let y = 0; y < alto; y++) px.copy(crudo, y * (fila + 1) + 1, y * fila, (y + 1) * fila);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([FIRMA, trozo('IHDR', ihdr), trozo('IDAT', deflateSync(crudo, { level: 9 })), trozo('IEND', Buffer.alloc(0))]);
}

const src = leerPng(readFileSync(origen));
if (src.ancho !== src.alto) throw new Error('el ícono debe ser cuadrado');
// 72dp of art inside a 108dp canvas: the canvas is 1.5× the art.
const lado = src.ancho * 1.5;
const margen = (lado - src.ancho) / 2;
const px = Buffer.alloc(lado * lado * 4);
const limitar = (v) => Math.min(src.ancho - 1, Math.max(0, v));
for (let y = 0; y < lado; y++) {
  for (let x = 0; x < lado; x++) {
    const s = (limitar(y - margen) * src.ancho + limitar(x - margen)) * 4;
    src.px.copy(px, (y * lado + x) * 4, s, s + 4);
    px[(y * lado + x) * 4 + 3] = 255;
  }
}
writeFileSync(destino, escribirPng({ ancho: lado, alto: lado, px }));
console.log(`${destino} (${lado}×${lado})`);
