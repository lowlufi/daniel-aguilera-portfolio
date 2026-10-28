/*
 * Hojas de sprites compartidas (un atlas). En plena batalla se ponen miles de
 * sprites chicos por cuadro (humo de las estelas, bocanadas): desde un mismo
 * lienzo grande la GPU los dibuja de corrido; cada lienzo chico era una
 * textura aparte. Las mismas hojas son la textura del lote WebGL (lote.ts).
 */

export const HOJA = 1024;

/** Una hoja: su lienzo y una versión que sube con cada sprite nuevo (lote.ts la vuelve a subir a la GPU). */
export type Pagina = { c: HTMLCanvasElement; g: CanvasRenderingContext2D; v: number };
export const paginas: Pagina[] = [];

export type Hueco = { c: HTMLCanvasElement; g: CanvasRenderingContext2D; p: number; x: number; y: number; w: number; h: number };

let hojaX = 0, hojaY = 0, filaH = 0;

/** Un hueco de `w`×`h` en la hoja (por estantes, con 1 px de separación); una hoja nueva si no cabe. */
export function hueco(w: number, h = w): Hueco {
  let pag = paginas[paginas.length - 1];
  if (pag && hojaX + w > HOJA) {
    hojaX = 0;
    hojaY += filaH + 1;
    filaH = 0;
  }
  if (!pag || hojaY + h > HOJA) {
    const c = document.createElement('canvas');
    c.width = c.height = HOJA;
    pag = { c, g: c.getContext('2d')!, v: 0 };
    paginas.push(pag);
    // Un píxel blanco en la esquina: los puntos de color del lote WebGL lo tiñen.
    pag.g.fillStyle = '#ffffff';
    pag.g.fillRect(0, 0, 1, 1);
    hojaX = 2;
    hojaY = 0;
    filaH = 1;
  }
  pag.v++;
  const r = { c: pag.c, g: pag.g, p: paginas.length - 1, x: hojaX, y: hojaY, w, h };
  hojaX += w + 1;
  if (h > filaH) filaH = h;
  return r;
}

/** Dibuja el hueco con su esquina en (x, y). */
export function poner(g: CanvasRenderingContext2D, s: Hueco, x: number, y: number): void {
  g.drawImage(s.c, s.x, s.y, s.w, s.h, x, y, s.w, s.h);
}
