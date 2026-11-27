/*
 * Lote de sprites en WebGL. Las estelas de los misiles son ~2000 sprites
 * chicos por cuadro en plena batalla, y en Canvas 2D cada uno es una llamada
 * que el navegador procesa aparte (eran ~40 % del cuadro). Aquí se juntan
 * mientras se dibujan, la GPU los pinta todos de una pasada sobre un lienzo
 * transparente y ese lienzo se pone con un solo drawImage en el mismo lugar
 * del orden de dibujo. Poner capas translúcidas una por una o primero juntas
 * y después el resultado da los mismos píxeles, así que se ve igual.
 *
 * Sin WebGL (o si se pierde el contexto) `empezar` devuelve false y las
 * estelas se dibujan como antes, sprite por sprite.
 */
import { HOJA, paginas, type Hueco } from './atlas';

const MAX_Q = 6000;
/** Por vértice: x, y (px del lienzo), u, v, r, g, b, a (color premultiplicado). */
const FLOTANTES = 8;
const datos = new Float32Array(MAX_Q * 6 * FLOTANTES);
let nq = 0;
/** Tramos seguidos de una misma hoja: [hoja, primer quad] (un drawArrays por tramo). */
const tramoPag: number[] = [];
const tramoDesde: number[] = [];

let lienzo: HTMLCanvasElement | null = null;
let gl: WebGLRenderingContext | null = null;
let falla = false;
let uTam: WebGLUniformLocation | null = null;
let buf: WebGLBuffer | null = null;
const texturas: (WebGLTexture | null)[] = [];
const versiones: number[] = [];

/** Pruebas: dibujar sin el lote, como antes (para comparar píxel a píxel). */
let solo2D = false;
/**
 * Sprites drawn smaller than one canvas pixel per art pixel (the farthest zoom): sampled
 * with LINEAR instead of NEAREST, so shrinking averages the art pixels instead of
 * dropping every other one (which made sprites flicker and skies stripe).
 */
let suave = false, suaveHecho = false;
export function suavizar(v: boolean): void {
  suave = v;
}

export function forzar2D(v: boolean): void {
  solo2D = v;
}

let destino: CanvasRenderingContext2D | null = null;
/** The box the batch drew into (canvas px): only it is cleared and copied, not the whole screen. */
let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
let ta = 1, td = 1, te = 0, tf = 0, alfaBase = 1;
/** Sumando luz (`lighter`): la suma no depende del orden, así que juntarla da lo mismo. */
let aditivo = false;

function iniciar(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    lienzo = document.createElement('canvas');
    lienzo.width = lienzo.height = 1;
    gl = lienzo.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }) as WebGLRenderingContext | null;
  } catch {
    gl = null;
  }
  if (!gl) return false;
  lienzo.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    falla = true;
  });
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, 'attribute vec2 p;attribute vec2 t;attribute vec4 c;uniform vec2 tam;varying vec2 vt;varying vec4 vc;void main(){vt=t;vc=c;gl_Position=vec4(p.x/tam.x*2.0-1.0,1.0-p.y/tam.y*2.0,0.0,1.0);}');
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, 'precision mediump float;uniform sampler2D tex;varying vec2 vt;varying vec4 vc;void main(){gl_FragColor=texture2D(tex,vt)*vc;}');
  gl.compileShader(fs);
  const pr = gl.createProgram()!;
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  gl.bindAttribLocation(pr, 0, 'p');
  gl.bindAttribLocation(pr, 1, 't');
  gl.bindAttribLocation(pr, 2, 'c');
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    gl = null;
    return false;
  }
  gl.useProgram(pr);
  uTam = gl.getUniformLocation(pr, 'tam');
  gl.uniform1i(gl.getUniformLocation(pr, 'tex'), 0);
  buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, datos.byteLength, gl.DYNAMIC_DRAW);
  const paso = FLOTANTES * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, paso, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, paso, 8);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, paso, 16);
  gl.enable(gl.BLEND);
  // Premultiplicado, como el lienzo 2D: source-over.
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.clearColor(0, 0, 0, 0);
  return true;
}

/**
 * Empieza a juntar lo que se dibuja sobre `g` (con su transformación y su
 * alfa de ahora). false: no hay WebGL; se dibuja directo. `suma`: luces que
 * se suman (como `globalCompositeOperation = 'lighter'`).
 */
export function empezar(g: CanvasRenderingContext2D, suma = false): boolean {
  if (solo2D) return false;
  if (falla || (!gl && !iniciar())) {
    falla = true;
    return false;
  }
  const m = g.getTransform();
  ta = m.a;
  td = m.d;
  te = m.e;
  tf = m.f;
  alfaBase = g.globalAlpha;
  aditivo = suma;
  destino = g;
  nq = 0;
  tramoPag.length = tramoDesde.length = 0;
  bx0 = by0 = Infinity;
  bx1 = by1 = -Infinity;
  return true;
}

/** ¿Se está juntando? (estelas.ts pregunta antes de cada sprite). */
export function juntando(): boolean {
  return destino !== null;
}

function quad(p: number, x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, r: number, gg: number, b: number, a: number) {
  if (nq >= MAX_Q) {
    const g = destino!;
    pintar();
    nq = 0;
    tramoPag.length = tramoDesde.length = 0;
    bx0 = by0 = Infinity;
    bx1 = by1 = -Infinity;
    destino = g;
  }
  if (tramoPag.length === 0 || tramoPag[tramoPag.length - 1] !== p) {
    tramoPag.push(p);
    tramoDesde.push(nq);
  }
  const X0 = ta * x + te, Y0 = td * y + tf, X1 = ta * (x + w) + te, Y1 = td * (y + h) + tf;
  if (X0 < bx0) bx0 = X0;
  if (X1 > bx1) bx1 = X1;
  if (Y0 < by0) by0 = Y0;
  if (Y1 > by1) by1 = Y1;
  let o = nq * 6 * FLOTANTES;
  // Dos triángulos: (0,0) (1,0) (0,1) · (0,1) (1,0) (1,1)
  o = vertice(o, X0, Y0, u0, v0, r, gg, b, a);
  o = vertice(o, X1, Y0, u1, v0, r, gg, b, a);
  o = vertice(o, X0, Y1, u0, v1, r, gg, b, a);
  o = vertice(o, X0, Y1, u0, v1, r, gg, b, a);
  o = vertice(o, X1, Y0, u1, v0, r, gg, b, a);
  vertice(o, X1, Y1, u1, v1, r, gg, b, a);
  nq++;
}
function vertice(o: number, x: number, y: number, u: number, v: number, r: number, g: number, b: number, a: number) {
  const d = datos;
  d[o] = x;
  d[o + 1] = y;
  d[o + 2] = u;
  d[o + 3] = v;
  d[o + 4] = r;
  d[o + 5] = g;
  d[o + 6] = b;
  d[o + 7] = a;
  return o + FLOTANTES;
}

/** El sprite `s` con su esquina en (x, y), con alfa `alfa` (× el alfa del lienzo al empezar). */
export function sprite(s: Hueco, x: number, y: number, alfa: number): void {
  const a = alfa * alfaBase;
  if (a <= 0) return;
  quad(s.p, x, y, s.w, s.h, s.x / HOJA, s.y / HOJA, (s.x + s.w) / HOJA, (s.y + s.h) / HOJA, a, a, a, a);
}

const colores = new Map<string, [number, number, number]>();
let gColor: CanvasRenderingContext2D | null = null;
function rgb(c: string): [number, number, number] {
  let v = colores.get(c);
  if (!v) {
    if (/^#[0-9a-f]{6}$/i.test(c)) v = [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
    else {
      // Cualquier otro formato: el lienzo lo interpreta.
      gColor ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      gColor.clearRect(0, 0, 1, 1);
      gColor.fillStyle = c;
      gColor.fillRect(0, 0, 1, 1);
      const d = gColor.getImageData(0, 0, 1, 1).data;
      v = [d[0] / 255, d[1] / 255, d[2] / 255];
    }
    colores.set(c, v);
  }
  return v;
}

/** El sprite `s` estirado a `w`×`h` con su esquina en (x, y) (como drawImage con tamaño). */
export function spriteEsc(s: Hueco, x: number, y: number, w: number, h: number, alfa: number): void {
  const a = alfa * alfaBase;
  if (a <= 0) return;
  quad(s.p, x, y, w, h, s.x / HOJA, s.y / HOJA, (s.x + s.w) / HOJA, (s.y + s.h) / HOJA, a, a, a, a);
}

/** Un rectángulo lleno de color `color` (hex), como fillRect, con alfa `alfa`. */
export function rect(x: number, y: number, w: number, h: number, color: string, alfa: number): void {
  const a = alfa * alfaBase;
  if (a <= 0 || paginas.length === 0) return;
  const [r, g, b] = rgb(color);
  // El píxel blanco de la hoja en uso (así no se corta el tramo).
  const p = tramoPag.length ? tramoPag[tramoPag.length - 1] : 0;
  const u = 0.5 / HOJA;
  quad(p, x, y, w, h, u, u, u, u, r * a, g * a, b * a, a);
}

/** Pinta lo juntado y lo pone sobre el lienzo de `empezar`, en un solo drawImage. */
export function terminar(): void {
  if (!destino) return;
  pintar();
  destino = null;
}

function pintar() {
  const g = destino!;
  destino = null;
  if (nq === 0 || !gl || !lienzo || falla) return;
  const W = g.canvas.width, H = g.canvas.height;
  if (lienzo.width !== W || lienzo.height !== H) {
    lienzo.width = W;
    lienzo.height = H;
  }
  // Only the box that was drawn into: clearing and copying the whole screen
  // three times a frame cost more than the sprites themselves on a big canvas.
  const x0 = Math.max(0, Math.floor(bx0)), y0 = Math.max(0, Math.floor(by0));
  const x1 = Math.min(W, Math.ceil(bx1)), y1 = Math.min(H, Math.ceil(by1));
  if (x1 <= x0 || y1 <= y0) return;
  gl.viewport(0, 0, W, H);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(x0, H - y1, x1 - x0, y1 - y0);
  if (aditivo) gl.blendFunc(gl.ONE, gl.ONE);
  else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform2f(uTam, W, H);
  gl.clear(gl.COLOR_BUFFER_BIT);
  // Las hojas que cambiaron (sprites nuevos) se suben otra vez.
  for (let i = 0; i < paginas.length; i++) {
    if (versiones[i] === paginas[i].v && texturas[i]) continue;
    let t = texturas[i];
    if (!t) {
      t = texturas[i] = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, suave ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paginas[i].c);
    versiones[i] = paginas[i].v;
  }
  if (suave !== suaveHecho) {
    for (const t of texturas) {
      if (!t) continue;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, suave ? gl.LINEAR : gl.NEAREST);
    }
    suaveHecho = suave;
  }
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, datos.subarray(0, nq * 6 * FLOTANTES));
  for (let i = 0; i < tramoPag.length; i++) {
    const desde = tramoDesde[i], hasta = i + 1 < tramoDesde.length ? tramoDesde[i + 1] : nq;
    gl.bindTexture(gl.TEXTURE_2D, texturas[tramoPag[i]]);
    gl.drawArrays(gl.TRIANGLES, desde * 6, (hasta - desde) * 6);
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = aditivo ? 'lighter' : 'source-over';
  g.drawImage(lienzo, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  g.restore();
}
