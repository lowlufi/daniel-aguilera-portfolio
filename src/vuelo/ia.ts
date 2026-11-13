import { ARRASTRE_BOMBA, GRAVEDAD, explosion, ENERGIA } from './fisica-armas';
import { hyp } from './vec';

/*
 * The mice's brains for the ground vehicles. Pure functions over a snapshot of
 * the world (`Vista`) that motor.ts builds once per frame and passes to every
 * vehicle. Each vehicle keeps a small `memoria` object (the engine stores it
 * next to the car) for states that last over several frames: "dodging until
 * t", "alerted at t", "scattering until t".
 *
 * Units as in fisica-tipos.ts: px, s, y is ALTITUDE (up). Vehicles drive to
 * the LEFT (negative velocity) towards the pantry.
 *
 * Difficulty grows smoothly with the wave: `nivelIA(ola)` goes 0 → ~1 and
 * tunes reaction time, how many mice dodge at all, how far apart they keep,
 * how hard they sprint, firing range and salvo rate. The engine can sharpen
 * it a little against a player who has grown strong (`Vista.agudeza`) and
 * sets the convoy's pace (`Vista.ritmo`), so every prediction in here (bomb
 * dodging, gaps, scattering) works with the speed the vehicles really drive at.
 *
 * What the mice do together: salvos from both sides of the plane with mixed
 * weapons (crossfire), the herd opening up around where a bomb will land, and
 * the anti-aircraft vehicles (SAM, tank, frigate) standing guard over the
 * convoy: when the plane works it over near them they react faster, reach
 * further and reload sooner for a few seconds.
 */

export type Vista = {
  avion: { x: number; y: number; vx: number; vy: number; vivo: boolean };
  bombas: { x: number; y: number; vx: number; vy: number }[];
  misilesJugador: { x: number; y: number; vx: number; vy: number }[];
  vecinos: { x: number; kind: string; vx: number }[];
  ola: number;
  t: number;
  suelo: (x: number) => number;
  /** Optional: wind at ground level, px/s (positive to the right). Bombs drift with it. */
  viento?: number;
  /** Optional: the plane's hit radius (aerial enemies use it to know when they rammed it). */
  radioAvion?: number;
  /**
   * Optional: the convoy's pace, a multiplier on every vehicle's speed (the engine's
   * pressure dial; 1 if missing). Applied in here, ONCE: the engine drives the vehicles
   * at `Orden.velocidad` as it comes.
   */
  ritmo?: number;
  /** Optional: extra AI level, 0…0.25, added to `nivelIA(ola)` (a strong player meets sharper mice). */
  agudeza?: number;
};

export type Orden = {
  /** Wanted speed, px/s; negative = towards the pantry (left). Pass it to FA.pasoVehiculo. */
  velocidad: number;
  /** True when the shot makes sense now: reloaded, in range and with a clear line of fire. */
  disparar: boolean;
  /** Aim point with lead (where the plane will be when the shot arrives). */
  apuntarA?: { x: number; y: number };
  /** True while dodging a bomb or a missile (for a little "!" or dust puff, if wanted). */
  esquivar?: boolean;
  /** Reload multiplier for the next shot (1 normal, < 1 faster in high waves). */
  cadencia?: number;
  /**
   * True while the plane is a target at all (in range, clear line), reloaded or not.
   * The engine holds the reload a moment above zero while this is false, so vehicles
   * that come into range together don't all fire in the same frame.
   */
  blanco?: boolean;
  /** True on the frame an anti-aircraft vehicle goes on guard over the convoy (for a "!" over it). */
  alerta?: boolean;
};

/**
 * `hp` is optional: with it, a badly damaged mouse looks for cover / backs off.
 * `mem` is the same memory object passed to `pensar`: with it, `coordinarSalva`
 * reads the last verdict of "can I shoot" instead of working it out again.
 */
export type VehiculoIA = { id: number; kind: string; x: number; y: number; vx: number; fireT: number; hp?: number; mem?: Record<string, number> };

/* ── Tuning per vehicle ─────────────────────────────────────────────────── */

type Ficha = { vel: number; medio: number; alcance: number; velBala: number; canon: number };
/** Base speed (same as motor's VEH), half length, range, projectile speed, cannon height. */
const FICHAS: Record<string, Ficha> = {
  jeep: { vel: 30, medio: 12, alcance: 250, velBala: 150, canon: 14 },
  camion: { vel: 19, medio: 17, alcance: 300, velBala: 130, canon: 14 },
  tanque: { vel: 13, medio: 15, alcance: 280, velBala: 230, canon: 14 },
  sam: { vel: 11, medio: 17, alcance: 360, velBala: 135, canon: 18 },
  margarita: { vel: 9, medio: 28, alcance: 240, velBala: 140, canon: 50 },
  lancha: { vel: 34, medio: 13, alcance: 250, velBala: 150, canon: 10 },
  fragata: { vel: 12, medio: 22, alcance: 360, velBala: 135, canon: 16 },
  portaaviones: { vel: 8, medio: 75, alcance: 420, velBala: 140, canon: 30 },
  trolebus: { vel: 16, medio: 20, alcance: 300, velBala: 130, canon: 14 },
  bici: { vel: 52, medio: 8, alcance: 220, velBala: 150, canon: 8 },
  micro: { vel: 22, medio: 20, alcance: 260, velBala: 150, canon: 12 },
  portuario: { vel: 15, medio: 21, alcance: 300, velBala: 130, canon: 16 },
};
const ficha = (k: string) => FICHAS[k] ?? FICHAS.jeep;

const fin = (v: number, d = 0) => (Number.isFinite(v) ? v : d);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Deterministic 0…1 from an integer (each mouse has its own "talent"). */
const hash01 = (n: number, s = 0) => {
  let h = (Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) + Math.imul(s | 0, 40503)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** 0 in wave 1, ~0.4 in wave 3, ~0.65 in wave 5, ~0.9 in wave 10. */
export function nivelIA(ola: number): number {
  return 1 - Math.exp(-Math.max(0, fin(ola, 1) - 1) / 4);
}
/** The level the vehicles think with: the wave's, plus what the engine adds for a strong player. Still 0…1. */
export function nivelVista(vista: Vista): number {
  return clamp(nivelIA(vista.ola) + clamp(fin(vista.agudeza ?? 0), 0, 0.25), 0, 1);
}
/**
 * How high above a vehicle the plane is still a target for the long-range
 * missiles, px, at level 0 and at level 1 (balance: the first waves leave the
 * high sky alone, later on there's no flying over the convoy for free). It is a
 * world distance, the same on every screen and zoom.
 */
export const ALTO_TIRO: readonly [number, number] = [420, 1500];
/** The vehicles that guard the convoy against the plane. */
const ANTIAEREO: Record<string, true> = { sam: true, tanque: true, fragata: true };

/* ── Threat prediction ──────────────────────────────────────────────────── */

type Amenaza = { x: number; t: number; r: number };

const G = GRAVEDAD;
const cacheAmenazas = new WeakMap<Vista, Amenaza[]>();

/** Where and when a bomb hits the ground (same drag model as FA.pasoBomba). */
function caidaBomba(b: { x: number; y: number; vx: number; vy: number }, suelo: Vista['suelo'], viento: number): Amenaza | null {
  let x = fin(b.x), y = fin(b.y), vx = fin(b.vx), vy = fin(b.vy);
  const h = 1 / 60;
  // The ground under the next point is the one under this point next step: one lookup per step.
  let sx = fin(suelo(x));
  for (let t = 0; t < 5; t += h) {
    const hp = y - sx;
    const rvx = vx - viento;
    const s = hyp(rvx, vy);
    vx += -ARRASTRE_BOMBA * s * rvx * h;
    vy += (-ARRASTRE_BOMBA * s * vy - G) * h;
    const nx = x + vx * h, ny = y + vy * h;
    const sn = fin(suelo(nx));
    const hn = ny - sn;
    if (hn <= 0) {
      const f = hp / Math.max(1e-6, hp - hn);
      return { x: x + (nx - x) * f, t: t + h * f, r: 0 };
    }
    x = nx;
    y = ny;
    sx = sn;
  }
  return null;
}

/** Player rockets fly almost straight along the nose: extrapolate to the ground. */
function caidaMisil(m: { x: number; y: number; vx: number; vy: number }, suelo: Vista['suelo']): Amenaza | null {
  if (!(m.vy < -10)) return null;
  let x = fin(m.x), y = fin(m.y);
  const h = 1 / 30;
  for (let t = 0; t < 2.5; t += h) {
    x += m.vx * h;
    y += m.vy * h;
    if (y <= fin(suelo(x))) return { x, t, r: 0 };
  }
  return null;
}

// Danger radius: no damage at all beyond it (blast falloff, see FA.explosion).
const R_BOMBA = (() => {
  const ex = explosion(ENERGIA.bomba);
  let d = 0;
  while (d < 80 && 4 * ex.dano(d) >= 0.25) d += 0.5;
  return Math.sqrt(Math.max(0, d * d - 81)); // the hull's middle is ~9 px above the impact
})();
const R_MISIL = (() => {
  const ex = explosion(ENERGIA.misilJugador);
  let d = 0;
  while (d < 80 && 2.5 * ex.dano(d) >= 0.25) d += 0.5;
  return Math.sqrt(Math.max(0, d * d - 81));
})();

/*
 * A falling bomb follows the same path whoever asks: its predicted impact is
 * kept for a moment and only the time left is counted down, instead of
 * re-simulating ~300 steps for every bomb every frame. Rockets steer, so
 * theirs is kept for less.
 */
type Caida = { t: number; c: Amenaza | null };
const memCaida = new WeakMap<object, Caida>();
function caidaGuardada(o: object, t: number, vigencia: number, calc: () => Amenaza | null): Amenaza | null {
  let m = memCaida.get(o);
  if (!m || t < m.t || t - m.t > vigencia) {
    m = { t, c: calc() };
    memCaida.set(o, m);
  }
  if (!m.c) return null;
  const queda = m.c.t - (t - m.t);
  return queda > 0 ? { x: m.c.x, t: queda, r: 0 } : null;
}

function amenazas(vista: Vista): Amenaza[] {
  let a = cacheAmenazas.get(vista);
  if (a) return a;
  a = [];
  const w = fin(vista.viento ?? 0);
  for (const b of vista.bombas) {
    const c = caidaGuardada(b, vista.t, 0.1, () => caidaBomba(b, vista.suelo, w));
    if (c) a.push({ x: c.x, t: c.t, r: R_BOMBA });
  }
  for (const m of vista.misilesJugador) {
    const c = caidaGuardada(m, vista.t, 0.05, () => caidaMisil(m, vista.suelo));
    if (c) a.push({ x: c.x, t: c.t, r: R_MISIL });
  }
  cacheAmenazas.set(vista, a);
  return a;
}

/** The vehicle's x after T seconds driving towards `vd` (same controller as FA.pasoVehiculo: kp 3, 0.55 g). */
function avance(x: number, v: number, vd: number, T: number): number {
  const h = 1 / 30;
  const aMax = 0.5 * G; // a bit under 0.55 g: slopes eat some traction
  let t = 0;
  for (; t + h <= T; t += h) {
    v += clamp(3 * (vd - v), -aMax, aMax) * h;
    x += v * h;
  }
  const r = T - t;
  if (r > 0) x += (v + clamp(3 * (vd - v), -aMax, aMax) * r) * r;
  return x;
}

/* ── Line of fire ───────────────────────────────────────────────────────── */

/** True if the terrain doesn't block the straight line from (x0, y0) to (x1, y1). */
export function lineaLibre(x0: number, y0: number, x1: number, y1: number, suelo: Vista['suelo']): boolean {
  const d = hyp(x1 - x0, y1 - y0);
  const n = Math.ceil(d / 6);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const x = x0 + (x1 - x0) * k;
    if (fin(suelo(x)) > y0 + (y1 - y0) * k - 1) return false;
  }
  return true;
}

/** Lead point: where the plane will be when a projectile at `vel` px/s gets there. */
export function adelanto(
  ox: number, oy: number, vel: number, a: Vista['avion'], acel?: { ax: number; ay: number },
): { x: number; y: number; t: number } {
  // Optional acceleration (a turning plane): half of a·t², capped, so a
  // steady turn is led too but a sudden jink still beats it.
  const ax = acel ? clamp(acel.ax, -250, 250) : 0, ay = acel ? clamp(acel.ay, -250, 250) : 0;
  const px = (t: number) => a.x + a.vx * t + 0.25 * ax * t * t;
  const py = (t: number) => a.y + a.vy * t + 0.25 * ay * t * t;
  let t = hyp(a.x - ox, a.y - oy) / vel;
  for (let i = 0; i < 4; i++) t = Math.min(3, hyp(px(t) - ox, py(t) - oy) / vel);
  return { x: px(t), y: py(t), t };
}

function tiro(v: VehiculoIA, vista: Vista, k: number, acel?: { ax: number; ay: number }, paraguas = 1) {
  const F = ficha(v.kind);
  const a = vista.avion;
  const oy = v.y + F.canon;
  const alcance = F.alcance * lerp(1, 1.25, k) * paraguas;
  // Out of reach sideways (most of the convoy, most of the time): nothing else to work out.
  if (!a.vivo || Math.abs(a.x - v.x) >= alcance) return { punto: { x: a.x, y: a.y }, ok: false };
  const p = adelanto(v.x, oy, F.velBala * lerp(1, 1.1, k), a, acel && { ax: acel.ax * k, ay: acel.ay * k });
  const dist = hyp(a.x - v.x, a.y - oy);
  // A plane high above is still a target: the long-range missiles climb
  // after it (higher in later waves), so flying high is no free escape.
  const arriba = Math.abs(a.x - v.x) < alcance * 0.9 && a.y - oy < lerp(ALTO_TIRO[0], ALTO_TIRO[1], k);
  // The line of fire walks the ground between the two: only once everything cheaper says yes.
  const ok = (dist < alcance || arriba) && p.y > oy - 10 &&
    (lineaLibre(v.x, oy, p.x, p.y, vista.suelo) || lineaLibre(v.x, oy, a.x, a.y, vista.suelo));
  return { punto: { x: p.x, y: p.y }, ok };
}

/* ── The brain ──────────────────────────────────────────────────────────── */

/**
 * Decide this frame's speed and whether to shoot. `memoria` is a per-vehicle
 * object the engine keeps (start with `{}`).
 */
export function pensar(v: VehiculoIA, vista: Vista, memoria: Record<string, number>): Orden {
  const F = ficha(v.kind);
  const k = nivelVista(vista);
  const t = vista.t;
  const a = vista.avion;
  const boss = v.kind === 'margarita' || v.kind === 'portaaviones';
  // The whole speed-up is here (the wave's and the engine's pace): what this returns is what the
  // vehicle drives at, so `avance`, the gap to the one ahead and the dodges see the real speed.
  const base = F.vel * Math.min(1.5, 1 + (vista.ola - 1) * 0.05) * clamp(fin(vista.ritmo ?? 1, 1), 0.5, 2);

  // 1. Cruise: drive to the pantry; sprint when the plane is far or behind us.
  let vd = -base;
  const dx = a.x - v.x;
  const lejos = !a.vivo || Math.abs(dx) > lerp(320, 240, k) || (dx > 100 && a.vx > 30);
  if (lejos && !boss) vd = -base * lerp(1.25, 1.65, k);

  // 2. Keep distance from the one ahead (bigger gaps later: one bomb, one mouse).
  let delante: Vista['vecinos'][number] | null = null;
  for (const o of vista.vecinos) if (o.x < v.x && (!delante || o.x > delante.x)) delante = o;
  // Bombs in the air near us: open the gaps further (one bomb, one mouse).
  const bombasCerca = vista.bombas.some((b) => Math.abs(b.x + b.vx * 1.2 - v.x) < 160);
  const hueco = lerp(10, 22, k) * (bombasCerca && k > 0.25 ? 1.6 : 1);
  if (delante) {
    const gap = v.x - delante.x - F.medio - ficha(delante.kind).medio;
    if (gap < hueco) vd = Math.max(vd, Math.min(0, delante.vx) * 0.9 + (hueco - gap) * 0.6);
  }

  // 3. Scatter when the plane dives on us: half speed up, half brake.
  const sobre = a.vivo && Math.abs(dx - a.vx * 0.6) < 90 && a.y - v.y < 170 && a.vy < -25;
  if (sobre && k > 0.15 && !boss) memoria.dispersa = t + 1.2;
  if ((memoria.dispersa ?? -1) > t) vd = (v.id & 1) === 0 ? -base * lerp(1.4, 1.8, k) : base * 0.3;

  // 3a. Bombs away: the herd opens up around where it will land. Those who'd end up just
  // ahead of the impact run on, those just behind hold back, so one bomb finds one mouse,
  // not three. Whoever sits right under it doesn't get out this way (that takes the real
  // dodge of step 4, for the alert ones): a well-placed bomb is still a hit.
  if (!boss && k > 0.3 && (vista.bombas.length || vista.misilesJugador.length) && hash01(v.id, 13) < lerp(0.15, 0.6, k)) {
    let z0: Amenaza | null = null;
    let d0 = 0;
    for (const z of amenazas(vista)) {
      if (z.t > 2.6) continue;
      const dz = v.x + v.vx * z.t - z.x;
      const lejos = Math.abs(dz) - F.medio;
      if (lejos > z.r * 0.45 && lejos < z.r + 60 && (!z0 || z.t < z0.t)) {
        z0 = z;
        d0 = dz;
      }
    }
    if (!z0) memoria.manada = -1;
    else {
      if ((memoria.manada ?? -1) < 0) memoria.manada = t;
      if (t - memoria.manada >= lerp(0.5, 0.25, k)) vd = d0 < 0 ? Math.min(vd, -base * lerp(1.3, 1.6, k)) : Math.max(vd, base * 0.2);
    }
  }

  // 3c. Anti-aircraft on guard: the plane working the convoy over near a SAM, a tank or
  // a frigate (diving low, or with bombs in the air) wakes it up for a few seconds: it
  // stops looking for cover, reacts faster, reaches further and reloads sooner.
  let alerta = false;
  if (ANTIAEREO[v.kind] && k > 0.2 && a.vivo) {
    let ataca = Math.abs(dx) < 340 && a.y - v.y < 260 && a.vy < -20;
    if (!ataca) for (const b of vista.bombas) if (Math.abs(b.x + b.vx - v.x) < 320) ataca = true;
    if (ataca) {
      alerta = (memoria.guardia ?? -1) <= t;
      memoria.guardia = t + 3;
    }
  }
  const guardia = (memoria.guardia ?? -1) > t;

  // 3b. Cover: a hurt mouse (and, later on, the canny ones while reloading)
  // pulls into a dip where a hill masks it from the plane, holds a few
  // seconds, then carries on. Hurt and with no cover: it backs off.
  if (memoria.hp0 === undefined && v.hp !== undefined) memoria.hp0 = v.hp;
  const danado = v.hp !== undefined && (memoria.hp0 ?? 0) > 0 && v.hp < memoria.hp0 * 0.6;
  const astuto = !guardia && hash01(v.id, 11) < lerp(0, 0.5, k) && v.fireT > 1.5;
  const acercandose = a.vivo && a.y - v.y < 900 && (Math.abs(dx) < 140 || (Math.abs(dx) < 380 && Math.sign(-dx) === Math.sign(a.vx || -dx)));
  if (!boss && (danado || astuto) && acercandose && (memoria.cubBloq ?? -1) < t && (memoria.dispersa ?? -1) <= t) {
    if (t >= (memoria.cubRe ?? -1)) {
      memoria.cubRe = t + 0.4;
      memoria.cubX = NaN;
      let mejor = Infinity;
      for (let off = -100; off <= 70; off += 14) {
        const x = v.x + off;
        const y = fin(vista.suelo(x)) + F.canon;
        if (!lineaLibre(x, y, a.x, a.y, vista.suelo) && Math.abs(off) + (off > 0 ? 25 : 0) < mejor) {
          mejor = Math.abs(off) + (off > 0 ? 25 : 0);
          memoria.cubX = x;
        }
      }
    }
    memoria.cubT = (memoria.cubT ?? 0) + clamp(t - (memoria.cubUlt ?? t), 0, 0.1);
    memoria.cubUlt = t;
    if (memoria.cubT > 4) {
      // Long enough: no more hiding for a while.
      memoria.cubT = 0;
      memoria.cubBloq = t + 3;
    } else if (Number.isFinite(memoria.cubX)) {
      const ex = memoria.cubX - v.x;
      vd = Math.abs(ex) < 4 ? 0 : clamp(ex * 1.5, -base * 1.6, base * 1.1);
    } else if (danado) {
      // No cover: get away from the plane (backing up is slow).
      vd = dx > 0 ? -base * 1.6 : base * 0.6;
    }
  } else {
    memoria.cubT = 0;
    memoria.cubUlt = t;
  }

  // 4. Dodge what's falling on us (ballistic prediction + a little search over speeds).
  let esquivar = false;
  const talento = hash01(v.id, 7);
  const atento = talento < lerp(0.3, 0.65, k);
  const reaccion = lerp(0.4, 0.06, k) * (0.6 + 0.8 * hash01(v.id, 3));
  const peligros = atento ? amenazas(vista).filter((z) => z.t < 3.5 && Math.abs(z.x - (v.x + v.vx * z.t)) < F.medio + z.r + 50) : [];
  const libreCon = (vx: number) => {
    let peor = Infinity;
    for (const z of peligros) {
      const d = Math.abs(avance(v.x, v.vx, vx, z.t) - z.x) - F.medio - z.r;
      if (d < peor) peor = d;
    }
    return peor;
  };
  if (peligros.length) {
    if ((memoria.alerta ?? -1) < 0) memoria.alerta = t;
    const actual = libreCon(vd);
    if (actual < 6 && t - memoria.alerta >= reaccion) {
      // Re-plan at most every 0.15 s so the choice doesn't flicker.
      if (t >= (memoria.replan ?? -1) || (memoria.esqHasta ?? -1) < t) {
        const tope = boss ? base : base * lerp(1.5, 1.9, k);
        const cands = [vd, -tope, -tope * 0.7, -base * 0.4, 0, Math.min(25, base * 0.6), Math.min(30, base)];
        let mejor = vd, mejorP = -Infinity;
        for (const c of cands) {
          let p = Math.min(libreCon(c), 25) * 10 - Math.max(0, c) * 0.4 + -c * 0.05;
          if (delante && c < 0 && avance(v.x, v.vx, c, 1) - F.medio < delante.x + delante.vx + ficha(delante.kind).medio) p -= 80;
          if (p > mejorP) {
            mejorP = p;
            mejor = c;
          }
        }
        memoria.esqVel = mejor;
        memoria.replan = t + 0.15;
        memoria.esqHasta = t + Math.min(...peligros.map((z) => z.t)) + 0.15;
      }
    }
  } else memoria.alerta = -1;
  if ((memoria.esqHasta ?? -1) > t) {
    vd = memoria.esqVel ?? vd;
    esquivar = true;
  }

  // 5. Shooting: only with a clear line, in range, with lead (the plane's
  // turn is estimated from its velocity change), and only after a reaction
  // time once the plane comes into view (it pops over a hill: a moment to
  // react, not an instant shot).
  let acel: { ax: number; ay: number } | undefined;
  const dtA = t - (memoria.avT ?? -1);
  if (dtA > 0.05 && dtA < 0.5) {
    const ax = (a.vx - memoria.avx) / dtA, ay = (a.vy - memoria.avy) / dtA;
    memoria.aax = lerp(memoria.aax ?? 0, ax, 0.5);
    memoria.aay = lerp(memoria.aay ?? 0, ay, 0.5);
    acel = { ax: memoria.aax, ay: memoria.aay };
  }
  if (dtA > 0.05 || dtA < 0) {
    memoria.avx = a.vx;
    memoria.avy = a.vy;
    memoria.avT = t;
  } else if (Number.isFinite(memoria.aax)) acel = { ax: memoria.aax, ay: memoria.aay };
  const tr = tiro(v, vista, k, acel, guardia ? 1.2 : 1);
  if (!tr.ok) memoria.visto = -1;
  else if ((memoria.visto ?? -1) < 0) memoria.visto = t;
  const reaccionTiro = lerp(0.7, 0.25, k) * (0.8 + 0.4 * hash01(v.id, 5)) * (guardia ? 0.4 : 1);
  return {
    velocidad: fin(vd),
    disparar: tr.ok && v.fireT <= 0 && t - memoria.visto >= reaccionTiro,
    apuntarA: tr.punto,
    esquivar,
    cadencia: lerp(1, 0.7, k) * (guardia ? 0.75 : 1),
    blanco: tr.ok,
    alerta,
  };
}

/* ── Coordinated salvos ─────────────────────────────────────────────────── */

/** Nothing to fire: one shared empty set (the caller only reads it). */
const SIN_SALVA: Set<number> = new Set();

/**
 * Picks the vehicles that should fire together right now: 2 at first, 3 from
 * wave 4, 4 from wave 10. One on each side of the plane when possible
 * (crossfire boxes it in), then the closest ones, weapons mixed when there is a
 * choice (flak and missiles together: one flare doesn't answer both). Vehicles
 * whose reload is nearly done (fireT ≤ 1.2 s) are hurried up to join. Pass
 * `mem` (one object for the whole game, e.g. `{ ultima: -99 }`) so salvos keep
 * a pause between them. Returns the ids; fire them all this frame (the first
 * one at the lead point, the others fanned out as in `apuntarSalva`) and reset
 * their fireT. Don't keep or change the returned set.
 */
export function coordinarSalva(vehiculos: VehiculoIA[], vista: Vista, t: number, mem?: { ultima: number }): Set<number> {
  if (vista.ola < 2 || !vista.avion.vivo) return SIN_SALVA;
  const k = nivelVista(vista);
  if (mem && t - mem.ultima < lerp(6, 2.4, k)) return SIN_SALVA;
  const a = vista.avion;
  // "Can shoot" as each vehicle's own brain last saw it (`mem.visto`), when the engine passes the memory along.
  const listo = (v: VehiculoIA) =>
    v.kind !== 'margarita' && v.kind !== 'portaaviones' && v.fireT <= 1.2 && (v.mem ? (v.mem.visto ?? -1) >= 0 : tiro(v, vista, k).ok);
  let n = 0;
  for (const v of vehiculos) if (listo(v) && ++n >= 2) break;
  if (n < 2) return SIN_SALVA;
  const cerca = (v: VehiculoIA) => hyp(v.x - a.x, v.y - a.y);
  const listos = vehiculos.filter(listo).sort((p, q) => cerca(p) - cerca(q));
  const izq = listos.find((v) => v.x < a.x - 20);
  const der = listos.find((v) => v.x > a.x + 20);
  const elegidos: VehiculoIA[] = izq && der ? [izq, der] : listos.slice(0, 2);
  const max = vista.ola >= 10 ? 4 : vista.ola >= 4 ? 3 : 2;
  // The rest: first a kind not in the salvo yet, then whoever is closest.
  for (const v of listos) if (elegidos.length < max && !elegidos.includes(v) && !elegidos.some((e) => e.kind === v.kind)) elegidos.push(v);
  for (const v of listos) if (elegidos.length < max && !elegidos.includes(v)) elegidos.push(v);
  const out = new Set<number>();
  for (const v of elegidos) out.add(v.id);
  if (mem) mem.ultima = t;
  return out;
}

/**
 * Aim point for member `i` of an `n`-vehicle salvo fired from (ox, oy): the
 * first aims at the lead point, the others where the plane would be if it
 * pulled up or dived to dodge (a fan that closes the escape routes).
 */
export function apuntarSalva(i: number, n: number, ox: number, oy: number, vista: Vista, velBala = 140): { x: number; y: number } {
  const a = vista.avion;
  const p = adelanto(ox, oy, velBala, a);
  if (i === 0 || n < 2) return { x: p.x, y: p.y };
  const s = hyp(a.vx, a.vy) || 1;
  // Perpendicular to the flight path, scaled by how far the plane can turn in the flight time.
  const desv = clamp(p.t * 45, 14, 50) * (i % 2 === 1 ? 1 : -1);
  return { x: p.x - (a.vy / s) * desv, y: Math.max(vista.suelo(p.x) + 15, p.y + (a.vx / s) * desv) };
}
