import * as D from '../game/dulce';
import { P } from '../game/dulce';
import { callarJuegoSi, sfxVuelo as sfx } from '../game/audio';
import * as S from './sonido';
import * as AB from './audio-batalla';
import * as IA from './ia';
import * as AE from './aereos';
import * as VFX from './efectos';
import * as GR from './gore';
import * as G from './gigantes';
import * as JF from './jefes';
import * as CZ from './cazas';
import * as OC from './oceano';
import * as AG from './agua';
import * as VP from './valparaiso';
import * as L from './luces';
import { drawPlaneGiro } from './giro';
import * as A from './dibujo';
import type { Parte, Premio, VehiculoTipo } from './dibujo';
import * as FV from './fisica-vuelo';
import * as FA from './fisica-armas';
import * as MS from './misiles';
import * as FU from './fuegos';
import { dibujarMisilEnemigo } from './misiles-dibujo';
import * as E from './estelas';
import * as LT from './lote';
import { anchoLetrero, apagarLienzo, dibujarFondo, dibujarLucesSuelo, escribir, fondoListo, fondoPendiente, lucesDeSuelo, nombreZona, pedirFondo, precalentarFondo, zonaAltitud, type LucesSuelo, type Paisaje } from './fondo';
import type { Avion, Cuerpo, Mando, Misil, ModeloAvion, Movil, Piloto, Vehiculo, Bomba, BombaTipo } from './fisica-tipos';
import { CASA, NOMBRE, PILOTOS, pilotoGuardado } from './pilotos';
import * as HG from './hangar';
import * as VD from './vida';
import * as AD from './armas-dibujo';
import { dibujarPops } from './jugo';
import * as ARS from './arsenal';
import { dibujarTransicion, precalentarTransicion, type MapaId } from './transiciones';
import { fijarVista } from './lienzo';
import { hyp } from './vec';

/*
 * The plane game: Dui, Lulu or Almendrita fly over a strip of hills while
 * mice drive towards the fish pantry at the left end, shooting at the plane. Stop them before
 * they get there.
 *
 * The physics lives in fisica-vuelo.ts (aerodynamics) and fisica-armas.ts
 * (missiles, bombs, blasts, vehicles); this file runs the rules, the waves
 * and the drawing. World units: x to the right, y is altitude (up), 1 unit =
 * 1 virtual pixel. The canvas is drawn at that resolution and upscaled by a
 * whole number so every pixel stays crisp.
 */

type Ctx = CanvasRenderingContext2D;

export type PlaneSpec = HG.PlaneSpec;

/** The pilots, each with the plane they fly from home (the character select). */
const PRESENTA: Record<Piloto, string> = {
  lulu: 'Lulu, la gatita negra de ojos amarillos. Ágil: gira cerrado y suelta bombas seguido.',
  dui: 'Dui, el gato naranja. El más veloz: deja atrás a los misiles y dispara más.',
  almendrita: 'Almendrita, la yorkshire. Lenta pero blindada: suelta tres bombas de una vez.',
  naxo: 'Naxo, enfermero del CESFAM: bajito, cresta punk y cuerpo de luchador, puro músculo. Con las seis .50 de su Mustang no deja a nadie sin control.',
  nelo: 'Ñelo, de Juanaspe: jockey, lentes negros y polerón. Se tira en picada con su Stuka y la bomba cae justo donde apunta.',
};
/** A pilot on the character select: who, their home plane, and that plane's numbers. */
export type PilotoSel = { id: Piloto; pilot: string; avion: ModeloAvion; spec: PlaneSpec };
export const ESCUADRON: PilotoSel[] = PILOTOS.map((id) => ({ id, pilot: NOMBRE[id], avion: CASA[id], spec: { ...HG.especDe(CASA[id]), pilot: NOMBRE[id], blurb: PRESENTA[id] } }));

/** What the hangar shows: the plane and bomb picked, and what's unlocked. */
export type HangarInfo = {
  avion: ModeloAvion;
  bomba: BombaTipo;
  piloto: Piloto;
  libres: ModeloAvion[];
  bombas: BombaTipo[];
};

export type Hud = {
  /** The mice's radio chatter on screen, if any. */
  radio: { quien: string; texto: string } | null;
  /**
   * Where the nose is pointing sideways: 1 right, -1 left, 0 near vertical. On touch,
   * holding the left half climbs when it's 1 and dives when it's -1 (the right half the opposite).
   */
  nariz: number;
  /** The plane, its weapons and the hangar picks. */
  hangar: HangarInfo;
  /** Fish was just stolen: the pantry chip flashes. */
  stolen: boolean;
  score: number;
  best: number;
  wave: number;
  hp: number;
  hpMax: number;
  /** Planes left, counting the one flying. */
  lives: number;
  /** Parts already shot off. */
  lost: string[];
  meta: number;
  metaMax: number;
  ammo: number;
  /** Machine-gun heat 0…1, and whether it overheated (cools down before firing again). */
  heat: number;
  hot: boolean;
  /** Super nitro: 'listo' (double-tap accelerate), 'activo', or recharging with `nitroK` 0…1. */
  nitro: 'listo' | 'activo' | 'carga';
  nitroK: number;
  /** Special upgrade running, with seconds left. */
  boost: string;
  boostT: number;
  rack: number;
  flares: number;
  flareMax: number;
  bombs: number;
  bombMax: number;
  /** The emergency reserve of each weapon that ran dry: 0…1 towards its single round (0 while there is ammo). */
  reserva: { misil: number; bomba: number; bengala: number };
  left: number;
  /** Wind at the plane, px/s (positive blows to the right). */
  wind: number;
  /** Plane altitude in metres (1 px = 3.5 m) and the sky picked. */
  altitude: number;
  sky: string;
  /** Name of the layer of sky the plane is in («Mar de nubes», «Espacio exterior»…). */
  zone: string;
  warn: boolean;
  /** Every cockpit alert at once, most urgent first (the HUD shows a few). */
  alertas: { k: string; t: string; nivel: 'rojo' | 'ambar' | 'verde' }[];
  /** A target locked and a missile ready: fire now. */
  disparaYa: boolean;
  /** The wing is stalled. */
  stall: boolean;
  /** Nuclear bombs in the hold. */
  nukes: number;
  /** ⭐ upgrade points, levels, and whether the shop is open. */
  mejoras: { puntos: number; niv: Record<Mejorable, number>; tienda: boolean; coraza: number };
  /** Boarding or rolling on the home runway (the bottom-left must stay clear). */
  enTierra: boolean;
  /** Ice 0…1 near the ceiling, and whether the controls are frozen. */
  hielo: number;
  congelado: boolean;
  /** Zoom: how many levels there are and which one is on. */
  zoom: [number, number];
  /** Throttle input: -1 brake, 0 cruise, 1 full power. */
  throttle: number;
  boss: { name: string; hp: number } | null;
  banner: string;
  /** Current contextual hint text, and the wave's mini-mission. */
  pista: string;
  mision: { texto: string; prog: number; meta: number; hecha: boolean; fallida: boolean } | null;
  /** End-of-wave card while the break lasts, and whether the trip to a new map is on. */
  resumen: Resumen | null;
  viaje: boolean;
};

export type Result = { pilot: string; score: number; best: number; wave: number; kills: number; reason: 'avion' | 'despensa'; record: boolean };

export type Controls = { x: number; y: number; gas: number; fire: boolean; bomb: boolean; flare: boolean; gun: boolean; nuke: boolean; tonel: boolean };

/* ── Battle damage ─────────────────────────────────────────────────────── */

// What losing each part does to the airframe (multiplied together).
const PART_EFFECT: Record<Parte, Partial<FV.Dano>> = {
  cola: { mando: 0.8, temblor: 0.25 },
  ala: { sustentacion: 0.8, arrastre: 1.15, temblor: 0.1 },
  motor: { empuje: 0.55, temblor: 0.05 },
  cabina: { arrastre: 1.05, temblor: 0.05 },
  bodega: { arrastre: 1.2 },
};
const PART_NAME: Record<Parte, string> = { cola: 'la cola', ala: 'un ala', motor: 'el motor', cabina: 'la cabina', bodega: 'la bodega' };
/** Planes at the start of a game (and after a «continuar»): losing one hurts. */
const LIVES = 3;
/** Upgrades bought with ⭐ points between waves: each stat goes 0…5, a level costs level+1. */
export type Mejorable = 'dano' | 'salud' | 'defensa' | 'municion';
const NIVEL_MAX = 5;
/** The home runway on the San Antonio map (world x). */
const PISTA0 = 110;
const PISTA1 = 420;

function danoDe(lost: readonly Parte[]): FV.Dano {
  const d = { ...FV.SANO };
  for (const p of lost) {
    const e = PART_EFFECT[p];
    d.empuje *= e.empuje ?? 1;
    d.sustentacion *= e.sustentacion ?? 1;
    d.mando *= e.mando ?? 1;
    d.arrastre *= e.arrastre ?? 1;
    d.temblor += e.temblor ?? 0;
  }
  return d;
}

/* ── The level ───────────────────────────────────────────────────────────── */

const LEVEL = 3600;
const PANTRY = { x0: 22, x1: 86 };
/** A vehicle that reaches this x gets into the pantry. */
const META_X = 98;
const META_MAX = 5;
/** Size of the reward balloons: loose ones big enough to spot from far, tied ones a bit less. */
const PREMIO_SUELTO = 1.8;
const PREMIO_ATADO = 1.4;
/** Most slots a reward balloon can raise each weapon to (a fixed ceiling: no upgrade lifts it). */
type Arma = Exclude<Premio, 'reparar' | 'especial' | 'vida' | 'nuclear'>;
const ARMAS: readonly Arma[] = ['misil', 'bomba', 'bengala'];
const CAP_MAX: Record<Arma, number> = { misil: 3, bomba: 3, bengala: 3 };
const PRIZE_NAME: Record<Arma, string> = { misil: 'misil', bomba: 'bomba', bengala: 'bengala' };
const PRIZE_PLURAL: Record<Arma, string> = { misil: 'misiles', bomba: 'bombas', bengala: 'bengalas' };
const PRIZE_ICONO: Record<Arma, string> = { misil: '🚀', bomba: '💣', bengala: '✨' };
/*
 * ── The economy of scarcity ──
 * Ammunition is finite. It comes from, in order of weight:
 *   1. the resupply when a wave is cleared (`abastecer`): full racks on the
 *      first lap of the four maps, +2 of each weapon on the second, +1 after;
 *   2. the reward balloons the mice carry (`maybePrize` / `catchPrize`): one
 *      more slot of that weapon while there is room (up to CAP_MAX) and the
 *      whole rack of it filled; about GLOBOS_OLEADA of them per wave, more
 *      often of whatever is empty;
 *   3. the parachute crates of the wrecks: one round of what is shortest;
 *   4. a small drop of +1 each when a boss shows up, so the fight isn't only gun.
 * Nothing reloads by itself, with one exception — the emergency reserve
 * (`pasoReserva`): a weapon left at ZERO slowly gets ONE round back, never
 * more. It is a safety net, not a supply: with it the player can always sink a
 * frigate or shake one missile off, so no game is ever stuck without a way to
 * win (and the gun always fires, heat allowing), but waiting for it costs
 * 13–26 s per missile (the plane's `reload`, hangar.ts) and 20–22 s per bomb or
 * flare, longer every wave. The ⭐ «munición» upgrade shortens it.
 */
/** Seconds for the emergency reserve's single bomb drop and single flare salvo. */
const RESERVA_BOMBA = 20;
const RESERVA_BENGALA = 22;
/** The reserve slows down 5 % per wave (up to +50 %) and each «munición» level speeds it up 8 %. */
const RESERVA_POR_OLEADA = 0.05;
const RESERVA_TOPE = 1.5;
const RESERVA_POR_NIVEL = 0.08;
/** Balloons a wave's convoy carries on average, whatever its size (so big late waves aren't a free refill). */
const GLOBOS_OLEADA = 4;
/** The title screen's autopilot keeps the old quick reload: its job is to fill the sky with trails. */
const RECARGA_ATRACCION = 2;
/** Seconds between two flare salvos. */
const FLARE_CD = 2;
/** Of the eight flares of a salvo, the ones that actually pull seekers (the rest are the show). */
const SALVA_CEBOS = 2;
/** «Continuar» after losing: how many times a game can be picked up again. */
const CONTINUACIONES_MAX = 2;
/** How much faster than its catalogue value every gun heats up (hard mode). */
const CALOR_METRALLA = 2.2;
/** Special upgrades from a downed fighter's golden balloon. */
type Mejora = 'doble' | 'escudo' | 'cohetes' | 'chorrillana' | 'bombas' | 'bengalas' | 'furia' | 'iman' | 'lluvia';
const MEJORA: Record<Mejora, { nombre: string; t: number }> = {
  doble: { nombre: 'Metralla doble sin calentarse', t: 20 },
  escudo: { nombre: 'Escudo de burbuja', t: 6 },
  cohetes: { nombre: 'Misiles sin fin', t: 15 },
  chorrillana: { nombre: 'Chorrillana: misil triple', t: 10 },
  bombas: { nombre: 'Bombas ilimitadas', t: 15 },
  bengalas: { nombre: 'Bengalas sin fin', t: 15 },
  furia: { nombre: 'Furia: daño doble', t: 15 },
  iman: { nombre: 'Imán de premios', t: 20 },
  lluvia: { nombre: 'Lluvia de bombas: ×3', t: 12 },
};
/** Super nitro: how long it burns, its push, and the recharge time. */
const NITRO_T = 3;
/** Held nitro: how long it keeps burning after each frame the throttle is held (s), seconds to full heat, and to cool from full. */
const NITRO_SOSTEN = 0.4;
/** Nitro tiers: push (× NITRO_ACC), heat rate (× normal), flame light and the shout. */
const NITRO_NIVEL = [
  { empuje: 0.65, calor: 1, luz: '#ffb347', texto: '¡Nitro!' },
  { empuje: 1.35, calor: 1.6, luz: '#7ad8ff', texto: '¡SUPER NITRO!' },
  { empuje: 1.9, calor: 2.2, luz: '#b48aff', texto: '¡HIPER NITRO!' },
  { empuje: 2.6, calor: 3, luz: '#ff5ad8', texto: '¡¡MEGA NITRO!!' },
] as const;
const NITRO_CALOR_T = 4;
const NITRO_ENFRIA_T = 3.5;
const NITRO_ACC = 4.2 * FA.GRAVEDAD;
const NITRO_CD = 9;
/** A flare burst: how many flares, and the beat between them (s). */
const SALVA_N = 8;
const SALVA_DT = 0.075;
/** Seconds of free fall before the nuke's parachute opens. */
const NUKE_CAIDA = 0.55;
/** How long the engine-cooling glow lasts after braking hard, s. */
const ENFRIA_T = 1.4;
/** Seconds holding the nose on an enemy before the missiles lock on. */
const LOCK_TIME = 0.4;
/** Lock-on: half-angle of the cone that picks a target, the wider one that keeps it, and the range (world px). */
const LOCK_CONO = 0.5;
const LOCK_CONO_MANTIENE = 0.8;
const LOCK_ALCANCE = 1100;
/** The trip to a new map: seconds of autopilot, with the nitro lit one second in. */
const TRANS_T = 3.4;
/** Highest altitude the plane can fly: a tall sky, taller than the screen. */
const CEIL = 3000;
/** Freezing near the ceiling: where the cold starts, how fast the ice grows and melts. */
const FRIO_DESDE = CEIL - 380;
const HIELO_SUBE = 0.22;
const HIELO_BAJA = 0.35;

const sm = (a: number, b: number, v: number) => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** San Antonio from inland to the coast: San Juan, the flat Llolleo wetland,
 *  the Barrancas rise, the flat port quay and Cartagena's lower beach. */
const hillsAt = (x: number) => {
  const wob = 8 * Math.sin(x / 170) + 4 * Math.sin(x / 53 + 2) + 1.5 * Math.sin(x / 23);
  let h = 28 + wob * (1 - 0.6 * sm(400, 600, x) * (1 - sm(1000, 1150, x)));
  h += 26 * sm(1100, 1350, x) * (1 - sm(1550, 1750, x));
  const port = sm(1700, 1800, x) * (1 - sm(2650, 2750, x));
  h = h * (1 - port) + 30 * port - 6 * sm(2750, 2900, x);
  // Flat around the pantry.
  const k = Math.min(1, Math.max(0, (x - 150) / 140));
  return 28 + (h - 28) * k;
};
// The terrain as a height per column, so explosions can dig craters in it
// (like in Worms). Reset at the start of every game.
const HEIGHTS = new Float32Array(LEVEL + 2);
/** The two maps: the valley (hills) and, after the first boss, the open sea. */
type Mapa = 'valle' | 'oceano' | 'valparaiso' | 'tormenta';
/** One map per wave, then round again (harder): San Antonio → sea → Valparaíso → storm. */
/** «¿Sabías que…?» — verified facts about each place (sources in the research brief). */
const DATOS: Record<Mapa, string[]> = {
  valle: [
    'Mucho antes de los gatos, aquí vivieron las culturas Bato y Llolleo, ¡hace más de 1.500 años!',
    'Llolleo significaría «lugar de pesca» en mapudungun.',
    'En 1865 San Antonio reemplazó a Valparaíso como puerto principal durante la guerra con España.',
    'El 5 de mayo de 1912 se puso la primera piedra del puerto, y ese mismo día llegó el tren.',
    'Las piedras para construir los molos bajaban en tren desde el cerro Panul.',
    'Hoy San Antonio es el puerto n.º 1 de Chile en contenedores.',
    'Cartagena es comuna desde el 10 de agosto de 1901.',
    '¡Cartagena es el balneario más antiguo de Chile! Desde 1850 veraneaban aquí los santiaguinos.',
    'Antes del tren a Cartagena había «carritos de sangre»: carros tirados por caballos.',
    'El poeta Vicente Huidobro descansa en un cerro de Cartagena, mirando al mar.',
  ],
  oceano: [
    'Hoy San Antonio es el puerto n.º 1 de Chile en contenedores.',
    'Las piedras para construir los molos de San Antonio bajaban en tren desde el cerro Panul.',
    'Desde 1999 el borde costero de Cartagena es Zona Típica.',
    'Los fuegos de Año Nuevo en el Mar, en la bahía de Valparaíso, duran unos 20 minutos.',
  ],
  valparaiso: [
    'Desde 2003 el casco histórico de Valparaíso es Patrimonio Mundial de la UNESCO.',
    'El Ascensor Concepción funciona desde 1883: ¡el más antiguo de la ciudad!',
    'El primer cuerpo de bomberos de Chile se formó en Valparaíso, en 1851.',
    'El Mercurio de Valparaíso (1827) es el diario en castellano más antiguo que sigue circulando.',
    'Santiago Wanderers (1892) es «el Decano», el club profesional más antiguo de Chile.',
    'La primera bolsa de comercio de Chile abrió en Valparaíso.',
    'Neruda inauguró La Sebastiana el 18 de septiembre de 1961… ¡con empanadas!',
  ],
  tormenta: [
    'Los fuegos de Año Nuevo en el Mar, en la bahía de Valparaíso, duran unos 20 minutos.',
    'Desde 2003 el casco histórico de Valparaíso es Patrimonio Mundial de la UNESCO.',
  ],
};
const datoDe = (m: Mapa) => DATOS[m][Math.floor(Math.random() * DATOS[m].length)];
const SIGUIENTE: Record<Mapa, Mapa> = { valle: 'oceano', oceano: 'valparaiso', valparaiso: 'tormenta', tormenta: 'valle' };
const NOMBRE_MAPA: Record<Mapa, string> = { valle: 'San Antonio', oceano: 'el mar de San Antonio', valparaiso: 'los cerros de Valparaíso', tormenta: 'la tormenta: solo cazas' };
/** Most planes the player can bank. */
const MAX_VIDAS = 3;
/** End of the pantry's island on the sea map; past it there's only water. */
const ISLA = 150;
const islandAt = (x: number) => (x < 110 ? 30 : x < ISLA ? OC.NIVEL_MAR + (30 - OC.NIVEL_MAR) * (1 - (x - 110) / (ISLA - 110)) : OC.NIVEL_MAR);
let mapaActual: Mapa = 'valle';
/** The untouched terrain of the current map (craters dig below it). */
const baseAt = (x: number) => (mapaActual === 'oceano' || mapaActual === 'tormenta' ? islandAt(x) : mapaActual === 'valparaiso' ? VP.cerrosAt(x) : hillsAt(x));
const resetHeights = () => {
  for (let x = 0; x < HEIGHTS.length; x++) HEIGHTS[x] = baseAt(x);
};
resetHeights();
const ground = (x: number) => {
  const xc = Math.min(LEVEL, Math.max(0, x));
  const i = Math.floor(xc);
  return HEIGHTS[i] + (HEIGHTS[i + 1] - HEIGHTS[i]) * (xc - i);
};

type VSpec = { speed: number; hp: number; masa: number; score: number; cd: number; color: string };
const VEH: Record<VehiculoTipo, VSpec> = {
  jeep: { speed: 30, hp: 1, masa: 1, score: 100, cd: 3.4, color: '#b49af4' },
  camion: { speed: 19, hp: 1, masa: 2, score: 150, cd: 4.6, color: '#b49af4' },
  tanque: { speed: 13, hp: 1.8, masa: 4, score: 250, cd: 2.8, color: '#b49af4' },
  sam: { speed: 11, hp: 1.3, masa: 2.5, score: 300, cd: 5.2, color: '#b49af4' },
  margarita: { speed: 14, hp: 12, masa: 8, score: 2000, cd: 1.4, color: '#f08a94' },
  lancha: { speed: 34, hp: 0.8, masa: 1, score: 120, cd: 3, color: '#b49af4' },
  fragata: { speed: 12, hp: 1.8, masa: 4, score: 300, cd: 4.6, color: '#b49af4' },
  portaaviones: { speed: 8, hp: 30, masa: 20, score: 5000, cd: 99, color: '#f08a94' },
  trolebus: { speed: 16, hp: 1.4, masa: 3, score: 200, cd: 4.2, color: '#b49af4' },
  bici: { speed: 52, hp: 0.5, masa: 0.6, score: 150, cd: 3.6, color: '#b49af4' },
  micro: { speed: 22, hp: 1.2, masa: 2.5, score: 180, cd: 3.8, color: '#b49af4' },
  portuario: { speed: 15, hp: 1.6, masa: 4, score: 220, cd: 4.6, color: '#b49af4' },
};
/** Which land vehicle's missile catalogue each kind uses. */
const ARMA_DE: Record<VehiculoTipo, 'jeep' | 'camion' | 'tanque' | 'sam'> = {
  jeep: 'jeep', camion: 'camion', tanque: 'tanque', sam: 'sam', margarita: 'jeep', lancha: 'jeep', fragata: 'sam', portaaviones: 'sam', trolebus: 'camion', bici: 'jeep', micro: 'jeep', portuario: 'camion',
};
/** Margarita on foot or at the helm of her aircraft carrier. */
const isBoss = (k: VehiculoTipo) => k === 'margarita' || k === 'portaaviones';

/* The sky theme changes every wave. */
type Theme = 'dia' | 'tarde' | 'noche';
const THEMES: Theme[] = ['dia', 'tarde', 'noche'];

/* ── The boss: neighbour Margarita ──────────────────────────────────────── */

// She shows up when waves 2, 5, 8… are cleared, and comes back tougher.
const BOSS_EVERY = 3;
/** The mice's radio chatter and their cries when they bail out. */
const RADIO = {
  llegan: ['¡Escuadrilla Queso, al ataque!', '¡Ahí está el gato! ¡Rodéenlo!', '¡Formación cerrada, muchachos!', '¡Contacto! ¡Gato a las doce!', '¡Por el queso y la patria ratona!'],
  fox: ['¡Fox dos! ¡Misil en el aire!', '¡Lo tengo! ¡Disparo!', '¡Toma esto, minino!', '¡Misil fuera!'],
  fijado: ['¡Me tiene fijado! ¡Ayuda!', '¡Tengo al gato en la cola!', '¡Sáquenmelo de encima!', '¡Me fijó! ¡Me fijó!'],
  bengalas: ['¡Bengalas, bengalas!', '¡Misil en mi cola! ¡Bengalas!', '¡Rompo a la izquierda!'],
  caido: ['¡Me dieron! ¡Me eyecto!', '¡Perdimos a uno! ¡Paracaídas abierto!', '¡Noooo, mi avioncito!', '¡Ratón al aire, repito, ratón al aire!', '¡Base, nos derriban!'],
  grito: ['¡Noooo!', '¡Noooooo!', '¡Mi quesito!', '¡Auxilio!', '¡Me eyecto!'],
};
/** What the mice say when they spot each pilot (mixed in with RADIO.llegan). */
const RADIO_PILOTO: Record<Piloto, string[]> = {
  dui: ['¡Es el gato naranja! ¡El guatón vuela rápido!'],
  lulu: ['¡La gata negra! ¡No la miren a los ojos!'],
  almendrita: ['¡La perrita del bombardero! ¡Cuidado con las bombas!'],
  naxo: ['¡Es el enfermero de los lentes redondos! ¡Nos va a poner la vacuna!', '¡Ojo con el Mustang del bigotón! ¡Tiene los brazos tatuados!', '¡El del CESFAM! ¡Pidan hora y escapen!'],
  nelo: ['¡Es el Ñelo! ¡El del jockey y los lentes negros!', '¡Ese Stuka viene de Juanaspe! ¡Suena la sirena!', '¡Cuidado! ¡El Ñelo se tira en picada!'],
};

const SAY = {
  intro: '¡¿Qué es tanto ruido?! ¡Ricachones $&#%"/&!',
  back: '¡Volví, ricachones! ¡Y traje más chanclas! &%#',
  taunts: [
    '¡Ricachones $&#%"/&!',
    '¡Hagan asados con parrilla eléctrica!! ""/&"3',
    '¡Bajen esa música! ¡Son las tres de la tarde! #%&',
    '¡Ese gato naranjo se hace pipí en mis cardenales!',
    '¡Esa perrita chica ladra todo el día! @#$%',
    '¡La gata negra me mira feo! ¡Mala suerte! %&#',
    '¡Voy a llamar a la junta de vecinos! &%$#',
    '¡Estacionaron en MI vereda! ¡Siempre lo mismo!',
    '¡En mis tiempos los aviones no hacían ruido! #&%',
    '¡Les voy a cortar el cable del internet!',
    '¡Con mi escoba los bajo a todos! $#@!',
    '¡Paguen los gastos comunes, ricachones! &#$',
    '¡Bajen el volumen, que se me vuela la permanente!',
    '¡Esa micro pasa cuando quiere, igual que ustedes!',
    '¡Gaviota ladrona, devuélveme el pan amasado!',
    '¡Otra vez asado el domingo! ¡Mi ropa huele a choripán!',
    '¡Ciento veinte escalones para esto! $&#%',
    '¡Gatos voladores en MI cerro, nunca!',
    '¡Esta camanchaca me pasmó la ropa tendida!',
    '¡En Cartagena no cabe ni un quitasol más!',
    '¡Las grúas del puerto hacen menos ruido que ustedes!',
    '¡Les cobro el ascensor, gatitos!',
    '¡Mi chorrillana se enfría por su culpa!',
    '¡Feliz Año Nuevo… pero en silencio!',
    '¡Oye, enfermero! ¡Todavía me debes la hora del CESFAM! &%#',
    '¡Ñelo, bájale a la cumbia, que se escucha hasta Llolleo! #$%',
  ],
  /** What the mice shout now and then. */
  ratones: [
    '¡Al abordaje, ratitas!', '¡Por el queso de Llolleo!', '¡Súbanse al ascensor!', '¡Cuidado, una gaviota!', '¡Se nos fue la micro!',
    '¡Retirada al contenedor!', '¡Viene Almendrita!', '¡Más rápido que un lobo marino!', '¡Escóndanse en la camanchaca!', '¡Queso con palta, ya!',
  ],
  hurt: ['¡Ay, mi cadera! $%&', '¡Mis tomates! #&%$', '¡Esto se lo cuento a todo el pasaje!', '¡Mis lentes! ¡No veo nada! &%#'],
  defeat: '¡Esto no se queda así! ¡Voy a llamar a los carabineros! #$%&',
  duelo: '¡Ahora en caza, ricachón! ¡Uno contra uno, como en mis tiempos! &%$#',
  dueloHurt: ['¡Mi caza nuevo! ¡Lo compré en cuotas! #&%', '¡No me rayes la pintura! $%&', '¡Te voy a acusar a la junta de vecinos!', '¡Con mi gorro no te metas! &%#'],
  dueloFin: '¡Me eyecto! ¡Esto lo arreglo en el almacén de la esquina! #$%&',
  /** At the helm of the aircraft carrier. */
  mar: '¡Ahoy, ricachones! ¡Este portaaviones es de la junta de vecinos! &%#',
  despegue: ['¡Despeguen, ratones! ¡Y sin hacer ruido!', '¡A ese gato naranjo, rápido! $#@', '¡Ni en el mar me dejan tranquila! &%#'],
  hundida: '¡Mi portaaviones! ¡Voy a llamar a la Armada! #&%$',
  /** At sea she complains about sea things. */
  tauntsMar: [
    '¡Ricachones voladores! ¡Esto es aguas de la junta de vecinos! &%#',
    '¡Mis misiles bumerán siempre vuelven! ¡Como el olor a pescado frito!',
    '¡Las gaviotas se comieron mi sánguche! $#@',
    '¡Bajen la velocidad, que me marean! %&#',
    '¡Este barco tiene más reglas que el edificio! #$%',
    '¡Gato naranjo! ¡Te vi en el techo de la caleta! &#',
  ],
  win: '¡Me llevo todo el pescado! ¡Ja! #$%&',
};

/* ── Things in the world ─────────────────────────────────────────────────── */

type Car = Vehiculo & {
  kind: VehiculoTipo;
  hp: number;
  fireT: number;
  flash: number;
  wheel: number;
  aim: number;
  /** Centre of the hull, the point missiles steer to. */
  mid: Movil;
  /** Identity and private memory for its brain (ia.ts). */
  id: number;
  mem: Record<string, number>;
};
let carIds = 0;
// Points for shooting down each kind of flying mouse.
const AIR_SCORE: Record<AE.TipoAereo, number> = { helicoptero: 300, dron: 80, globo: 150, ovni: 150 };
// How hard each plane's missiles hit a flying boss: the bomber has few, so they count more.
const BOSS_MUL: Record<ModeloAvion, number> = { avioneta: 1.2, caza: 1, bombardero: 1.6, raptor: 1, sukhoi: 1, b2: 1.3, ovni: 1.1, tomcat: 1.1, a10: 1.5, spitfire: 1.1, stuka: 1.5, mustang: 1.1, corsair: 1.2, f16: 1, mig29: 1,
  pillan: 1.4, zero: 1.1, hurricane: 1.3, bf109: 1.1, p38: 1.2, mosquito: 1.3, a37: 1.3, a4: 1.3, f5: 1, mig21: 1, harrier: 1.2,
  mirage: 1, gripen: 1, rafale: 1, typhoon: 1, f35: 1.1, carton: 1.5,
};
/** How each plane sounds in a dive: the Stuka's siren, the Corsair's whistle, props screaming, jets roaring. */
const PICADA_CLASE: Record<ModeloAvion, AB.ClasePicada> = {
  avioneta: 'helice', caza: 'jet', bombardero: 'helice', raptor: 'jet', sukhoi: 'jet', b2: 'jet', ovni: null,
  tomcat: 'jet', a10: 'jet', spitfire: 'helice', stuka: 'sirena', mustang: 'helice', corsair: 'silbo', f16: 'jet', mig29: 'jet',
  pillan: 'helice', zero: 'helice', hurricane: 'helice', bf109: 'helice', p38: 'helice', mosquito: 'helice', a37: 'jet', a4: 'jet',
  f5: 'jet', mig21: 'jet', harrier: 'jet', mirage: 'jet', gripen: 'jet', rafale: 'jet', typhoon: 'jet', f35: 'jet', carton: null,
};
// Enemy missiles carry their type (misiles.ts); the player's are plain rockets.
/** Missiles let go together share one salvo group, so they never blow each other up. */
function unaSalva(ms: MS.MisilEnemigo[]): MS.MisilEnemigo[] {
  for (const m of ms) m.grupo = ms[0].grupo;
  return ms;
}

type Shot = ({ m: Misil; enemy: false; tgt: null; trail: number } | { m: MS.MisilEnemigo; enemy: true; tgt: Movil | null; trail: number; dueno?: object }) & {
  estela?: E.Estela;
  /** Stable id for its chase sound, and whether its near-miss whoosh already played. */
  id?: number;
  pasada?: boolean;
  /** Seconds the plane has been outrunning it, and whether it gave up. */
  cola?: number;
  gap?: number;
  /** Boomerang missiles (the carrier's): loops left to come back after a miss, and the loop in progress. */
  vueltas?: number;
  girando?: number;
  /** Passed within a hair of the plane, and whether the «¡Uf!» was paid. */
  cerca?: boolean;
  uf?: boolean;
  /** The player's missile homes on this target when it was fired with a lock. */
  lock?: Fijable;
  gap2?: number;
  perdido?: boolean;
  /** The player's missile: which one of the plane's kit. Enemy seekers: already rolled against stealth. */
  k?: HG.KitMisil;
  sigilo?: boolean;
  /** A spent enemy missile falling under gravity. */
  cae?: boolean;
  /** Enemy seeker: timer for its next look at flares already in the air. */
  mira?: number;
  /** The player's missile: got its target over the datalink; seeker scan timer. */
  enlace?: boolean;
  busca?: number;
  /** The player's unguided rocket: phase of its wobble. */
  bam?: number;
  /** Enemy missile: its firework burst already went off; its telegraph (fuse, dive, climb) already sounded. */
  estallo?: boolean;
  avisado?: boolean;
};
/** A falling bomb of the player's, with its load; bomblets are the cluster's children. */
type BombaJ = Bomba & { tipo: BombaTipo; sub?: boolean; rebotes?: number };
/** Burning phosphorus on the ground or a drifting gas cloud: hurts what's inside for a while. */
type Zona = { tipo: 'fuego' | 'gas' | 'hielo' | 'emp'; x: number; y: number; r: number; t: number; vida: number; tick: number };
/** A gun round: its gun's look `k`, and whether it's a tracer or a plain ball round. */
type Bala = Cuerpo & { life: number; d: number; g: number; c: HG.KitMetralla['color']; k: HG.Trazadora; tr: boolean };
let shotIds = 0;

// Trail style per missile type, shortened a little so phones keep 60 fps.
// The player's missiles each bring their kit's own trail.
const trailStyles = new Map<string | E.EstiloEstela, E.EstiloEstela>();
const trailStyle = (sh: Shot) => {
  const bumeran = sh.enemy && sh.vueltas !== undefined;
  const propia = !sh.enemy ? sh.k?.estela ?? E.ESTELA_JUGADOR : null;
  // Each enemy type (and tint: the turquoise butterfly) has its own trail style object.
  const key = bumeran ? 'bumeran' : sh.enemy ? MS.estelaDe(sh.m) : propia!;
  let st = trailStyles.get(key);
  if (!st) {
    // Margarita's boomerangs leave a white-and-yellow trail of their own.
    const base = bumeran
      ? { ...MS.MISILES.buscador.estela, nucleo: '#ffffff', brillo: '#ffe048', humo: '#fff6c8' }
      : sh.enemy ? MS.estelaDe(sh.m) : propia!;
    // The long-range ones (Phoenix, cruise) keep their longer trail; glitter tails (comet, shooting star) too.
    st = { ...base, largo: Math.min(base.largo + 8, sh.enemy ? (base.brillos ? 42 : 32) : Math.max(38, base.largo)) };
    trailStyles.set(key, st);
  }
  return st;
};
type Shell = Cuerpo & { fuse: number };
type Puff = Cuerpo & { r: number; life: number; dark: boolean };
type Shard = Cuerpo & { c: string };
/** What the end-of-wave card shows. */
export type Resumen = {
  oleada: number; enemigos: number; puntos: number; tiempo: number; pescado: number; aviones: number;
  /** The map the plane flies off to after this card, if any. */
  destino: '' | Mapa;
  /** The wave's mini-mission and whether it was done; what comes next. */
  mision: string; cumplida: boolean; siguiente: string;
  /** A verified local fact about the place, for the card. */
  dato: string;
  /** Planes or bombs this wave unlocked in the hangar. */
  nuevos?: string[];
  /** The resupply for clearing the wave: rounds of each weapon handed over (3 = full racks). */
  abasto?: number;
};
/** A small optional goal for the current wave. */
type MisionId = 'despensa' | 'combo3' | 'misiles' | 'cazas' | 'piezas';
type Mision = { id: MisionId; texto: string; meta: number; prog: number; hecha: boolean; fallida: boolean };
/** Contextual hints, each shown until the player has done it twice. */
type PistaId = 'girar' | 'disparar' | 'fijar' | 'bengala' | 'nitro';
const PISTAS_KEY = 'vuelo-pistas';
function readPistas(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(PISTAS_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
/** Something the player's missiles can lock on to: where it is and whether it's still alive. */
type Fijable = { pos: () => Movil; vivo: () => boolean; r: number };
type Crate = Cuerpo & { landed: number };
type Pop = { x: number; y: number; t: number; text: string; c: string };
type Junk = Cuerpo & { kind: 'chancla' | 'tomate' | 'macetero'; spin: number; fuse: number };
type Say = { text: string; t: number; x: number; y: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/* ── Pressure: the one difficulty dial ───────────────────────────────────── */

/** Where the pressure tops out, and how low the silent help can pull it on the first waves. */
export const PRESION_MAX = 3.2;
export const PRESION_MIN = 0.88;
/** Most fighters one wave brings in all (the wave's own plus the extras): past this a wave only gets longer, not harder. */
const CAZAS_POR_OLEADA = 16;
/**
 * How hard the game pushes back, as ONE number: 1 on the first wave with a bare
 * home plane, about 2 around wave 12–15, up to PRESION_MAX late with everything
 * bought. It grows with the wave (+7 % each) AND with how strong the player
 * has become (`poder` 0…1: ⭐ upgrades bought, slots won from balloons, a
 * better plane out of the hangar: up to +35 %), and the silent help after
 * losing planes (`ayuda` 0…1) eases it up to 12 %, less every wave and not at
 * all from wave 13 on.
 *
 * Everything that scales the enemy reads this (inside the game: `presion()`),
 * so there is one curve to tune: vehicle toughness, their rate of fire and
 * speed, the mix of the convoy and how many fighters come.
 */
export function factorPresion(oleada: number, poder = 0, ayuda = 0): number {
  const w = Math.max(0, oleada - 1);
  const alivio = 1 - 0.12 * clamp(ayuda, 0, 1) * Math.max(0, 1 - w / 12);
  return clamp((1 + 0.07 * w) * (1 + 0.35 * clamp(poder, 0, 1)) * alivio, PRESION_MIN, PRESION_MAX);
}
/**
 * Keeps in `a` only what passes `ok`, in place (same order, `ok` called once
 * per item): the per-substep clean-ups (~20 lists, 120 times a second) used to
 * build a fresh array each with `.filter`, all garbage a moment later.
 */
function quedar<T>(a: T[], ok: (x: T) => boolean) {
  let n = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    if (ok(x)) {
      if (n !== i) a[n] = x;
      n++;
    }
  }
  if (n !== a.length) a.length = n;
}

/* ── Saved game ──────────────────────────────────────────────────────────── */

// The game in progress is kept in localStorage so a visit later picks it up
// where it was: pilot, wave, score, planes, damage, pantry, the boss's visits
// and the craters dug in the ground. A wave in progress restarts from its start.
const SAVE_KEY = 'vuelo-partida';
export type SavedGame = {
  v: 1;
  /** Old saves have the pilot's home plane here ('caza' for Dui…): readSave turns it into the pilot. */
  pilot: Piloto;
  wave: number;
  score: number;
  kills: number;
  lives: number;
  lost: Parte[];
  meta: number;
  bossFor: number;
  bossCount: number;
  jefeFor?: number;
  craters: [number, number, number][];
  cap?: Record<Arma, number>;
  /** Written by hard mode (racks of 1): without it, `cap` comes from an old save and is ignored. */
  duro?: true;
  /**
   * Economy version. 2 = scarcity: `cap` holds only the plane's own load plus
   * slots won from balloons (never above CAP_MAX), and `mun`/`coraza` are kept.
   * Missing = an older hard-mode save, whose `cap` also counted one slot per
   * «munición» level: start() takes those back out.
   */
  eco?: 2;
  /** Rounds in each rack when the wave began (missing: full racks). */
  mun?: Record<Arma, number>;
  /** Armour plates left (missing: as many as the «salud» level). */
  coraza?: number;
  /** Times this game has already been picked up after losing (missing: 0). */
  continuaciones?: number;
  bridges?: [number, number][];
  mapa?: Mapa;
  puntosMejora?: number;
  niv?: Record<Mejorable, number>;
  enValpo?: boolean;
  avion?: ModeloAvion;
  bomba?: BombaTipo;
  at: number;
};

export function readSave(): SavedGame | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const g = JSON.parse(raw) as SavedGame;
    if (g && g.bomba !== undefined && !(g.bomba in HG.BOMBAS)) g.bomba = undefined;
    const pilot = pilotoGuardado(g?.pilot);
    if (!pilot) return null;
    g.pilot = pilot;
    if (g.v !== 1 || (g.avion !== undefined && !HG.HANGAR.some((p) => p.id === g.avion)) || !(g.wave >= 1) || !(g.lives >= 1) || !(g.meta >= 1)) return null;
    // A damaged save (lists that aren't lists, a map that no longer exists) would
    // throw when the game is rebuilt from it, and «Continuar» would never work again.
    if (!Array.isArray(g.lost) || !Array.isArray(g.craters) || (g.bridges !== undefined && !Array.isArray(g.bridges))) return null;
    if (g.mapa !== undefined && !(['valle', 'oceano', 'valparaiso', 'tormenta'] as Mapa[]).includes(g.mapa)) g.mapa = undefined;
    return g;
  } catch {
    return null;
  }
}
function writeSave(g: SavedGame | null) {
  try {
    if (g) localStorage.setItem(SAVE_KEY, JSON.stringify(g));
    else localStorage.removeItem(SAVE_KEY);
  } catch {
    /* private mode: nothing to keep */
  }
}

function readBest() {
  try {
    return Number(localStorage.getItem('vuelo-record')) || 0;
  } catch {
    return 0;
  }
}
function writeBest(v: number) {
  try {
    localStorage.setItem('vuelo-record', String(v));
  } catch {
    /* private mode */
  }
}

/* ── The game ────────────────────────────────────────────────────────────── */

export type Vuelo = ReturnType<typeof createVuelo>;

export function createVuelo(canvas: HTMLCanvasElement, box: HTMLElement, hooks: { onHud: (h: Hud) => void; onOver: (r: Result) => void; onJefeVencido?: (tipo: JF.TipoJefe) => void }) {
  /**
   * The context everything is drawn on. At dusk and at night the world in front
   * of the backdrop (units, effects, smoke, splashes, the plane) is drawn on
   * `frente` instead and graded to the hour's light, then laid on the screen
   * and lit by the lights (luces.ts). See draw().
   */
  // Opaco: el cielo cubre todo el lienzo en cada cuadro, así el navegador no
  // mezcla el lienzo con la página. (Sin `desynchronized`: el lienzo lleva el
  // HUD encima y un transform CSS en cada cambio de zoom, que lo sacan del
  // camino de baja latencia y en algunos Android lo hacen parpadear.)
  const gPantalla = canvas.getContext('2d', { alpha: false })!;
  /*
   * At the farthest zoom the canvas holds fewer pixels than the art (r < 1): drawImage there
   * must filter, or it keeps one art pixel of every two and sprites flicker. Every drawing
   * module turns smoothing off for crisp pixels, so this context keeps it on while that zoom
   * lasts (fit() sets `suaveLejos`); at every other zoom it behaves as before.
   */
  let suaveLejos = false;
  {
    const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'imageSmoothingEnabled');
    if (d?.get && d.set) {
      const get = d.get, set = d.set;
      Object.defineProperty(gPantalla, 'imageSmoothingEnabled', {
        configurable: true,
        get() { return get.call(this); },
        set(v: boolean) { set.call(this, v || suaveLejos); },
      });
    }
  }
  let g = gPantalla;
  const frente = document.createElement('canvas');
  const gFrente = frente.getContext('2d')!;
  /** Smoothed hour light: 0 = day … 1 = night (dusk ≈ 0.5); `tardeK` = how much dusk. */
  let nocheK = 0;
  let tardeK = 0;
  let tLuz = 0;
  let dtLuz = 0;
  /** Cross-fade of the backdrop when the hour changes: the old sky, frozen, fades out over the new one. */
  const fundido = document.createElement('canvas');
  let fundidoT = 0;
  let temaPrevio: Theme | null = null;
  const FUNDIDO = 1.4;
  // `levels` are the zoom steps (whole-number pixel scales), `zi` the current one.
  /** `sinLejos`: the quality governor (see the loop) dropped the 1/3 zoom on a struggling phone. */
  /** `arriba`: CSS px taken by the HUD bar along the top edge (the radar sits right under it). */
  /**
   * `derecha`: CSS px along the right edge covered by the thumb buttons (phones), so the
   * camera frames the plane in the free part. `radar`: CSS px of the slot the HUD bar keeps
   * for the radar on phones (its top-right corner), or null to use the default corner.
   */
  /** `auto`: extra steps out from the auto zoom (0 or 1); `autoOn`: the setting. */
  /** `rx`, `ry`: real canvas pixels per virtual pixel (1, or less when the quality governor lowers the resolution). */
  const view = { vw: 400, vh: 240, s: 2, levels: [2], zi: 0, zb: 0, touch: false, want: 1, sinLejos: false, arriba: 64, derecha: 0, radar: null as { x: number; y: number } | null, auto: 0, autoOn: true, rx: 1, ry: 1 };
  let autoZoomT = 0;
  /** Auto zoom: the speed step (0/1, with hysteresis) and how long it has wanted to come back in. */
  let autoVel = 0, autoCalma = 0;
  /**
   * A fighter, or a missile after me, near the edge of what the player's own zoom shows
   * (beyond 40% of the half-view from the plane, within ~1.1 views): worth stepping out
   * for. Measured against that base view, not the zoomed-out one, so stepping out
   * doesn't by itself end the reason to.
   */
  function peligroAlBorde(p: { x: number; y: number }) {
    const base = view.levels[view.zb] ?? view.s;
    const hx = (view.vw * view.s) / base / 2, hy = (view.vh * view.s) / base / 2;
    const cerca = (x: number, y: number) => {
      const dx = Math.abs(x - p.x), dy = Math.abs(y - p.y);
      return dx < hx * 2.2 && dy < hy * 2.2 && (dx > hx * 0.8 || dy > hy * 0.8);
    };
    for (const f of s.fighters) if (cerca(f.a.x, f.a.y)) return true;
    for (const sh of s.shots) if (sh.enemy && sh.tgt === p && sh.m.t >= 0 && cerca(sh.m.x, sh.m.y)) return true;
    return false;
  }
  /*
   * Adaptive quality, from full to lightest. The canvas resolution goes down
   * first (`css`: most real canvas pixels per CSS pixel; on a phone the GPU
   * fills every one of them each frame, so it is the biggest lever), then the
   * storm's rain (`lluvia`) thins out, then, only at the two lowest steps,
   * the throwaway bits of the blasts (`fx`: extra sparks, embers, smoke
   * puffs), and last (phones only, as before) the 1/3 zoom is taken off the
   * list (`lejos`). Missile trails and their colourful sparks are never
   * touched. Phones start at step 1 (canvas at most 2 px per CSS px);
   * computers at 0 (as sharp as the screen allows).
   */
  const NIVELES: { css: number; fx: number; lluvia: number; lejos: boolean }[] = [
    { css: Infinity, fx: 1, lluvia: 1, lejos: true },
    { css: 2, fx: 1, lluvia: 1, lejos: true },
    { css: 1.6, fx: 1, lluvia: 0.8, lejos: true },
    { css: 1.3, fx: 1, lluvia: 0.6, lejos: true },
    { css: 1, fx: 0.7, lluvia: 0.45, lejos: true },
    { css: 1, fx: 0.7, lluvia: 0.45, lejos: false },
  ];
  const N_MUESTRAS = 120;
  /**
   * The governor's state (see `gobernar`): the step in use, the lowest step
   * allowed (`piso`), and the last frames' intervals and work times (ms) in a
   * ring. `fijo` ≥ 0 pins a step (dev hook, benchmarks).
   */
  const calidad = {
    nivel: 0,
    piso: 0,
    fijo: -1,
    fijoVisto: -1,
    iv: new Float32Array(N_MUESTRAS),
    tr: new Float32Array(N_MUESTRAS),
    tmp: new Float32Array(N_MUESTRAS),
    n: 0,
    i: 0,
    evalT: 0,
    cambioT: 0,
    subidaT: -1e9,
    /** Until when (performance.now) each step is off limits after a step up to it didn't hold. */
    bloqueo: new Float64Array(NIVELES.length),
    espera: 30000,
    /** p90 of the frame work (ms): the frame has room to paint the coming sky ahead when it's low. */
    trabajoP90: 99,
    /**
     * Phones that miss 60 fps even at the lightest step draw every other frame: a
     * steady 30 reads smoother than an uneven 35–50, and halves the work.
     */
    medio: false,
  };
  try {
    const q = Number(localStorage.getItem('vuelo-calidad'));
    if (q >= 0 && q < NIVELES.length) calidad.nivel = Math.floor(q);
  } catch {
    /* private mode */
  }
  /**
   * Most real canvas pixels per CSS pixel at the current step: never more than
   * the screen has (the top step used to be unbounded, so at the far zooms a
   * computer drew up to 16× the pixels it showed: 5760×3600 at 1/4 zoom).
   */
  function pxPorCss() {
    return Math.min(NIVELES[calidad.nivel].css, Math.max(1, window.devicePixelRatio || 1));
  }
  /** Moves to step `n` (clamped to what this device allows) and applies it. */
  function aplicarCalidad(n: number) {
    n = clamp(Math.round(n), calidad.piso, view.touch ? NIVELES.length - 1 : NIVELES.length - 2);
    const antes = NIVELES[calidad.nivel], q = NIVELES[n];
    calidad.nivel = n;
    VFX.fijarDensidad(q.fx);
    if (view.sinLejos !== !q.lejos) {
      view.sinLejos = !q.lejos;
      zoomSuave(() => fit());
      s.hudKey = '';
    } else if (antes.css !== q.css) fit();
    try {
      localStorage.setItem('vuelo-calidad', String(n));
    } catch {
      /* private mode */
    }
  }
  mapaActual = 'valle';
  resetHeights();
  // San Antonio's ground (hills, houses, the port) is toned down once, so the
  // enemies driving and flying over it stand out.
  const valleStrip = A.groundStrip(LEVEL, ground, PANTRY);
  // Its windows and street lamps, for dusk and night (found before toning down).
  const lucesValle0 = lucesDeSuelo(valleStrip.canvas);
  apagarLienzo(valleStrip.canvas, { desat: 0.28, velo: 0.05, oscuro: 0.08 });
  const copiaLienzo = (c: HTMLCanvasElement, d?: HTMLCanvasElement) => {
    const o = d ?? document.createElement('canvas');
    o.width = c.width;
    o.height = c.height;
    const og = o.getContext('2d')!;
    og.clearRect(0, 0, o.width, o.height);
    og.drawImage(c, 0, 0);
    return o;
  };
  /** The lit windows of the ground strip in use (craters punch holes in them too), or null at sea. */
  let lucesSuelo: LucesSuelo | null = { ...lucesValle0, a: copiaLienzo(lucesValle0.a), b: copiaLienzo(lucesValle0.b), brillo: copiaLienzo(lucesValle0.brillo) };
  const lucesValle = lucesSuelo;
  let strip = valleStrip;
  // An untouched copy, to repaint the ground when a new game starts.
  const pristine = document.createElement('canvas');
  pristine.width = strip.canvas.width;
  pristine.height = strip.canvas.height;
  pristine.getContext('2d')!.drawImage(strip.canvas, 0, 0);
  let sg = strip.canvas.getContext('2d')!;
  let marStrip: { canvas: HTMLCanvasElement; top: number } | null = null;
  let valpoStrip: { canvas: HTMLCanvasElement; top: number } | null = null;

  /** The worst craters of each map's last visit: they're still smoking when we come back (vida.ts). */
  const cicatrices: Partial<Record<Mapa, [number, number, number][]>> = {};
  /** The life on the ground is cast for this map and wave (recast when either changes). */
  let vidaDe = -1;
  /** The plane on screen, for its shadow and glory on the sea of clouds (fondo.ts). */
  const avionFondo = { x: 0, y: 0 };
  const opVida: VD.OpcionesVida = { mapa: 'valle', cam: 0, vw: 0, vh: 0, yTop: 0, sy: (a: number) => a, suelo: (x: number) => ground(x), t: 0, quieto: false, noche: 0, avionX: 0, avionY: 0, peligros: [] };

  /** Switches the terrain, the painted strip and the backdrop to a map. */
  function cambiarMapa(m: Mapa) {
    if (s.craters.length && s.mapa !== m) cicatrices[s.mapa] = VD.peoresCrateres(s.craters);
    mapaActual = m;
    s.mapa = m;
    resetHeights();
    // Blood from the last map lay on its hills: on a new terrain it would hang in mid-air.
    GR.limpiar(s.sangre);
    if (m === 'oceano') {
      // A new voyage starts off San Antonio again.
      s.enValpo = false;
      s.costa = 0;
    }
    if (m === 'oceano' || m === 'tormenta') {
      // The storm is over the open sea, hidden under a floor of dark cloud.
      marStrip ??= OC.aguaStrip(LEVEL, ground, PANTRY);
      strip = marStrip;
      lucesSuelo = null;
    } else if (m === 'valparaiso') {
      // Painted fresh on every visit, so old craters don't linger on the hillside.
      valpoStrip = VP.valpoStrip(LEVEL, ground, PANTRY);
      lucesSuelo = lucesDeSuelo(valpoStrip.canvas);
      // The busy hillside, toned down once (it used to cost a full-screen blend every frame).
      apagarLienzo(valpoStrip.canvas, { desat: 0.24, velo: 0.04, oscuro: 0.06 });
      strip = valpoStrip;
    } else {
      strip = valleStrip;
      strip.canvas.getContext('2d')!.clearRect(0, 0, strip.canvas.width, strip.canvas.height);
      strip.canvas.getContext('2d')!.drawImage(pristine, 0, 0);
      copiaLienzo(lucesValle0.a, lucesValle.a);
      copiaLienzo(lucesValle0.b, lucesValle.b);
      copiaLienzo(lucesValle0.brillo, lucesValle.brillo);
      lucesSuelo = lucesValle;
    }
    sg = strip.canvas.getContext('2d')!;
    // Where the last visit's bombs fell, the ground is still scorched.
    const cic = cicatrices[m];
    if (cic && (m === 'valle' || m === 'valparaiso')) VD.chamuscar(sg, strip.top, cic, ground);
    vidaDe = -1;
    filaBajo = filaDeFondo(strip.canvas, m !== 'valle');
    s.craters = [];
    s.bridges = [];
  }
  /**
   * What shows under the ground strip: one row per world x with the most common
   * colour of the strip's bottom rows (no polka dots), stretched down. So the
   * dirt, the port's concrete, the beach or the cerros each continue below
   * with their own colour, with no seam. `uniforme`: one colour for the whole
   * row (the commonest), for strips whose bottom is busy (Valparaíso's houses, the pier's piles).
   */
  function filaDeFondo(cv: HTMLCanvasElement, uniforme = false) {
    const N = 6;
    const W = cv.width;
    const src = cv.getContext('2d')!.getImageData(0, cv.height - N, W, N).data;
    const fila = document.createElement('canvas');
    fila.width = W;
    fila.height = 1;
    const fg = fila.getContext('2d')!;
    const out = fg.createImageData(W, 1);
    const o = new Uint32Array(out.data.buffer);
    const v = new Uint32Array(src.buffer);
    for (let x = 0; x < W; x++) {
      let best = v[(N - 1) * W + x];
      let bestN = 0;
      for (let i = 0; i < N; i++) {
        const c = v[i * W + x];
        let n = 0;
        for (let j = 0; j < N; j++) if (v[j * W + x] === c) n++;
        if (n > bestN && c >>> 24 === 255) {
          best = c;
          bestN = n;
        }
      }
      o[x] = best | 0xff000000;
    }
    if (uniforme) {
      const cuenta = new Map<number, number>();
      let moda = o[0];
      for (let x = 0; x < W; x++) {
        const n = (cuenta.get(o[x]) ?? 0) + 1;
        cuenta.set(o[x], n);
        if (n > (cuenta.get(moda) ?? 0)) moda = o[x];
      }
      o.fill(moda);
    }
    fg.putImageData(out, 0, 0);
    return fila;
  }
  let filaBajo: HTMLCanvasElement | null = filaDeFondo(valleStrip.canvas);
  /** Splash columns where things hit the sea: screen-independent, world coords. */
  const splashes: { x: number; t: number }[] = [];
  /** Where the magic sea is stirred this frame (reused, not rebuilt each frame). */
  const agitados: number[] = [];
  /** Everything that meets the sea: spouts, columns, domes, foam, duds sinking, bubbles, wrecks (agua.ts). */
  const mar = AG.crearMar();
  // A dud with a delayed fuse goes off down there: a dome heaves up and the blast reaches the surface.
  mar.alDetonar = (x, prof, tipo) => {
    if (!sobreMar(x)) return;
    const antes = s.golpeBomba;
    s.golpeBomba = tipo === 1;
    try {
      blast(x, OC.NIVEL_MAR - Math.min(10, prof), tipo === 1 ? FA.ENERGIA.bombaJugador : FA.ENERGIA.misilJugador, 'jugador', tipo === 1 ? 4 : 2.5);
    } finally {
      s.golpeBomba = antes;
    }
  };
  /** A bomb into open sea: some are duds that sink, some go off down there a moment later. True when handled. */
  function bombaAlAgua(b: BombaJ): boolean {
    if (!sobreMar(b.x) || b.y > ground(b.x) + 2 || (s.mapa === 'tormenta' && s.despeje <= 0)) return false;
    if (b.tipo !== 'comun' && b.tipo !== 'guiada' && !(b.tipo === 'racimo' && b.sub) && b.tipo !== 'rebote') return false;
    if (s.cars.some((c) => Math.abs(b.x - c.x) < A.VEH_LOOK[c.kind].w / 2 + 6)) return false;
    const r = Math.random();
    if (r > 0.42) return false;
    const mecha = r < 0.16 ? 0 : rand(0.7, 1.3);
    AG.hundir(mar, b.x, b.vx, b.vy, 1, 7, b.sub ? '#7a7a6a' : '#5a6a5a', mecha);
    VFX.salpicar(s.fx, b.x, OC.NIVEL_MAR, 1.6, still || s.calma);
    if (splashes.length < 30) splashes.push({ x: b.x, t: 0.1 });
    if (!s.attract) AB.salpicadura(panOf(b.x), 1.6);
    if (s.mode === 'play' && !b.sub) pop(b.x, OC.NIVEL_MAR + 14, mecha ? '¡Carga de profundidad!' : 'glu glu…', '#9ad8ff');
    return true;
  }
  /**
   * Some missiles that hit open water don't go off: a plume, a plop, and they sink.
   * True when this one was a dud (the caller skips the blast).
   */
  function fallaEnAgua(x: number, y: number, vx: number, vy: number, largo: number, color: string): boolean {
    if (!sobreMar(x) || (s.mapa === 'tormenta' && s.despeje <= 0) || Math.abs(y - OC.NIVEL_MAR) > 24 || Math.random() > 0.3) return false;
    if (splashes.length < 30) splashes.push({ x, t: 0.1 });
    VFX.salpicar(s.fx, x, OC.NIVEL_MAR, 1.4, still || s.calma);
    if (!s.attract) AB.salpicadura(panOf(x), 1.2);
    // Nose down into the water it keeps some of its dive angle, tips over and sinks, trailing bubbles (agua.ts).
    AG.hundir(mar, x, vx, vy, 0, largo, color);
    if (s.mode === 'play') pop(x, OC.NIVEL_MAR + 14, 'glu glu…', '#9ad8ff');
    return true;
  }
  /** Scratch canvas to tint a sinking plane blue. */
  const aguaTinte = Object.assign(document.createElement('canvas'), { width: 80, height: 60 });
  /** True over open sea (not the island). */
  const sobreMar = (x: number) => (mapaActual === 'oceano' || mapaActual === 'tormenta') && x > ISLA;
  let chapoteoT = 0;
  let rozarT = 0;
  /** A small spout where a bullet or a pellet hits the water, with a quiet plop now and then. */
  function chapoteo(x: number, fuerza: number) {
    VFX.salpicar(s.fx, x, OC.NIVEL_MAR, fuerza, still || s.calma);
    if (splashes.length < 30 && Math.random() < 0.35) splashes.push({ x, t: 0.45 });
    if (!s.attract && chapoteoT <= 0) {
      chapoteoT = 0.12;
      AB.salpicadura(panOf(x), 0.4);
    }
  }

  /** Digs a round crater into the terrain and the painted ground strip. */
  function crater(x: number, y: number, r: number, log = true) {
    r = Math.round(r);
    if (r < 3 || x < PANTRY.x1 + 20) return;
    // The sea doesn't dig: it splashes.
    if (mapaActual === 'oceano' || mapaActual === 'tormenta') {
      if (splashes.length < 30) splashes.push({ x, t: 0 });
      VFX.salpicar(s.fx, x, OC.NIVEL_MAR, Math.min(3, r / 6), still || s.calma);
      if (!s.attract) AB.salpicadura(panOf(x), Math.min(4, r / 5));
      return;
    }
    if (log && s.craters.length < 400) s.craters.push([Math.round(x), Math.round(y), r]);
    const row = (alt: number) => strip.top - alt;
    sg.globalCompositeOperation = 'destination-out';
    D.disc(sg, x, row(y), r, '#000');
    sg.globalCompositeOperation = 'source-over';
    // No lit window floating over the hole.
    if (lucesSuelo) {
      for (const c of [lucesSuelo.a, lucesSuelo.b]) {
        const cg = c.getContext('2d')!;
        cg.globalCompositeOperation = 'destination-out';
        D.disc(cg, x, row(y), r + 1, '#000');
        cg.globalCompositeOperation = 'source-over';
      }
      const bg = lucesSuelo.brillo.getContext('2d')!;
      bg.globalCompositeOperation = 'destination-out';
      D.disc(bg, Math.round(x / 2), Math.round(row(y) / 2), Math.ceil(r / 2) + 2, '#000');
      bg.globalCompositeOperation = 'source-over';
    }
    for (let xi = Math.max(0, Math.round(x - r)); xi <= Math.min(LEVEL, Math.round(x + r)); xi++) {
      const dx = xi - x;
      const bottom = y - Math.sqrt(Math.max(0, r * r - dx * dx));
      // Craters stay shallow enough for the mice to drive out of.
      if (HEIGHTS[xi] > bottom) HEIGHTS[xi] = Math.max(4, bottom, baseAt(xi) - 18);
      // A scorched rim of deep dirt along the new surface.
      const h = Math.round(HEIGHTS[xi]);
      // The disc may have cut below the capped floor: fill that back with deep earth.
      const hueco = row(Math.round(bottom)) - (row(h) + 3);
      if (hueco > 0) A.R(sg, xi, row(h) + 3, 1, hueco + 1, P.d1);
      A.R(sg, xi, row(h), 1, 1, P.d0);
      A.R(sg, xi, row(h) + 1, 1, 2, P.d1);
    }
  }
  const input: Controls = { x: 0, y: 0, gas: 0, fire: false, bomb: false, flare: false, gun: false, nuke: false, tonel: false };
  /** Physical keys held (e.code), so ← and A held together don't let go of each other. */
  const keys = new Set<string>();

  const s = {
    mode: 'demo' as 'demo' | 'play' | 'over',
    paused: false,
    t: 0,
    spec: HG.especDe('avioneta') as PlaneSpec,
    piloto: 'lulu' as Piloto,
    bomba: 'comun' as BombaTipo,
    zonas: [] as Zona[],
    plane: FV.nuevoAvion('avioneta', 240, 120, true) as Avion,
    hp: 0,
    inv: 0,
    dead: false,
    deadT: 0,
    lives: LIVES,
    lost: [] as Parte[],
    smokeT: 0,
    combo: 0,
    /** Sky chosen by the player, or 'auto' (it changes with every wave). */
    themePick: 'auto' as Theme | 'auto',
    ckScore: 0,
    ckKills: 0,
    stuckT: 0,
    stallT: 0,
    hurtFlash: 0,
    stolenT: 0,
    chip: 0,
    comboT: 0,
    hitStop: 0,
    audioOn: false,
    ammo: 0,
    reloadT: 0,
    fireT: 0,
    bombT: 0,
    flares: 3,
    /** Weapon slots (grow with reward balloons) and bombs in the bay. */
    cap: { misil: 1, bomba: 1, bengala: 1 } as Record<Arma, number>,
    /** Rounds in each rack when the wave began: what a resumed game gets back. */
    ckMun: { misil: 1, bomba: 1, bengala: 1 } as Record<Arma, number>,
    /** Times this game has been picked up again after losing (CONTINUACIONES_MAX at most). */
    continuaciones: 0,
    bombAmmo: 2,
    bombReloadT: 0,
    /** Reward balloons: tied to enemies (by id) and floating free. */
    carPrize: new Map<number, Premio>(),
    airPrize: new Map<number, Premio>(),
    prizes: [] as (Cuerpo & { kind: Premio; hielo?: number })[],
    flareT: 0,
    flareCd: 0,
    flareWasDown: false,
    camX: 0,
    /** Altitude shown at the bottom of the play area: the camera climbs with the plane. */
    camY: 0,
    shake: 0,
    score: 0,
    best: readBest(),
    kills: 0,
    wave: 0,
    meta: META_MAX,
    queue: [] as VehiculoTipo[],
    spawnT: 0,
    phase: 'break' as 'break' | 'wave',
    breakT: 0,
    banner: '',
    warnT: 0,
    warn: false,
    overT: 0,
    reason: 'avion' as Result['reason'],
    cars: [] as Car[],
    shots: [] as Shot[],
    bombs: [] as BombaJ[],
    bullets: [] as Bala[],
    heat: 0,
    hot: false,
    gunT: 0,
    gunWasDown: false,
    /** Rounds fired (which barrel, which round is a tracer) and the muzzle flash still showing, s. */
    gunN: 0,
    bocaT: 0,
    mapa: 'valle' as Mapa,
    /** Along the coast at sea: 0 off San Antonio … 1 at Valparaíso; seconds sailed. */
    costa: 0,
    viaje: 0,
    enValpo: false,
    transT: 0,
    /** Silent help 0…1: rises when planes are lost, eases off on clean waves. */
    ayuda: 0,
    deathsWave: 0,
    slowT: 0,
    lastHit: 'misil' as 'misil' | 'bala' | 'suelo' | 'jefe' | 'choque',
    mision: null as Mision | null,
    wavePrizes: 0,
    waveSize: 0,
    pistas: readPistas(),
    pista: '' as '' | PistaId,
    usos: { girar: 0, disparar: 0, fijar: 0, bengala: 0, nitro: 0 } as Record<PistaId, number>,
    calma: false,
    /** «Modo GORE» (opt-in): blood, stains and mice blown to pieces (gore.ts). Survives new games. */
    gore: false,
    sangre: GR.crearGore(),
    /** Turns off the backdrop filter (debug / preference). */
    sinFiltro: false,
    /** Ice on the plane 0…1 near the top of the sky; at 1 the controls freeze until it thaws. */
    hielo: 0,
    /** Ground-proximity 0…1 (diving fast and low), for the alerts. */
    terrenoK: 0,
    /** Aerobatics: the barrel roll in progress (s), its cooldown, and the loop counter (rad). */
    tonelT: 0,
    tonelCd: 0,
    tonelUlt: -9,
    /** Loops flown in a row without downing anything: each one pays less (200, 100, 50, 0). */
    rizosSeguidos: 0,
    giroAcc: 0,
    giroQuieto: 0,
    tonelWasDown: false,
    /** ⭐ upgrade points and the levels bought; the shop holds the break open while it's up. */
    puntosMejora: 0,
    niv: { dano: 0, salud: 0, defensa: 0, municion: 0 } as Record<Mejorable, number>,
    coraza: 0,
    tienda: false,
    /** The mothership came because the plane lingered in space (not the level's boss). */
    jefeEspacio: false,
    /** Seconds the plane has been far below the UFOs: after a while they leave. */
    lejosT: 0,
    /** Bumped on every new game: deferred effects from an older one are dropped. */
    gen: 0,
    /** A new game starts at home: the pilot walks out and climbs in, then the player takes off from the runway. */
    despegue: '' as '' | 'subiendo' | 'pista',
    despT: 0,
    /** Seconds after lift-off with the nose held up and no ground crash. */
    gracia: 0,
    vrAvisado: false,
    gritoT: 0,
    /** Storm: seconds to the next strike, the bolt in progress, the sky flash. */
    rayoT: 6,
    rayo: null as { x: number; t: number; tope: number } | null,
    relampago: 0,
    /** Nuclear bombs in the hold (from UFOs) and the press edge. */
    nukes: 0,
    nukeWasDown: false,
    cargaSuave: 1,
    congelado: false,
    luces: L.crearLuces(),
    /** Attract mode: the title screen's background, a game flown by an autopilot. */
    attract: false,
    waveStartT: 0,
    resumen: null as Resumen | null,
    nuevos: [] as string[],
    flashMap: 0,
    /** The reveal after a map trip (1 → 0 over a second): the curtain clears off the new place. */
    revelar: 0,
    /** The map to fly off to at the next wave (the nitro trip), if any. */
    toMapa: '' as '' | Mapa,
    boost: '' as '' | Mejora,
    boostT: 0,
    nitroT: 0,
    /** Engine spooling down after braking hard (or cutting the nitro), s left; and whether the brake was already held. */
    enfriaT: 0,
    frenoAntes: false,
    nitroCd: 0,
    /** Nitro heat 0…1: it builds while the nitro burns, like the gun's; full, it locks out until it cools. */
    nitroCalor: 0,
    nitroQuemado: false,
    /** Rapid taps on the throttle before holding it: the stronger super nitro (until it's let go). */
    nitroSuper: false,
    /** Nitro tier from rapid taps before holding: 0 nitro, 1 super, 2 hiper, 3 mega. */
    nitroNivel: 0,
    /** Seconds of auto-brake left after letting go of the nitro. */
    frenoAutoT: 0,
    lockCand: null as Fijable | null,
    lockKey: null as object | null,
    lockT: 0,
    vaporT: 0,
    shells: [] as Shell[],
    /** The player's flares in the air; `cebo` marks the ones of a salvo that can fool a seeker. */
    flareBodies: [] as (Cuerpo & { tipo: HG.BengalaTipo; cebo?: boolean })[],
    puffs: [] as Puff[],
    shards: [] as Shard[],
    crates: [] as Crate[],
    pops: [] as Pop[],
    junk: [] as Junk[],
    /** Explosions, fire, smoke and falling pieces (efectos.ts). */
    fx: VFX.crearEfectos(),
    /** Enemy missiles' firework bursts and the sparkle trails of the small ones (fuegos.ts). */
    fuegos: FU.crearFuegos(),
    craters: [] as [number, number, number][],
    /** Bridges the mice built over craters, [from x, to x]. */
    bridges: [] as [number, number][],
    saveT: 0,
    aereos: [] as AE.Aereo[],
    airQueue: [] as AE.TipoAereo[],
    airT: 0,
    airFlash: new Map<number, number>(),
    ufoMode: new Map<number, number>(),
    airMax: new Map<number, number>(),
    /** Mice of every size on the ground: bikes, foot soldiers, the armoured train, Ratonzilla. */
    gigantes: [] as G.Unidad[],
    fighters: [] as CZ.Caza[],
    fighterQueue: 0,
    /** The one-on-one duel with Margarita's fighter is on: nothing else spawns. */
    duelo: false,
    /** Press edges of missile and bomb, for the dry click when they aren't ready. */
    fireWasDown: false,
    bombWasDown: false,
    /** Pilots who bailed out: popping up, then drifting down under a parachute. */
    /** Bailed-out pilots. `roto`: the canopy was shot to rags and he's falling. */
    eyectados: [] as { x: number; y: number; vx: number; vy: number; t: number; jefa: boolean; roto?: boolean }[],
    /** The mice's radio chatter: who's talking, the line, and how long it's been up. */
    radio: null as { quien: string; texto: string; t: number } | null,
    /** Seconds until a fighter may drop another special-upgrade balloon. */
    especialCd: 0,
    /** Flares the enemy pops to shake off the player's missiles, and each flyer's cooldown (by object). */
    bengalasR: [] as (Cuerpo & { t: number })[],
    bengalaCd: new Map<object, number>(),
    /** Flare bursts each enemy flyer has left (by object, set the first time it needs one): they run out. */
    bengalaStock: new WeakMap<object, number>(),
    /** Guns fired from outside the camera: a blink at that edge of the screen while `t` lasts. */
    avisosBorde: [] as { x: number; y: number; t: number }[],
    /** Phones: the gun fires by itself at whatever is in the sights. */
    autoGun: false,
    /** The storm clears halfway through its wave: 0 = full storm, 1 = clear moonlit night. */
    despeje: 0,
    tormentaTot: 0,
    /** A flare burst in progress: next flare, its timer, and seekers fooled so far. */
    salva: null as { i: number; t: number; enganados: number } | null,
    /** The nuclear bomb on its way down under a parachute. */
    nuke: null as { x: number; y: number; vx: number; vy: number; t: number } | null,
    /** Inside a blast that pays no points (a stray falling missile). */
    sinPremio: false,
    /** Inside a bomb's own blast (the carrier is weak to bombs, not to every big bang). */
    golpeBomba: false,
    /** The plane went into the sea: where it entered, and its heading as it sinks. */
    hundido: null as { x: number; vx: number; ang: number } | null,
    /** Where the last spent missile came down (dev checks). */
    caidaXY: [0, 0] as [number, number],
    fighterT: 0,
    bigQueue: [] as G.TipoGrande[],
    /** The flying boss (cheese airship or UFO mothership), if one is here. */
    jefe: null as JF.Jefe | null,
    jefeFlash: 0,
    jefeFor: 0,
    spaceT: 0,
    motherCd: 0,
    bigT: 0,
    proy: [] as AE.Proyectil[],
    salvaMem: { ultima: -99 },
    /** Trails left behind by missiles that are gone, fading out. */
    estelas: [] as E.Estela[],
    /** The wave whose boss already came (so she comes once per wave). */
    bossFor: 0,
    bossCount: 0,
    bossMax: 1,
    throws: 0,
    say: null as Say | null,
    sayT: 0,
    lastTaunt: -1,
    hudKey: '',
    hudT: 0,
  };
  // The self-playing game behind the title menu makes no sound.
  callarJuegoSi(() => s.attract || s.mode !== 'play');
  /** The second batch of bomb loads (arsenal.ts): their flight, arrival, fires, mines and confetti. */
  const ars = ARS.crear({
    blast: (x, y, e, d) => blast(x, y, e, 'jugador', d),
    ground: (x) => ground(x),
    sobreMar: (x) => sobreMar(x),
    nivelMar: OC.NIVEL_MAR,
    coches: () => s.cars,
    caja: (c) => A.VEH_LOOK[(c as Car).kind],
    hurtCar: (c, d) => hurtCar(c as Car, d * danoMul()),
    empujar: (c, vx, vy) => FA.empujeVehiculo(c as Car, vx, vy),
    crater: (x, y, r) => crater(x, y, r),
    puff: (x, y, r, dark, life, vx, vy) => puff(x, y, r, dark, life, vx, vy),
    chapoteo: (x, f) => chapoteo(x, f),
    luz: (x, y, r, c, t) => L.luz(s.luces, x, y, r, c, t),
    pop: (x, y, text, c) => pop(x, y, text, c),
    sacudir: (n) => {
      if (s.mode === 'play') s.shake = Math.max(s.shake, n);
    },
    later: (fn, ms) => later(fn, ms),
    cegar: (x0, x1, y0, y1) => {
      let n = 0;
      for (const sh of s.shots) {
        if (!sh.enemy || sh.m.t < 0 || !sh.m.guiado) continue;
        if (sh.m.x < x0 || sh.m.x > x1 || sh.m.y < y0 || sh.m.y > y1) continue;
        sh.m.guiado = false;
        sh.tgt = null;
        n++;
      }
      return n;
    },
    pan: (x) => panOf(x),
    mudo: () => s.attract,
  });

  /* ── Sizing ── */

  function fit() {
    const cw = Math.max(1, box.clientWidth);
    const ch = Math.max(1, box.clientHeight);
    const dpr = Math.max(0.5, window.devicePixelRatio || 1);
    /*
     * Zoom levels, in screen pixels per art pixel (k). Pixel art only looks
     * right when every art pixel covers a whole number of the screen's pixels:
     * the old steps (2.5×, 1.5×, 3/4, 5/8, 2/5 of a CSS pixel) landed on 1.25 or
     * 1.5 screen pixels, so some art pixels came out double and others single and
     * the sprites wobbled as they moved. Now: whole k closer in, and exact
     * fractions (1/2, 1/3, 1/4: every 2nd/3rd/4th art pixel, evenly) far out.
     */
    let k0 = Math.max(1, Math.round((ch / 250) * dpr));
    while (k0 > 1 && (cw * dpr) / k0 < 300) k0--;
    const ks: number[] = [];
    // Closer: up to three extra steps while the view stays at least ~170 CSS px wide.
    for (let k = k0 + 3; k > k0; k--) if ((cw * dpr) / k >= 170) ks.push(k);
    // Farthest view, as before: a quarter of a CSS pixel on computers, a third on
    // sharp phones, 2/5 when the quality governor asks for less to draw.
    const minSc = view.sinLejos ? 0.4 : view.touch ? (dpr >= 2 ? 1 / 3 : 0.4) : 0.25;
    for (let k = k0; k >= 1; k--) if (k === k0 || k / dpr >= minSc - 1e-6) ks.push(k);
    // Farther: half, a third and a quarter of a screen pixel.
    for (const k of [1 / 2, 1 / 3, 1 / 4]) if (k / dpr >= minSc - 1e-6) ks.push(k);
    view.levels = ks.map((k) => k / dpr);
    // Keep the scale the player chose (1 CSS px by default) when the window changes.
    let best = 0;
    for (let i = 0; i < view.levels.length; i++) if (Math.abs(Math.log(view.levels[i] / view.want)) < Math.abs(Math.log(view.levels[best] / view.want))) best = i;
    // Auto zoom: speed and fights pull the camera up to two steps farther out, but not
    // to the far levels where the sprites turn to specks (under ~0.6 CSS px per art
    // pixel on phones, 0.5 on computers), unless the player already chose to be there.
    view.zb = best;
    const minAuto = view.touch ? 0.6 : 0.5;
    let tope = best;
    while (tope + 1 < view.levels.length && view.levels[tope + 1] >= minAuto - 1e-6) tope++;
    view.zi = Math.min(Math.max(best, tope), best + view.auto);
    const k = ks[view.zi];
    const sc = k / dpr;
    view.s = sc;
    view.vw = Math.ceil(cw / sc);
    view.vh = Math.ceil(ch / sc);
    // Render resolution: canvas pixels per art pixel (r). Never more than the
    // screen shows, capped lower by the quality governor on a phone that can't
    // keep up (`calidad`), and always so that one canvas pixel is a whole
    // number (D) of screen pixels: crisp, even pixels at every zoom.
    const rmax = Math.min(1, pxPorCss() * sc);
    const D = Math.max(1, Math.ceil(k / rmax - 1e-6));
    const r = k / D;
    const w = Math.max(1, Math.ceil(view.vw * r));
    const h = Math.max(1, Math.ceil(view.vh * r));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    view.rx = r;
    view.ry = r;
    fijarVista(canvas, view.vw, view.vh);
    // Shown at exactly D screen pixels per canvas pixel.
    canvas.style.width = `${(w * D) / dpr}px`;
    canvas.style.height = `${(h * D) / dpr}px`;
    suaveLejos = r < 1 - 1e-6;
    LT.suavizar(suaveLejos);
    gPantalla.imageSmoothingEnabled = false;
  }
  /**
   * A zoom step changes the canvas resolution at once; to hide the jump the canvas starts
   * scaled to look like the old zoom, around the plane's spot on screen (where the eye is),
   * and eases back to 1 in ~0.7 s.
   */
  function zoomSuave(cambiar: () => void) {
    const prevS = view.s;
    const p = s.plane;
    const ox = (p.x - s.camX) * prevS;
    const oy = toS(p.y) * prevS;
    cambiar();
    const k = prevS / view.s;
    if (Math.abs(k - 1) < 0.01 || still || s.calma) return;
    canvas.style.transition = 'none';
    canvas.style.transformOrigin = `${Math.round(ox)}px ${Math.round(oy)}px`;
    canvas.style.transform = `scale(${k})`;
    void canvas.offsetWidth;
    canvas.style.transition = 'transform 0.7s cubic-bezier(0.22, 0.8, 0.3, 1)';
    canvas.style.transform = 'scale(1)';
  }
  const ro = new ResizeObserver(fit);
  ro.observe(box);
  fit();
  VFX.fijarDensidad(NIVELES[calidad.nivel].fx);

  const ceiling = () => CEIL;

  /* ── Sound: recorded samples placed in stereo, synth as a fallback ── */

  const panOf = (x: number) => clamp(((x - s.camX) / view.vw) * 2 - 1, -1, 1) * 0.9;
  const near = (x: number) => clamp(1 - Math.abs(x - (s.camX + view.vw / 2)) / (view.vw * 1.2), 0.15, 1);
  function fx(n: S.Muestra, synth: () => void, o: { vol?: number; rate?: number; dur?: number } = {}, x?: number) {
    if (s.attract) return;
    // Thin air carries little sound: up in space the samples go quiet too.
    const vol = (o.vol ?? 1) * (x === undefined ? 1 : near(x)) * (0.25 + 0.75 * AB.aireActual());
    if (!S.suena(n, { ...o, vol, pan: x === undefined ? 0 : panOf(x) })) synth();
  }
  const MOTOR: Record<ModeloAvion, S.Motor> = { avioneta: 'motor-avioneta', caza: 'motor-jet', bombardero: 'motor-bombardero', raptor: 'motor-jet', sukhoi: 'motor-jet', b2: 'motor-jet', ovni: 'motor-jet', tomcat: 'motor-jet', a10: 'motor-jet', spitfire: 'motor-avioneta', stuka: 'motor-avioneta', mustang: 'motor-avioneta', corsair: 'motor-avioneta', f16: 'motor-jet', mig29: 'motor-jet' ,
    pillan: 'motor-avioneta', zero: 'motor-avioneta', hurricane: 'motor-avioneta', bf109: 'motor-avioneta', p38: 'motor-bombardero', mosquito: 'motor-bombardero',
    a37: 'motor-jet', a4: 'motor-jet', f5: 'motor-jet', mig21: 'motor-jet', harrier: 'motor-jet', mirage: 'motor-jet', gripen: 'motor-jet', rafale: 'motor-jet',
    typhoon: 'motor-jet', f35: 'motor-jet', carton: 'motor-avioneta',
  };
  const CRUISE: Record<ModeloAvion, number> = { avioneta: 100, caza: 150, bombardero: 85, raptor: 165, sukhoi: 160, b2: 120, ovni: 130, tomcat: 160, a10: 110, spitfire: 115, stuka: 95, mustang: 125, corsair: 120, f16: 160, mig29: 155 ,
    pillan: 90, zero: 112, hurricane: 105, bf109: 122, p38: 125, mosquito: 125, a37: 120, a4: 145, f5: 155, mig21: 165, harrier: 125,
    mirage: 160, gripen: 160, rafale: 162, typhoon: 168, f35: 158, carton: 80,
  };
  /** A target locked, a missile in the rack and reloaded: the moment to fire. */
  function disparaYa() {
    return s.mode === 'play' && !s.dead && !s.despegue && s.lockT >= LOCK_TIME && !!s.lockCand?.vivo() && s.ammo >= 1 && s.fireT <= 0.05 && !!s.spec.kit.misil;
  }
  /** My lock is complete on a live target. */
  function fijado() {
    return s.mode === 'play' && !s.dead && s.lockT >= LOCK_TIME && !!s.lockCand?.vivo();
  }
  /** A fighter is about to fire a missile at me (its lock-on tell, cazas.ts avisoMisil). */
  function meFijan() {
    for (const f of s.fighters) if (f.avisoMisil > 0) return true;
    return false;
  }
  /** Every cockpit alert at once, in one list, most urgent first. */
  function alertasCabina(): Hud['alertas'] {
    if (s.mode !== 'play' || s.dead || s.attract) return [];
    const a: Hud['alertas'] = [];
    if (s.warn) a.push({ k: 'misil', t: 'Misil: bengalas', nivel: 'rojo' });
    else if (meFijan()) a.push({ k: 'tefijan', t: '¡Te fijan!', nivel: 'rojo' });
    // Phones show only the first two alerts: the lock goes before terrain and damage.
    if (disparaYa()) a.push({ k: 'fijado', t: 'Fijado: ¡dispara!', nivel: 'verde' });
    else if (fijado() && s.spec.kit.misil) a.push({ k: 'fijado', t: s.ammo < 1 ? 'Fijado: sin misiles' : 'Fijado: recargando', nivel: 'ambar' });
    if (s.terrenoK > 0.35) a.push({ k: 'terreno', t: 'Terreno: sube', nivel: 'rojo' });
    if (s.hp > 0 && s.hp <= Math.max(1, s.spec.hp * 0.25)) a.push({ k: 'dano', t: 'Daño crítico', nivel: 'rojo' });
    if (s.stallT > 0 && s.inv <= 0 && !s.congelado && !s.despegue) a.push({ k: 'perdida', t: 'Pérdida: acelera', nivel: 'ambar' });
    if (s.hielo > 0.5) a.push({ k: 'hielo', t: s.congelado ? 'Congelado: baja' : 'Hielo: baja', nivel: 'ambar' });
    if (s.nitroQuemado) a.push({ k: 'nitro', t: 'Nitro recalentado', nivel: 'ambar' });
    if (s.hot) a.push({ k: 'metralla', t: 'Metralla caliente', nivel: 'ambar' });
    // Out of something: one line that names it and says where more comes from.
    if (!s.despegue) {
      const sin = ARMAS.filter((k) => municion(k) < 1).map((k) => PRIZE_PLURAL[k]);
      if (sin.length === ARMAS.length) a.push({ k: 'municion', t: 'Sin munición: metralla y globos', nivel: 'ambar' });
      else if (sin.length) a.push({ k: 'municion', t: `Sin ${sin.join(' ni ')}: atrapa globos`, nivel: 'ambar' });
    }
    return a;
  }
  /**
   * Each plane's nitro, from its physics: props (water-methanol boost) and heavy planes push
   * less and only reach Super; jets scale with their thrust-to-weight and reach Mega; the saucer
   * is the strongest. Works for any plane in PARAMS.
   */
  function nitroAvion() {
    const id = s.spec.id;
    const P = FV.PARAMS[id];
    if (id === 'ovni') return { fuerza: 1.3, max: 3, calor: 0.8 };
    const twr = P.empujeMax / Math.max(0.1, P.masa * FA.GRAVEDAD);
    const fuerza = clamp(0.55 + twr * 0.35, 0.6, 1.25);
    const max = P.helice ? 1 : P.masa >= 3 ? 1 : P.masa >= 2.2 ? 2 : 3;
    return { fuerza, max, calor: P.helice ? 1.25 : P.masa >= 3 ? 1.15 : 1 };
  }
  /** Enemy missiles already announced with the launch warning. */
  const avisados = new Set<number>();
  function engines() {
    const p = s.plane;
    const on = s.mode === 'play' && !s.paused && !s.dead && !s.attract;
    const id = s.spec.id;
    for (const m of new Set(Object.values(MOTOR))) if (m !== MOTOR[id]) S.motor(m, 0, 1);
    // The engine note rises with airspeed and throttle, like a real one.
    const v = hyp(p.vx, p.vy);
    S.motor(MOTOR[id], on ? (0.45 + 0.3 * p.gas) * AB.atenuacionMotor() : 0, 0.8 + (v / CRUISE[id]) * 0.25 + p.gas * 0.15, panOf(p.x));
    let d = Infinity;
    for (const c of s.cars) if (c.kind === 'tanque') d = Math.min(d, Math.abs(c.x - (s.camX + view.vw / 2)));
    S.motor('motor-tanque', on ? 0.35 * clamp(1 - d / (view.vw * 0.8), 0, 1) : 0, 0.9);

    // Battle sound: missiles chasing the plane, wind, a hurt engine, fire, tension.
    if (!on) {
      if (s.audioOn) AB.detener();
      s.audioOn = false;
      return;
    }
    s.audioOn = true;
    const threats: AB.Amenaza[] = [];
    for (const sh of s.shots) {
      if (!sh.enemy || sh.tgt !== p || sh.m.t < 0) continue;
      sh.id ??= ++shotIds;
      threats.push({ id: sh.id, dx: sh.m.x - p.x, dy: sh.m.y - p.y, vx: sh.m.vx - p.vx, vy: sh.m.vy - p.vy, tipo: sh.m.tipo, guiado: sh.m.guiado });
    }
    AB.persecucion(threats, 0.08);
    // Radar warning: beeps faster the closer the nearest guided missile chasing the plane.
    // The RWR goes by time to impact (starts ~4 s out, faster as it closes), so there's time to react.
    let cercaMisil = 0;
    for (const th of threats) {
      if (!th.guiado) continue;
      const d = hyp(th.dx, th.dy) || 1;
      const cierra = -(th.dx * th.vx + th.dy * th.vy) / d;
      const tgo = cierra > 5 ? d / cierra : 99;
      cercaMisil = Math.max(cercaMisil, clamp(1 - tgo / 4, 0, 1), clamp(1 - d / 650, 0, 1));
      // A new missile launched at the plane: an immediate launch warning from its side.
      if (!avisados.has(th.id)) {
        avisados.add(th.id);
        AB.avisoLanzamiento(clamp(th.dx / 300, -1, 1));
      }
    }
    if (avisados.size > 200) avisados.clear();
    AB.alertaMisil(cercaMisil);
    // A fighter locking on (before it fires): its own high chirp, from its side.
    if (on) for (const f of s.fighters) if (f.avisoMisil > 0) {
      AB.teFijan(clamp((f.a.x - p.x) / 300, -1, 1));
      break;
    }
    // A harder alarm when several guided missiles, or a long-range one, are on the plane.
    let guided = 0;
    for (const th of threats) if (th.guiado && hyp(th.dx, th.dy) < 300) guided++;
    AB.fijacionFuerte(clamp((guided - 1) / 3 + (threats.some((th) => th.tipo === 'cazador') ? 0.5 : 0), 0, 1));
    AB.viento(v, p.carga);
    // Diving: how steep (nose down) and how fast, per plane.
    const vMax = FV.PARAMS[id].velMax;
    const abajo = v > 1 ? -p.vy / v : 0;
    const kPicada = clamp((abajo - 0.35) / 0.45, 0, 1) * clamp((v - vMax * 0.35) / (vMax * 0.4), 0, 1);
    AB.picada(PICADA_CLASE[id], kPicada, v / vMax);
    // Cockpit warnings: stall horn, ground proximity (diving fast and low), master caution.
    const alto = p.y - ground(p.x);
    const tiempoSuelo = p.vy < -20 ? alto / -p.vy : 99;
    const terreno = s.despegue ? 0 : clamp((2.2 - tiempoSuelo) / 1.6, 0, 1);
    s.terrenoK = terreno;
    AB.avisosCabina(s.stallT > 0 && s.inv <= 0 && !s.congelado && !s.despegue, terreno, s.hp > 0 && s.hp <= Math.max(1, s.spec.hp * 0.25));
    AB.altitud(p.y, v);
    AB.zonaNueva(zonaAltitud(p.y));
    AB.tormenta(s.mapa === 'tormenta' ? 1 - s.despeje : 0);
    AB.hielo(s.hielo);
    for (const a of s.aereos) {
      if (a.tipo !== 'ovni') continue;
      AB.ovni(a.x - p.x, a.y - p.y, a.hp > 0, a.id);
      // The beam's zap when a UFO starts firing.
      const mode = a.ov?.modo ?? 0;
      if (mode === 5 && s.ufoMode.get(a.id) !== 5) AB.rayoOvni();
      s.ufoMode.set(a.id, mode);
    }
    // Everything around that makes its own noise: vehicles, flying mice, ground units, bosses.
    const fuentes: AB.FuenteSonora[] = [];
    for (const c of s.cars) fuentes.push({ id: c.id, tipo: c.kind, dx: c.mid.x - p.x, dy: c.mid.y - p.y, estado: c.mem.puente > 0 ? 'puente' : undefined });
    for (const a of s.aereos) if (a.hp > 0 && a.tipo !== 'ovni') fuentes.push({ id: a.id, tipo: a.tipo, dx: a.x - p.x, dy: a.y - p.y });
    for (const u of s.gigantes) if (u.viva) fuentes.push({ id: u.id, tipo: u.tipo === 'infanteria' ? 'raton' : u.tipo, dx: u.x - p.x, dy: u.y - p.y, estado: u.estado, huye: u.huye > 0 });
    if (s.jefe && s.jefe.tipo !== 'zepelin' && s.jefe.muriendo < 0) fuentes.push({ id: 0, tipo: s.jefe.tipo, dx: s.jefe.x - p.x, dy: s.jefe.y - p.y });
    AB.entorno(fuentes);
    if (s.jefe) AB.jefeFase(s.jefe.tipo, s.jefe.fase);
    // The cockpit: runway roll, gear, air brakes, skimming the sea.
    const rasante = p.y - OC.NIVEL_MAR;
    const agua = sobreMar(p.x) && rasante < 34 && rasante > -2 && v > 60 ? 1 - rasante / 34 : 0;
    AB.cabina(s.despegue, v, s.despegue ? 0 : clamp(-p.gas, 0, 1), agua, alto < 4);
    AB.ambienteMapa(s.mapa, p.y - ground(p.x));
    const hurt = s.lost.length / Math.max(1, s.spec.parts.length);
    AB.motorDanado(s.lost.includes('motor') ? Math.max(0.6, hurt) : hurt * 0.5, p.gas);
    AB.fuego(s.lost.includes('motor') ? 0.4 + hurt * 0.6 : hurt * 0.3);
    let close = 0;
    for (const th of threats) close = Math.max(close, clamp(1 - hyp(th.dx, th.dy) / 250, 0, 1));
    AB.intensidad(clamp(close * 0.7 + (s.lost.length >= s.spec.parts.length - 1 ? 0.35 : 0) + (s.cars.some((c) => c.kind === 'margarita') ? 0.2 : 0), 0, 1));
  }
  const toS = (alt: number) => view.vh - A.DIRT - (alt - s.camY);

  /* ── Starting and ending ── */

  function resetWorld() {
    s.craters = [];
    for (const k of Object.keys(cicatrices) as Mapa[]) delete cicatrices[k];
    cambiarMapa('valle');
    s.toMapa = '';
    valpoStrip = null;
    s.costa = 0;
    s.viaje = 0;
    s.enValpo = false;
    splashes.length = 0;
    AG.limpiarMar(mar);
    s.cars = [];
    s.shots = [];
    s.bombs = [];
    s.shells = [];
    s.flareBodies = [];
    s.puffs = [];
    s.bullets = [];
    s.zonas = [];
    ars.reiniciar();
    s.heat = 0;
    s.hot = false;
    s.shards = [];
    s.crates = [];
    s.pops = [];
    s.junk = [];
    s.fx = VFX.crearEfectos();
    FU.limpiarFuegos(s.fuegos);
    GR.limpiar(s.sangre);
    s.luces = L.crearLuces();
    s.craters = [];
    s.bridges = [];
    s.prizes = [];
    s.carPrize.clear();
    s.airMax.clear();
    s.ufoMode.clear();
    s.airFlash.clear();
    s.airPrize.clear();
    s.aereos = [];
    s.airQueue = [];
    s.gigantes = [];
    s.fighters = [];
    s.fighterQueue = 0;
    s.hundido = null;
    s.duelo = false;
    s.salva = null;
    s.nuke = null;
    s.bengalasR = [];
    s.eyectados = [];
    s.radio = null;
    s.bengalaCd.clear();
    s.bengalaStock = new WeakMap();
    s.avisosBorde = [];
    s.bigQueue = [];
    s.jefe = null;
    s.spaceT = 0;
    s.motherCd = 0;
    s.proy = [];
    s.airFlash.clear();
    s.estelas = [];
    s.say = null;
  }

  function start(id: Piloto, from?: SavedGame | null, autopiloto = false, avion?: ModeloAvion, bomba?: BombaTipo) {
    resetWorld();
    // Set before the first wave so the title screen's game never saves over the player's.
    s.attract = autopiloto;
    s.gen++;
    s.overT = 0;
    s.hitStop = 0;
    s.combo = 0;
    s.comboT = 0;
    // A clean slate: nothing carries over from the title screen's autopilot.
    Object.assign(input, { x: 0, y: 0, gas: 0, fire: false, bomb: false, flare: false, gun: false, nuke: false, tonel: false });
    s.nukes = 0;
    keys.clear();
    Object.assign(touch, { x: 0, y: 0, gas: 0, fire: false, bomb: false, flare: false, gun: false, nuke: false, tonel: false });
    s.boost = '';
    s.boostT = 0;
    s.nitroT = 0;
    s.nitroCd = 0;
    s.nitroCalor = 0;
    s.nitroQuemado = false;
    s.nitroSuper = false;
    s.nitroNivel = 0;
    s.frenoAutoT = 0;
    s.enfriaT = 0;
    s.hielo = 0;
    s.congelado = false;
    s.transT = 0;
    s.slowT = 0;
    s.ayuda = 0;
    s.lockT = 0;
    s.lockCand = null;
    s.lockKey = null;
    s.resumen = null;
    s.puntosMejora = 0;
    s.niv = { dano: 0, salud: 0, defensa: 0, municion: 0 };
    s.nuevos = [];
    s.coraza = 0;
    s.tienda = false;
    s.piloto = id;
    A.fijarPiloto(id);
    const quiere = avion ?? from?.avion ?? CASA[id];
    const modelo = autopiloto || HG.avionLibrePara(quiere, id) ? quiere : CASA[id];
    s.spec = { ...HG.especDe(modelo), pilot: NOMBRE[id] };
    const carga = bomba ?? (avion ? undefined : from?.bomba) ?? s.spec.bomba;
    s.bomba = HG.bombaLibre(carga, modelo) ? carga : s.spec.bomba;
    s.plane = FV.nuevoAvion(modelo, 220, Math.min(130, ceiling() - 30), true);
    s.mode = 'play';
    s.hp = s.spec.hp;
    s.lives = LIVES;
    s.lost = [];
    FV.fijarDano(s.plane, FV.SANO);
    s.inv = 1.5;
    s.dead = false;
    // The plane's own small load, with the pilot's favourite weapon never below two (hangar.ts).
    s.cap = HG.cargaInicial(s.spec, id);
    rellenarRack();
    s.fireT = 0;
    s.bombT = 0;
    s.flareCd = 0;
    s.rizosSeguidos = 0;
    s.tonelUlt = -9;
    s.continuaciones = 0;
    presionEn = -9;
    s.score = 0;
    s.kills = 0;
    s.wave = 0;
    s.meta = META_MAX;
    s.camX = 0;
    s.bossFor = 0;
    s.bossCount = 0;
    s.jefeFor = 0;
    if (from) {
      // Pick the saved game back up: same state, the wave starts again.
      s.score = from.score;
      s.kills = from.kills;
      // Saves from before the scarcity economy could bank 4 or 5 planes.
      s.lives = clamp(Math.round(from.lives), 1, MAX_VIDAS);
      s.continuaciones = clamp(Math.round(from.continuaciones ?? 0) || 0, 0, CONTINUACIONES_MAX);
      s.meta = from.meta;
      // A boss that was on when the game was saved hasn't been beaten: it comes again.
      const bossOn = from.bossFor >= from.wave;
      s.bossFor = bossOn ? from.wave - 1 : from.bossFor;
      s.bossCount = bossOn ? Math.max(0, from.bossCount - 1) : from.bossCount;
      s.jefeFor = (from.jefeFor ?? 0) >= from.wave ? from.wave - 1 : from.jefeFor ?? 0;
      s.wave = from.wave - 1;
      s.lost = from.lost.filter((q) => s.spec.parts.includes(q)).slice(0, s.spec.parts.length);
      FV.fijarDano(s.plane, danoDe(s.lost));
      s.hp = s.spec.parts.length + 1 - s.lost.length;
      if (from.mapa && from.mapa !== 'valle') {
        cambiarMapa(from.mapa);
        // Above the hills / the storm's cloud floor, not inside them.
        s.plane.y = s.mapa === 'tormenta' ? 700 : Math.max(240, ground(s.plane.x) + 120);
      }
      s.enValpo = !!from.enValpo;
      s.puntosMejora = from.puntosMejora ?? 0;
      if (from.niv) for (const k of Object.keys(s.niv) as Mejorable[]) s.niv[k] = clamp(Math.round(from.niv[k] || 0), 0, NIVEL_MAX);
      // Armour: what was left when it was saved; older saves (no field) get it whole.
      s.coraza = clamp(Math.round(from.coraza ?? s.niv.salud) || 0, 0, s.niv.salud);
      s.costa = s.enValpo ? 1 : 0;
      for (const [x, y, r] of from.craters) crater(x, y, r);
      for (const [x0, x1] of from.bridges ?? []) bridge(x0, x1);
      // Only hard-mode saves carry a trustworthy cap: older ones would bring back racks of 3.
      if (from.cap && from.duro) {
        for (const k of ARMAS) {
          const guardado = Math.round(from.cap[k] || 0);
          // Before the scarcity economy every plane's rack was 1 and each «munición» level
          // added a slot: what is left after taking those out are the slots won from
          // balloons, and they go on top of this plane's new load. Never above CAP_MAX.
          const quiere = from.eco === 2 ? guardado : s.cap[k] + Math.max(0, guardado - 1 - s.niv.municion);
          s.cap[k] = clamp(quiere, s.cap[k], capMax(k));
        }
      }
      // Racks as the wave began (a save without them — older, or after a «continuar» — comes full).
      rellenarRack();
      if (from.mun && from.eco === 2) {
        s.ammo = clamp(Math.round(from.mun.misil) || 0, 0, s.cap.misil);
        s.bombAmmo = clamp(Math.round(from.mun.bomba) || 0, 0, s.cap.bomba);
        s.flares = clamp(Math.round(from.mun.bengala) || 0, 0, s.cap.bengala);
      }
    }
    nextWave();
    save();
    // At home in San Antonio the game opens on the ground: boarding, then a manual take-off.
    if (!autopiloto && s.mapa === 'valle') {
      const P = FV.PARAMS[s.spec.id];
      s.despegue = 'subiendo';
      s.despT = 0;
      const p = s.plane;
      p.x = PISTA0 + 30;
      p.y = ground(p.x) + P.panza;
      p.vx = 0;
      p.vy = 0;
      p.rumbo = 0;
      p.alabeo = 1;
      s.camX = 0;
    } else s.despegue = '';
  }

  /** The take-off run on the home runway: roll, gather speed, pull up to lift off. */
  function rodarPista(mando: Mando, dt: number) {
    const p = s.plane;
    const PA = FV.PARAMS[s.spec.id];
    const vRot = PA.velCrucero * 0.7;
    const acc = mando.gas > 0 ? 70 * mando.gas + 25 : mando.gas < 0 ? -100 : -14;
    p.vx = clamp(p.vx + acc * dt, 0, PA.velCrucero * 1.05);
    p.x += p.vx * dt;
    p.y = ground(p.x) + PA.panza;
    p.vy = 0;
    p.rumbo = Math.atan2(ground(p.x + 4) - ground(p.x - 4), 8);
    p.alabeo = 1;
    p.gas = mando.gas;
    // Rotate: fast enough and the nose pulled up (or the runway runs out).
    if ((p.vx >= vRot && mando.y > 0.3) || p.x > PISTA1 + 240) {
      s.despegue = '';
      s.gracia = 1.2;
      p.vy = 45;
      p.rumbo = 0.28;
      s.inv = Math.max(s.inv, 1.5);
      pop(p.x, p.y + 20, '🛫 ¡Despegue!', P.gold);
      sfx.achievement();
    } else if (p.vx >= vRot && Math.floor(s.t * 3) % 2 === 0 && !s.vrAvisado) {
      s.vrAvisado = true;
      pop(p.x, p.y + 20, '¡Ya! ¡Tira hacia arriba!', P.gold);
    }
  }

  function save() {
    if (s.mode !== 'play' || s.dead || s.attract) return;
    // On the way to another map the craters and bridges belong to the one being left:
    // loaded onto the new map they'd be dug and painted in the wrong place (planks on the sea).
    const viaja = !!s.toMapa && s.toMapa !== s.mapa;
    writeSave({
      v: 1, pilot: s.piloto, avion: s.spec.id, bomba: s.bomba, wave: s.wave, score: s.ckScore, kills: s.ckKills, lives: s.lives, lost: [...s.lost], cap: { ...s.cap }, duro: true, bridges: viaja ? [] : s.bridges,
      meta: s.meta, bossFor: s.bossFor, bossCount: s.bossCount, jefeFor: s.jefeFor, craters: viaja ? [] : s.craters, puntosMejora: s.puntosMejora, niv: { ...s.niv }, mapa: s.toMapa || s.mapa, enValpo: s.toMapa === 'oceano' ? false : s.enValpo, at: Date.now(),
      // The wave restarts when the game is picked up: it gets the racks it began with, not the spent ones.
      eco: 2, mun: { ...s.ckMun }, coraza: s.coraza, continuaciones: s.continuaciones,
    });
  }

  /**
   * The title screen's background: a real game at a lively wave, valley or
   * sea, flown by an autopilot that never loses and never saves.
   */
  function attract() {
    // The game that a «Jugar» will start: its sky gets painted ahead while the title plays.
    const guardada = readSave();
    fondoInicio = { mapa: guardada?.mapa ?? 'valle', wave: guardada?.wave ?? 1 };
    const aviones = HG.HANGAR.map((a) => a.id);
    start(PILOTOS[Math.floor(Math.random() * PILOTOS.length)], null, true, Math.random() < 0.5 ? undefined : aviones[Math.floor(Math.random() * aviones.length)]);
    const mapas: Mapa[] = ['valle', 'oceano', 'valparaiso', 'tormenta'];
    cambiarMapa(mapas[Math.floor(Math.random() * mapas.length)]);
    s.wave = 2 + Math.floor(Math.random() * 3);
    nextWave();
    s.phase = 'wave';
    s.banner = '';
    s.spawnT = 0.5;
    s.fighterT = 3;
    s.plane.y = 220;
  }

  /** The title screen's pilot: chases the nearest enemy, fires when lined up, dodges with flares. */
  function attractBot() {
    const p = s.plane;
    s.meta = META_MAX;
    s.lives = LIVES;
    let tx = p.x + 300, ty = 260;
    let best = Infinity;
    const consider = (x: number, y: number) => {
      const d = hyp(x - p.x, y - p.y);
      if (d < best) {
        best = d;
        tx = x;
        ty = y;
      }
    };
    for (const f of s.fighters) consider(f.a.x + f.a.vx * 0.3, f.a.y + f.a.vy * 0.3);
    for (const a of s.aereos) consider(a.x, a.y);
    for (const c of s.cars) consider(c.mid.x, c.mid.y + 6);
    if (s.jefe) consider(s.jefe.x, s.jefe.y);
    const gnd = ground(p.x);
    // Never too low, never too high: the action stays on screen.
    let aimY = ty;
    if (best > 260) aimY = clamp(ty + 120, gnd + 90, 520);
    const dx = tx - p.x, dy = aimY - p.y;
    let mx = dx, my = dy;
    if (p.y - gnd < 60) my = Math.max(my, 120);
    const n = hyp(mx, my) || 1;
    input.x = mx / n;
    input.y = my / n;
    input.gas = best > 250 ? 1 : 0.3;
    const want = Math.atan2(ty - p.y, tx - p.x);
    const off = Math.abs(((want - p.rumbo + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    input.fire = off < 0.16 && best < 360 && s.ammo > 0;
    input.gun = off < 0.12 && best < 220;
    const chased = s.shots.some((sh) => sh.enemy && sh.tgt === p && sh.m.t >= 0 && hyp(sh.m.x - p.x, sh.m.y - p.y) < 110);
    input.flare = chased && s.flares > 0 && !s.flareWasDown;
    if (chased && s.flares === 0 && Math.random() < 0.02) startNitro();
  }

  function demo() {
    resetWorld();
    s.mode = 'demo';
    s.dead = false;
    s.plane = FV.nuevoAvion('avioneta', 240, 120, true);
  }

  function nextWave() {
    s.wave++;
    // A new wave: the pressure is worked out again before the convoy is drawn up.
    presionEn = -9;
    if (!s.attract && s.mode === 'play') celebrar(HG.registrar({ oleada: s.wave }));
    s.queue = waveList(s.wave);
    // What a resumed game gets back: the score as the wave began.
    s.ckScore = s.score;
    s.ckKills = s.kills;
    s.ckMun = { misil: s.ammo, bomba: s.bombAmmo, bengala: s.flares };
    s.rizosSeguidos = 0;
    s.airQueue = AE.elegirAereos(s.wave, Math.random, s.plane.y);
    s.waveStartT = s.t;
    s.deathsWave = 0;
    s.wavePrizes = 0;
    s.waveSize = s.queue.length;
    s.mision = elegirMision();
    // First boss beaten: the plane lights the nitro and flies off to the sea.
    if (s.toMapa && s.toMapa !== s.mapa) {
      s.transT = TRANS_T;
      precalentarTransicion(s.toMapa as MapaId, view.vw, view.vh);
    }
    s.bigQueue = s.mapa === 'oceano' ? [] : G.elegirGrandes(s.wave, Math.random);
    // Later laps: extra fighters and a second air raid on top of the wave's own.
    const vuelta = Math.floor((s.wave - 1) / 4);
    s.fighterQueue = cazasDeLaOleada(s.mapa === 'oceano' ? 1 : 0);
    if (vuelta > 0) s.airQueue.push(...AE.elegirAereos(s.wave, Math.random, s.plane.y).slice(0, 2 * vuelta));
    // The first ones show up sooner as the pressure rises (7–12 s into the wave at first, 4–7 s late on);
    // on the learning waves the convoy comes first.
    s.fighterT = s.wave < 3 ? rand(14, 18) : rand(7, 12) / clamp(presion(), 1, 1.8);
    if (s.mapa === 'tormenta') prepararTormenta();
    s.bigT = rand(3, 6);
    s.airT = rand(4, 7);
    s.phase = 'break';
    s.breakT = 2.6;
    s.banner = `Oleada ${s.wave}`;
    s.spawnT = 0;
    save();
  }

  /**
   * Every full round of the four maps brings a bigger crowd: +35% per lap, and
   * up to +15 % more against a player who has grown strong.
   */
  function masPorVuelta(n: number) {
    return (1 + 0.35 * Math.floor((n - 1) / 4)) * (1 + 0.15 * poder());
  }
  /**
   * Fighters on top of the wave's own (cazas.ts): two more per lap of the four
   * maps and up to two more for a strong player. None before wave 3.
   */
  function cazasExtra() {
    return s.wave >= 3 ? 2 * Math.floor((s.wave - 1) / 4) + Math.round(2 * poder()) : 0;
  }
  /**
   * The fighters a wave brings in all: the wave's own (cazas.ts, at least `minimo`)
   * plus the extra ones, never more than CAZAS_POR_OLEADA: past that a wave
   * would only get longer, not harder.
   */
  function cazasDeLaOleada(minimo: number) {
    return Math.min(CAZAS_POR_OLEADA, Math.max(minimo, CZ.cuantos(s.wave)) + cazasExtra());
  }
  /**
   * Fighters in the air at once: enough to be a dogfight, few enough to read on a
   * phone with one missile and one flare on the rack (and to draw at 90–120 fps):
   * 2 on the first waves, 3 from wave 5, 4 from wave 9, 5 from wave 14, and one
   * more against a player the pressure already counts as strong. Never over 6.
   */
  function maxCazas() {
    const vuelta = Math.floor((s.wave - 1) / 4);
    if (s.mapa === 'tormenta') return 3 + Math.min(2, vuelta);
    const base = s.wave < 5 ? 2 : s.wave < 9 ? 3 : s.wave < 14 ? 4 : 5;
    return Math.min(6, base + (presion() >= 2.4 ? 1 : 0));
  }
  /**
   * A wave's own fighter. Against a strong player (see `veterania`) the mouse
   * flies as if it came a few waves later and takes a little more punishment
   * (up to +50 %), but on the airframe of the real wave: the better planes
   * still arrive when they should.
   */
  function nuevoCaza(x: number, y: number, haciaDerecha: boolean): CZ.Caza {
    const vet = veterania();
    const f = CZ.crear(x, y, haciaDerecha, s.wave + vet * 2.5, false, false, CZ.modeloPorOleada(s.wave));
    f.hp = f.hpMax = f.hpMax * (1 + 0.25 * vet);
    return f;
  }

  function waveList(n: number): VehiculoTipo[] {
    if (s.mapa === 'tormenta') return []; // only fighters up here
    // The convoys stop growing where the frame rate would suffer (50 / 44 / 40), so from
    // there on the pressure goes into what they are made of: 0 → 1, more tanks, SAMs and frigates.
    const duro = clamp((presion() - 1.2) / 1.2, 0, 1);
    if (s.mapa === 'valparaiso') {
      // On the hills: downhill bikers, trolleybuses and the usual convoy.
      const count = Math.min(44, Math.round((5 + n * 2) * masPorVuelta(n)));
      const pool: VehiculoTipo[] = ['bici', 'bici', 'trolebus', 'jeep', 'camion', 'tanque', 'sam'];
      const abiertos = Math.min(pool.length, 4 + Math.floor(n / 2));
      return Array.from({ length: count }, () =>
        abiertos === pool.length && Math.random() < 0.3 * duro ? (Math.random() < 0.5 ? 'tanque' : 'sam') : pool[Math.floor(Math.random() * abiertos)],
      );
    }
    if (s.mapa === 'oceano') {
      // At sea: speedboats and missile frigates.
      const count = Math.min(40, Math.round((4 + n * 1.8) * masPorVuelta(n)));
      return Array.from({ length: count }, () => (Math.random() < Math.min(0.55 + 0.2 * duro, 0.25 + n * 0.04 + 0.1 * duro) ? 'fragata' : 'lancha'));
    }
    const count = n === 1 ? 4 : Math.min(50, Math.round((5 + n * 2.2) * masPorVuelta(n)));
    const w: Partial<Record<VehiculoTipo, number>> =
      n === 1 ? { jeep: 0.6, micro: 0.4 } :
      n === 2 ? { jeep: 0.3, micro: 0.2, portuario: 0.3, tanque: 0.2 } :
      n === 3 ? { jeep: 0.25, micro: 0.15, portuario: 0.3, tanque: 0.3 } :
      { jeep: 0.2 - 0.1 * duro, micro: 0.12 - 0.07 * duro, portuario: 0.26 - 0.06 * duro, tanque: 0.24 + 0.11 * duro, sam: 0.18 + 0.12 * duro };
    const out: VehiculoTipo[] = [];
    for (let i = 0; i < count; i++) {
      let r = Math.random();
      let k: VehiculoTipo = 'jeep';
      for (const kk of Object.keys(w) as VehiculoTipo[]) {
        r -= w[kk] ?? 0;
        if (r <= 0) {
          k = kk;
          break;
        }
      }
      out.push(k);
    }
    return out;
  }

  /** The mice reached the pantry: say it loud, the pantry is usually off screen. */
  function stolen() {
    if (s.mision?.id === 'despensa') s.mision.fallida = true;
    pop(PANTRY.x1, ground(PANTRY.x1) + 40, '¡Se llevaron pescado!', P.red);
    s.stolenT = 2.2;
    s.banner = `🐟 ¡Robaron pescado! Quedan ${Math.max(0, s.meta)}`;
    window.setTimeout(() => {
      if (s.banner.startsWith('🐟')) s.banner = '';
    }, 2200);
  }

  function gameOver(reason: Result['reason']) {
    if (s.mode !== 'play') return;
    if (s.attract) {
      attract();
      return;
    }
    if (reason === 'avion') s.lives = 0;
    s.mode = 'over';
    S.callar();
    // From wave 2 on, a lost game can carry on from the same wave, CONTINUACIONES_MAX times
    // at most: the score goes back to 0 and the ⭐ not yet spent are lost, but the levels
    // bought and the slots won stay (a bare plane against a late wave would be a dead end).
    // With no `mun` the racks come full, and the armour whole.
    writeSave(
      s.wave >= 2 && s.continuaciones < CONTINUACIONES_MAX
        ? {
            v: 1, pilot: s.piloto, avion: s.spec.id, bomba: s.bomba, wave: s.wave, score: 0, kills: 0, lives: LIVES, lost: [], cap: { ...s.cap }, duro: true, eco: 2, bridges: s.bridges, meta: META_MAX,
            bossFor: s.bossFor, bossCount: s.bossCount, craters: s.craters, mapa: s.mapa, enValpo: s.enValpo, jefeFor: s.jefeFor, puntosMejora: 0, niv: { ...s.niv }, continuaciones: s.continuaciones + 1, at: Date.now(),
          }
        : null,
    );
    const record = s.score > s.best;
    if (record) {
      s.best = s.score;
      writeBest(s.best);
    }
    sfx.gameOver();
    hooks.onOver({ pilot: s.spec.pilot, score: s.score, best: s.best, wave: s.wave, kills: s.kills, reason, record });
  }

  /* ── Effects ── */

  function puff(x: number, y: number, r: number, dark: boolean, life = 1.2, vx = 0, vy = 0) {
    if (s.puffs.length > 260) s.puffs.shift();
    s.puffs.push({ x, y, vx, vy, t: 0, r, life, dark });
  }

  /** Margarita says something; the bubble follows her while she's alive. */
  function talk(text: string, x = 0, y = 0) {
    s.say = { text, t: 0, x, y };
    for (let i = 0; i < 4; i++) window.setTimeout(() => sfx.talk(), i * 70);
  }

  /**
   * Points for a kill, multiplied by the combo: kills less than 2.5 s apart
   * chain up to ×5, with a shout at 2, 3, 5 and 8. Each kill also freezes the
   * action for a blink (hit-stop) so it lands with weight.
   */
  function award(points: number, x: number, y: number) {
    if (s.sinPremio) return;
    s.combo = s.comboT > 0 ? s.combo + 1 : 1;
    s.comboT = 2.5;
    if (!s.attract && s.mode === 'play') AB.combo(s.combo);
    const mult = Math.min(5, s.combo);
    if (s.combo >= 3 && s.mision?.id === 'combo3') completaMision();
    s.score += points * mult;
    s.kills++;
    // Every enemy downed counts towards the hangar's «derribos» unlocks (kept across games).
    if (!s.attract && s.mode === 'play') celebrar(HG.registrar({ derribos: 1 }));
    pop(x, y + 14, mult > 1 ? `+${points * mult} ×${mult}` : `+${points}`);
    const shout = ({ 2: '¡Doble!', 3: '¡Triple!', 5: '¡Imparable!', 8: '¡Leyenda!' } as Record<number, string>)[s.combo];
    if (shout) {
      pop(s.plane.x, s.plane.y + 26, shout, P.r2);
      sfx.select();
    }
    if (!s.calma && !still) s.hitStop = Math.max(s.hitStop, s.combo >= 3 ? 0.1 : 0.06);
    VFX.derribo(s.fx, x, y, mult, still || s.calma);
  }

  function pop(x: number, y: number, text: string, c: string = P.gold) {
    s.pops.push({ x, y, t: 0, text, c });
  }

  /**
   * A blast of the given energy. Blasts from the player hurt vehicles, blasts
   * from the mice hurt the plane, and every blast pushes everything nearby.
   */
  /** An enemy missile's death as a firework: its burst shape and palette, a glow, a pop and crackle. */
  function estallidoFuego(sh: Shot) {
    if (!sh.enemy) return;
    sh.estallo = true;
    const m = sh.m;
    const F = MS.MISILES[m.tipo];
    const chico = !!F.fuego.efimero;
    FU.estallar(s.fuegos, m.x, m.y, m.vx, m.vy, F.fuego.estallido, F.fuego.paleta, chico ? 0.9 : 1.5 * Math.max(0.9, Math.cbrt(F.energia)));
    if (!chico) L.luz(s.luces, m.x, m.y, 12, F.fuego.paleta[0], 0.12);
    if (!s.attract) AB.fuegoArtificial(m.tipo, hyp(m.x - s.plane.x, m.y - s.plane.y), panOf(m.x), chico);
  }

  function blast(x: number, y: number, energy: number, from: 'jugador' | 'raton' | 'nadie' | 'caida', damage: number) {
    // 'caida': a spent missile falling under gravity hurts whatever it lands on, mice and plane alike.
    const hiereRatones = from === 'jugador' || from === 'caida';
    // A stray falling missile wrecks mice but earns the player nothing.
    const premioAntes = s.sinPremio;
    if (from === 'caida') s.sinPremio = true;
    // Gore mode: the bigger the blast, the more pieces (bombs, nukes).
    const goreAntes = goreK;
    goreK = Math.min(3, Math.max(1, Math.cbrt(energy) / 1.6));
    try {
      blastCuerpo(x, y, energy, from, damage, hiereRatones);
      if (s.gore && hiereRatones) GR.reventarArrastrados(s.sangre, x, y, FA.explosion(energy).radio * 1.2);
    } finally {
      s.sinPremio = premioAntes;
      goreK = goreAntes;
    }
  }
  function blastCuerpo(x: number, y: number, energy: number, from: 'jugador' | 'raton' | 'nadie' | 'caida', damage: number, hiereRatones: boolean) {
    if (from === 'jugador') damage *= danoMul();
    const ex = FA.explosion(energy);
    // Blasts that touch the ground leave a crater.
    if (y - ground(x) < ex.radio * 0.6 && from !== 'raton') crater(x, Math.min(y, ground(x) + 2), ex.radio * (energy >= 5 ? 1.1 : 0.8));
    // Energies span 0.6 (flak) to 10 (bomb); effects scale with the cube root, like the blast.
    const size = Math.cbrt(energy);
    const enAgua = sobreMar(x) && y - OC.NIVEL_MAR < ex.radio;
    if (enAgua && !(s.mapa === 'tormenta' && s.despeje <= 0)) AG.explosion(mar, x, y - OC.NIVEL_MAR, energy, s.golpeBomba || energy >= 10, !s.golpeBomba);
    VFX.explosion(s.fx, x, y, energy, { suelo: y - ground(x) < ex.radio * 0.6, quieto: still || s.calma, color: enAgua ? 'agua' : undefined });
    const ce = Math.cbrt(Math.max(0.1, energy));
    // The screen only shakes for powerful blasts close to the plane.
    if (energy >= 5 && s.mode === 'play') {
      const cerca = 1 - hyp(x - s.plane.x, y - s.plane.y) / 220;
      if (cerca > 0) s.shake = Math.max(s.shake, cerca * Math.min(8, 1.6 * ce));
    }
    L.luz(s.luces, x, y, Math.min(48, 14 + 10 * ce), '#ffd27a', 0.25 + 0.08 * ce);
    L.luz(s.luces, x, y, 8 * ce, '#ffffff', 0.05);
    if (!s.attract) AB.explosion(energy, hyp(x - s.plane.x, y - s.plane.y), panOf(x));
    // Missiles caught in a blast go off too: chain reactions.
    for (const sh of s.shots) {
      if (!sh.enemy || sh.m.t < 0) continue;
      const m = sh.m;
      // The player's blasts always finish an enemy missile; the others may only shake a heavy one.
      if (hyp(m.x - x, m.y - y) < ex.radio * 1.6 + MS.MISILES[m.tipo].radioChoque && MS.golpear(m, from === 'jugador' ? 9 : 1)) {
        m.t = -1;
        const e = MS.MISILES[m.tipo].energia * 0.6;
        later(() => blast(m.x, m.y, e, 'nadie', 0), 50);
        if (from !== 'raton' && s.mode === 'play') {
          s.score += 50;
          pop(m.x, m.y + 8, '+50');
          if (from === 'jugador') avanzaMision('misiles');
        }
      }
    }
    for (const u of s.gigantes) if (u.viva) giantHit(u, G.explotar(u, x, y, energy, hiereRatones ? damage : 0), x, y);
    if (hiereRatones) {
      // Not while still popping out: the plane's own blast mustn't catch its pilot.
      for (const e of s.eyectados) if (!e.jefa && e.t > 0.5 && hyp(e.x - x, e.y + 8 - y) < ex.radio * 1.2) golpearEyectado(e);
    }
    if (hiereRatones && s.jefe && JF.tocado(s.jefe, x, y, ex.radio)) {
      const h = JF.golpear(s.jefe, x, y, damage * BOSS_MUL[s.spec.id]);
      s.jefeFlash = 0.1;
      if (h.bloqueado) pop(x, y + 10, s.jefe.tipo === 'nodriza' ? '¡Escudo!' : '¡Blindado!', P.metal);
      else if (h.derrotado) award(h.puntos ?? 0, x, y);
      else if (h.puntos) {
        s.score += h.puntos;
        pop(x, y + 12, `+${h.puntos}`);
      }
    }
    if (hiereRatones) {
      for (const f of s.fighters) {
        if (f.jefa && from === 'caida') continue;
        const dmg = damage * ex.dano(Math.max(0, hyp(f.a.x - x, f.a.y - y) - CZ.RADIO));
        if (dmg >= 0.25) hurtFighter(f, dmg);
      }
      for (const a of s.aereos) {
        if (a.hp <= 0) continue;
        const dmg = damage * ex.dano(Math.max(0, hyp(a.x - x, a.y - y) - AE.radio(a)));
        if (dmg < 0.25) continue;
        a.hp -= dmg;
        s.airFlash.set(a.id, 0.12);
        if (a.hp <= 0) abatirAereo(a);
      }
    }
    for (const c of s.cars) {
      const d = hyp(c.mid.x - x, c.mid.y - y);
      const imp = ex.impulso(d);
      if (imp > 0.5) FA.empujeVehiculo(c, ((c.mid.x - x) / (d || 1)) * imp, ((c.mid.y - y) / (d || 1)) * imp + imp * 0.5);
      if (hiereRatones) {
        let dmg = damage * ex.dano(d);
        {
          // Measure to the nearest plate of the hull, not its middle: a missile that hits
          // the edge of a big vehicle (Margarita's cart, the carrier) does its full damage.
          // Bombs hit the carrier extra hard — the deck and the hangar below are its weak spot.
          const look = A.VEH_LOOK[c.kind];
          const hx = Math.max(0, Math.abs(x - c.x) - look.w / 2);
          const hy = y < c.y ? c.y - y : Math.max(0, y - (c.y + look.h));
          dmg = damage * ex.dano(hyp(hx, hy)) * (c.kind === 'portaaviones' && s.golpeBomba ? 2.2 : 1);
        }
        if (dmg >= 0.25) hurtCar(c, dmg, x, y);
      }
    }
    if (s.mode === 'play' && !s.dead) {
      const p = s.plane;
      const d = hyp(p.x - x, p.y - y);
      const imp = ex.impulso(d);
      if (imp > 0.5) FV.empujar(p, s.spec.id, ((p.x - x) / (d || 1)) * imp, ((p.y - y) / (d || 1)) * imp);
      if ((from === 'raton' || from === 'caida') && ex.dano(Math.max(0, d - s.spec.hit)) * damage >= 0.3) {
        s.lastHit = 'misil';
        hurtPlane(from === 'caida' ? 1 : damage >= 2 ? 2 : 1, x, y);
      }
    }
  }

  const flyingNow = () => s.mode === 'play' && !s.dead;

  /**
   * Aerobatics only pay while a wave is on: not in the break between waves (the
   * shop holds it open with a clean sky), nor on the trip to another map.
   */
  const acrobaciaPaga = () => s.phase === 'wave' && s.transT <= 0 && !s.tienda && !s.attract;

  /**
   * The barrel roll (R / 🌀): a quick full roll that throws off guided missiles
   * close by (about one in three) and gives a blink of invulnerability. It only
   * scores when it dodged something: a missile after the plane or gunfire within
   * 160 px. Two paid rolls in a row are a «doble tonel».
   */
  function tonel() {
    if (s.tonelCd > 0 || s.despegue || s.congelado) return;
    const p = s.plane;
    s.tonelT = 0.55;
    s.tonelCd = 1.4;
    s.inv = Math.max(s.inv, 0.25);
    // What was coming, counted before the roll shakes any of it off.
    let amenaza = false;
    let esquivados = 0;
    for (const sh of s.shots) {
      if (!sh.enemy || sh.tgt !== p || sh.m.t < 0) continue;
      const d = hyp(sh.m.x - p.x, sh.m.y - p.y);
      if (d < 160) amenaza = true;
      if (sh.m.guiado && d < 90 && Math.random() < 0.3) {
        sh.m.guiado = false;
        esquivados++;
      }
    }
    if (!amenaza) amenaza = s.proy.some((b) => hyp(b.x - p.x, b.y - p.y) < 160) || s.shells.some((b) => hyp(b.x - p.x, b.y - p.y) < 160);
    const paga = acrobaciaPaga() && (esquivados > 0 || amenaza);
    // The window is wider than the roll's own cooldown (1.4 s), and only paid rolls count
    // towards it: a «doble» is two real dodges back to back, not two rolls in an empty sky.
    const doble = paga && s.t - s.tonelUlt < 2.2;
    if (paga) s.tonelUlt = s.t;
    const pts = !paga ? 0 : doble ? 150 : 50;
    s.score += pts;
    pop(
      p.x, p.y + 22,
      doble ? `🌀 ¡Doble tonel! +${pts}` : esquivados ? `🌀 ¡Tonel! Esquivaste ${esquivados}${pts ? ` · +${pts}` : ''}` : pts ? `🌀 ¡Tonel! +${pts}` : '🌀 ¡Tonel!',
      '#7ad8ff',
    );
    if (!s.attract) AB.uf();
  }

  /**
   * Counts full loops (360° of pitch) and pays for them while a wave is on and
   * there is someone to fight; a hesitant pull resets it. Loops in a row without
   * downing anything pay less each time (200, 100, 50, then nothing), and only a
   * loop that pays cools the nitro.
   */
  function acrobacias(dt: number) {
    const p = s.plane;
    s.tonelT = Math.max(0, s.tonelT - dt);
    s.tonelCd = Math.max(0, s.tonelCd - dt);
    if (s.despegue) return;
    const w = p.omega ?? 0;
    if (Math.abs(w) < 0.6) {
      s.giroQuieto += dt;
      if (s.giroQuieto > 0.8) s.giroAcc = 0;
    } else {
      s.giroQuieto = 0;
      if (Math.sign(w) !== Math.sign(s.giroAcc) && Math.abs(s.giroAcc) > 0.5) s.giroAcc = 0;
      s.giroAcc += w * dt;
    }
    if (Math.abs(s.giroAcc) >= Math.PI * 2) {
      s.giroAcc = 0;
      const hayEnemigos = s.cars.length > 0 || s.fighters.length > 0 || s.aereos.length > 0 || !!s.jefe || s.gigantes.some((u) => u.viva);
      const pts = acrobaciaPaga() && hayEnemigos ? ([200, 100, 50][s.rizosSeguidos] ?? 0) : 0;
      if (pts > 0) {
        s.rizosSeguidos++;
        s.score += pts;
        s.nitroCd = Math.max(0, s.nitroCd - 2);
      }
      pop(p.x, p.y + 24, pts ? `🔄 ¡Rizo! +${pts}` : '🔄 ¡Rizo!', P.gold);
      if (!s.attract) AB.uf();
    }
  }
  /** Damage multiplier from the «daño» upgrade. */
  const danoMul = () => 1.35 * (1 + 0.15 * s.niv.dano) * (s.boost === 'furia' ? 2 : 1);
  /** Most slots a weapon can have: a fixed ceiling. Slots only come from the mice's balloons. */
  const capMax = (k: Arma) => CAP_MAX[k];

  /**
   * How strong the player has become, 0…1: half of it the ⭐ levels bought
   * (firepower counts whole, armour and defence half, so buying survival isn't
   * punished as much), 30 % the slots won from balloons on top of the plane's own
   * load, 20 % flying something better than the pilot's home plane.
   */
  function poder(): number {
    const n = s.niv;
    const estrellas = (n.dano + n.municion + 0.5 * (n.salud + n.defensa)) / (3 * NIVEL_MAX);
    const base = HG.cargaInicial(s.spec, s.piloto);
    let ganadas = 0;
    for (const k of ARMAS) ganadas += Math.max(0, s.cap[k] - base[k]);
    const avion = CASA[s.piloto] === s.spec.id ? 0 : HG.rangoAvion(s.spec.id);
    return clamp(0.5 * estrellas + 0.3 * Math.min(1, ganadas / 4) + 0.2 * avion, 0, 1);
  }
  /**
   * THE difficulty dial (see `factorPresion`): 1 on wave 1 with a bare plane,
   * up to PRESION_MAX. Read it wherever the enemy should scale — toughness,
   * rate of fire, speed, numbers, how clever or bold the AI is — instead of
   * making up another formula from `s.wave`. Cheap: worked out twice a second.
   */
  let presionMemo = 1;
  let poderMemo = 0;
  let presionEn = -9;
  function presion(): number {
    if (Math.abs(s.t - presionEn) > 0.5) {
      presionEn = s.t;
      poderMemo = poder();
      presionMemo = factorPresion(s.wave, poderMemo, s.ayuda);
    }
    return presionMemo;
  }
  /**
   * How far the pressure is past the learning waves: 0 on waves 1–3 with a bare
   * plane (pressure up to 1.2), about 0.4 at wave 10, 0.8 at wave 15, up to 2 with
   * everything bought. For what must stay as it is early on and only grow later,
   * where the wave-based curves of the modules have already flattened out: the
   * hull of flyers, fighters and flying bosses, the fighters' skill, how fast
   * the next enemy arrives.
   */
  function veterania(): number {
    return Math.max(0, presion() - 1.2);
  }
  /**
   * Extra AI level for the ground vehicles (ia.ts adds it to `nivelIA`): 0…0.2
   * with the player's own strength, halved by the silent help. A bare plane gets
   * the wave's mice; a loaded one gets them a little sharper.
   */
  function agudeza(): number {
    presion();
    return 0.2 * poderMemo * (1 - 0.5 * clamp(s.ayuda, 0, 1));
  }
  /** Something new in the hangar: a cheer, and the names go on the wave card. */
  function celebrar(nuevos: string[]) {
    s.nuevos = [...s.nuevos, ...nuevos];
    if (!nuevos.length) return;
    AB.desbloqueo();
    later(() => pop(s.plane.x, s.plane.y + 40, `🔓 ¡Nuevo en el hangar: ${HG.resumirNuevos(nuevos)}!`, P.gold), 400);
  }
  /**
   * The hangar between waves (or before the first): swaps the airframe in
   * place, keeping position and speed. The slots won from balloons carry over
   * on top of the new plane's own load, and so does whatever was already spent:
   * swapping planes is not a free refill.
   */
  function cambiarAvion(id: ModeloAvion, bomba?: BombaTipo) {
    if (!HG.avionLibrePara(id, s.piloto)) return false;
    if (id !== s.spec.id) {
      const antes = HG.cargaInicial(s.spec, s.piloto);
      const faltan: Record<Arma, number> = { misil: s.cap.misil - s.ammo, bomba: s.cap.bomba - s.bombAmmo, bengala: s.cap.bengala - s.flares };
      s.spec = { ...HG.especDe(id), pilot: NOMBRE[s.piloto] };
      const ahora = HG.cargaInicial(s.spec, s.piloto);
      for (const k of ARMAS) s.cap[k] = Math.min(capMax(k), ahora[k] + Math.max(0, s.cap[k] - antes[k]));
      rellenarRack();
      s.ammo = Math.max(0, s.cap.misil - Math.max(0, faltan.misil));
      s.bombAmmo = Math.max(0, s.cap.bomba - Math.max(0, faltan.bomba));
      s.flares = Math.max(0, s.cap.bengala - Math.max(0, faltan.bengala));
      // Still between waves: this is the load the wave will start (and be resumed) with.
      if (s.phase === 'break') s.ckMun = { misil: s.ammo, bomba: s.bombAmmo, bengala: s.flares };
      presionEn = -9;
      // Damage carries over to the parts the new plane also has: no free repair by swapping.
      s.lost = s.lost.filter((q) => s.spec.parts.includes(q));
      s.hp = s.spec.parts.length + 1 - s.lost.length;
      FV.fijarDano(s.plane, danoDe(s.lost));
      s.heat = 0;
      s.hot = false;
      if (!HG.bombaLibre(s.bomba, id)) s.bomba = s.spec.bomba;
      VFX.explosion(s.fx, s.plane.x, s.plane.y, 0.6, { quieto: true, color: 'agua' });
    }
    if (bomba && HG.bombaLibre(bomba, id)) s.bomba = bomba;
    s.hudKey = '';
    save();
    return true;
  }
  function hangarInfo(): HangarInfo {
    return {
      avion: s.spec.id,
      bomba: s.bomba,
      piloto: s.piloto,
      libres: HG.HANGAR.filter((a) => HG.avionLibrePara(a.id, s.piloto)).map((a) => a.id),
      bombas: HG.TIPOS_BOMBA.filter((b) => HG.bombaLibre(b, s.spec.id)),
    };
  }
  /**
   * Fills a weapon's rack (all three without `kind`) and restarts its
   * emergency-reserve timer.
   */
  function rellenarRack(kind?: Arma) {
    if (!kind || kind === 'misil') {
      s.ammo = s.cap.misil;
      s.reloadT = 0;
    }
    if (!kind || kind === 'bomba') {
      s.bombAmmo = s.cap.bomba;
      s.bombReloadT = 0;
    }
    if (!kind || kind === 'bengala') {
      s.flares = s.cap.bengala;
      s.flareT = 0;
    }
  }
  /** Rounds in a weapon's rack right now, and adding to them (never above its slots). */
  const municion = (k: Arma) => (k === 'misil' ? s.ammo : k === 'bomba' ? s.bombAmmo : s.flares);
  function sumarMunicion(k: Arma, n: number) {
    const antes = municion(k);
    const v = Math.min(s.cap[k], antes + n);
    if (k === 'misil') s.ammo = v;
    else if (k === 'bomba') s.bombAmmo = v;
    else s.flares = v;
    return v - antes;
  }
  /** The weapon shortest of rounds (emptiest rack first; on a tie, the one with fewer slots), or null if all are full. */
  function armaEscasa(): Arma | null {
    let mejor: Arma | null = null;
    let nota = Infinity;
    for (const k of ARMAS) {
      if (municion(k) >= s.cap[k]) continue;
      const v = municion(k) / s.cap[k] + 0.01 * (s.cap[k] / capMax(k));
      if (v < nota) {
        nota = v;
        mejor = k;
      }
    }
    return mejor;
  }
  /**
   * A resupply: up to `n` rounds of each weapon (never above its slots).
   * Returns how many rounds actually went in.
   */
  function abastecer(n: number) {
    let total = 0;
    for (const k of ARMAS) total += sumarMunicion(k, n);
    return total;
  }
  /** Rounds of each weapon handed over for clearing a wave: full racks on the first lap of the maps, then 2, then 1. */
  const abastoDeOleada = (oleada: number) => Math.max(1, CAP_MAX.misil - Math.floor((oleada - 1) / 4));
  /** A boss shows up: one round of each weapon dropped in, so the fight isn't gun only. */
  function abastoJefe() {
    if (s.attract) return;
    if (abastecer(1) > 0) {
      later(() => pop(s.plane.x, s.plane.y + 34, '📦 ¡Munición para la jefa! +1 de cada arma', '#9ad8ff'), 900);
      AB.armaRecargada('misil');
    }
  }
  /** How much longer (or shorter) the emergency reserve takes: slower every wave, quicker with «munición». */
  const reservaMul = () => Math.min(RESERVA_TOPE, 1 + RESERVA_POR_OLEADA * Math.max(0, s.wave - 1)) * (1 - RESERVA_POR_NIVEL * s.niv.municion);
  /** Seconds the emergency reserve takes for each weapon right now. */
  const reservaT = (k: Arma) => (k === 'misil' ? s.spec.reload : k === 'bomba' ? RESERVA_BOMBA : RESERVA_BENGALA) * reservaMul();
  /**
   * The emergency reserve (see «The economy of scarcity» at the top): a weapon
   * at zero gets ONE round back after a long wait; with any round left its
   * timer stays at zero. The title screen's autopilot reloads quickly instead.
   */
  function pasoReserva(dt: number) {
    if (s.attract) {
      s.reloadT += dt;
      if (s.reloadT >= RECARGA_ATRACCION) {
        s.reloadT = 0;
        abastecer(1);
      }
      return;
    }
    const p = s.plane;
    if (s.ammo < 1) {
      s.reloadT += dt;
      if (s.reloadT >= reservaT('misil')) {
        s.ammo = 1;
        s.reloadT = 0;
        AB.armaRecargada('misil');
        pop(p.x, p.y + 20, '🚀 Misil de reserva', '#9ad8ff');
      }
    } else s.reloadT = 0;
    if (s.bombAmmo < 1) {
      s.bombReloadT += dt;
      if (s.bombReloadT >= reservaT('bomba')) {
        s.bombAmmo = 1;
        s.bombReloadT = 0;
        AB.armaRecargada('bomba');
        pop(p.x, p.y + 20, '💣 Bomba de reserva', '#9ad8ff');
      }
    } else s.bombReloadT = 0;
    if (s.flares < 1) {
      s.flareT += dt;
      if (s.flareT >= reservaT('bengala')) {
        s.flares = 1;
        s.flareT = 0;
        AB.armaRecargada('bengala');
        pop(p.x, p.y + 20, '✨ Bengalas de reserva', '#9ad8ff');
      }
    } else s.flareT = 0;
  }
  /** The last round of a weapon just left: say so once, and where more comes from. */
  function avisarSinMunicion(k: Arma) {
    if (s.attract || s.boost === (k === 'misil' ? 'cohetes' : k === 'bomba' ? 'bombas' : 'bengalas')) return;
    const seg = Math.round(reservaT(k));
    pop(s.plane.x, s.plane.y + 30, `${PRIZE_ICONO[k]} ¡Sin ${PRIZE_PLURAL[k]}! Atrapa globos 🎈 · reserva en ${seg} s`, '#ffd84a');
  }
  /** Buys one level of an upgrade if there are enough ⭐. */
  function mejorar(k: Mejorable) {
    const costo = s.niv[k] + 1;
    if (s.niv[k] >= NIVEL_MAX || s.puntosMejora < costo) return false;
    s.puntosMejora -= costo;
    s.niv[k]++;
    // «Munición» no longer adds slots (those only come from balloons): each level
    // shortens the emergency reserve 8 % (`reservaMul`).
    // «Salud»: the new plate comes on, but buying a level is not a full refill.
    if (k === 'salud') s.coraza = Math.min(s.niv.salud, s.coraza + 1);
    presionEn = -9;
    save();
    return true;
  }
  /** A delayed effect that only happens if the same game is still on. */
  function later(fn: () => void, ms: number) {
    const gen = s.gen;
    const run = () => {
      if (gen !== s.gen) return;
      // Paused: wait until the game runs again (no blasts or sounds while paused).
      if (s.paused) window.setTimeout(run, 100);
      else fn();
    };
    window.setTimeout(run, ms);
  }

  /** A flying mouse shot down by the player: points, its balloon, and UFOs leave a prize. */
  function abatirAereo(a: AE.Aereo) {
    award(AIR_SCORE[a.tipo], a.x, a.y);
    releasePrize(s.airPrize.get(a.id), a.x, a.y + 10);
    s.airPrize.delete(a.id);
    // A UFO always leaves something big: a nuclear bomb or, rarely, an extra plane.
    if (a.tipo === 'ovni' && !s.attract) celebrar(HG.registrar({ ovnis: 1 }));
    if (a.tipo === 'ovni') releasePrize(s.lives < MAX_VIDAS && Math.random() < 0.15 ? 'vida' : 'nuclear', a.x + 12, a.y + 14);
    for (let i = 0; i < 2; i++) VFX.pieza(s.fx, a.x, a.y, a.vx * 0.5 + rand(-50, 50), rand(20, 80), null, '#a88af0');
    // Gore mode: the helicopter crew, the balloon's gunner and the UFO's crew don't make it.
    if (s.gore) goreAereo(a);
    const ax = a.x, ay = a.y;
    later(() => blast(ax, ay, FA.ENERGIA.vehiculo, 'jugador', 0.8), 50);
  }

  /**
   * Gore mode, a flying mouse shot down: the crew is shredded in the air and
   * blood rains down; a helicopter or UFO also drops a body that bursts below.
   * Drones are unmanned.
   */
  function goreAereo(a: AE.Aereo) {
    if (a.tipo === 'dron') return;
    const pelo = a.tipo === 'ovni' ? GR.ESPACIAL : GR.PILOTO;
    GR.niebla(s.sangre, a.x, a.y, a.vx, a.vy, 10);
    GR.lluvia(s.sangre, a.x, a.y, a.vx, a.tipo === 'globo' ? 22 : 36, a.tipo === 'helicoptero' ? 34 : 22);
    if (a.tipo === 'ovni') GR.estallido(s.sangre, a.x, a.y + 4, a.vx, a.vy, pelo);
    else GR.despedazar(s.sangre, a.x, a.y, a.vx, a.vy, pelo, goreK);
    if (a.tipo !== 'globo') {
      GR.cuerpo(s.sangre, a.x + rand(-4, 4), a.y, a.vx * 0.5 + rand(-40, 40), rand(20, 70), pelo);
      lamentoEn(GR.L_NOO, a.x, a.y);
    } else lamentoEn(GR.L_MUERTE, a.x, a.y);
  }
  /** Gore mode: a hit on a flying mouse's cabin draws a spurt (and a little mist). */
  function goreAereoHerido(a: AE.Aereo, hx: number, hy: number) {
    if (a.tipo === 'dron' || Math.random() > 0.55) return;
    GR.sangre(s.sangre, hx, hy, hx - a.x, 1, 5, 0.9, 3);
    GR.niebla(s.sangre, hx, hy, a.vx, a.vy, 2);
  }

  /** The storm's wave: fighters only, a few at a time, coming quickly. */
  function prepararTormenta() {
    s.queue = [];
    s.airQueue = [];
    s.bigQueue = [];
    s.fighterQueue = 6 + 2 * Math.floor((s.wave - 1) / 4);
    s.tormentaTot = s.fighterQueue;
    s.despeje = 0;
    s.fighterT = 2;
    s.rayoT = rand(4, 7);
  }

  /**
   * ☢️ The nuclear bomb: everything on screen goes, missiles included; bosses
   * take a heavy blow. A white-out, a long shake and a deep boom.
   */
  /** The nuke leaves the bay; a moment later its parachute opens and it drifts down. */
  function soltarNuke() {
    const p = s.plane;
    s.nukes--;
    s.nuke = { x: p.x, y: p.y - 6, vx: p.vx * 0.6, vy: p.vy * 0.5 - 20, t: 0 };
    s.banner = '☢️ ¡Bomba nuclear lanzada! ¡Aléjate!';
    window.setTimeout(() => {
      if (s.banner.startsWith('☢️ ¡Bomba')) s.banner = '';
    }, 2400);
    if (!s.attract) sfx.warn();
    fx('bomba', sfx.bomb, { vol: 0.6, rate: 0.7 });
  }
  function stepNuke(dt: number) {
    const n = s.nuke;
    if (!n) return;
    n.t += dt;
    const abierto = n.t > NUKE_CAIDA;
    if (abierto) {
      // Under the canopy: a slow, swaying descent.
      n.vx += (-n.vx) * Math.min(1, dt * 1.5) + FV.viento(s.t, n.x, n.y) * 0.4 * dt;
      n.vy += (-38 - n.vy) * Math.min(1, dt * 2.5);
    } else n.vy -= FA.GRAVEDAD * dt;
    n.x = clamp(n.x + n.vx * dt, 20, LEVEL - 20);
    n.y += n.vy * dt;
    if (Math.floor(n.t * 4) % 2 === 0) L.luz(s.luces, n.x, n.y, 10, '#ff4a3c', 0.05);
    if (n.y <= ground(n.x) + 45 || n.t > 9) {
      s.nuke = null;
      detonarNuclear(n.x, Math.max(n.y, ground(n.x)));
    }
  }

  function detonarNuclear(nx = s.plane.x, ny = s.plane.y) {
    // The camera's view around the burst: everything in sight goes.
    const x0 = nx - view.vw * 0.6, x1 = nx + view.vw * 0.6;
    const seen = (x: number) => x > x0 && x < x1;
    for (const c of s.cars) if (seen(c.x)) hurtCar(c, isBoss(c.kind) ? s.bossMax * 0.35 : 99);
    for (const a of s.aereos) if (a.hp > 0 && seen(a.x)) {
      a.hp = 0;
      abatirAereo(a);
    }
    for (const f of s.fighters) if (seen(f.a.x)) hurtFighter(f, f.jefa ? f.hpMax * 0.35 : 99);
    goreK = 3;
    goreNuke = true;
    for (const u of s.gigantes) if (u.viva && seen(u.x)) giantHit(u, G.golpear(u, u.x, u.y + 6, 99), u.x, u.y);
    goreK = 1;
    goreNuke = false;
    if (s.gore) GR.reventarArrastrados(s.sangre, nx, ny, view.vw);
    for (const e of s.eyectados) if (!e.jefa && seen(e.x)) golpearEyectado(e);
    for (const sh of s.shots) if (sh.enemy && sh.m.t >= 0) sh.m.t = -1;
    s.proy = [];
    if (s.jefe && seen(s.jefe.x)) for (let i = 0; i < 6; i++) {
      const h = JF.golpear(s.jefe, s.jefe.x + rand(-40, 40), s.jefe.y + rand(-20, 20), 6);
      if (h.derrotado) award(h.puntos ?? 0, s.jefe.x, s.jefe.y);
    }
    if (sobreMar(nx)) AG.nuclear(mar, nx);
    // The mushroom: a column of fireballs climbing from the ground zero, and a ring along the ground.
    for (let i = 0; i < 7; i++) VFX.explosion(s.fx, nx + rand(-12, 12), ny + i * 22, 9 - i * 0.6, { quieto: still || s.calma });
    for (const dx of [-90, -50, 50, 90]) VFX.explosion(s.fx, nx + dx, ground(nx + dx) + 4, 5, { quieto: still || s.calma, suelo: true });
    L.luz(s.luces, nx, ny + 60, 120, '#fff2c0', 0.8);
    s.flashMap = 1;
    s.shake = 12;
    pop(s.plane.x, s.plane.y + 30, '☢️ ¡BOMBA NUCLEAR!', P.gold);
    if (!s.attract) AB.nuclear();
  }

  /** A line on the mice's radio. Low-priority chatter waits its turn; urgent lines cut in. */
  function radio(quien: string, frases: string[], urgente = false) {
    if (s.attract || s.mode !== 'play') return;
    if (s.radio && s.radio.t < (urgente ? 1.2 : 3.2)) return;
    // Phones: chatter waits while Margarita's bubble is up, so the two cards don't stack at the top.
    if (view.touch && !urgente && s.say) return;
    s.radio = { quien, texto: frases[Math.floor(Math.random() * frases.length)], t: 0 };
    AB.radioRaton();
    s.hudKey = '';
  }
  /** A pilot bails out of a downed plane: a cry, a pop upwards and a parachute. */
  function eyectar(x: number, y: number, vx: number, jefa: boolean) {
    s.eyectados.push({ x, y, vx: vx * 0.3, vy: 110, t: 0, jefa });
    if (!s.attract) AB.eyeccion(panOf(x));
    if (!jefa) pop(x, y + 16, RADIO.grito[Math.floor(Math.random() * RADIO.grito.length)], '#ffd0e8');
  }
  /** Gore mode: a pilot under his parachute caught by fire bursts red; the empty canopy flutters down. */
  function reventarEyectado(e: (typeof s.eyectados)[number]) {
    if (e.t >= 16) return;
    GR.estallido(s.sangre, e.x, e.y + 4, e.vx, e.vy, GR.PILOTO);
    lamentoEn(GR.L_DESMEMBRAR, e.x, e.y);
    if (e.t > 0.55) for (let i = 0; i < 2; i++) VFX.pieza(s.fx, e.x + rand(-4, 4), e.y + 12, rand(-30, 30), rand(10, 40), null, i ? '#ff9ad0' : P.white);
    // Past its time: the list filter drops it.
    e.t = 99;
  }
  /** The canopy shot to rags: it flaps uselessly and the pilot drops like a stone. */
  function romperParacaidas(e: (typeof s.eyectados)[number]) {
    if (e.roto || e.t >= 16) return;
    e.roto = true;
    e.vy = Math.min(e.vy, -10);
    for (let i = 0; i < 5; i++) VFX.pieza(s.fx, e.x + rand(-6, 6), e.y + 12, rand(-40, 40), rand(0, 50), null, i % 2 ? '#ff9ad0' : P.white);
    if (s.mode === 'play') pop(e.x, e.y + 22, RADIO.grito[Math.floor(Math.random() * RADIO.grito.length)], '#ffd0e8');
    if (!s.attract) sfx.pop();
    // Gore mode: and he knows it.
    lamentoEn(GR.L_NOO, e.x, e.y);
  }
  /**
   * Fire that catches a bailed-out pilot: in gore mode he bursts; otherwise he goes
   * limp and his canopy tears, so he falls.
   */
  function golpearEyectado(e: (typeof s.eyectados)[number]) {
    if (e.jefa || e.t >= 16) return;
    if (s.gore) reventarEyectado(e);
    else romperParacaidas(e);
  }

  /**
   * Gore mode, a fighter pilot who didn't bail out: into the ground he is torn
   * apart on the spot; up in the air a red burst, and his body falls trailing
   * a red streak and bursts where it lands.
   */
  function goreCaza(x: number, y: number, vx: number, vy: number) {
    const gy = ground(x);
    if (y - gy < 10 && !sobreMar(x)) {
      GR.despedazar(s.sangre, x, gy + 4, vx * 0.6, 40, GR.PILOTO, 1.5);
      GR.charco(s.sangre, x, gy, 18);
      return;
    }
    lamentoEn(GR.L_NOO, x, y);
    GR.niebla(s.sangre, x, y, vx, vy, 10);
    GR.sangre(s.sangre, x, y, vx, vy, 18, 1.3, 5);
    GR.lluvia(s.sangre, x, y, vx, 14, 18);
    GR.cuerpo(s.sangre, x, y, vx * 0.6, vy * 0.4 + 40, GR.PILOTO);
  }

  /** Damages a mouse fighter; at 0 it blows apart (scored only if the player did it). */
  function hurtFighter(f: CZ.Caza, dmg: number, byPlayer = true) {
    if (f.hp <= 0) return;
    // She doesn't crash on her own: the ground only scrapes her.
    if (f.jefa && !byPlayer) dmg = Math.min(dmg, 1);
    f.hp -= dmg;
    f.flash = 0.1;
    if (f.jefa && f.hp > 0 && Math.random() < 0.25 && (!s.say || s.say.t > 1.5)) talk(SAY.dueloHurt[Math.floor(Math.random() * SAY.dueloHurt.length)], f.a.x, f.a.y);
    // Gore mode: fire through the canopy leaves a red mist behind the cockpit.
    if (s.gore && !f.jefa && f.hp > 0 && byPlayer && Math.random() < 0.6) {
      GR.niebla(s.sangre, f.a.x, f.a.y + 2, f.a.vx, f.a.vy, 4);
      GR.sangre(s.sangre, f.a.x, f.a.y + 2, -f.a.vx, 0, 3, 0.7, 3);
    }
    if (f.hp > 0) return;
    if (f.jefa) {
      s.duelo = false;
      talk(SAY.dueloFin, f.a.x, f.a.y);
      award(4000, f.a.x, f.a.y);
      s.puntosMejora++;
      s.shake = 10;
      AB.jefeVencido();
      releasePrize('especial', f.a.x, f.a.y);
      for (const k of ['misil', 'bomba', 'bengala'] as Arma[]) releasePrize(k, f.a.x + rand(-30, 30), f.a.y);
      if (s.meta < META_MAX) {
        s.meta++;
        pop(f.a.x, f.a.y + 30, '¡+1 pescado recuperado! 🐟', P.gold);
      }
      eyectar(f.a.x, f.a.y, f.a.vx, true);
      // A little parachute: she bails out, of course.
      for (let i = 0; i < 6; i++) VFX.pieza(s.fx, f.a.x, f.a.y, f.a.vx * 0.4 + rand(-80, 80), rand(20, 110), null, i % 2 ? '#d02a3a' : '#e8e0d0');
      later(() => blast(f.a.x, f.a.y, FA.ENERGIA.bomba, 'nadie', 0), 40);
      return;
    }
    const { x, y, vx, vy } = f.a;
    if (byPlayer) {
      award(CZ.PUNTOS, x, y);
      avanzaMision('cazas');
      // Not every pilot gets out in time.
      if (Math.random() < 0.55) eyectar(x, y, vx, false);
      else {
        if (s.mode === 'play') pop(x, y + 16, '¡No alcanzó a saltar!', '#ffd0e8');
        if (s.gore) goreCaza(x, y, vx, vy);
      }
      radio(`Ratón ${1 + (f.id % 4)}`, RADIO.caido, true);
      // Sometimes a downed fighter leaves a golden balloon with a special upgrade (not too often).
      if (s.especialCd <= 0 && Math.random() < 0.3) {
        releasePrize('especial', x, y + 10);
        s.especialCd = 25;
      } else if (Math.random() < 0.3) {
        // Or a weapon's balloon: a fighter is hard to bring down, and up in the storm
        // (no convoy below) they are the only ones carrying ammunition.
        releasePrize(globoDeArma(), x, y + 10);
      }
    }
    for (let i = 0; i < 3; i++) VFX.pieza(s.fx, x, y, vx * 0.4 + rand(-60, 60), vy * 0.4 + rand(20, 90), null, '#7a5ad0');
    // Gore mode: no parachute when it crashes on its own, so the pilot goes with it.
    if (s.gore && !byPlayer) goreCaza(x, y, vx, vy);
    later(() => blast(x, y, FA.ENERGIA.vehiculo, 'jugador', 0.8), 30);
  }

  /**
   * Margarita's aircraft carrier: launches a mouse fighter off the deck every
   * few seconds and its AA guns fire tracer bursts at the plane.
   */
  function carrierStep(c: Car, dt: number) {
    if (s.mode !== 'play' || s.dead) return;
    // Iced over or knocked out by an EMP: no launches, no flak.
    if (c.mem.hielo > 0 || c.mem.emp > 0) return;
    const p = s.plane;
    c.mem.lanza = (c.mem.lanza ?? 4) - dt;
    if (c.mem.lanza <= 0 && s.fighters.length < 3) {
      const d = A.PORTAAVIONES_CUBIERTA;
      const f = CZ.crear(c.x + d.x0 + 8, c.y + d.y + 6, false, Math.max(3, s.wave));
      f.a.vx = -130;
      f.a.vy = 40;
      s.fighters.push(f);
      c.mem.lanza = rand(8, 12);
      if (!s.attract) AB.bocina();
      puff(c.x + d.x0 + 8, c.y + d.y + 4, 3, false, 0.8);
      if (!s.say || s.say.t > 1.5) talk(SAY.despegue[Math.floor(Math.random() * SAY.despegue.length)]);
      fx('misil', sfx.launch, { vol: 0.4, rate: 0.7, dur: 0.5 }, c.x);
    }
    // Her speciality: boomerang missiles. Dodge one and it loops back for
    // another go (twice), then burns out.
    c.mem.bumeran = (c.mem.bumeran ?? 3) - dt;
    if (c.mem.bumeran <= 0 && hyp(p.x - c.x, p.y - c.y) < 600) {
      c.mem.bumeran = rand(5, 7.5);
      for (const m of MS.lanzar('buscador', c.x + 30, c.y + 26, p, Math.max(3, s.wave), Math.random)) {
        s.shots.push({ m, enemy: true, tgt: p, trail: 0, vueltas: 2 });
      }
      fx('misil', sfx.enemyLaunch, { vol: 0.5, rate: 0.75 }, c.x);
      if (!s.say || s.say.t > 1.5) talk('¡Mis misiles bumerán siempre vuelven! &%#');
    }
    c.mem.aa = (c.mem.aa ?? 2) - dt;
    if (c.mem.aa <= 0) {
      c.mem.aa = rand(1.4, 2.4);
      let fired = false;
      for (const [tx, ty] of A.PORTAAVIONES_TORRETAS) {
        const ox = c.x + tx, oy = c.y + ty;
        const d = hyp(p.x - ox, p.y - oy);
        if (d > 420) continue;
        const v = 300;
        const lead = d / v;
        const ax = p.x + p.vx * lead - ox, ay = p.y + p.vy * lead - oy;
        const n = hyp(ax, ay) || 1;
        for (let k = 0; k < 3; k++) {
          s.proy.push(AE.nuevoProyectil({ x: ox, y: oy, vx: (ax / n) * v + rand(-18, 18), vy: (ay / n) * v + rand(-18, 18), tipo: 'balin', trazador: true }));
        }
        fired = true;
      }
      if (fired && !s.attract) AB.metrallaEnemiga(panOf(c.x), hyp(c.x - p.x, c.y - p.y), 3);
    }
  }

  /** Gore mode: a hit through a vehicle (not a boss) draws a spurt from its cabin. */
  function goreCabina(c: Car, hx: number, hy: number) {
    if (isBoss(c.kind) || Math.random() > 0.6) return;
    const look = A.VEH_LOOK[c.kind];
    const cx = clamp(hx, c.x - look.w / 3, c.x + look.w / 3), cy = c.y + look.h * 0.75;
    GR.sangre(s.sangre, cx, cy, cx - c.x, 2, 7, 1, 3);
    if (Math.random() < 0.3) GR.salpicon(s.sangre, cx, cy - 2, 2);
  }
  /**
   * Gore mode, a vehicle (not a boss) destroyed: the crew is thrown out and torn
   * apart, one more flies high and bursts where he lands; on land the charred
   * cabin is left with a bloody windshield and a pool, at sea a red slick.
   */
  function goreTripulacion(c: Car) {
    const look = A.VEH_LOOK[c.kind];
    const top = c.y + look.h * 0.7;
    const mar = sobreMar(c.mid.x);
    const n = c.kind === 'bici' ? 1 : look.w >= 34 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const lado = i % 2 ? 1 : -1;
      GR.despedazar(s.sangre, c.mid.x + lado * rand(2, look.w / 3), top, lado * rand(30, 90), rand(50, 110), GR.TRIPULANTE, goreK);
    }
    GR.cuerpo(s.sangre, c.mid.x, top + 4, rand(-90, 90), rand(150, 210), GR.TRIPULANTE);
    lamentoEn(Math.random() < 0.5 ? GR.L_NOO : GR.L_MUERTE, c.mid.x, top);
    GR.lluvia(s.sangre, c.mid.x, top + 12, 0, 14, look.w);
    if (mar) GR.marea(s.sangre, c.mid.x, c.kind === 'fragata' ? 34 : 22, look.w * 1.4);
    else GR.chatarra(s.sangre, c.mid.x, ground(c.mid.x), look.w);
  }
  function hurtCar(c: Car, dmg: number, hx?: number, hy?: number) {
    if (c.hp <= 0) return;
    c.hp -= dmg;
    c.flash = 0.12;
    if (s.gore && c.hp > 0 && hx !== undefined && hy !== undefined) goreCabina(c, hx, hy);
    if (isBoss(c.kind) && c.hp > 0 && Math.random() < 0.3 && (!s.say || s.say.t > 1.5)) talk(SAY.hurt[Math.floor(Math.random() * SAY.hurt.length)]);
    if (c.hp > 0) return;
    const spec = VEH[c.kind];
    if (isBoss(c.kind)) {
      talk(c.kind === 'portaaviones' ? SAY.hundida : SAY.defeat, c.mid.x, c.mid.y);
      if (c.kind === 'portaaviones') s.enValpo = true;
      s.puntosMejora++;
      releasePrize('especial', c.mid.x, c.mid.y + 30);
      // Beating her on land opens the way to the sea.
      s.shake = 8;
      for (let i = 0; i < 2; i++) s.crates.push({ x: c.mid.x + i * 10 - 5, y: c.mid.y + 10, vx: rand(-15, 15), vy: 80, t: 0, landed: 0 });
      later(() => blast(c.mid.x, c.mid.y, FA.ENERGIA.bomba, 'nadie', 0), 60);
    }
    award(spec.score, c.mid.x, c.mid.y);
    // Fuel and ammo cook off: a few smaller blasts after the big one.
    for (let i = 0; i < 3; i++) {
      const ex = c.mid.x + rand(-14, 14), ey = c.mid.y + rand(0, 16);
      later(() => blast(ex, ey, rand(0.8, 1.6), 'nadie', 0), 140 + i * 130 + rand(0, 80));
    }
    releasePrize(s.carPrize.get(c.id), c.mid.x, c.y + A.VEH_LOOK[c.kind].h + 6);
    s.carPrize.delete(c.id);
    VFX.restos(s.fx, c.mid.x, ground(c.mid.x), A.VEH_LOOK[c.kind].w);
    if (sobreMar(c.mid.x)) AG.naufragio(mar, c.mid.x, A.VEH_LOOK[c.kind].w, spec.color, isBoss(c.kind));
    // The crew bails out and fights on foot.
    if (s.mapa !== 'oceano' && !isBoss(c.kind) && Math.random() < (s.wave < 4 ? 0.3 : 0.6)) s.gigantes.push(...G.desembarcar(c.x, c.y, 1 + Math.floor(Math.random() * 2), Math.random, s.wave));
    // Gore mode: not all of the crew makes it out.
    if (s.gore && !isBoss(c.kind)) goreTripulacion(c);
    // It comes apart: chunks of hull fly off smoking.
    for (let i = 0; i < 3 + (isBoss(c.kind) ? 4 : 0); i++) VFX.pieza(s.fx, c.mid.x + rand(-6, 6), c.mid.y + 4, rand(-70, 70), rand(50, 110), null, i % 2 ? '#8064d8' : '#b49af4');
    // The wreck goes up a moment later: chain reactions are allowed.
    later(() => blast(c.mid.x, c.mid.y, FA.ENERGIA.vehiculo, 'jugador', 0.8), 60);
    if (Math.random() < 0.2) s.crates.push({ x: c.mid.x, y: c.mid.y + 6, vx: rand(-10, 10), vy: 70, t: 0, landed: 0 });
  }

  /**
   * A hit tears off the part nearest to where it struck; with every part
   * gone, the next hit blows the plane up. (hx, hy) is the impact point.
   */
  function hurtPlane(n = 1, hx = s.plane.x, hy = s.plane.y) {
    if (s.inv > 0 || s.dead || s.attract) return;
    // Defence: a chance to glance off (6 % per level, 30 % at most). The blink of
    // invulnerability is short, but not zero: a laser or a body held against the
    // plane would otherwise roll the dice again every frame.
    if (Math.random() < Math.min(0.3, 0.06 * s.niv.defensa)) {
      s.inv = 0.25;
      pop(s.plane.x, s.plane.y + 20, '🛡️ ¡Desviado!', '#9ad8ff');
      return;
    }
    // Armour from «salud»: a plate per point of damage, and what it can't soak goes through.
    if (s.coraza > 0) {
      const abs = Math.min(s.coraza, n);
      s.coraza -= abs;
      n -= abs;
      s.hurtFlash = 0.15;
      pop(s.plane.x, s.plane.y + 20, `❤️ Coraza (${s.coraza})`, '#ff9ad0');
      if (n <= 0) {
        s.inv = 0.5;
        return;
      }
    }
    if (s.mision?.id === 'piezas') s.mision.fallida = true;
    const p = s.plane;
    s.inv = 0.9;
    s.hurtFlash = 0.3;
    fx('impacto', sfx.hurt, { vol: 0.9 });
    for (let k = 0; k < n && !s.dead; k++) {
      const left = s.spec.parts.filter((q) => !s.lost.includes(q));
      if (!left.length) {
        destroyPlane();
        break;
      }
      // Impact point in the plane's own frame (nose = +x, sprite y down).
      const dx = hx - p.x;
      const dy = hy - p.y;
      const c = Math.cos(p.rumbo);
      const sn = Math.sin(p.rumbo);
      const lx = dx * c + dy * sn;
      const ly = -(-dx * sn + dy * c) * (p.alabeo >= 0 ? 1 : -1);
      const anchors = A.LOOKS[s.spec.id].parts;
      let part = left[0];
      let best = Infinity;
      for (const q of left) {
        const [ax, ay] = anchors[q] ?? [0, 0];
        const d = hyp(ax - lx, ay - ly);
        if (d < best) {
          best = d;
          part = q;
        }
      }
      s.lost.push(part);
      FV.fijarDano(p, danoDe(s.lost));
      tearOff(part);
    }
    s.hp = s.spec.parts.length + 1 - s.lost.length;
    if (s.dead) s.hp = 0;
  }

  /** World position of one of the plane's parts. */
  function partAt(part: Parte) {
    const p = s.plane;
    const [ax, ay] = A.LOOKS[s.spec.id].parts[part] ?? [0, 0];
    const ly = -ay * (p.alabeo >= 0 ? 1 : -1);
    return { x: p.x + ax * Math.cos(p.rumbo) - ly * Math.sin(p.rumbo), y: p.y + ax * Math.sin(p.rumbo) + ly * Math.cos(p.rumbo) };
  }

  /** A part flies off: sparks, smoke, a spinning piece and a shout. */
  function tearOff(part: Parte) {
    const p = s.plane;
    AB.piezaRota(part);
    const at = partAt(part);
    VFX.pieza(s.fx, at.x, at.y, p.vx * 0.5 + rand(-40, 40), p.vy * 0.5 + rand(20, 60), A.partSprite(s.spec.id, part), A.LOOKS[s.spec.id].ink);
    for (let i = 0; i < 8; i++) s.shards.push({ x: at.x, y: at.y, vx: rand(-60, 60), vy: rand(-20, 70), t: 0, c: [P.gold, '#ff9a3c', P.metal, P.white][i % 4] });
    for (let i = 0; i < 4; i++) puff(at.x, at.y, rand(2, 4), true, rand(0.8, 1.4));
    pop(at.x, at.y + 12, `¡Perdiste ${PART_NAME[part]}!`, P.red);
  }

  /** The last hit: the whole plane goes up in one big blast. */
  function destroyPlane() {
    const p = s.plane;
    // The autopilot of the title screen never goes down: it bounces back up.
    if (s.attract) {
      p.vy = Math.abs(p.vy) + 90;
      p.y = Math.max(p.y, ground(p.x) + 20);
      return;
    }
    // A moment of slow motion to read what happened; the help rises a notch.
    if (!s.calma && !still) s.slowT = 1;
    s.ayuda = Math.min(1, s.ayuda + 0.34);
    s.deathsWave++;
    AB.derribo();
    s.dead = true;
    s.deadT = 0;
    s.hp = 0;
    // Into the sea: no fireball, a huge splash and the plane sinks out of sight.
    if (sobreMar(p.x) && p.y - OC.NIVEL_MAR < 30) {
      s.hundido = { x: p.x, vx: p.vx * 0.25, ang: p.rumbo };
      AG.explosion(mar, p.x, 0, 4, false, true);
      AG.naufragio(mar, p.x, 22, A.LOOKS[s.spec.id].ink, false);
      VFX.salpicar(s.fx, p.x, OC.NIVEL_MAR, 4, still || s.calma);
      for (let i = -2; i <= 2; i++) if (splashes.length < 30) splashes.push({ x: p.x + i * 9, t: Math.abs(i) * 0.08 });
      for (let i = 0; i < 8; i++) puff(p.x + rand(-16, 16), OC.NIVEL_MAR + rand(2, 10), rand(1.5, 3), false, 0.8, rand(-20, 20), rand(20, 50));
      AB.salpicadura(panOf(p.x), 4);
      s.shake = 3;
      s.overT = 1.8;
      s.reason = 'avion';
      return;
    }
    for (const part of s.spec.parts) {
      if (s.lost.includes(part)) continue;
      const at = partAt(part);
      VFX.pieza(s.fx, at.x, at.y, p.vx * 0.4 + rand(-70, 70), rand(10, 90), A.partSprite(s.spec.id, part), A.LOOKS[s.spec.id].ink);
    }
    VFX.pieza(s.fx, p.x, p.y, p.vx * 0.3, 30, A.planeSprite(s.spec.id, s.spec.parts), A.LOOKS[s.spec.id].ink);
    blast(p.x, p.y, FA.ENERGIA.bomba, 'nadie', 0);
    later(() => blast(p.x + rand(-8, 8), p.y + rand(-6, 6), FA.ENERGIA.vehiculo, 'nadie', 0), 120);
    later(() => blast(p.x + rand(-10, 10), p.y + rand(-6, 6), FA.ENERGIA.misilJugador, 'nadie', 0), 260);
    s.shake = 10;
    s.overT = 1.8;
    s.reason = 'avion';
  }

  /** A fresh plane after losing one: same pilot, all parts back, a moment of grace. */
  function respawn() {
    const right = Math.cos(s.plane.rumbo) >= 0;
    const rx = clamp(s.camX + view.vw * (right ? 0.3 : 0.7), 40, LEVEL - 40);
    const ry = s.mapa === 'tormenta' ? 700 : Math.min(CEIL - 60, Math.max(220, ground(rx) + 120));
    s.plane = FV.nuevoAvion(s.spec.id, rx, ry, right);
    s.hundido = null;
    // A fresh plane: not iced over, no nitro or cooling carried from the old one.
    s.hielo = 0;
    s.congelado = false;
    s.nitroT = 0;
    s.enfriaT = 0;
    s.nitroCalor = 0;
    s.nitroQuemado = false;
    s.nitroSuper = false;
    s.nitroNivel = 0;
    s.frenoAutoT = 0;
    s.lost = [];
    FV.fijarDano(s.plane, FV.SANO);
    s.hp = s.spec.hp;
    s.dead = false;
    // A couple of seconds of grace (a little more while the silent help is up), and
    // the guided missiles already in the air fizzle out so the new plane isn't shot
    // down as it arrives.
    s.inv = 2 + 0.5 * s.ayuda;
    for (const sh of s.shots) if (sh.enemy && sh.m.t >= 0 && sh.m.guiado) {
      FU.estallar(s.fuegos, sh.m.x, sh.m.y, 0, 0, 'chispazo', MS.MISILES[sh.m.tipo].fuego.paleta, 0.8);
      sh.m.t = -1;
    }
    // Losing a plane is not a refill: the new one comes with a single round of each
    // weapon, whatever the slots won.
    s.ammo = Math.min(1, s.cap.misil);
    s.bombAmmo = Math.min(1, s.cap.bomba);
    s.flares = Math.min(1, s.cap.bengala);
    s.reloadT = s.bombReloadT = s.flareT = 0;
    s.flareCd = 0;
    // The gun only cools while flying, so a plane lost with it hot would be born hot.
    s.heat = 0;
    s.hot = false;
    s.gunT = 0;
    s.bocaT = 0;
    // A concrete tip about what just got the plane, not a scolding.
    const tip = {
      misil: 'Tip: gira fuerte en el último momento o suelta bengalas (L / ✨)',
      bala: 'Tip: las ráfagas se esquivan cambiando de altura; usa la metralla contra los cazas',
      suelo: 'Tip: no bajes en picada; acelera para recuperar altura',
      jefe: 'Tip: rompe primero las piezas que disparan',
      choque: 'Tip: mantente lejos del jefe',
    }[s.lastHit];
    s.banner = `${s.lives === 1 ? '¡Último avión!' : `¡Otro avión! Quedan ${s.lives}`} · ${tip}`;
    window.setTimeout(() => {
      if (s.banner.startsWith('¡Otro') || s.banner.startsWith('¡Último')) s.banner = '';
    }, 3600);
    sfx.achievement();
  }

  /**
   * Badly broken ground ahead of a vehicle (it drives left): a crater deep or
   * wide enough to be worth a bridge. Returns its span, or null.
   */
  function brokenSpan(c: Car, ahead = 40): [number, number] | null {
    const half = A.VEH_LOOK[c.kind].w / 2;
    const deep = (x: number) => baseAt(x) - ground(x) > 2;
    let x0 = -1;
    for (let x = Math.round(c.x + half); x > c.x - half - ahead; x--) {
      if (deep(x)) {
        x0 = x;
        break;
      }
    }
    if (x0 < 0) return null;
    let a = x0;
    let b = x0;
    while (a > PANTRY.x1 && deep(a - 1)) a--;
    while (b < LEVEL - 1 && deep(b + 1)) b++;
    let depth = 0;
    for (let x = a; x <= b; x++) depth = Math.max(depth, baseAt(x) - ground(x));
    return b - a >= 6 && (depth >= 6 || b - a >= 22) ? [a - 2, b + 2] : null;
  }

  /** A plank bridge from x0 to x1: the deck becomes ground, painted into the strip. */
  function bridge(x0: number, x1: number, log = true) {
    x0 = Math.max(0, Math.round(x0));
    x1 = Math.min(LEVEL, Math.round(x1));
    if (x1 - x0 < 4) return;
    if (log && s.bridges.length < 120) s.bridges.push([x0, x1]);
    const y0 = HEIGHTS[x0];
    const y1 = HEIGHTS[x1];
    for (let x = x0; x <= x1; x++) {
      const h = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
      if (HEIGHTS[x] < h) HEIGHTS[x] = h;
      A.bridgeColumn(sg, x, strip.top - Math.round(h), x0);
    }
  }

  /** Before a boss: a repair balloon if the plane is hurt. */
  function prepJefe() {
    if (s.lost.length && !s.prizes.some((q) => q.kind === 'reparar')) releasePrize('reparar', s.plane.x + 70, s.plane.y - 30);
  }

  /** Margarita in her fighter: a one-on-one dogfight, nothing else in the sky. */
  function iniciarDuelo(mejor = false) {
    const p = s.plane;
    prepJefe();
    const fromRight = Math.cos(p.rumbo) >= 0;
    const f = CZ.crear(clamp(s.camX + (fromRight ? view.vw + 120 : -120), 40, LEVEL - 40), clamp(p.y + 80, 200, CEIL - 120), !fromRight, s.wave, true, true, mejor ? 'raptor' : 'sukhoi');
    if (mejor) f.hp = f.hpMax = f.hpMax * 1.3;
    s.fighters.push(f);
    s.bossMax = f.hpMax;
    s.duelo = true;
    talk(SAY.duelo, f.a.x, f.a.y);
    s.sayT = 5;
    s.banner = mejor ? '✈️ ¡Duelo: Margarita en su caza nuevo!' : '✈️ ¡Duelo: Margarita en su caza!';
    window.setTimeout(() => {
      if (s.banner.startsWith('✈️ ¡Duelo')) s.banner = '';
    }, 2600);
    AB.jefeLlega();
  }

  /** Brings in a flying boss just off screen, at a height in its own zone. */
  function spawnBoss(tipo: JF.TipoJefe) {
    const p = s.plane;
    const [lo, hi] = JF.ZONA[tipo];
    prepJefe();
    const j = JF.crear(tipo, clamp(s.camX + view.vw + 140, 150, LEVEL - 150), clamp(p.y + 60, lo, hi), s.wave);
    // Its own growth stops at wave 14 (+40 %): past the learning waves the hull and every
    // part follow the pressure too (up to +30 %), all by the same factor so the phases keep their place.
    const casco = 1 + 0.15 * veterania();
    if (casco > 1.01) {
      j.vida = j.vidaMax = Math.round(j.vidaMax * casco);
      for (const q of j.partes) q.hp = q.hpMax = Math.round(q.hpMax * casco);
    }
    s.jefe = j;
    // A level boss replacing a visiting mothership is no visitor: it must be beaten to end the wave
    // (the caller marks the mothership's visit again).
    s.jefeEspacio = false;
    s.banner = tipo === 'dirigible' ? '¡Se acerca el Gran Queso!' : tipo === 'zepelin' ? '¡Se acerca el zepelín de Margarita!' : '¡La nave nodriza del Emperador Ratón!';
    window.setTimeout(() => {
      if (s.banner.startsWith('¡Se acerca') || s.banner.startsWith('¡La nave')) s.banner = '';
    }, 2600);
    if (tipo === 'zepelin') AB.zepelinLlega();
    else AB.jefeLlega();
  }

  /** One step of the flying boss: its shots, beams, escorts and debris. */
  function stepBoss(dt: number, vista: IA.Vista) {
    const j = s.jefe;
    if (!j) return;
    const p = s.plane;
    const play = s.mode === 'play' && !s.dead;
    const r = JF.paso(j, vista, dt, s.aereos.length, s.fighters.length);
    if (j.tipo === 'zepelin' && !s.attract) AB.zepelinMotor(j.x - p.x, j.y - p.y, j.muriendo < 0);
    s.jefeFlash = Math.max(0, s.jefeFlash - dt);
    if (play) {
      for (const d of r.disparos ?? []) s.proy.push(AE.nuevoProyectil(d));
      const salva = (r.misiles ?? []).flatMap((m) => MS.lanzar(m.tipo, m.x, m.y, p, s.wave, Math.random, m.desvio));
      for (const mm of unaSalva(salva)) s.shots.push({ m: mm, enemy: true, tgt: p, trail: 0 });
      if (r.laser) hurtPlane(1, r.laser.x, r.laser.y);
      if (r.laser || r.tractor) AB.laserJefe(panOf(j.x));
      if (r.impacto) hurtPlane(1, r.impacto.x, r.impacto.y);
      for (const c of r.cazas ?? []) {
        const f = CZ.crear(c.x, c.y, c.haciaDerecha, s.wave, true);
        f.hp = f.hpMax = c.hp;
        s.fighters.push(f);
      }
      if (r.tractor) {
        p.vx += r.tractor.fx * dt;
        p.vy += r.tractor.fy * dt;
      }
      if (JF.choque(j, p.x, p.y, s.spec.hit)) {
        hurtPlane(1, p.x, p.y);
        p.vy += (p.y >= j.y ? 1 : -1) * 80 * dt * 10;
      }
    }
    for (const e of r.escolta ?? []) spawnAir(AE.crear(e.tipo, e.x, e.y, Math.random, s.wave));
    for (const e of r.eventos ?? []) {
      if (e.explosion) {
        const { x, y, energia } = e.explosion;
        later(() => blast(x, y, energia, 'nadie', 0), 20);
      }
      if (e.pieza) VFX.pieza(s.fx, e.pieza.x, e.pieza.y, e.pieza.vx, e.pieza.vy, JF.spritePieza(j.tipo, e.pieza.nombre), JF.TINTA[j.tipo]);
      // Gore mode: a piece blown off the boss takes some of its crew with it.
      if (s.gore && e.pieza && Math.random() < 0.4) GR.estallido(s.sangre, e.pieza.x, e.pieza.y, e.pieza.vx, e.pieza.vy, j.tipo === 'nodriza' ? GR.ESPACIAL : GR.TRIPULANTE);
      if (e.dialogo) talk(e.dialogo, j.x, j.y);
      if (e.flak) {
        if (!s.attract) AB.zepelinFlak(panOf(e.flak.x));
        L.luz(s.luces, e.flak.x, e.flak.y, 10, '#ffb060', 0.12);
      }
      if (e.sonido === 'cruje' && !s.attract) AB.zepelinCruje(panOf(j.x));
      if (e.sonido === 'cae' && !s.attract) AB.zepelinCae();
    }
    for (const f of JF.focos(j)) if (Math.random() < dt * 12) VFX.fuego(s.fx, f.x, f.y, j.vx, j.vy, f.intensidad);
    if (r.muerto) {
      if (!s.attract) hooks.onJefeVencido?.(j.tipo);
      // Gore mode: the whole crew comes down, in pieces and in a red rain.
      if (s.gore) {
        const pelo = j.tipo === 'nodriza' ? GR.ESPACIAL : GR.TRIPULANTE;
        GR.lluvia(s.sangre, j.x, j.y, j.vx, 60, 90);
        for (let i = 0; i < 8; i++) GR.cuerpo(s.sangre, j.x + rand(-50, 50), j.y + rand(-12, 12), j.vx * 0.4 + rand(-80, 80), rand(20, 110), pelo);
        for (let i = 0; i < 3; i++) GR.despedazar(s.sangre, j.x + rand(-30, 30), j.y + rand(-8, 8), j.vx + rand(-40, 40), j.vy, pelo, 2.5);
        lamentoEn(GR.L_NOO, j.x, j.y);
      }
      s.jefe = null;
      s.jefeEspacio = false;
      s.shake = 10;
      AB.jefeVencido();
      s.puntosMejora++;
      releasePrize('especial', j.x, j.y);
      // A beaten mothership gives the sky a long break before the next one.
      if (j.tipo === 'nodriza') s.motherCd = Math.max(s.motherCd, 90);
      if (s.meta < META_MAX) {
        s.meta++;
        pop(j.x, j.y + 30, '¡+1 pescado recuperado! 🐟', P.gold);
      }
      for (let i = 0; i < 3; i++) s.crates.push({ x: j.x + i * 14 - 14, y: j.y, vx: rand(-20, 20), vy: 60, t: 0, landed: 0 });
      for (const k of ['misil', 'bomba', 'bengala'] as Arma[]) releasePrize(k, j.x + rand(-30, 30), j.y);
    }
  }

  /** Turns what a ground unit did (gigantes.ts) into missiles, shells, debris and blasts. */
  function giantShots(list: G.Disparo[] | undefined) {
    const p = s.plane;
    if (!list || s.mode !== 'play' || s.dead) return;
    let g: number | undefined;
    let salvaYa: MS.TipoMisil | undefined;
    for (const d of list) {
      if (d.clase === 'misil') {
        // Swarms and butterfly pairs already come out as a salvo: a launcher's twin shot isn't doubled.
        if (MS.SALVAS.has(d.tipo)) {
          if (salvaYa === d.tipo) continue;
          salvaYa = d.tipo;
        }
        const salva = MS.lanzar(d.tipo, d.x, d.y, p, s.wave, Math.random, d.desvio);
        // Everything one launcher lets go in the same frame flies as one salvo.
        g ??= salva[0]?.grupo;
        for (const m of salva) {
          m.grupo = g;
          s.shots.push({ m, enemy: true, tgt: p, trail: 0 });
        }
        fx('misil', sfx.enemyLaunch, { vol: 0.4, rate: 0.85 }, d.x);
      } else if (d.clase === 'proyectil') s.proy.push(AE.nuevoProyectil(d));
      else s.shells.push({ x: d.x, y: d.y, vx: d.vx, vy: d.vy, t: 0, fuse: d.fuse });
      if (d.clase !== 'misil') avisoBorde(d.x, d.y);
      if (d.clase !== 'misil' && !s.attract) AB.disparoRaton(d.clase, d.clase === 'proyectil' ? d.tipo : '', panOf(d.x), hyp(d.x - p.x, d.y - p.y));
    }
  }
  function giantEvents(list: G.Evento[] | undefined) {
    for (const e of list ?? []) {
      if (e.pieza) VFX.pieza(s.fx, e.pieza.x, e.pieza.y, e.pieza.vx, e.pieza.vy, e.pieza.sprite, e.pieza.color);
      if (e.explosion) {
        const { x, y, energia } = e.explosion;
        later(() => blast(x, y, energia, 'nadie', 0), 30);
      }
      if (e.restos) VFX.restos(s.fx, e.restos.x, e.restos.y, e.restos.ancho);
      if (e.desembarco) s.gigantes.push(...G.desembarcar(e.desembarco.x, e.desembarco.y, e.desembarco.n, Math.random, s.wave));
      if (e.fuego) VFX.fuego(s.fx, e.fuego.x, e.fuego.y, 0, 0, e.fuego.k);
    }
  }
  /**
   * Turns what a hit did to a ground unit into score and debris. (hx, hy) is
   * where it struck (gore mode only); `bala` for gunfire, otherwise a blast.
   */
  function giantHit(u: G.Unidad, r: G.ResultadoGolpe, hx?: number, hy?: number, bala = false) {
    // Gore mode: a motorbike's rider is often torn apart instead of jumping off.
    if (s.gore && u.tipo === 'moto' && r.muerta && Math.random() < 0.6) {
      r.eventos = r.eventos.filter((e) => !e.desembarco);
      GR.despedazar(s.sangre, u.x, u.y + 8, u.vx, 60, GR.SOLDADO);
    }
    giantEvents(r.eventos);
    if (s.gore && hx !== undefined && hy !== undefined && u.tipo === 'infanteria') goreSoldado(u, r.muerta, hx, hy, bala);
    else if (s.gore && u.tipo !== 'infanteria') goreBlindado(u, r, hx, hy, bala);
    if (r.muerta) award(r.puntos, u.x, u.y + 10);
    else if (r.puntos) {
      s.score += r.puntos;
      pop(u.x, u.y + 20, `+${r.puntos}`);
    }
  }

  /**
   * Gore mode on a foot soldier: gunfire draws a spurt of blood (he still
   * falls whole); a blast that kills him tears him into pieces.
   */
  /** Gore mode: pieces per mouse (more for big blasts and the nuke) and whether it's the nuke. */
  let goreK = 1;
  let goreNuke = false;
  /** Gore mode: foot soldiers who lost an arm and keep going (id → time to the next spurt). */
  const mancos = new Map<number, number>();
  /** Gore mode: a mouse's cry (GR.L_*) at (x, y), quieter when far. */
  function lamentoEn(tipo: number, x: number, y: number) {
    if (!s.gore || s.attract) return;
    AB.lamento(tipo, hyp(x - s.plane.x, y - s.plane.y), panOf(x));
  }
  function gritoGore(tipo: number, x: number, y: number) {
    lamentoEn(tipo, x, y);
  }
  /**
   * Gore mode: a shot may tear the arm off a soldier on his feet instead of
   * killing him; he squeals and limps on, spurting from the shoulder.
   */
  function goreBrazo(u: G.Unidad, vx: number) {
    if (u.tipo !== 'infanteria' || !u.viva || u.estado === 'aire' || u.estado === 'muerto' || mancos.has(u.id) || Math.random() > 0.3) return false;
    GR.amputar(s.sangre, u.x, u.y + 8, vx >= 0 ? 1 : -1, GR.SOLDADO);
    mancos.set(u.id, 0.3);
    if (mancos.size > 40) mancos.clear();
    lamentoEn(GR.L_DESMEMBRAR, u.x, u.y);
    return true;
  }
  /** A one-armed soldier: half speed, the shoulder still spurting, a moan now and then. */
  function goreManco(u: G.Unidad, x0: number, dt: number) {
    if (!u.viva || u.quitar) {
      mancos.delete(u.id);
      return;
    }
    u.x = x0 + (u.x - x0) * 0.55;
    let t = (mancos.get(u.id) ?? 0) - dt;
    if (t <= 0) {
      t = rand(0.35, 0.7);
      GR.sangre(s.sangre, u.x, u.y + 8, u.mira, 1, 3, 0.8, 3);
      if (Math.random() < 0.12) lamentoEn(GR.L_HERIDO, u.x, u.y);
    }
    mancos.set(u.id, t);
  }
  /**
   * Gore mode on a foot soldier: gunfire draws a spurt (a headshot spills his
   * brains, a gut shot leaves him crawling); a blast tears him apart (heavier
   * for big blasts), takes his legs off so he crawls, or (the nuke) leaves a
   * charred skeleton.
   */
  function goreSoldado(u: G.Unidad, muerto: boolean, hx: number, hy: number, bala: boolean) {
    const cx = u.x, cy = u.y + 6;
    const dx = cx - hx || (Math.random() < 0.5 ? -1 : 1), dy = cy - hy;
    const dir = dx > 0 ? 1 : -1;
    if (bala) {
      GR.sangre(s.sangre, hx, hy, dx, Math.max(0, dy) + 2, muerto ? 34 : 12, muerto ? 1.5 : 1.2);
      GR.niebla(s.sangre, hx, hy, dx * 0.5, 4, muerto ? 5 : 2);
      if (!muerto) return;
      mancos.delete(u.id);
      if (hy > u.y + 8) {
        // Headshot.
        GR.sesos(s.sangre, hx, hy, dir * 40, 20);
        if (Math.random() < 0.5) lamentoEn(GR.L_MUERTE, cx, cy);
      } else if (Math.random() < 0.22 && !sobreMar(cx)) {
        // Gut shot: he goes down and crawls on.
        GR.arrastrado(s.sangre, cx, -dir, GR.SOLDADO);
        GR.charco(s.sangre, cx, ground(cx), 8);
        lamentoEn(GR.L_HERIDO, cx, cy);
        u.quitar = true;
        return;
      } else lamentoEn(GR.L_MUERTE, cx, cy);
      // Shot dead: he flies off pumping arterial spurts, then bleeds into a pool where he lies.
      GR.arteria(s.sangre, hx, hy, u.vx, u.vy, -dir, 5);
      // Now and then the shot takes a bit of him with it: an eye, a tooth, an ear.
      if (Math.random() < 0.5) GR.trocitos(s.sangre, u.x, u.y + 9, dx, 20, 1 + Math.floor(Math.random() * 2));
      return;
    }
    if (!muerto) {
      GR.sangre(s.sangre, hx + (cx - hx) * 0.6, cy, dx, 2, 8, 1);
      return;
    }
    mancos.delete(u.id);
    const gy = ground(cx);
    // The nuke: half of them are left as charred skeletons.
    if (goreNuke && Math.random() < 0.5 && !sobreMar(cx)) {
      GR.esqueleto(s.sangre, cx, gy, true);
      GR.niebla(s.sangre, cx, cy, 0, 20, 4);
      u.quitar = true;
      return;
    }
    // A smaller blast close by may only take his legs: he crawls away screaming.
    if (goreK < 1.6 && Math.random() < 0.3 && !sobreMar(cx) && cy - gy < 16) {
      GR.partir(s.sangre, cx, gy, dir, GR.SOLDADO);
      lamentoEn(GR.L_DESMEMBRAR, cx, cy);
      u.quitar = true;
      return;
    }
    const d = hyp(dx, dy) || 1;
    GR.despedazar(s.sangre, cx, cy, (dx / d) * 90, 40 + Math.max(0, dy / d) * 60, GR.SOLDADO, goreK);
    GR.arteria(s.sangre, cx, cy, (dx / d) * 40, 70, dir, 4);
    if (cy - gy < 24 && !sobreMar(cx)) {
      const px = cx + rand(-6, 6);
      GR.salpicon(s.sangre, px, ground(px) + rand(1, 3), 3);
    }
    if (Math.random() < 0.6) lamentoEn(GR.L_DESMEMBRAR, cx, cy);
    u.quitar = true;
  }
  /**
   * Gore mode on a motorbike, a train or Ratonzilla: gunfire through it may hit
   * whoever is inside; a part blown off takes a crewman with it; the wreck's
   * crew is shredded and rains down.
   */
  function goreBlindado(u: G.Unidad, r: G.ResultadoGolpe, hx?: number, hy?: number, bala = false) {
    if (bala && hx !== undefined && hy !== undefined && !r.muerta && Math.random() < (u.tipo === 'moto' ? 0.6 : 0.25)) {
      GR.sangre(s.sangre, hx, hy, hx - u.x, 2, 6, 1, 3);
    }
    if (!r.parte || u.tipo === 'moto') return;
    for (const e of r.eventos) {
      if (!e.explosion || Math.random() > 0.55) continue;
      GR.despedazar(s.sangre, e.explosion.x, e.explosion.y, rand(-60, 60), 80, GR.TRIPULANTE);
      GR.salpicon(s.sangre, e.explosion.x + rand(-8, 8), e.explosion.y + rand(-4, 4), Math.round(rand(2, 5)));
    }
    if (r.muerta) {
      const b = G.caja(u);
      const mx = (b.x0 + b.x1) / 2;
      for (let i = 0; i < (u.tipo === 'ratonzilla' ? 3 : 2); i++) GR.cuerpo(s.sangre, mx + rand(-20, 20), b.y1, rand(-90, 90), rand(140, 220), GR.TRIPULANTE);
      GR.lluvia(s.sangre, mx, b.y1, 0, 30, b.x1 - b.x0);
      GR.chatarra(s.sangre, mx, ground(mx), Math.min(40, b.x1 - b.x0));
    }
  }

  /**
   * The odds that the next enemy carries a balloon. Balloons are the main supply
   * of ammunition, so they are dealt per wave, not per enemy: about GLOBOS_OLEADA
   * for the whole convoy whether it has 8 vehicles or 50 (35 % each at most, 10 %
   * at least; a flat 35 % would make a late wave of 50 a refill every few
   * seconds). Each weapon that has run dry raises the odds by a third.
   */
  function probGlobo() {
    const base = s.waveSize > 0 ? clamp(GLOBOS_OLEADA / s.waveSize, 0.1, 0.35) : 0.35;
    const secas = (s.ammo < 1 ? 1 : 0) + (s.bombAmmo < 1 ? 1 : 0) + (s.flares < 1 ? 1 : 0);
    return Math.min(0.5, base * (1 + secas / 3));
  }

  /** Some enemies carry a reward balloon: more often whatever the plane is short of. */
  function maybePrize(): Premio | null {
    // A battered plane gets a way out of the spiral: a repair balloon.
    if (s.lost.length >= 2 && !s.prizes.some((q) => q.kind === 'reparar') && Math.random() < 0.3) return 'reparar';
    if (Math.random() > probGlobo()) return null;
    return globoDeArma();
  }
  /**
   * Which weapon a balloon holds: always one of the three, even with every slot
   * won (a balloon also refills). Six times in ten the emptiest rack (on a tie,
   * the weapon with fewer slots); otherwise any of them.
   */
  function globoDeArma(): Arma {
    const orden = [...ARMAS].sort((a, b) => municion(a) / s.cap[a] - municion(b) / s.cap[b] || s.cap[a] / capMax(a) - s.cap[b] / capMax(b));
    return Math.random() < 0.6 ? orden[0] : orden[Math.floor(Math.random() * orden.length)];
  }

  /** The enemy is down: its balloon floats up, free to catch. */
  function releasePrize(kind: Premio | undefined, x: number, y: number) {
    if (!kind) return;
    s.prizes.push({ x, y, vx: rand(-8, 8), vy: 28, t: 0, kind });
  }

  /**
   * Caught a balloon. A weapon's balloon is the main supply of ammunition: one
   * more slot of that weapon while there is room (CAP_MAX), and its whole rack
   * filled either way.
   */
  function catchPrize(kind: Premio, x: number, y: number) {
    VFX.premio(s.fx, x, y + 14, kind === 'especial' || kind === 'vida' || kind === 'nuclear' ? VFX.BRILLO_ARCOIRIS : VFX.BRILLO_ORO, still || s.calma);
    sfx.star();
    sfx.reveal();
    S.suena('recoger', { vol: 1 });
    if (!s.attract) AB.premio(kind);
    if (kind === 'vida') {
      s.lives = Math.min(MAX_VIDAS, s.lives + 1);
      pop(x, y + 16, '✈️ ¡Avión extra!', P.gold);
      AB.vidaExtra();
    } else if (kind === 'nuclear') {
      s.nukes = Math.min(3, s.nukes + 1);
      pop(x, y + 16, `☢️ ¡Bomba nuclear! (${view.touch ? 'botón ☢️' : 'tecla N'})`, P.gold);
      AB.nuclearRecogida();
    } else if (kind === 'especial') {
      // A special upgrade at random (or a full nitro).
      const opts: (Mejora | 'nitro')[] = ['doble', 'escudo', 'cohetes', 'chorrillana', 'bombas', 'bengalas', 'furia', 'iman', 'lluvia', 'nitro'];
      const pick = opts[Math.floor(Math.random() * opts.length)];
      if (pick === 'nitro') {
        startNitro();
        s.banner = '⭐ ¡Nitro frío y gratis!';
      } else {
        // A new upgrade replaces the old one; a replaced shield stops protecting too.
        if (s.boost === 'escudo' && pick !== 'escudo') s.inv = Math.min(s.inv, 0.5);
        s.boost = pick;
        s.boostT = MEJORA[pick].t;
        if (pick === 'escudo') s.inv = Math.max(s.inv, MEJORA.escudo.t);
        s.banner = `⭐ ¡${MEJORA[pick].nombre}! (${MEJORA[pick].t} s)`;
      }
      AB.mejora();
      window.setTimeout(() => {
        if (s.banner.startsWith('⭐')) s.banner = '';
      }, 2200);
    } else if (kind === 'reparar') {
      // The empanada de mariscos: two parts back, and a moment to breathe.
      if (!repair()) {
        s.score += 300;
        pop(x, y + 16, '🥟 ¡Empanada de mariscos! +300', P.gold);
      } else {
        repair();
        pop(x, y + 28, '🥟 ¡Empanada de mariscos! Avión reparado', P.gold);
      }
      s.inv = Math.max(s.inv, 1);
    } else if (s.cap[kind] < capMax(kind)) {
      s.cap[kind]++;
      rellenarRack(kind);
      presionEn = -9;
      pop(x, y + 16, `${PRIZE_ICONO[kind]} ¡+1 ${PRIZE_NAME[kind]}! (${s.cap[kind]}) · cargado`, P.gold);
    } else {
      rellenarRack(kind);
      pop(x, y + 16, `${PRIZE_ICONO[kind]} ¡${kind === 'misil' ? 'Misiles recargados' : kind === 'bomba' ? 'Bombas recargadas' : 'Bengalas recargadas'}!`, P.gold);
    }
  }

  function spawnAir(list: AE.Aereo[]) {
    // Flyers are a little fragile: their missiles are the hard part. Their hull grows
    // with the pressure past the learning waves (the same on waves 1–3; up to ×2 at the top),
    // or the «daño» upgrade would leave them made of paper.
    const casco = 0.7 * (1 + 0.5 * veterania());
    for (const a of list) a.hp = Math.max(1, Math.round(a.hp * casco * 10) / 10);
    s.aereos.push(...list);
    for (const a of list) s.airMax.set(a.id, a.hp);
    // Drone swarms don't carry balloons; one per group otherwise.
    const a = list[0];
    if (a && a.tipo !== 'dron') {
      const prize = maybePrize();
      if (prize) s.airPrize.set(a.id, prize);
    }
  }

  /** Repairs one lost part (crates, end of a wave). */
  function repair() {
    const part = s.lost.pop();
    if (!part) return false;
    FV.fijarDano(s.plane, danoDe(s.lost));
    s.hp = s.spec.parts.length + 1 - s.lost.length;
    pop(s.plane.x, s.plane.y + 14, `¡Reparaste ${PART_NAME[part]}!`, P.g2);
    return true;
  }


  /* ── Firing ── */

  /**
   * Lock-on: keep the nose on one enemy (within LOCK_CONO, up to LOCK_ALCANCE) for a
   * second and it locks; the next missile homes on it.
   */
  /**
   * One Fijable per entity, made the first time it's considered and kept for its
   * life (a WeakMap: it dies with the entity). stepLock runs every sub-step
   * (~120 Hz) over every enemy, so it must not build closures each time.
   */
  const fijables = new WeakMap<object, Fijable>();
  function fijable(key: object, crear: () => Fijable): Fijable {
    let f = fijables.get(key);
    if (!f) {
      f = crear();
      fijables.set(key, f);
    }
    return f;
  }
  function stepLock(dt: number) {
    const p = s.plane;
    // WWII rockets have no seeker: nothing to lock, aim with the nose.
    if (s.spec.kit.misil.cohete) {
      s.lockT = 0;
      s.lockCand = null;
      s.lockKey = null;
      return;
    }
    // Two locals instead of a `{ key, f }` object: this runs every sub-step, so no garbage here.
    let bestKey: object | null = null;
    let bestF: Fijable | null = null;
    // A wide cone (~29°) out to a long range; the target already being locked keeps
    // the lock in an even wider one (~46°), so a turning fight doesn't drop it.
    let bestA = LOCK_CONO;
    const consider = (key: object, f: Fijable) => {
      const q = f.pos();
      const dx = q.x - p.x, dy = q.y - p.y;
      const d = hyp(dx, dy);
      if (d < 40 || d > LOCK_ALCANCE) return;
      const a = Math.abs(((Math.atan2(dy, dx) - p.rumbo + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (key === s.lockKey && a < LOCK_CONO_MANTIENE) {
        bestA = -1;
        bestKey = key;
        bestF = f;
      } else if (a < bestA) {
        bestA = a;
        bestKey = key;
        bestF = f;
      }
    };
    for (const c of s.cars) if (c.hp > 0) consider(c, fijable(c, () => ({ pos: () => c.mid, vivo: () => c.hp > 0 && s.cars.includes(c), r: 8 })));
    for (const a of s.aereos) if (a.hp > 0) consider(a, fijable(a, () => ({ pos: () => a, vivo: () => a.hp > 0 && s.aereos.includes(a), r: 8 })));
    for (const u of s.gigantes) {
      if (!u.viva) continue;
      consider(u, fijable(u, () => {
        // One Movil reused per giant: whoever calls pos() reads it at once and never keeps it.
        const q: Movil = { x: u.x, y: u.y + 8, vx: u.vx, vy: 0 };
        return {
          pos: () => {
            q.x = u.x;
            q.y = u.y + 8;
            q.vx = u.vx;
            return q;
          },
          vivo: () => u.viva,
          r: 8,
        };
      }));
    }
    for (const f of s.fighters) if (f.hp > 0) consider(f, fijable(f, () => ({ pos: () => f.a, vivo: () => f.hp > 0 && s.fighters.includes(f), r: 8 })));
    const j = s.jefe;
    if (j) consider(j, fijable(j, () => ({ pos: () => j, vivo: () => s.jefe === j, r: 30 })));
    const bKey = bestKey as object | null, bF = bestF as Fijable | null;
    if (bKey && bF && bKey === s.lockKey) {
      const before = s.lockT;
      s.lockT += dt;
      s.lockCand = bF;
      if (before < LOCK_TIME && s.lockT >= LOCK_TIME && !s.attract) {
        AB.fijado();
        if (s.fighters.some((f) => bF.pos() === f.a)) radio('Ratón en apuros', RADIO.fijado, true);
      }
      // The seeker's growl while it hunts, then its high steady tone for as long as the lock holds.
      else if (s.lockT > 0.1 && !s.attract && s.mode === 'play') AB.fijando(Math.min(1, s.lockT / LOCK_TIME));
    } else if (bKey && bF) {
      s.lockKey = bKey;
      s.lockCand = bF;
      s.lockT = 0;
    } else {
      s.lockT = Math.max(0, s.lockT - dt * 3);
      if (s.lockT === 0) {
        s.lockKey = null;
        s.lockCand = null;
      }
    }
  }

  /** The machine gun: fast tracers from the nose, it overheats if held too long. */
  function fireGun(dt: number) {
    const p = s.plane;
    s.gunT -= dt;
    s.bocaT = Math.max(0, s.bocaT - dt);
    s.heat =Math.max(0, s.heat - dt * (s.hot ? 0.45 : 0.3));
    if (s.hot && s.heat < 0.35) s.hot = false;
    const gk = s.spec.kit.metralla;
    if (!input.gun) s.gunWasDown = false;
    if (s.despegue && s.mode === 'play' && !s.attract) return;
    if (!input.gun || s.hot || s.gunT > 0) return;
    if (!gk) {
      // The B-2 has no gun: say so once per press.
      if (!s.gunWasDown && !s.attract) pop(s.plane.x, s.plane.y + 16, 'Sin metralla: usa bombas y misiles', P.metal);
      s.gunWasDown = true;
      return;
    }
    const doble = s.boost === 'doble';
    s.gunT = doble ? gk.cad * 0.8 : gk.cad;
    // The gun overheats fast: short bursts, not a hose.
    if (!doble) s.heat += gk.calor * CALOR_METRALLA;
    if (s.heat >= 1) {
      s.hot = true;
      pop(p.x, p.y + 16, '¡Metralla caliente!', P.r3);
      if (!s.attract) AB.recalentada(gk.sonido ?? '');
    }
    const tz = gk.traza;
    const a = p.rumbo + rand(-tz.dispersion, tz.dispersion);
    const nose = s.spec.hit + 3;
    const cs = Math.cos(p.rumbo), sn = Math.sin(p.rumbo);
    // Wing guns and twin turrets alternate left and right; the upgrade adds a second stream.
    const n = s.gunN++;
    const lado = tz.ancho ? (n % 2 ? tz.ancho : -tz.ancho) : 0;
    const tr = n % tz.cada === 0;
    for (let i = 0; i < (doble ? 2 : 1); i++) {
      const off = doble ? (i ? 3 : -3) + lado * 0.5 : lado;
      s.bullets.push({
        x: p.x + cs * nose - sn * off, y: p.y + sn * nose + cs * off, vx: p.vx + Math.cos(a) * gk.vel, vy: p.vy + Math.sin(a) * gk.vel,
        t: 0, life: 1500 / gk.vel, d: gk.dano, g: gk.gravedad, c: gk.color, k: tz, tr,
      });
    }
    s.bocaT = 0.05;
    const mx = p.x + cs * nose, my = p.y + sn * nose;
    // Spent cases tumbling down, and the A-10's grey gun smoke.
    if (tz.casquillos && n % 2 === 0 && s.shards.length < 120) {
      s.shards.push({ x: p.x - cs * 2, y: p.y - 2, vx: p.vx * 0.8 + rand(-25, 25), vy: p.vy * 0.8 - rand(10, 40), t: 0.6, c: n % 4 ? '#d8b040' : '#a07a20' });
    }
    if (tz.humo && n % 3 === 0) puff(mx + cs * 4, my + sn * 4, 3, false, 0.7, p.vx * 0.5, p.vy * 0.5 + 6);
    if (!s.attract) {
      const pan = panOf(p.x);
      const k = gk.tono ?? 1;
      if (gk.sonido === 'vulcan') AB.vulcan(pan, k);
      else if (gk.sonido === 'canon30') AB.canon30(pan, k);
      else if (gk.sonido === 'gau8') AB.gau8(pan, k);
      else if (gk.sonido === 'rifle') AB.rifle(pan, k);
      else if (gk.sonido === 'browning') AB.browning(pan, k);
      else if (gk.sonido === 'laser') AB.laser(pan);
      else if (gk.sonido === 'minigun' || gk.sonido === 'pompom' || gk.sonido === 'revolver' || gk.sonido === 'hispano' || gk.sonido === 'porotos') AB.metrallaArsenal(gk.sonido, pan, k);
      else AB.metralla(pan);
    }
    L.luz(s.luces, mx, my, 4 + tz.boca, tz.fogonazo, 0.04);
  }

  /** «Imán de premios»: balloons and crates drift to the plane. */
  function atraer(o: { x: number; y: number }, dt: number) {
    const p = s.plane;
    const dx = p.x - o.x, dy = p.y - o.y;
    const d = hyp(dx, dy);
    if (d > 320 || d < 1) return;
    const v = Math.min(d, 160 * dt);
    o.x += (dx / d) * v;
    o.y += (dy / d) * v;
  }

  /** A pilot hanging under a parachute (a mouse, or Margarita with her red beanie). */
  function dibujarEyectado(x: number, y: number, t: number, jefa: boolean, roto = false) {
    const X = Math.round(x), Y = Math.round(y);
    const k = clamp((t - 0.55) / 0.3, 0, 1);
    if (roto) {
      // Rags of canopy streaming above him on loose lines.
      const f = Math.floor(t * 14) % 2;
      for (let i = 0; i < 6; i++) A.R(g, X - 2 + (i % 3) * 2 + (f && i > 2 ? 1 : 0), Y - 5 - i * 2, 1, 1, '#e8e0d0');
      A.R(g, X - 3 + f, Y - 15, 3, 2, P.white);
      A.R(g, X + 1 - f, Y - 13, 2, 2, '#ff9ad0');
    } else if (k > 0) {
      const sw = Math.round(Math.sin(t * 2.2) * 1.5);
      const w = Math.round(3 + 5 * k), h = Math.round(1 + 3 * k);
      const cy = Y - 7 - Math.round(5 * k);
      for (const dx of [-w + 1, w - 1]) for (let i = 0; i <= 5; i++) A.R(g, Math.round(X + sw + (dx * (5 - i)) / 5), Math.round(cy + ((Y - 3 - cy) * i) / 5), 1, 1, '#e8e0d0');
      D.oval(g, X + sw, cy, w + 1, h + 1, '#3a2a4a');
      D.oval(g, X + sw, cy, w, h, jefa ? '#ffd84a' : P.white);
      for (let i = -w; i < w; i += 4) A.R(g, X + sw + i, cy - h + 1, 2, h, jefa ? '#e03a3a' : '#ff9ad0');
    }
    if (jefa) {
      // Short and round: black hair, red beanie, a fat hooked nose poking out.
      A.R(g, X - 2, Y - 3, 5, 4, '#7a5ad0');
      A.R(g, X - 2, Y - 6, 4, 3, '#f0c8a8');
      A.R(g, X - 2, Y - 8, 4, 2, '#e03a3a');
      A.R(g, X - 3, Y - 7, 1, 3, A.MARGA_PELO[1]);
      A.R(g, X + 1, Y - 5, 1, 1, '#1a1428');
      A.R(g, X + 2, Y - 5, 1, 1, '#f0c8a8');
      A.R(g, X + 2, Y - 4, 2, 1, '#f0c8a8');
      A.R(g, X + 3, Y - 3, 1, 1, '#c07a58');
    } else {
      // A grey mouse in a red flight helmet, legs kicking.
      A.R(g, X - 1, Y - 3, 3, 4, '#9a90b8');
      A.R(g, X - 2, Y - 7, 5, 4, '#b8b0d0');
      A.R(g, X - 3, Y - 8, 2, 2, '#c9b4ff');
      A.R(g, X + 2, Y - 8, 2, 2, '#c9b4ff');
      A.R(g, X - 1, Y - 8, 3, 1, '#e03a3a');
      A.R(g, X + 1, Y - 6, 1, 1, '#1a1428');
      A.R(g, X - 1 + (Math.floor(t * 6) % 2), Y + 1, 1, 1, '#9a90b8');
    }
  }

  /** The nuke: a fat dark-green bomb with the trefoil, under a red-and-white parachute once it opens. */
  function dibujarNuke(x: number, y: number, t: number) {
    const X = Math.round(x), Y = Math.round(y);
    const k = Math.min(1, Math.max(0, (t - NUKE_CAIDA) / 0.35));
    if (k > 0) {
      const sw = Math.round(Math.sin(t * 2.2) * 2);
      const w = Math.round(8 + 10 * k), h = Math.round(3 + 6 * k);
      const cy = Y - 14 - Math.round(12 * k);
      // Lines from the canopy edge to the bomb's tail.
      for (const dx of [-w + 1, -Math.round(w / 3), Math.round(w / 3), w - 1]) {
        const n = 10;
        for (let i = 0; i <= n; i++) A.R(g, Math.round(X + sw + dx + (-dx * i) / n), Math.round(cy + ((Y - 6 - cy) * i) / n), 1, 1, '#e8e0d0');
      }
      D.oval(g, X + sw, cy, w + 1, h + 1, '#5a2a2a');
      D.oval(g, X + sw, cy, w, h, P.white);
      for (let i = -w; i < w; i += 6) A.R(g, X + sw + i, cy - h + 1, 3, h, '#e03a3a');
      A.R(g, X + sw - w, cy, w * 2, 2, '#5a2a2a');
    }
    // The bomb, nose down.
    A.R(g, X - 4, Y - 6, 9, 13, '#1e3a24');
    A.R(g, X - 3, Y - 5, 7, 11, '#3a6a3a');
    D.disc(g, X, Y + 6, 4, '#3a6a3a');
    A.R(g, X - 2, Y - 4, 2, 9, '#5a8a4a');
    A.R(g, X - 5, Y - 9, 11, 3, '#2a4a2a');
    // The trefoil in a yellow disc, blinking red when close to the ground.
    D.disc(g, X, Y + 1, 3, Math.floor(t * 6) % 2 ? P.gold : '#ff4a3c');
    A.R(g, X, Y + 1, 1, 1, '#1a1a1a');
    A.R(g, X - 2, Y - 1, 1, 2, '#1a1a1a');
    A.R(g, X + 2, Y - 1, 1, 2, '#1a1a1a');
    A.R(g, X, Y + 3, 1, 1, '#1a1a1a');
  }

  /** The autopilot of the map trip: turns smoothly to fly right, holds a safe height, rolls upright. */
  function vueloGuiado(p: Avion, dt: number) {
    const ahead = ground(clamp(p.x + 120, 0, LEVEL));
    const alto = Math.max(260, ahead + 140, ground(p.x) + 140);
    const want = clamp(Math.atan2(alto - p.y, 260), -0.5, 0.5);
    const d = Math.atan2(Math.sin(want - p.rumbo), Math.cos(want - p.rumbo));
    p.rumbo += clamp(d, -2.6 * dt, 2.6 * dt);
    p.alabeo += (1 - p.alabeo) * Math.min(1, dt * 4);
    p.omega = 0;
    const sp = Math.max(170, Math.min(hyp(p.vx, p.vy) + (s.nitroT > 0 ? 260 : 60) * dt, s.nitroT > 0 ? 420 : 260));
    p.vx = Math.cos(p.rumbo) * sp;
    p.vy = Math.sin(p.rumbo) * sp;
    p.x = clamp(p.x + p.vx * dt, 20, LEVEL - 20);
    p.y = Math.max(p.y + p.vy * dt, ground(p.x) + 60);
    p.carga = 1;
    p.perdida = false;
  }

  /**
   * An enemy (fighter, Margarita, helicopter) under attack pops flares when one of the
   * player's missiles homes on it and closes in. The flares run out: each flyer carries
   * `tandas` bursts (a fighter 1 on the first waves, up to 4 late; Margarita 6; a helicopter
   * 2) and once they're gone the next missile counts («¡Sin bengalas!»). ONE roll per burst
   * decides whether the missile bites: old rockets easily, modern seekers less (and may find
   * the target again), and the pilot's skill `hab` 0…1 adds to it. Skill is also timing:
   * an ace pops them with the missile still 210 px out, a rookie at 120 px, and inside
   * 90 px a flare does half as much.
   */
  function defensaBengalas(quien: object, q: Movil, cd: number, n: number, hab: number, tandas: number) {
    if ((s.bengalaCd.get(quien) ?? 0) > 0) return;
    const quedan = s.bengalaStock.get(quien) ?? tandas;
    if (quedan <= 0) return;
    let amenaza: Shot | null = null;
    let dMin = 120 + 90 * hab;
    for (const sh of s.shots) {
      if (sh.enemy || sh.m.t < 0 || !sh.lock || !sh.lock.vivo() || sh.lock.pos() !== q) continue;
      const rx = sh.m.x - q.x, ry = sh.m.y - q.y;
      // One that already flew past isn't worth a burst.
      if (rx * (sh.m.vx - q.vx) + ry * (sh.m.vy - q.vy) >= 0) continue;
      const d = hyp(rx, ry);
      if (d < dMin) {
        dMin = d;
        amenaza = sh;
      }
    }
    if (!amenaza) return;
    s.bengalaCd.set(quien, cd + Math.random() * 0.6);
    s.bengalaStock.set(quien, quedan - 1);
    const sh = amenaza;
    const moderno = !!(sh.k ?? s.spec.kit.misil).buscador;
    // Margarita's flares fool fewer missiles: she must stay beatable with missiles.
    const jefa = (quien as { jefa?: boolean }).jefa ? 0.4 : 1;
    const engano = Math.random() < ((moderno ? 0.15 : 0.35) + 0.25 * hab) * jefa * (dMin < 90 ? 0.5 : 1);
    // The whole burst still goes out (lights, smoke, sound); the missile goes after one of them.
    const cual = Math.floor(Math.random() * n);
    for (let i = 0; i < n; i++) {
      const lado = i % 2 ? 1 : -1;
      const b = { x: q.x, y: q.y - 2, vx: q.vx * 0.4 + lado * (50 + i * 18), vy: q.vy * 0.4 - 20 - i * 6, t: 0 };
      s.bengalasR.push(b);
      if (engano && i === cual) sh.lock = { pos: () => b as Movil, vivo: () => b.t < 2.4 && s.bengalasR.includes(b), r: 3 };
    }
    if (engano) pop(q.x, q.y + 14, '¡Bengalas! Misil engañado', '#ffb070');
    if (quedan - 1 <= 0) pop(q.x, q.y + (engano ? 28 : 14), '¡Sin bengalas!', P.gold);
    radio('Ratón en apuros', RADIO.bengalas, true);
    if (!s.attract) fx('bengalas', sfx.flare, { vol: 0.35, rate: 0.9 }, q.x);
    if (!s.attract) AB.bengalaEnemiga(panOf(q.x), hyp(q.x - s.plane.x, q.y - s.plane.y));
  }

  /** A bomb reaching its target, by load. */
  function impactoBomba(b: BombaJ) {
    s.golpeBomba = true;
    try {
      impactoBombaCuerpo(b);
    } finally {
      s.golpeBomba = false;
    }
  }
  function impactoBombaCuerpo(b: BombaJ) {
    if (ARS.esNueva(b.tipo)) return ars.impacto(b);
    const x = b.x, y = Math.max(b.y, ground(b.x));
    const pan = panOf(x);
    const enSuelo = y - ground(x) < 30;
    if (b.tipo === 'racimo') blast(x, y, b.sub ? 5 : FA.ENERGIA.bombaJugador, 'jugador', b.sub ? 1.6 : 4);
    else if (b.tipo === 'fosforo') {
      blast(x, y, 10, 'jugador', 2);
      // White phosphorus keeps burning on land; the sea puts it out in a hiss of steam.
      if (enSuelo && !sobreMar(x)) s.zonas.push({ tipo: 'fuego', x, y: ground(x), r: 120, t: 0, vida: 7, tick: 0 });
      else for (let i = 0; i < 6; i++) puff(x + rand(-20, 20), y + rand(0, 10), 2, false, 0.9, rand(-20, 20), rand(20, 50));
      if (!s.attract) AB.fosforo(pan);
    } else if (b.tipo === 'gas') {
      blast(x, y, 3, 'jugador', 0.5);
      s.zonas.push({ tipo: 'gas', x, y: Math.max(y, ground(x) + 22), r: 90, t: 0, vida: 8, tick: 0 });
      if (!s.attract) AB.gas(pan);
    } else if (b.tipo === 'plasma') {
      blast(x, y, 34, 'jugador', 6);
      L.luz(s.luces, x, y, 60, '#c89aff', 0.5);
      if (!s.attract) AB.plasmaBomba(pan);
    } else if (b.tipo === 'termobarica') {
      // First the fuel cloud's blast, then the air rushing back in pulls everything to the middle and goes off again.
      blast(x, y, 30, 'jugador', 4.5);
      for (const c of s.cars) {
        const d = c.mid.x - x;
        if (Math.abs(d) < 140) FA.empujeVehiculo(c, -Math.sign(d) * 90, 30);
      }
      L.luz(s.luces, x, y, 70, '#ff9a3c', 0.6);
      later(() => blast(x, y + 8, 14, 'jugador', 3), 280);
      if (!s.attract) AB.bombaImpacto('termobarica', pan);
    } else if (b.tipo === 'crio') {
      // Barely a pop: it's the cold that does the work.
      blast(x, y, 1.5, 'jugador', 0.1);
      for (const c of s.cars) if (hyp(c.mid.x - x, c.mid.y - y) < 95 && !isBoss(c.kind)) c.mem.hielo = 5;
      for (const c of s.cars) if (isBoss(c.kind) && hyp(c.mid.x - x, c.mid.y - y) < 120) c.mem.hielo = 1.5;
      s.zonas.push({ tipo: 'hielo', x, y: ground(x), r: 80, t: 0, vida: 5, tick: 0 });
      if (!s.attract) AB.bombaImpacto('crio', pan);
    } else if (b.tipo === 'emp') {
      blast(x, y, 3, 'jugador', 0.6);
      const R2 = 200;
      for (const c of s.cars) if (hyp(c.mid.x - x, c.mid.y - y) < R2) {
        c.mem.emp = 6;
        c.fireT = Math.max(c.fireT, 6);
      }
      for (const f of s.fighters) if (hyp(f.a.x - x, f.a.y - y) < R2) {
        f.gunCd = Math.max(f.gunCd, 4);
        f.misilCd = Math.max(f.misilCd, 6);
      }
      let n = 0;
      for (const sh of s.shots) {
        if (!sh.enemy || sh.m.t < 0 || hyp(sh.m.x - x, sh.m.y - y) > R2 * 1.4) continue;
        sh.m.guiado = false;
        sh.m.combustible = 0;
        sh.tgt = null;
        n++;
      }
      if (n) pop(x, y + 30, n > 1 ? `⚡ ¡${n} misiles apagados!` : '⚡ ¡Misil apagado!', '#7af0ff');
      s.zonas.push({ tipo: 'emp', x, y, r: R2, t: 0, vida: 1, tick: 0 });
      L.luz(s.luces, x, y, 80, '#7af0ff', 0.4);
      if (!s.attract) AB.bombaImpacto('emp', pan);
    } else blast(x, y, FA.ENERGIA.bombaJugador, 'jugador', 4);
  }

  /** Steers a guided bomb: it can't climb, only glide sideways towards a target below. */
  function guiarBomba(b: BombaJ, dt: number) {
    let best: { x: number; y: number } | null = null, bd = 260;
    const pick = (x: number, y: number) => {
      const d = Math.abs(x - b.x);
      if (d < bd && y < b.y) {
        bd = d;
        best = { x, y };
      }
    };
    for (const c of s.cars) pick(c.mid.x, c.mid.y);
    for (const u of s.gigantes) if (u.viva) pick(u.x, ground(u.x));
    if (!best) return;
    const tgt = best as { x: number; y: number };
    const tiempo = Math.max(0.25, (b.y - tgt.y) / Math.max(40, -b.vy));
    const quiere = (tgt.x - b.x) / tiempo;
    b.vx += clamp(quiere - b.vx, -240 * dt, 240 * dt);
    if (Math.random() < dt * 20) L.luz(s.luces, b.x, b.y, 4, '#ff4a5a', 0.05);
  }

  /** Phosphorus fires and gas clouds: damage over time to what's inside. */
  function stepZonas(dt: number) {
    const wind = FV.viento(s.t, s.plane.x, 0);
    ars.paso(dt, wind);
    for (const z of s.zonas) {
      z.t += dt;
      if (z.tipo === 'gas') {
        // The cloud drifts with the wind, rises a little and spreads.
        z.x += wind * 0.6 * dt;
        z.y = Math.max(ground(z.x) + 18, z.y + 3 * dt);
        z.r = Math.min(180, z.r + 22 * dt);
      } else if (Math.random() < dt * 14) puff(z.x + rand(-z.r, z.r), z.y + rand(4, 14), 1, false, 0.9, rand(-8, 8), rand(20, 45));
      if (z.tipo === 'hielo' || z.tipo === 'emp') continue;
      z.tick -= dt;
      if (z.tick > 0) continue;
      z.tick = 0.25;
      const k = 1 - z.t / z.vida;
      const dmg = (z.tipo === 'fuego' ? 0.16 : 0.1) * (0.5 + 0.5 * k) * danoMul();
      const dentro = (x: number, y: number, m = 0) => (z.tipo === 'fuego' ? Math.abs(x - z.x) < z.r + m && y - z.y < 26 : hyp(x - z.x, (y - z.y) * 1.4) < z.r + m);
      for (const c of s.cars) if (dentro(c.mid.x, c.mid.y, 6)) hurtCar(c, dmg);
      for (const u of s.gigantes) {
        if (!u.viva) continue;
        const bx = G.caja(u);
        const cx = (bx.x0 + bx.x1) / 2;
        if (dentro(cx, bx.y0, (bx.x1 - bx.x0) / 2)) {
          const r = G.golpear(u, cx, bx.y0 + 2, dmg * 2);
          giantHit(u, r);
          // Gore mode: burnt to the bone where he stood.
          if (s.gore && r.muerta && u.tipo === 'infanteria' && z.tipo === 'fuego' && !sobreMar(u.x)) {
            GR.esqueleto(s.sangre, u.x, ground(u.x), true);
            u.quitar = true;
            lamentoEn(GR.L_MUERTE, u.x, u.y);
          }
        }
      }
      if (z.tipo === 'gas') {
        for (const a of s.aereos) {
          if (a.hp <= 0 || !dentro(a.x, a.y)) continue;
          a.hp -= dmg;
          s.airFlash.set(a.id, 0.08);
          if (a.hp <= 0) abatirAereo(a);
        }
        for (const f of s.fighters) if (f.hp > 0 && dentro(f.a.x, f.a.y)) hurtFighter(f, dmg);
      }
    }
    quedar(s.zonas, (z) => z.t < z.vida);
  }

  /** Moves the tracers and hits whatever they touch. */
  function stepBullets(dt: number) {
    for (const b of s.bullets) {
      b.t += dt;
      b.vy -= FA.GRAVEDAD * b.g * dt;
      const bd = b.d * danoMul();
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      let hit = false;
      if (b.y <= ground(b.x)) {
        hit = true;
        if (sobreMar(b.x)) {
          chapoteo(b.x, 0.2 + 0.15 * b.k.impacto);
          AG.bala(mar, b.x, b.vx, b.vy, b.k.impacto, b.c === 'laser', !!b.k.humo);
        }
        else puff(b.x, ground(b.x) + 1, 1, false, 0.4);
      }
      for (const c of s.cars) {
        if (hit) break;
        const look = A.VEH_LOOK[c.kind];
        if (Math.abs(b.x - c.x) < look.w / 2 + 1 && b.y > c.y - 1 && b.y < c.y + look.h) {
          hit = true;
          hurtCar(c, 0.11 * bd, b.x, b.y);
        }
      }
      for (const a of s.aereos) {
        if (hit || a.hp <= 0) continue;
        if (hyp(a.x - b.x, a.y - b.y) < AE.radio(a) + 2) {
          hit = true;
          a.hp -= 0.18 * bd;
          s.airFlash.set(a.id, 0.08);
          if (a.hp <= 0) abatirAereo(a);
          else if (s.gore) goreAereoHerido(a, b.x, b.y);
        }
      }
      for (const u of s.gigantes) {
        if (hit || !u.viva) continue;
        const bx = G.caja(u);
        if (b.x > bx.x0 && b.x < bx.x1 && b.y > bx.y0 && b.y < bx.y1) {
          hit = true;
          if (s.gore && goreBrazo(u, b.vx)) continue;
          giantHit(u, G.golpear(u, b.x, b.y, 0.25 * bd), b.x, b.y, true);
        }
      }
      if (!hit) {
        for (const e of s.eyectados) {
          if (e.jefa) continue;
          // The open canopy above him: a hit tears it.
          if (!e.roto && e.t > 0.55 && Math.abs(b.x - e.x) < 8 && b.y > e.y + 7 && b.y < e.y + 17) {
            hit = true;
            romperParacaidas(e);
            break;
          }
          if (Math.abs(b.x - e.x) > 3 || Math.abs(b.y - (e.y + 4)) > 5) continue;
          hit = true;
          golpearEyectado(e);
          break;
        }
      }
      for (const f of s.fighters) {
        if (hit || f.hp <= 0) continue;
        if (CZ.tocado(f, b.x, b.y, 1)) {
          hit = true;
          hurtFighter(f, 0.2 * bd);
        }
      }
      for (const o of s.shots) {
        if (hit || !o.enemy || o.m.t < 0) continue;
        if (hyp(o.m.x - b.x, o.m.y - b.y) < 4 + MS.MISILES[o.m.tipo].radioChoque) {
          hit = true;
          if (MS.golpear(o.m, 1)) {
            o.m.t = -1;
            blast(o.m.x, o.m.y, MS.MISILES[o.m.tipo].energia * 0.6, 'nadie', 0);
            s.score += 50;
            pop(o.m.x, o.m.y + 8, '¡Derribado! +50', P.gold);
            avanzaMision('misiles');
          }
        }
      }
      if (!hit && s.jefe && JF.tocado(s.jefe, b.x, b.y, 1)) {
        hit = true;
        const h = JF.golpear(s.jefe, b.x, b.y, 0.22 * BOSS_MUL[s.spec.id] * bd);
        s.jefeFlash = 0.06;
        if (h.derrotado) award(h.puntos ?? 0, b.x, b.y);
      }
      if (hit) {
        // Rifle bullets just ping; 30 mm shells burst with a puff and a bigger flash.
        const im = b.k.impacto;
        VFX.chispazo(s.fx, b.x, b.y, b.vx, b.vy, still || s.calma || im < 0.8);
        if (im >= 2) {
          if (!still && !s.calma) VFX.chispazo(s.fx, b.x, b.y, -b.vx, b.vy, true);
          puff(b.x, b.y, 3, true, 0.5);
        }
        L.luz(s.luces, b.x, b.y, 3 + im * 2.5, im >= 2 ? '#ffb060' : '#fff2c0', im >= 2 ? 0.08 : 0.05);
        b.t = b.life;
        if (s.shards.length < 140) s.shards.push({ x: b.x, y: b.y, vx: rand(-40, 40) * im, vy: rand(10, 60) * im, t: 0, c: b.k.c2 });
      }
    }
    quedar(s.bullets, (b) => b.t < b.life);
  }

  /** On the ground before take-off every weapon is locked (safety on): a dry click and a note per press. */
  function armasBloqueadas() {
    if (!s.despegue || s.mode !== 'play' || s.attract) return false;
    const nueva = (input.fire && !s.fireWasDown) || (input.bomb && !s.bombWasDown) || (input.flare && !s.flareWasDown) || (input.gun && !s.gunWasDown) || (input.nuke && !s.nukeWasDown);
    if (nueva) {
      AB.sinMunicion(panOf(s.plane.x));
      pop(s.plane.x, s.plane.y + 20, 'Armas bloqueadas: despega primero', P.metal);
    }
    s.fireWasDown = input.fire;
    s.bombWasDown = input.bomb;
    s.flareWasDown = input.flare;
    s.gunWasDown = input.gun;
    s.nukeWasDown = input.nuke;
    return true;
  }

  function firePlayer() {
    const p = s.plane;
    const km = s.spec.kit.misil;
    if (armasBloqueadas()) return;
    // Pressing a weapon that isn't ready: a dry click (once per press).
    if (!s.attract) {
      if (input.fire && !s.fireWasDown && (s.ammo < 1 || s.fireT > 0.05)) AB.sinMunicion(panOf(p.x));
      if (input.bomb && !s.bombWasDown && (s.bombAmmo < 1 || s.bombT > 0.05)) AB.sinMunicion(panOf(p.x));
      if (input.fire && !s.fireWasDown && s.ammo < 1) AB.sinMunicionTipo('misil', panOf(p.x));
      if (input.bomb && !s.bombWasDown && s.bombAmmo < 1) AB.sinMunicionTipo('bomba', panOf(p.x));
      if (input.flare && !s.flareWasDown && s.flares <= 0) AB.bengalaVacia();
    }
    s.fireWasDown = input.fire;
    s.bombWasDown = input.bomb;
    if (input.fire && s.ammo >= 1 && s.fireT <= 0) {
      const m = FA.misilJugador(p, s.wave);
      m.combustible = km.opts.quemado;
      // No lock-on: the missile flies where the nose points.
      // Held the nose on an enemy long enough: this missile homes on it.
      // WWII rockets never home: they go out in pairs, one under each wing.
      const locked = !km.cohete && s.lockT >= LOCK_TIME && s.lockCand && s.lockCand.vivo() ? s.lockCand : undefined;
      s.shots.push({ m, enemy: false, tgt: null, trail: 0, lock: locked, k: HG.kitVariante(km), bam: Math.random() * 6.3 });
      // Salvos: two rockets one under each wing, or more (pods, tube clusters, a guided ripple)
      // fanned out to both sides; only the first one takes the lock.
      const salva = km.cohete?.salva ?? km.salva ?? 1;
      if (salva > 1) {
        const cs = Math.cos(p.rumbo), sn = Math.sin(p.rumbo);
        m.x += sn * 4;
        m.y -= cs * 4;
        for (let i = 1; i < salva; i++) {
          const par = FA.misilJugador(p, s.wave);
          par.combustible = km.opts.quemado;
          const lado = i % 2 ? -1 : 1, fila = Math.ceil(i / 2);
          par.x += sn * 4 * lado * fila;
          par.y -= cs * 4 * lado * fila;
          if (salva > 2) {
            // A pod's rockets spread a little and leave a few ms apart.
            const sp = hyp(par.vx, par.vy);
            par.rumbo += lado * fila * 0.035;
            par.vx = Math.cos(par.rumbo) * sp;
            par.vy = Math.sin(par.rumbo) * sp;
            par.combustible -= i * 0.04;
          }
          s.shots.push({ m: par, enemy: false, tgt: null, trail: 0, k: HG.kitVariante(km), bam: Math.random() * 6.3 });
        }
      }
      // Chorrillana: two more missiles fanned out either side of the nose.
      if (s.boost === 'chorrillana') {
        for (const da of [-0.14, 0.14]) {
          const extra = FA.misilJugador(p, s.wave);
          extra.combustible = km.opts.quemado;
          const sp = hyp(extra.vx, extra.vy);
          extra.rumbo += da;
          extra.vx = Math.cos(extra.rumbo) * sp;
          extra.vy = Math.sin(extra.rumbo) * sp;
          s.shots.push({ m: extra, enemy: false, tgt: null, trail: 0, k: km, bam: Math.random() * 6.3 });
        }
      }
      usar('disparar');
      if (locked) usar('fijar');
      s.ammo--;
      if (s.ammo < 1) avisarSinMunicion('misil');
      s.fireT = km.cadencia;
      if (!s.attract) {
        const pan = panOf(p.x), k = km.tono ?? 1;
        if (km.sonido === 'orbe') AB.orbe(pan);
        else if (km.sonido === 'crucero') AB.crucero(pan);
        else if (km.sonido === 'misil') fx('misil', sfx.launch, { vol: 0.4, rate: rand(0.95, 1.1) * k, dur: 0.35 });
        else if (km.sonido === 'ramjet' || km.sonido === 'ripple' || km.sonido === 'zuni' || km.sonido === 'hydra' || km.sonido === 'fuegos' || km.sonido === 'mortero') AB.lanzamientoArsenal(km.sonido, pan, k);
        else AB.lanzamiento(km.sonido, pan, k);
      }
    }
    if (input.bomb && s.bombT <= 0 && s.bombAmmo >= 1) {
      s.bombAmmo--;
      if (s.bombAmmo < 1) avisarSinMunicion('bomba');
      for (let i = 0; i < s.spec.bombs; i++) {
        // A stick of bombs spreads out a little instead of falling as one blob.
        const sb = FA.soltarBomba(p, i);
        sb.vx += (i - (s.spec.bombs - 1) / 2) * 14;
        s.bombs.push({ ...sb, tipo: s.bomba });
        // «Lluvia de bombas»: two more fanned out either side of each one.
        if (s.boost === 'lluvia') for (const dv of [-35, 35]) {
          const b = FA.soltarBomba(p, i);
          b.vx += dv;
          s.bombs.push({ ...b, tipo: s.bomba });
        }
      }
      s.bombT = s.spec.bombCd * (s.boost === 'bombas' ? 0.5 : 1);
      fx('bomba', sfx.bomb, { vol: 0.5 });
      if (!s.attract) AB.sueltaBomba(s.bomba);
    }
    if (input.flare && !s.flareWasDown && s.flares > 0 && s.flareCd <= 0) {
      usar('bengala');
      s.flares--;
      if (s.flares < 1) avisarSinMunicion('bengala');
      s.flareCd = FLARE_CD;
      // Movie style: a burst of flares punched out one after another, alternating sides.
      s.salva = { i: 0, t: 0, enganados: 0 };
    }
    s.flareWasDown = input.flare;
  }

  /** Pops the next flare of a burst: out to the side, arcing down on a smoke trail, and a «tun». */
  function stepSalva(dt: number) {
    const sv = s.salva;
    if (!sv) return;
    const p = s.plane;
    if (s.dead) {
      s.salva = null;
      return;
    }
    sv.t -= dt;
    if (sv.t > 0) return;
    sv.t = SALVA_DT;
    const lado = sv.i % 2 ? 1 : -1;
    // Out of the belly, sideways and down, like a wing of fireworks.
    const ux = Math.cos(p.rumbo), uy = Math.sin(p.rumbo);
    const al = p.alabeo >= 0 ? 1 : -1;
    const nx = -uy * al, ny = ux * al;
    // Each pair flies out wider than the last: the burst opens like a firework fan.
    const fuerza = 110 + (sv.i >> 1) * 26;
    // All eight fly and burn the same, but only the first SALVA_CEBOS are decoys the
    // seekers can fall for: with eight throws each a salvo was a sure escape.
    const cebo = sv.i < SALVA_CEBOS;
    const f = {
      x: p.x - ux * 6, y: p.y - uy * 6 - 2, tipo: 'magnesio' as HG.BengalaTipo, t: 0, cebo,
      vx: p.vx * 0.35 - ux * 40 + nx * lado * fuerza,
      vy: p.vy * 0.35 - uy * 40 + ny * lado * fuerza + 30,
    };
    s.flareBodies.push(f);
    const kb = s.spec.kit.bengala;
    if (cebo) for (const sh of s.shots) {
      if (!(sh.enemy && sh.tgt === p && sh.m.guiado)) continue;
      // Each try is its own throw (the shared dice in `engana` would repeat the same one).
      // Chaff and holograms get a second look per decoy, no more: 2 decoys × 3 looks was a sure thing again.
      const pr = MS.probEngano(sh.m, f, p);
      if (pr > 0 && Math.random() < 1 - Math.pow(1 - pr, Math.min(kb.intentos, 2))) {
        sh.tgt = f;
        sv.enganados++;
      }
    }
    L.luz(s.luces, f.x, f.y, 10, '#fff2c0', 0.1);
    fx('bengalas', sfx.flare, { vol: 0.32, rate: 1.05 + sv.i * 0.025, dur: 0.16 }, p.x);
    if (!s.attract) AB.bengalaTipo(kb.tipo ?? 'magnesio', lado * 0.5, sv.i);
    sv.i++;
    if (sv.i >= SALVA_N) {
      if (sv.enganados) {
        pop(p.x, p.y + 18, sv.enganados > 1 ? `¡${sv.enganados} misiles engañados!` : '¡Misil engañado!', P.gold);
        sfx.star();
      }
      s.salva = null;
    }
  }

  /* ── Mini-missions, hints and the silent help ── */

  function elegirMision(): Mision {
    const opts: [MisionId, string, number][] = [
      ['despensa', 'No pierdas pescado', 1],
      ['combo3', 'Haz un combo ×3', 1],
      ['misiles', 'Derriba 2 misiles enemigos', 2],
      ['piezas', 'Termina sin perder piezas', 1],
    ];
    if (s.fighterQueue >= 2) opts.push(['cazas', 'Derriba 2 cazas', 2]);
    // Only goals that can be met in this wave; the first wave keeps it easy.
    const pool = s.mapa === 'tormenta'
      ? ([['cazas', 'Derriba 4 cazas', 4], ['piezas', 'Termina sin perder piezas', 1], ['combo3', 'Haz un combo ×3', 1]] as [MisionId, string, number][])
      : s.wave === 1 ? opts.filter(([id]) => id === 'despensa') : opts;
    const [id, texto, meta] = pool[Math.floor(Math.random() * pool.length)];
    if (id === 'cazas' && meta > s.fighterQueue) {
      const m = Math.max(1, s.fighterQueue);
      return { id, texto: `Derriba ${m} caza${m > 1 ? 's' : ''}`, meta: m, prog: 0, hecha: false, fallida: false };
    }
    return { id, texto, meta, prog: 0, hecha: false, fallida: false };
  }
  function avanzaMision(id: MisionId) {
    const m = s.mision;
    if (!m || m.id !== id || m.hecha || m.fallida) return;
    m.prog++;
    if (m.prog >= m.meta) completaMision();
  }
  function completaMision() {
    const m = s.mision;
    if (!m || m.hecha || m.fallida || s.mode !== 'play') return;
    m.hecha = true;
    m.prog = m.meta;
    s.score += 300;
    pop(s.plane.x, s.plane.y + 26, '🏅 ¡Misión cumplida! +300 · +1 ⭐', P.gold);
    s.puntosMejora++;
    AB.misionCumplida();
    if (!s.attract) celebrar(HG.registrar({ misiones: 1 }));
  }
  /** Any balloon, even when every slot is full (the guaranteed one per wave). */
  function maybePrizeAny(): Premio {
    const room = (['misil', 'bomba', 'bengala'] as Arma[]).filter((k) => s.cap[k] < capMax(k));
    return room.length ? room[Math.floor(Math.random() * room.length)] : s.lost.length ? 'reparar' : 'bengala';
  }
  function usar(k: PistaId) {
    if (s.attract) return;
    s.usos[k]++;
    if (s.usos[k] >= 2 && !s.pistas.has(k)) {
      s.pistas.add(k);
      try {
        localStorage.setItem(PISTAS_KEY, JSON.stringify([...s.pistas]));
      } catch {
        /* private mode */
      }
    }
  }
  function textoPista(k: PistaId): string {
    const t = view.touch;
    return {
      girar: t ? 'Mantén el lado «Sube» o «Baja» de la pantalla para girar' : modoRaton ? 'El avión sigue al cursor (o flechas / WASD)' : 'Flechas o WASD: la nariz va hacia donde apuntas · toque corto: ajuste fino',
      disparar: t ? 'La metralla dispara sola · toca 🚀 Misil para lanzar uno' : modoRaton ? 'Espacio: misil · clic izquierdo: metralla' : 'Espacio: misil · H o F: metralla',
      fijar: 'Mantén la nariz medio segundo sobre un enemigo: se fija y el misil lo persigue',
      bengala: t ? '¡Misil! Toca ✨ Bengalas o gira fuerte' : modoRaton ? '¡Misil! Clic derecho suelta bengalas, o gira fuerte' : '¡Misil! L o Enter sueltan bengalas, o gira fuerte',
      nitro: t ? 'Mantén Gas: nitro · sigue tocando rápido: super, hiper y mega (según el avión); si paras, frena' : 'Mantén E: nitro · sigue tocando E rápido: super, hiper y mega (según el avión); si paras, frena',
    }[k];
  }
  /** Picks the hint that fits the moment, if the player hasn't learned it yet. */
  function stepPistas(dt: number) {
    const p = s.plane;
    if (Math.abs(input.x) > 0.3 || Math.abs(input.y) > 0.3) {
      s.usos.girar += dt;
      if (s.usos.girar > 1.5 && !s.pistas.has('girar')) usar('girar'), usar('girar');
    }
    const learned = (k: PistaId) => s.pistas.has(k);
    const enemyAhead = s.cars.some((c) => Math.abs(c.x - p.x) < view.vw * 0.6) || s.fighters.length > 0 || s.aereos.length > 0;
    const chased = s.shots.some((sh) => sh.enemy && sh.tgt === p && sh.m.guiado && sh.m.t >= 0);
    let k: '' | PistaId = '';
    if (!learned('girar') && !view.touch && s.t - s.waveStartT > 1) k = 'girar';
    else if (chased && !learned('bengala')) k = 'bengala';
    else if (!learned('disparar') && enemyAhead) k = 'disparar';
    else if (learned('disparar') && !learned('fijar') && enemyAhead && s.wave >= 2) k = 'fijar';
    else if (!learned('nitro') && s.wave >= 2 && learned('bengala')) k = 'nitro';
    // The first time a guided missile comes, half a second of slow motion to read it.
    if (k === 'bengala' && s.pista !== 'bengala' && !s.calma && !still) s.slowT = Math.max(s.slowT, 0.5);
    if (k && k !== s.pista && !s.attract) AB.pista();
    s.pista = k;
  }

  /** Guided missiles after the plane right now, whoever fired them (vehicles, fighters, giants, bosses). No `filter`: this is asked every substep. */
  function guiadosEnVuelo(): number {
    const p = s.plane;
    let k = 0;
    for (const sh of s.shots) if (sh.enemy && sh.m.t >= 0 && sh.tgt === p && sh.m.guiado) k++;
    return k;
  }
  /**
   * The budget of guided missiles that may chase the plane at once: 1 on the first
   * wave, 2 on the second, then one more every three waves, and one more for every
   * flare slot the player has won (more flares to answer with, more to answer), up
   * to 8: with flares this scarce, more than that would be unfair. One fewer while
   * the silent help is high. Vehicles keep to it (a pair or a swarm may go two
   * over, no more); fighters get one of slack (see the fighters' step); bosses and
   * giants fire by their own patterns, but their missiles count against it while
   * they fly.
   */
  function cupoGuiados(): number {
    if (s.wave <= 1) return 1;
    const base = s.wave <= 2 ? s.wave : 2 + Math.floor(s.wave / 3);
    return Math.max(1, Math.min(8, base + Math.max(0, s.cap.bengala - 1)) - (s.ayuda > 0.6 ? 1 : 0));
  }
  /**
   * A gun (not a missile: those have their own red warning) fired from outside the
   * camera — the mice shoot at what they can reach, seen or not: a blink at that edge
   * of the screen. A handful at most, one per spot.
   */
  function avisoBorde(x: number, y: number) {
    if (s.attract) return;
    for (const w of s.avisosBorde) {
      if (Math.abs(w.x - x) < 60 && Math.abs(w.y - y) < 60) {
        w.t = 1.1;
        return;
      }
    }
    if (s.avisosBorde.length < 6) s.avisosBorde.push({ x, y, t: 1.1 });
  }

  /** `miembro`: its place in a coordinated salvo (0 = alone or the first one; the others fan their aim out). */
  function carFires(c: Car, miembro = 0) {
    const p = s.plane;
    // Now and then a mouse shouts something.
    if (!s.attract && s.t > s.gritoT && Math.random() < 0.25 && !isBoss(c.kind)) {
      s.gritoT = s.t + rand(7, 12);
      pop(c.mid.x, c.y + A.VEH_LOOK[c.kind].h + 10, SAY.ratones[Math.floor(Math.random() * SAY.ratones.length)], '#c9b4ff');
    }
    // The first wave is a warm-up: nothing fires for 20 s, then one missile at a time.
    if (s.wave === 1 && (s.t - s.waveStartT < 20 || s.shots.some((sh) => sh.enemy && sh.m.t >= 0))) return;
    // How many guided missiles may chase the plane at once grows with the waves
    // and with the flares the player carries (see `cupoGuiados`).
    const enVuelo = guiadosEnVuelo(), cupo = cupoGuiados();
    if (enVuelo >= cupo) return;
    const lvl = s.wave;
    const ox = c.mid.x;
    const oy = c.y + 14;
    if (c.kind === 'portaaviones') return; // its guns and fighters run in carrierStep
    if (c.kind === 'margarita') {
      // A slipper or a tomato, and every third throw a flower pot that bursts.
      s.throws++;
      const kind = s.throws % 3 === 0 ? 'macetero' : Math.random() < 0.5 ? 'chancla' : 'tomate';
      const from = { x: c.x + 12, y: c.y + 50 };
      const sol = FA.solucionTiro(from, 140, p, true, FA.ARRASTRE_OBUS);
      const vx = sol ? sol.vx : Math.sign(p.x - from.x) * 70;
      const vy = sol ? sol.vy : 120;
      s.junk.push({ x: from.x, y: from.y, vx: vx + rand(-6, 6), vy: vy + rand(-6, 6), t: 0, kind, spin: 0, fuse: kind === 'macetero' && sol ? sol.tiempo : 99 });
      FA.retroceso(c, Math.atan2(vy, vx), 3);
      sfx.jump();
      if (!s.attract) AB.lanzaMargarita(panOf(from.x));
      return;
    }
    // Each vehicle picks from the missile catalogue for this wave; the
    // tank keeps its flak cannon when it doesn't get a missile.
    // Only weapons that can reach the plane's height; nothing to fire if none can.
    const above = p.y - c.y;
    const pick = MS.elegirArmamento(ARMA_DE[c.kind], lvl, Math.random, above);
    if (!pick && above > 500) return;
    const tipo = pick ?? (c.kind === 'tanque' || c.kind === 'fragata' ? null : 'buscador');
    if (tipo) {
      // The SAM fires a pair (one salvo of the swarm); the rest, one at a time.
      const salvos = (c.kind === 'sam' || c.kind === 'fragata') && !MS.SALVAS.has(tipo) ? [-0.3, 0.3] : [0];
      const salva = salvos.flatMap((dv) => MS.lanzar(tipo, ox, oy + (c.kind === 'sam' ? 4 : 0), p, lvl, Math.random, dv));
      // A pair or a swarm may run the budget over by two at most; with more than that
      // already after the plane it stays on the rail (it used to come out whole on top of
      // the rest: the peaks went by luck, not by wave).
      let guiados = 0;
      for (const m of salva) if (m.guiado) guiados++;
      if (guiados > 1 && enVuelo + guiados > cupo + 2) return;
      for (const m of unaSalva(salva)) s.shots.push({ m, enemy: true, tgt: p, trail: 0 });
      FA.retroceso(c, Math.PI / 2, c.kind === 'jeep' ? 4 : 7);
      fx('misil', sfx.enemyLaunch, { vol: 0.45, rate: tipo === 'dardo' ? 1.2 : tipo === 'pesado' ? 0.65 : 0.8 }, ox);
      if (!s.attract) AB.lanzaVehiculo(c.kind, panOf(ox), hyp(ox - p.x, oy - p.y));
    } else {
      // Flak: a time-fused shell that bursts where the plane will be. The gunners get
      // better with the level: early on the shell goes a little wide; later it's dead on
      // and they read the plane's turn too (ia.ts keeps its acceleration in the vehicle's
      // memory), so holding a steady turn stops being a way out. In a salvo the other guns
      // aim where the plane would be if it pulled up or dived (ia.ts, `apuntarSalva`).
      const kIA = Math.min(1, IA.nivelIA(lvl) + agudeza());
      let blanco: Movil = p;
      if (miembro > 0) {
        const v = hyp(p.vx, p.vy) || 1;
        const desv = 36 * (miembro % 2 === 1 ? 1 : -1);
        blanco = { x: p.x - (p.vy / v) * desv, y: Math.max(ground(p.x) + 15, p.y + (p.vx / v) * desv), vx: p.vx, vy: p.vy };
      }
      let sol = FA.solucionTiro({ x: ox, y: oy }, FA.VEL_OBUS, blanco, true, FA.ARRASTRE_OBUS);
      if (!sol) return;
      const aax = c.mem.aax, aay = c.mem.aay;
      if (kIA > 0.3 && Number.isFinite(aax) && Number.isFinite(aay)) {
        // Same lead as ia.ts `adelanto`: a quarter of a·t², here as extra speed over the shell's flight.
        const f = 0.25 * kIA * sol.tiempo;
        const girando: Movil = { x: blanco.x, y: blanco.y, vx: blanco.vx + clamp(aax, -250, 250) * f, vy: blanco.vy + clamp(aay, -250, 250) * f };
        sol = FA.solucionTiro({ x: ox, y: oy }, FA.VEL_OBUS, girando, true, FA.ARRASTRE_OBUS) ?? sol;
      }
      const error = rand(-1, 1) * 0.06 * (1 - kIA);
      const ce = Math.cos(error), se = Math.sin(error);
      s.shells.push({ x: ox, y: oy, vx: sol.vx * ce - sol.vy * se, vy: sol.vx * se + sol.vy * ce, t: 0, fuse: sol.tiempo });
      avisoBorde(ox, oy);
      FA.retroceso(c, Math.atan2(sol.vy, sol.vx), 5);
      puff(ox, oy, 3, false, 0.5);
      fx('antiaereo', sfx.dig, { vol: 0.55, rate: rand(0.9, 1.1) }, ox);
      if (!s.attract) AB.canonVehiculo(c.kind, panOf(ox), hyp(ox - p.x, oy - p.y));
    }
  }

  /* ── Simulation ── */

  /*
   * Reused lists for what the enemies see each substep (120 times a second):
   * built in place instead of with filter/map, so no garbage piles up.
   */
  const misilesJ: Shot['m'][] = [];
  const misilesJVivos: Shot['m'][] = [];
  /** No coordinated salvo this substep (shared, only read). */
  const SIN_SALVA: Set<number> = new Set();
  /** Game time of the last «anti-aircraft on guard» pop (one at a time). */
  let alertaEn = -9;
  /** The ground units' step options, reused (only `disparar` changes). */
  const opGigantes: G.OpcionesPaso = { metaX: META_X, disparar: true };
  const vecinosV: IA.Vista['vecinos'] = [];
  /** The player's missiles (`vivos`: only those already flying, t ≥ 0). */
  function misilesDelJugador(vivos: boolean) {
    const l = vivos ? misilesJVivos : misilesJ;
    l.length = 0;
    for (const sh of s.shots) if (!sh.enemy && (!vivos || sh.m.t >= 0)) l.push(sh.m);
    return l;
  }
  /** The convoy as the mice see it (one small object per vehicle, kept from substep to substep). */
  function vecinosDelConvoy() {
    for (let i = 0; i < s.cars.length; i++) {
      const c = s.cars[i];
      const o = vecinosV[i] ?? (vecinosV[i] = { x: 0, kind: '', vx: 0 });
      o.x = c.x;
      o.kind = c.kind;
      o.vx = c.vx;
    }
    vecinosV.length = s.cars.length;
    return vecinosV;
  }
  function step(dt: number) {
    s.t += dt;
    const p = s.plane;
    const wind = FV.viento(s.t, p.x, p.y);
    const top = ceiling();

    // Touch turning: holding the left half turns the nose counterclockwise, the
    // right half clockwise. It starts gentle (a tap nudges the nose) and tightens
    // while held, up to 90° off the nose: the tightest turn.
    if (turn && s.mode === 'play' && !s.dead) {
      turnK = Math.min(1, turnK + dt / 0.22);
      const off = turn * (0.75 + 0.7 * turnK);
      touch.x = Math.cos(p.rumbo + off);
      touch.y = Math.sin(p.rumbo + off);
      syncInput();
    } else turnK = 0;
    // Auto zoom: up to two steps out from the player's own zoom. One for speed (past
    // ~78% of top speed or on nitro; back below ~55%), one for a fight at the edge of
    // the view (a fighter or a missile after me, closer than a screen but not in the
    // middle of it). Out quickly, in only after ~2.5 s of calm and one step at a time,
    // so it doesn't pump. fit() never lets it reach the far levels where sprites are specks.
    autoZoomT = Math.max(0, autoZoomT - dt);
    if (view.autoOn && s.mode === 'play' && !s.attract && !s.dead) {
      const vRel = hyp(p.vx, p.vy) / FV.PARAMS[s.spec.id].velMax;
      autoVel = s.nitroT > 0 || vRel > 0.78 ? 1 : vRel < 0.55 ? 0 : autoVel;
      const quiere = s.despegue ? 0 : Math.min(2, autoVel + (peligroAlBorde(p) ? 1 : 0));
      if (quiere > view.auto) {
        autoCalma = 0;
        if (autoZoomT <= 0) {
          view.auto = quiere;
          autoZoomT = 0.9;
          zoomSuave(() => fit());
        }
      } else if (quiere < view.auto) {
        autoCalma += dt;
        if (autoCalma > 2.5 && autoZoomT <= 0) {
          view.auto--;
          autoCalma = 0;
          autoZoomT = 1.4;
          zoomSuave(() => fit());
        }
      } else autoCalma = 0;
    } else if (view.auto && (s.despegue || s.mode !== 'play')) {
      view.auto = 0;
      autoVel = 0;
      fit();
    }
    // PC mouse: the nose follows the cursor (re-aimed every frame, the plane moves under it).
    if (raton && !turn && s.mode === 'play' && !s.dead && !s.attract) {
      const vx = raton.x / view.s - (p.x - s.camX);
      const vy = toS(p.y) - raton.y / view.s;
      const d = hyp(vx, vy);
      if (d > 6) {
        touch.x = vx / d;
        touch.y = vy / d;
      } else touch.x = touch.y = 0;
      syncInput();
    }
    // Phones: the machine gun fires by itself whenever an enemy sits in the sights
    // (on its own flag, so the gun button still fires whenever it's held).
    if (s.autoGun && s.mode === 'play' && !s.dead && !s.attract) {
      const enMira = enemigoEnMira(p);
      if (enMira !== gunSola) {
        gunSola = enMira;
        syncInput();
      }
    } else if (gunSola) {
      gunSola = false;
      syncInput();
    }

    // The plane: the player flies it; in the menu it flies itself.
    if (s.mode === 'demo') {
      const dir = p.x > LEVEL - 400 ? -1 : p.x < 300 ? 1 : Math.cos(p.rumbo) >= 0 ? 1 : -1;
      const ty = 150 + Math.sin(s.t * 0.6) * 25;
      FV.pasoAvion(p, 'avioneta', { x: dir, y: clamp((ty - p.y) / 40, -1, 1), gas: 0 }, dt, ground, top);
    } else if (!s.dead) {
      if (s.attract) attractBot();
      const rampa = rampaTeclado(p, dt);
      const mando: Mando = { x: rampa ? rampa.x : input.x, y: rampa ? rampa.y : input.y, gas: input.gas, giro: Math.sign(turn) };
      // Too high: the cold builds ice; full of it, the controls freeze and the
      // plane drops nose-down until it thaws lower down.
      if (s.mode === 'play' && !s.attract) {
        const frio = clamp((p.y - FRIO_DESDE) / 200, 0, 1);
        s.hielo = clamp(s.hielo + (frio > 0 ? HIELO_SUBE * (0.4 + frio) : -HIELO_BAJA) * dt, 0, 1);
        if (!s.congelado && s.hielo >= 1) {
          s.congelado = true;
          AB.congelado();
          pop(p.x, p.y + 20, '🧊 ¡Congelado!', '#bfe8ff');
        }
        if (s.congelado && s.hielo < 0.35) {
          s.congelado = false;
          pop(p.x, p.y + 20, '¡Descongelado!', P.gold);
          AB.deshielo();
        }
        if (s.congelado) {
          mando.x = Math.cos(p.rumbo) >= 0 ? 0.25 : -0.25;
          mando.y = -1;
          mando.gas = -1;
          s.nitroT = 0;
        }
      }
      // Trip to the new map: autopilot level to the right, nitro, then the sea.
      if (s.transT > 0 && s.mode === 'play') {
        const before = s.transT;
        if (!s.tienda) s.transT -= dt;
        s.inv = Math.max(s.inv, 1);
        mando.x = 1;
        mando.y = 0;
        mando.gas = 1;
        if (before > TRANS_T - 1 && s.transT <= TRANS_T - 1) {
          s.nitroCd = 0;
          startNitro();
          if (!s.attract && (s.toMapa === 'oceano' || s.toMapa === 'tormenta')) AB.rumboAlMar(s.toMapa);
        }
        if (s.transT <= 0) {
          s.transT = 0;
          const destino = s.toMapa || 'oceano';
          s.toMapa = '';
          cambiarMapa(destino);
          s.queue = waveList(s.wave);
          // The new map's convoy: the balloon odds go by its size, not the one left behind.
          s.waveSize = s.queue.length;
          s.bigQueue = destino === 'oceano' ? [] : G.elegirGrandes(s.wave, Math.random);
          s.fighterQueue = cazasDeLaOleada(1);
          if (destino === 'tormenta') prepararTormenta();
          // Nothing follows the plane to the new map; the wave's goal suits the new map.
          s.jefe = null;
          s.jefeEspacio = false;
          s.aereos = [];
          s.airMax.clear();
          s.ufoMode.clear();
          s.airFlash.clear();
          s.airPrize.clear();
          s.fighters = [];
          // Mice on foot, shells, Margarita's junk and the napalm, mines and smoke of the
          // last map would stand on (or burn over) ground that isn't there any more.
          s.gigantes = [];
          s.shells = [];
          s.junk = [];
          ars.reiniciar();
          s.mision = elegirMision();
          s.shots = [];
          s.proy = [];
          s.zonas = [];
          s.bombs = [];
          p.x = 260;
          p.y = 240;
          p.vx = 150;
          p.vy = 0;
          p.rumbo = 0;
          p.alabeo = 1;
          s.revelar = 1;
          // A moment of grace on arrival, so nothing there catches the plane off guard.
          s.inv = Math.max(s.inv, 2.5);
          s.gracia = Math.max(s.gracia, 1.2);
          s.banner = { oceano: '🌊 ¡Frente a San Antonio, mar adentro!', valparaiso: '🏘️ ¡Bienvenido a Valparaíso!', tormenta: '⛈️ ¡Tormenta! Solo cazas', valle: '🏠 ¡De vuelta en San Antonio!' }[destino];
          if (destino === 'tormenta') p.y = 700;
          window.setTimeout(() => {
            if (/^(🌊|🏘️|⛈️|🏠)/.test(s.banner)) s.banner = '';
          }, 2200);
        }
      }
      // The edges of the map turn the plane back (no flying off screen) — not during the trip.
      if (s.transT <= 0) {
        if (p.x < 90 && Math.cos(p.rumbo) < 0.3) mando.x = 1;
        if (p.x > LEVEL - 90 && Math.cos(p.rumbo) > -0.3) mando.x = -1;
        if (p.x < 90 || p.x > LEVEL - 90) mando.y = Math.max(mando.y, 0);
      }
      if (s.despegue === 'subiendo') {
        s.despT += dt;
        s.inv = Math.max(s.inv, 0.5);
        if (s.despT >= 2.4) {
          s.despegue = 'pista';
          s.vrAvisado = false;
        }
      } else if (s.despegue === 'pista') rodarPista(mando, dt);
      if (s.gracia > 0) {
        s.gracia -= dt;
        mando.y = Math.max(mando.y, 0.4);
      }
      // The trip to a new map is a guided, unbreakable flight: level, clear of the ground, to the right.
      const viaje = s.transT > 0 && s.mode === 'play' && !s.dead;
      if (viaje) vueloGuiado(p, dt);
      const vuela = !s.despegue && !viaje;
      for (const ev of vuela ? FV.pasoAvion(p, s.spec.id, mando, dt, ground, top, true) : []) {
        if (ev.tipo === 'toqueSuelo' && ev.velocidad > 35 && s.mode === 'play') {
          // A hard crash into the ground blows the plane up at once; a scrape costs a part.
          if (s.gracia > 0) {
            // Just off the runway: a bump, not a crash.
          } else if (ev.velocidad > 60) {
            s.lastHit = 'suelo';
            s.inv = 0;
            destroyPlane();
          } else {
            hurtPlane(1, p.x, p.y - 8);
            blast(p.x, p.y - 4, FA.ENERGIA.obus, 'nadie', 0);
          }
        }
      }
      // Braking (Q) cuts the nitro; braking hard at speed spools the engine down, glowing as it cools.
      const frena = input.gas < 0 && !s.despegue;
      if (frena && !s.frenoAntes) {
        const rapido = hyp(p.vx, p.vy) > FV.PARAMS[s.spec.id].velMax * 0.7;
        if (s.nitroT > 0) apagarNitro();
        else if (rapido) s.enfriaT = ENFRIA_T;
      }
      s.frenoAntes = frena;
      if (s.enfriaT > 0) {
        s.enfriaT = Math.max(0, s.enfriaT - dt);
        const k = s.enfriaT / ENFRIA_T;
        const tx = p.x - Math.cos(p.rumbo) * (s.spec.hit + 3), ty = p.y - Math.sin(p.rumbo) * (s.spec.hit + 3);
        L.luz(s.luces, tx, ty, 6 + 8 * k, k > 0.5 ? '#ff7a3c' : '#c0405a', 0.04 * k);
        // Hot exhaust turning into grey smoke as it cools.
        if (Math.random() < dt * (10 + 20 * (1 - k))) puff(tx, ty, rand(0.8, 1.6), k < 0.4, 0.5 + 0.3 * (1 - k), -p.vx * 0.1 + rand(-8, 8), -p.vy * 0.1 + rand(4, 16));
      }
      // Holding the throttle burns the nitro; letting go stops it. It heats up like the gun:
      // full heat locks it out (the plain throttle still works) until it cools.
      // Held throttle, or a super tier kept alive by tapping (each tap within ~0.45 s of the last).
      const tecleando = s.nitroNivel > 0 && performance.now() - ultimoToque < 450;
      const quiereNitro = (input.gas > 0 || tecleando) && s.mode === 'play' && !s.despegue && !s.congelado && s.transT <= 0 && !s.attract;
      if (quiereNitro && !s.nitroQuemado) {
        if (s.nitroT <= 0) encenderNitro();
        s.nitroT = NITRO_SOSTEN;
        nitroSostenido = true;
        // The super nitro heats up faster.
        s.nitroCalor = Math.min(1, s.nitroCalor + (dt / NITRO_CALOR_T) * NITRO_NIVEL[s.nitroNivel].calor * nitroAvion().calor);
        if (s.nitroCalor >= 1) {
          s.nitroQuemado = true;
          s.nitroSuper = false;
          s.nitroNivel = 0;
          s.nitroT = 0;
          s.enfriaT = ENFRIA_T;
          pop(p.x, p.y + 18, '¡Nitro recalentado!', '#ff9a5a');
          AB.recalentada();
          AB.nitroFin();
        }
      } else {
        // Letting go of the nitro brakes on its own: back down to cruise in a second or so.
        // Only a held nitro: a scripted burst (prize, map trip) burns without the throttle.
        if (s.nitroT > 0 && nitroSostenido && !s.attract) s.frenoAutoT = 1.6;
        if (!tecleando && (!input.gas || input.gas <= 0)) {
          s.nitroSuper = false;
          s.nitroNivel = 0;
        }
        s.nitroCalor = Math.max(0, s.nitroCalor - dt / NITRO_ENFRIA_T);
        if (s.nitroQuemado && s.nitroCalor < 0.35) {
          s.nitroQuemado = false;
          if (!s.attract) AB.nitroListo();
        }
      }
      // Auto-brake after the nitro: bleed the extra speed (airbrakes out, engine glowing as it cools).
      if (s.frenoAutoT > 0) {
        s.frenoAutoT = Math.max(0, s.frenoAutoT - dt);
        const v = hyp(p.vx, p.vy);
        const crucero = FV.PARAMS[s.spec.id].velCrucero * 1.1;
        if (v > crucero && !quiereNitro) {
          const dv = Math.min(v - crucero, NITRO_ACC * 0.9 * dt);
          p.vx -= (p.vx / v) * dv;
          p.vy -= (p.vy / v) * dv;
          if (s.enfriaT <= 0) s.enfriaT = ENFRIA_T * 0.6;
        } else s.frenoAutoT = 0;
      }
      // Super nitro: a hard shove along the nose, past the normal top speed.
      if (s.nitroT > 0) {
        s.nitroT -= dt;
        if (s.nitroT <= 0 && !s.attract) AB.nitroFin();
        L.luz(s.luces, p.x - Math.cos(p.rumbo) * (s.spec.hit + 4), p.y - Math.sin(p.rumbo) * (s.spec.hit + 4), 14, '#ffb347', 0.05);
        // Held: the plain nitro. Tapped fast a few times and then held: the super nitro, harder.
        const nv = NITRO_NIVEL[s.nitroNivel];
        const acc = NITRO_ACC * nv.empuje * nitroAvion().fuerza;
        // Higher tiers: a hotter, bluer flame and sonic rings now and then.
        if (s.nitroNivel >= 2 && Math.random() < dt * (s.nitroNivel === 3 ? 4 : 2)) VFX.explosion(s.fx, p.x - Math.cos(p.rumbo) * 16, p.y - Math.sin(p.rumbo) * 16, 0.6 + 0.3 * s.nitroNivel, { quieto: still || s.calma, color: 'humo' });
        L.luz(s.luces, p.x - Math.cos(p.rumbo) * (s.spec.hit + 6), p.y - Math.sin(p.rumbo) * (s.spec.hit + 6), 10 + 6 * s.nitroNivel, nv.luz, 0.04 * s.nitroNivel);
        p.vx += Math.cos(p.rumbo) * acc * dt;
        p.vy += Math.sin(p.rumbo) * acc * dt;
        if (Math.random() < dt * 40) puff(p.x - Math.cos(p.rumbo) * 12, p.y - Math.sin(p.rumbo) * 12, rand(1, 2.5), false, 0.6, -p.vx * 0.2, -p.vy * 0.2);
      }
      // Stuck on the ground (too slow, too broken to take off): it's a crash.
      if (s.mode === 'play' && !s.despegue && p.y - ground(p.x) < 14 && hyp(p.vx, p.vy) < 30) {
        s.stuckT += dt;
        if (s.stuckT > 2.5) {
          s.stuckT = 0;
          destroyPlane();
        }
      } else s.stuckT = 0;
      s.stallT = p.perdida ? 1.4 : Math.max(0, s.stallT - dt);
      // Wingtip vapor when flying fast or pulling hard: white streaks behind the plane.
      s.vaporT -= dt;
      const speed = hyp(p.vx, p.vy);
      if (s.vaporT <= 0 && (speed > FV.PARAMS[s.spec.id].velMax * 0.8 || p.carga > 3.5) && p.y > ground(p.x) + 20) {
        s.vaporT = 0.035;
        const bx = -Math.cos(p.rumbo) * 7, by = -Math.sin(p.rumbo) * 7;
        const nx = -Math.sin(p.rumbo) * 4, ny = Math.cos(p.rumbo) * 4;
        puff(p.x + bx + nx, p.y + by + ny, 1, false, 0.7, p.vx * 0.1, p.vy * 0.1);
        puff(p.x + bx - nx, p.y + by - ny, 1, false, 0.7, p.vx * 0.1, p.vy * 0.1);
      }
      // Skimming the sea: a spray wake behind the plane and a rooster tail when very low.
      chapoteoT -= dt;
      rozarT -= dt;
      const rasante = p.y - OC.NIVEL_MAR;
      if (sobreMar(p.x) && rasante < 34 && rasante > -2 && speed > 60) AG.rasante(mar, p.x, p.vx, 1 - rasante / 34, dt);
      if (sobreMar(p.x) && rasante < 34 && rasante > -2 && speed > 60 && rozarT <= 0) {
        const k = 1 - rasante / 34;
        rozarT = 0.05 - 0.025 * k;
        const tras = p.x - Math.sign(p.vx || 1) * (6 + Math.random() * 6);
        VFX.salpicar(s.fx, tras, OC.NIVEL_MAR, 0.25 + k * Math.min(1.2, speed / 260), still || s.calma);
        puff(tras, OC.NIVEL_MAR + 2 + Math.random() * 4 * k, 1, false, 0.35 + 0.4 * k, -p.vx * 0.15, 12 + 30 * k);
        if (k > 0.6 && splashes.length < 30 && Math.random() < 0.25) splashes.push({ x: tras, t: 0.3 });
        if (!s.attract && k > 0.4 && Math.random() < 0.08) AB.salpicadura(panOf(p.x), 0.3 + 0.5 * k);
      }
      // Torn-off parts smoke: black and fiery from the engine, grey elsewhere.
      s.smokeT -= dt;
      if (s.lost.length && s.smokeT <= 0) {
        s.smokeT = 0.05;
        for (const part of s.lost) {
          const at = partAt(part);
          if (part === 'motor') VFX.fuego(s.fx, at.x, at.y, p.vx, p.vy, s.hp <= 1 ? 1 : 0.6);
          else puff(at.x, at.y, rand(1, 2), s.lost.length > 2, 0.8);
        }
      }
    } else s.deadT += dt;
    p.x = clamp(p.x, 12, LEVEL - 12);
    if (s.overT > 0) {
      s.overT -= dt;
      if (s.overT <= 0) {
        s.overT = 0;
        // The pantry emptied while the plane was going down (or just before it crashed): that ends it.
        if (s.meta <= 0) gameOver('despensa');
        // Shot down with planes to spare: a fresh one takes off.
        else if (s.reason === 'avion' && s.lives > 1) {
          s.lives--;
          respawn();
        } else gameOver(s.reason);
      }
    }

    if (s.mode === 'play' && !s.dead) {
      s.inv = Math.max(0, s.inv - dt);
      s.fireT -= dt;
      s.bombT -= dt;
      s.flareCd -= dt;
      if (s.nitroCd > 0 && s.nitroCd - dt <= 0 && !s.attract) AB.nitroListo();
      s.nitroCd = Math.max(0, s.nitroCd - dt);
      s.especialCd = Math.max(0, s.especialCd - dt);
      if (s.boostT > 0) {
        s.boostT -= dt;
        if (s.boost === 'cohetes') s.ammo = s.cap.misil;
        if (s.boost === 'bombas') s.bombAmmo = s.cap.bomba;
        if (s.boost === 'bengalas') s.flares = s.cap.bengala;
        // A boost that runs out leaves its rack full: with finite ammunition that is part of the prize.
        if (s.boostT <= 0) s.boost = '';
      }
      // Nothing reloads by itself: only the slow emergency reserve of a weapon that ran dry.
      pasoReserva(dt);
      if (!s.congelado) {
        firePlayer();
        fireGun(dt);
        if (input.nuke && !s.nukeWasDown && s.nukes > 0 && !s.nuke && !s.despegue) soltarNuke();
        if (input.tonel && !s.tonelWasDown) tonel();
        acrobacias(dt);
      }
      s.nukeWasDown = input.nuke;
      s.tonelWasDown = input.tonel;
      stepLock(dt);
      stepPistas(dt);
    }

    // Waves (they wait until the plane is off the ground).
    if (s.mode === 'play' && !s.despegue) {
      if (s.phase === 'break') {
        if (!s.tienda) s.breakT -= dt;
        if (s.breakT <= 0) {
          s.phase = 'wave';
          s.banner = '';
          if (!s.attract) AB.oleadaInicio();
        }
      } else {
        s.spawnT -= dt;
        if (s.queue.length && s.spawnT <= 0 && !s.cars.some((c) => c.x > LEVEL - 30)) {
          const kind = s.queue.shift()!;
          const v = FA.nuevoVehiculo(LEVEL + 20, ground, VEH[kind].masa);
          s.cars.push({
            ...v,
            kind,
            // The mice come back tougher with the pressure (the wave and the player's own strength):
            // ×2 around wave 15, ×3 at most — past that, with this little ammunition, a tank
            // or a frigate would only be a sponge for the gun.
            hp: VEH[kind].hp * clamp(presion(), 1, 3),
            fireT: VEH[kind].cd * rand(0.5, 1),
            flash: 0,
            wheel: 0,
            aim: -Math.PI * 0.75,
            mid: { x: v.x, y: v.y + 8, vx: 0, vy: 0 },
            id: ++carIds,
            mem: {},
          });
          const prize = maybePrize();
          // At least one balloon per wave, predictable: by the middle of the queue.
          const forced = !prize && s.wavePrizes === 0 && s.queue.length <= Math.floor(s.waveSize / 2);
          const give = prize ?? (forced ? maybePrizeAny() : null);
          if (give) {
            s.carPrize.set(carIds, give);
            s.wavePrizes++;
          }
          // The wave's own pace bottoms out at wave 9 (0.6 s); past the learning waves the pressure tightens it on, down to 0.45 s.
          s.spawnT = Math.max(0.45, Math.max(0.6, 2.8 - s.wave * 0.25) / (1 + 0.3 * veterania())) * rand(0.6, 1.3);
        }
        // Flying mice come in a few at a time from wherever the plane is.
        s.airT -= dt;
        if (s.airQueue.length && s.airT <= 0 && !s.jefe) {
          let tp = s.airQueue.shift()!;
          // Send something that can reach the plane where it is (UFOs only up in space).
          if (p.y > AE.techoTipo(tp) + 60 || (tp === 'ovni') !== (p.y > AE.ALTURA_OVNI)) tp = AE.tipoParaAltura(s.wave, Math.random, p.y);
          const fromRight = Math.random() < 0.6;
          spawnAir(AE.crear(tp, clamp(s.camX + (fromRight ? view.vw + 60 : -60), 40, LEVEL - 40), AE.alturaAparicion(tp, p.y, Math.random), Math.random, s.wave));
          // Same idea: ×0.5 from the waves alone (wave 13), down to ×0.4 with the pressure.
          s.airT = rand(5, 9) * Math.max(0.4, Math.max(0.5, 1 - s.wave * 0.04) / (1 + 0.25 * veterania()));
        }
        // Mouse fighters, from the edges of the view: a lone one on the first waves, then
        // in pairs (leader and wingman, one from each side: a pincer) and threes from wave 9.
        s.fighterT -= dt;
        const tormenta = s.mapa === 'tormenta';
        // The ground is clean and only fighters are left to come: no dead wait for them.
        if (!tormenta && s.fighterQueue > 0 && s.fighterT > 2 && !s.queue.length && !s.cars.length && !s.bigQueue.length && !s.gigantes.some((u) => u.viva)) s.fighterT = 2;
        if (s.fighterQueue > 0 && s.fighterT <= 0 && !s.jefe && s.fighters.length < maxCazas()) {
          const grupo = Math.min(s.fighterQueue, maxCazas() - s.fighters.length, tormenta ? 1 : s.wave >= 9 ? 3 : s.wave >= 4 ? 2 : 1);
          s.fighterQueue -= grupo;
          let ladoLider = Math.random() < 0.6;
          // A side only if its spawn point is really outside the view (not at the ends of the map).
          const cabe = (der: boolean) => (der ? s.camX + view.vw + 80 <= LEVEL - 40 : s.camX - 80 >= 40);
          const y0 = p.y + rand(-40, 120);
          for (let i = 0; i < grupo; i++) {
            // Pushed one after the other: cazas.ts pairs them by their place in the list (leader, then wingman).
            // The wingman comes from the other side; a third one (or a wingman with no other side to
            // come from) behind the leader, 70 px above or below.
            let der = i === 1 ? !ladoLider : ladoLider;
            if (!cabe(der) && cabe(!der)) der = !der;
            if (i === 0) ladoLider = der;
            const junto = i > 0 && der === ladoLider;
            const x = clamp(s.camX + (der ? view.vw + 80 + (junto ? 50 : 0) : -80 - (junto ? 50 : 0)), 40, LEVEL - 40);
            const y = clamp(y0 + (junto ? (i === 1 ? -70 : 70) : 0), tormenta ? 360 : 150, CEIL - 100);
            s.fighters.push(tormenta ? CZ.crear(x, y, !der, s.wave, true) : nuevoCaza(x, y, !der));
          }
          // One call, one banner and one alarm for the whole flight.
          radio('Ratón Líder', Math.random() < 0.35 ? RADIO_PILOTO[s.piloto] : RADIO.llegan);
          // They come closer together as the pressure rises (9–15 s apart at first, half that late on).
          s.fighterT = tormenta ? rand(2.5, 4) : rand(9, 15) / clamp(presion(), 1, 2);
          if (!s.banner) {
            s.banner = grupo > 1 ? '✈️ ¡Escuadrilla de cazas ratón!' : '✈️ ¡Cazas ratón en el aire!';
            window.setTimeout(() => {
              if (s.banner.startsWith('✈️')) s.banner = '';
            }, 2000);
          }
          sfx.warn();
        }
        // Space is never empty: hang around up there and UFOs keep coming.
        if (!s.duelo && !s.airQueue.length && s.airT <= 0 && p.y > AE.ALTURA_OVNI && s.aereos.filter((a) => a.tipo === 'ovni').length < 2) {
          const visitas = AE.crear('ovni', clamp(s.camX + view.vw + 60, 40, LEVEL - 40), AE.alturaAparicion('ovni', p.y, Math.random), Math.random, s.wave);
          for (const a of visitas) a.extra = true;
          spawnAir(visitas);
          s.airT = rand(8, 12);
        }
        s.bigT -= dt;
        if (s.bigQueue.length && s.bigT <= 0) {
          s.gigantes.push(...G.crear(s.bigQueue.shift()!, LEVEL + 40, ground, Math.random, s.wave));
          s.bigT = rand(6, 11);
        }
        const clear =
          !s.queue.length && !s.cars.length && !s.aereos.some((a) => !a.extra) && !s.airQueue.length && !s.bigQueue.length &&
          !s.gigantes.some((u) => u.viva) && (!s.jefe || s.jefeEspacio) && !s.fighters.length && !s.fighterQueue && s.overT === 0;
        if (clear && s.mapa === 'oceano' && s.bossFor !== s.wave) {
          // At sea, Margarita comes back at the helm of an aircraft carrier.
          s.bossFor = s.wave;
          const v = FA.nuevoVehiculo(LEVEL + 90, ground, VEH.portaaviones.masa);
          const hp = VEH.portaaviones.hp * (1 + 0.4 * Math.max(0, s.bossCount - 1));
          s.bossMax = hp;
          s.cars.push({ ...v, kind: 'portaaviones', hp, fireT: 99, flash: 0, wheel: 0, aim: 0, mid: { x: v.x, y: v.y + 20, vx: 0, vy: 0 }, id: ++carIds, mem: {} });
          prepJefe();
          abastoJefe();
          talk(SAY.mar);
          s.sayT = 5;
          s.bossCount++;
          s.banner = '⚓ ¡Margarita llega en su portaaviones!';
          AB.bocina();
          window.setTimeout(() => {
            if (s.banner.startsWith('⚓')) s.banner = '';
          }, 2600);
          AB.jefeLlega();
        } else
        if (clear && s.jefeFor !== s.wave && s.mapa === 'valparaiso') {
          // Airship after wave 3 (9, 15…), mothership after wave 6 (12, 18…).
          s.jefeFor = s.wave;
          // Her Su-57 the first time, a better jet (a red Raptor) the next, and so on.
          iniciarDuelo(Math.floor((s.wave - 1) / 4) % 2 === 1);
          abastoJefe();
        } else
        if (clear && s.mapa === 'tormenta' && s.jefeFor !== s.wave) {
          // The storm's boss: Margarita's huge zeppelin, out of the clearing night.
          s.jefeFor = s.wave;
          spawnBoss('zepelin');
          abastoJefe();
        } else
        if (clear && s.mapa === 'valle' && s.bossFor !== s.wave) {
          // The wave is clear… and here comes the neighbour.
          s.bossFor = s.wave;
          const v = FA.nuevoVehiculo(LEVEL + 40, ground, VEH.margarita.masa);
          const hp = VEH.margarita.hp * (1 + 0.5 * s.bossCount);
          s.bossMax = hp;
          s.cars.push({ ...v, kind: 'margarita', hp, fireT: 2, flash: 0, wheel: 0, aim: 0, mid: { x: v.x, y: v.y + 25, vx: 0, vy: 0 }, id: ++carIds, mem: {} });
          prepJefe();
          abastoJefe();
          talk(s.bossCount ? SAY.back : SAY.intro);
          s.sayT = 5;
          s.bossCount++;
          s.banner = '¡Cuidado! Llega la vecina Margarita';
          window.setTimeout(() => {
            if (s.banner.startsWith('¡Cuidado')) s.banner = '';
          }, 2600);
          AB.jefeLlega();
        } else if (clear) {
          const bonus = 250 * s.wave;
          s.score += bonus;
          if (!s.dead) repair();
          // Whatever the enemy still has in the air fizzles out: the break between waves is safe.
          for (const sh of s.shots) if (sh.enemy && sh.m.t >= 0) {
            FU.estallar(s.fuegos, sh.m.x, sh.m.y, 0, 0, 'chispazo', MS.MISILES[sh.m.tipo].fuego.paleta, 0.8);
            sh.m.t = -1;
          }
          s.proy = [];
          if (!s.attract) AB.oleadaSuperada();
          // The voyage: every wave ends by flying on to the next map, whether
          // its boss was beaten or got away.
          s.toMapa = SIGUIENTE[s.mapa];
          // ⭐ A point for the wave; the shop opens on the card if there are points to spend.
          s.puntosMejora++;
          // One armour plate back per wave (up to the «salud» level), not the whole set.
          s.coraza = Math.min(s.niv.salud, s.coraza + 1);
          if (!s.attract) s.tienda = true;
          // The resupply: the main delivery of ammunition, smaller on every lap of the maps.
          const abasto = abastoDeOleada(s.wave);
          if (!s.dead && abastecer(abasto) > 0 && !s.attract) {
            pop(s.plane.x, s.plane.y + 44, abasto >= CAP_MAX.misil ? '📦 ¡Reabastecimiento completo!' : `📦 Reabastecimiento: +${abasto} de cada arma`, '#9ad8ff');
            AB.armaRecargada('misil');
          }
          // A plane back for every full lap of the four maps (not for every wave: losing one has to cost).
          if (s.wave % 4 === 0 && s.lives < MAX_VIDAS) {
            s.lives++;
            pop(s.plane.x, s.plane.y + 30, '✈️ ¡+1 avión!', P.gold);
          }
          // The wave's mini-mission: done if its goal was reached and nothing failed it.
          const ms = s.mision;
          if (ms && !ms.hecha && !ms.fallida && (ms.id === 'despensa' || ms.id === 'piezas')) completaMision();
          // A clean wave eases the silent help off: gone after four of them at most.
          if (s.deathsWave === 0) s.ayuda = Math.max(0, s.ayuda - 0.25);
          const next = s.wave + 1;
          const destino: Resumen['destino'] = s.toMapa && s.toMapa !== s.mapa ? s.toMapa : '';
          const siguiente = destino ? NOMBRE_MAPA[destino] : 'más ratones';
          void next;
          // The end-of-wave card: what this wave was worth.
          s.resumen = {
            oleada: s.wave, enemigos: s.kills - s.ckKills, puntos: s.score - s.ckScore, tiempo: Math.round(s.t - s.waveStartT),
            pescado: s.meta, aviones: s.lives, destino,
            mision: ms ? ms.texto : '', cumplida: !!ms?.hecha, siguiente, abasto,
            dato: datoDe(destino || s.mapa),
          };
          if (!s.attract) VFX.confeti(s.fx, s.plane.x, s.plane.y + 90, view.vw, still || s.calma);
          nextWave();
          if (s.nuevos.length) s.resumen.nuevos = s.nuevos;
          s.nuevos = [];
          s.banner = '';
          s.breakT = s.resumen.destino ? TRANS_T + 1.6 : 4.2;
          window.setTimeout(() => {
            if (s.mode === 'play' && s.phase === 'break') s.banner = `Oleada ${s.wave}`;
          }, (s.breakT - 1.1) * 1000);
        }
      }
    }

    // Vehicles: each mouse thinks (ia.ts): dodge bombs, scatter, sprint,
    // hold fire without a clear shot, and fire together in salvos.
    // Speed and rate of fire follow the pressure: +5 % per wave with a bare plane, sooner
    // against a strong one. Speed tops out at ×1.8 (wave 17); the pause between shots
    // bottoms out at ×0.3 (wave 15).
    // The pace goes to the mice's brains (`vista.ritmo`), not on top of their orders: they
    // plan their dodges and gaps with the speed they really drive at.
    const apuro = (presion() - 1) / 1.4;
    const ritmo = clamp(1 + apuro, 1, 1.8);
    const cadenciaK = clamp(1 - apuro, 0.3, 1.1);
    s.cars.sort((a, b) => a.x - b.x);
    const vista: IA.Vista = {
      avion: { x: p.x, y: p.y, vx: p.vx, vy: p.vy, vivo: s.mode === 'play' && !s.dead },
      bombas: s.bombs,
      misilesJugador: misilesDelJugador(false),
      vecinos: vecinosDelConvoy(),
      ola: s.wave,
      t: s.t,
      suelo: ground,
      viento: wind,
      radioAvion: s.spec.hit,
      ritmo,
      agudeza: agudeza(),
    };
    const salvo = s.mode === 'play' && !s.dead ? IA.coordinarSalva(s.cars, vista, s.t, s.salvaMem) : SIN_SALVA;
    let enSalva = 0;
    for (let i = 0; i < s.cars.length; i++) {
      const c = s.cars[i];
      const spec = VEH[c.kind];
      const look = A.VEH_LOOK[c.kind];
      const order = IA.pensar(c, vista, c.mem);
      const x0 = c.x;
      const helado = c.mem.hielo > 0;
      if (helado) c.mem.hielo -= dt;
      if (c.mem.emp > 0) {
        c.mem.emp -= dt;
        if (Math.random() < dt * 6) VFX.chispazo(s.fx, c.mid.x + rand(-8, 8), c.mid.y + rand(0, 8), 0, 40, still || s.calma);
      }
      if (helado) c.vx *= Math.max(0, 1 - dt * 8);
      FA.pasoVehiculo(c, c.mem.puente > 0 || helado ? 0 : order.velocidad, dt, ground, look.w);
      c.wheel += Math.abs(c.x - x0);
      // Headlights: the painted lamp on the left edge of the sprite glows at dusk
      // and night (emitted from step, like the fighters' and missiles' lights, so
      // it ages with the pause; only near the camera, to spare the light pool).
      if (nocheK > 0.3 && c.hp > 0 && !helado && Math.abs(c.x - (s.camX + view.vw / 2)) < view.vw / 2 + 60 &&
          (c.kind === 'jeep' || c.kind === 'camion' || c.kind === 'micro' || c.kind === 'trolebus')) {
        L.luz(s.luces, c.x - look.w / 2 + 2, c.y + c.suspension + 7, 10, '#ffe6a0', 0.03);
      }
      // Stuck in broken ground: the mice get out and build a plank bridge
      // across it (if there's no crater to bridge, they just bounce out).
      if (c.mem.puente > 0) {
        c.mem.puente -= dt;
        if (c.mem.puente <= 0) {
          bridge(c.mem.px0, c.mem.px1);
          AB.puenteListo(panOf(c.x));
          FA.empujeVehiculo(c, -25, 55);
          c.mem.atascado = 0;
        }
      } else if (!isBoss(c.kind) && s.mapa !== 'oceano') {
        // Every half second each driver looks ahead for badly broken ground;
        // a vehicle that's stuck anyway looks right under itself.
        c.mem.atascado = Math.abs(c.x - x0) < dt * 2 ? (c.mem.atascado ?? 0) + dt : 0;
        c.mem.mira = (c.mem.mira ?? 0) - dt;
        if (c.mem.mira <= 0 || c.mem.atascado > 1.6) {
          c.mem.mira = 0.5;
          const span = brokenSpan(c, c.mem.atascado > 1.6 ? 60 : 30);
          if (span) {
            c.mem.px0 = span[0];
            c.mem.px1 = span[1];
            c.mem.puente = 1.2 + (span[1] - span[0]) * 0.03;
            c.mem.puenteT = c.mem.puente;
            c.mem.atascado = 0;
          } else if (c.mem.atascado > 1.6) {
            c.mem.atascado = 0;
            FA.empujeVehiculo(c, -40, 70);
          }
        }
      }
      c.flash = Math.max(0, c.flash - dt);
      // Visible damage: grey smoke once hurt, black smoke and fire when nearly gone.
      const life = c.hp / (isBoss(c.kind) ? s.bossMax : VEH[c.kind].hp);
      if (life < 0.99) {
        c.mem.humoT = (c.mem.humoT ?? 0) - dt;
        if (c.mem.humoT <= 0) {
          c.mem.humoT = life < 0.4 ? 0.06 : 0.16;
          const topY = c.y + look.h * 0.8;
          if (life < 0.4) VFX.fuego(s.fx, c.x + rand(-look.w / 4, look.w / 4), topY, c.vx, 0, 0.5);
          else puff(c.x + rand(-5, 5), topY, rand(1.5, 2.5), life < 0.6, 0.9, 0, 14);
        }
      }
      c.mid.x = c.x;
      c.mid.y = c.y + look.h / 2;
      c.mid.vx = c.vx;
      c.mid.vy = c.vy;
      const dx = p.x - c.x;
      const dy = p.y - (c.y + 14);
      if (c.kind === 'tanque') c.aim = -Math.atan2(dy, dx);
      if (c.kind === 'portaaviones') carrierStep(c, dt);
      // An anti-aircraft vehicle going on guard over the convoy says so (one "!" at a time).
      if (order.alerta && Math.abs(s.t - alertaEn) > 2.5 && s.mode === 'play' && !s.dead && !s.attract) {
        alertaEn = s.t;
        pop(c.mid.x, c.y + look.h + 10, '❗ ¡Antiaérea en guardia!', P.red);
      }
      // They fire at what they can reach (ia.ts: a range by vehicle and wave, a clear line
      // of fire, a height limit), in the camera or not: as many shooters on a phone as on a
      // wide screen, and no flying high over the convoy to bomb it for free. What comes from
      // outside the view is announced at the edge of the screen.
      if (s.mode === 'play' && !s.dead) {
        c.fireT -= dt;
        if (c.mem.hielo > 0 || c.mem.emp > 0) c.fireT = Math.max(c.fireT, 0.3);
        else if (salvo.has(c.id) || (order.disparar && c.fireT <= 0)) {
          carFires(c, salvo.has(c.id) ? enSalva++ : 0);
          // The silent help is already inside the pressure (up to 12 % of it, fading with the waves).
          c.fireT = Math.max(0.5, spec.cd * 0.8 * cadenciaK) * rand(0.7, 1.2) * (order.cadencia ?? 1);
        } else if (!order.blanco) {
          // Nothing to shoot at: the reload waits a little above zero (0.3–0.9 s, each vehicle
          // its own), so a convoy coming into range fires one after the other, not as one volley.
          c.fireT = Math.max(c.fireT, 0.3 + 0.6 * ((c.id * 0.618034) % 1));
        }
      }
      if (c.x <= META_X && c.hp > 0) {
        c.hp = 0;
        c.x = -999;
        s.carPrize.delete(c.id);
        // Margarita empties three crates at once.
        if (isBoss(c.kind)) talk(SAY.win, META_X, ground(META_X));
        s.meta -= isBoss(c.kind) ? 3 : 1;
        sfx.lose();
        stolen();
        if (s.meta <= 0 && s.overT === 0) {
          s.overT = 0.8;
          s.reason = 'despensa';
        }
      }
    }
    quedar(s.cars, (c) => c.hp > 0);

    // Ground units of every size.
    for (const u of s.gigantes) {
      const x0 = u.x;
      // No camera test here either: every weapon of theirs has its own short range (200–400 px,
      // true distance, clear line of fire) and its blink before firing.
      opGigantes.disparar = s.mode === 'play' && !s.dead;
      const r = G.paso(u, vista, dt, ground, opGigantes);
      if (mancos.size && mancos.has(u.id)) goreManco(u, x0, dt);
      giantShots(r.disparos);
      giantEvents(r.eventos);
      if (r.llego && G.ROBO[u.tipo] > 0) {
        s.meta -= G.ROBO[u.tipo];
        sfx.lose();
        stolen();
        if (s.meta <= 0 && s.overT === 0) {
          s.overT = 0.8;
          s.reason = 'despensa';
        }
      }
    }
    quedar(s.gigantes, (u) => !u.quitar);
    stepBoss(dt, vista);
    // Hang around in space too long and the mothership comes looking.
    s.motherCd = Math.max(0, s.motherCd - dt);
    // Back down from space: UFOs and a visiting mothership give up and fly off,
    // so nothing up there can hold a wave forever.
    s.lejosT = p.y < AE.ALTURA_OVNI - 300 && s.mode === 'play' ? s.lejosT + dt : 0;
    if (s.lejosT > 6) {
      s.lejosT = 0;
      const idos = s.aereos.filter((a) => a.tipo === 'ovni' && a.hp > 0);
      for (const a of idos) {
        a.hp = 0;
        puff(a.x, a.y, 3, false, 0.8);
      }
      if (idos.length) pop(p.x, p.y + 24, '🛸 Los ovnis se fueron', '#c9b4ff');
      if (s.jefe && s.jefeEspacio) {
        s.jefe = null;
        s.jefeEspacio = false;
        s.banner = '🛸 La nave nodriza se retiró';
        window.setTimeout(() => {
          if (s.banner.startsWith('🛸')) s.banner = '';
        }, 2200);
      }
    }
    s.spaceT = p.y > 2300 && s.mode === 'play' ? s.spaceT + dt : 0;
    if (s.spaceT > 12 && !s.jefe && !s.duelo && s.motherCd <= 0 && s.mode === 'play' && s.transT === 0 && s.phase === 'wave') {
      spawnBoss('nodriza');
      s.jefeEspacio = true;
      s.motherCd = 60;
      s.spaceT = 0;
    }

    // Flying mice: helicopters, drone swarms and balloons with mines.
    for (const a of s.aereos) {
      const r = AE.paso(a, s.aereos, vista, dt);
      s.airFlash.set(a.id, Math.max(0, (s.airFlash.get(a.id) ?? 0) - dt));
      const airLife = a.hp / (s.airMax.get(a.id) ?? a.hp);
      if (airLife < 0.99 && Math.random() < dt * (airLife < 0.5 ? 20 : 8)) {
        if (airLife < 0.5) VFX.fuego(s.fx, a.x, a.y, a.vx, a.vy, 0.4);
        else puff(a.x, a.y, rand(1.5, 2.5), false, 0.8);
      }
      // Gore mode: a badly hit crew bleeds out of the cabin as it flies.
      if (s.gore && a.tipo !== 'dron' && airLife < 0.5 && a.hp > 0 && Math.random() < dt * 10) GR.rastro(s.sangre, a.x, a.y - 2, a.vx, a.vy);
      if (s.mode === 'play' && !s.dead) {
        for (const d of r.disparos ?? []) s.proy.push(AE.nuevoProyectil(d));
        const d0 = r.disparos?.[0];
        if (d0 && !s.attract) AB.disparoAereo(a.tipo, d0.tipo, panOf(a.x), hyp(a.x - p.x, a.y - p.y));
        // UFO laser and tractor beam.
        if (r.laser) hurtPlane(1, r.laser.x, r.laser.y);
        if (r.tractor) {
          p.vx += r.tractor.fx * dt;
          p.vy += r.tractor.fy * dt;
        }
      }
      if (r.embestida) {
        a.hp = 0;
        blast(a.x, a.y, FA.ENERGIA.misilEnemigo, 'raton', 1);
      } else if (a.estrellado && a.hp > 0) {
        a.hp = 0;
        blast(a.x, a.y, FA.ENERGIA.vehiculo, 'nadie', 0);
      }
    }
    for (const a of s.aereos) {
      if (a.hp > 0) continue;
      s.airMax.delete(a.id);
      s.ufoMode.delete(a.id);
      s.airFlash.delete(a.id);
    }
    quedar(s.aereos, (a) => a.hp > 0);
    // Enemy fighters: fly, shoot, and crash if they hit the ground.
    const misJ = misilesDelJugador(true);
    // Their missiles come out of the same budget as the vehicles', with one of slack so a
    // convoy that fills it doesn't leave them mute. Decided before the lock blink: no blink
    // and no «¡Fox dos!» without a missile. (Margarita is exempt inside cazas.ts.)
    const puedeMisil = s.fighters.length > 0 && guiadosEnVuelo() < cupoGuiados() + 1;
    // The one the plane's seeker is locking on to knows it (and breaks).
    const fijando = s.lockT >= LOCK_TIME * 0.5 ? s.lockKey : null;
    for (const f of s.fighters) {
      const r = CZ.paso(f, p, flyingNow(), dt, ground, CEIL, s.wave, s.fighters, misJ, puedeMisil, fijando === f);
      for (const d of r.disparos) s.proy.push(AE.nuevoProyectil({ ...d, tipo: 'balin', trazador: true }));
      if (r.disparos.length) {
        if (!s.attract) AB.metrallaCaza(!!FV.PARAMS[f.modelo]?.helice, panOf(f.a.x), hyp(f.a.x - p.x, f.a.y - p.y));
        L.luz(s.luces, f.a.x + Math.cos(f.a.rumbo) * 10, f.a.y + Math.sin(f.a.rumbo) * 10, 8, '#ff9ad0', 0.05);
      }
      if (!s.attract && flyingNow()) AB.pasadaCaza(f.a.x - p.x, f.a.y - p.y, hyp(f.a.vx - p.vx, f.a.vy - p.vy), f.id, !!FV.PARAMS[f.modelo]?.helice);
      if (r.misil) {
        radio(`Ratón ${1 + (f.id % 4)}`, RADIO.fox);
        for (const mm of MS.lanzar('buscador', f.a.x, f.a.y, p, s.wave, Math.random)) s.shots.push({ m: mm, enemy: true, tgt: p, trail: 0, dueno: f });
        fx('misil', sfx.enemyLaunch, { vol: 0.4, rate: 1.1 }, f.a.x);
      }
      f.a.x = clamp(f.a.x, 20, LEVEL - 20);
      if (f.a.y <= ground(f.a.x) + 3) hurtFighter(f, 99, false);
      if (f.hp > 0 && f.hp < f.hpMax * 0.5 && Math.random() < dt * 14) puff(f.a.x, f.a.y, rand(1, 2), true, 0.9);
      // Gore mode: a badly hit fighter's wounded pilot streaks red behind it.
      if (s.gore && !f.jefa && f.hp > 0 && f.hp < f.hpMax * 0.5 && Math.random() < dt * 16) GR.rastro(s.sangre, f.a.x, f.a.y, f.a.vx, f.a.vy);
    }
    quedar(s.fighters, (f) => f.hp > 0);
    // Enemy flyers defend themselves: a player missile closing in gets a burst of flares.
    // Each wave the mice carry more bursts (1 → 4), bigger ones, and their better pilots
    // pop them sooner and fool missiles more often. Nothing to do with no missile in the air.
    if (misJ.length) {
      const olaF = Math.max(0, s.wave - 3);
      const cdF = Math.max(0.6, 1.6 - olaF * 0.09), nF = Math.min(7, 3 + Math.floor(olaF / 2));
      const tandasF = clamp(1 + Math.floor(olaF / 3), 1, 4);
      for (const f of s.fighters) defensaBengalas(f, f.a, f.jefa ? 0.8 : cdF, f.jefa ? 5 : nF, f.hab, f.jefa ? 6 : tandasF);
      for (const a of s.aereos) if (a.tipo === 'helicoptero' && a.hp > 0) defensaBengalas(a, a, Math.max(1, 2.4 - olaF * 0.12), Math.min(6, 3 + Math.floor(olaF / 3)), 0.4, 2);
    }
    for (const b of s.bengalasR) {
      FV.pasoBengala(b, dt, wind);
      b.t += dt;
      L.luz(s.luces, b.x, b.y, 10, '#ffb070', 0.05);
      if (Math.random() < dt * 25) puff(b.x, b.y, rand(0.4, 0.7), false, 0.55, 0, 3);
    }
    quedar(s.bengalasR, (b) => b.t < 2.4 && b.y > ground(b.x));
    for (const [k, v] of s.bengalaCd) if (v - dt <= 0) s.bengalaCd.delete(k); else s.bengalaCd.set(k, v - dt);
    if (s.avisosBorde.length) {
      for (const w of s.avisosBorde) w.t -= dt;
      quedar(s.avisosBorde, (w) => w.t > 0);
    }
    for (const q of s.proy) {
      const st = AE.pasoProyectil(q, dt, ground, wind);
      if (s.mode === 'play' && !s.dead && hyp(q.x - p.x, q.y - p.y) < s.spec.hit + AE.RADIO_PROYECTIL[q.tipo]) {
        q.t = -1;
        if (q.tipo === 'balin') {
          s.lastHit = 'bala';
          // Small arms chip away: every third pellet tears off a part.
          s.chip++;
          s.hurtFlash = Math.max(s.hurtFlash, 0.12);
          if (s.chip >= 4) {
            s.chip = 0;
            hurtPlane(1, q.x, q.y);
          } else pop(q.x, q.y + 8, '¡Tic!', P.metal);
        }
        else blast(q.x, q.y, FA.ENERGIA.obus, 'raton', 1);
      } else if (st !== 'vuela') {
        if (q.tipo === 'mina') blast(q.x, q.y, FA.ENERGIA.obus, 'nadie', 0);
        else if (sobreMar(q.x) && q.y <= ground(q.x) + 3) {
          chapoteo(q.x, q.tipo === 'balin' ? 0.3 : 0.8);
          if (q.tipo === 'balin') AG.bala(mar, q.x, q.vx, q.vy, 0.6);
          else AG.plop(mar, q.x, 1.2);
        }
        q.t = -1;
      }
    }
    quedar(s.proy, (q) => q.t >= 0);

    // Missiles.
    let warn = false;
    const born: Shot[] = [];
    const flying = s.mode === 'play' && !s.dead;
    for (const sh of s.shots) {
      if (sh.m.t < 0) continue;
      const m = sh.m;
      // The small, numerous enemy ones (balls, stars, fronds, sparks, bees) leave a pooled sparkle trail instead.
      if (sh.enemy && MS.MISILES[sh.m.tipo].fuego.rastro) {
        FU.rastro(s.fuegos, m.x, m.y, m.vx, m.vy, MS.MISILES[sh.m.tipo].fuego.paleta, sh.m.tinte, m.combustible > 0 ? 45 : 25, dt);
      } else {
        sh.estela ??= E.crearEstela(trailStyle(sh));
        if (m.combustible > 0) L.luz(s.luces, m.x - Math.cos(m.rumbo) * (sh.enemy ? 9 : 6), m.y - Math.sin(m.rumbo) * (sh.enemy ? 9 : 6), sh.enemy ? 4 : 9, sh.enemy ? MS.estelaDe(sh.m).brillo : sh.estela.estilo.brillo, 0.05);
        E.empujarPunto(sh.estela, m.x, m.y, m.rumbo, m.combustible > 0, dt);
        E.actualizarEstela(sh.estela, dt, wind);
      }
      if (sh.enemy && sh.cae) {
        // A spent enemy missile falling: ballistic, nose along its fall, explodes on whatever it meets.
        const em = sh.m;
        const F = MS.MISILES[em.tipo];
        FA.pasoBalistico(em, dt, FA.ARRASTRE_OBUS, wind);
        em.t += dt;
        em.rumbo = Math.atan2(em.vy, em.vx);
        const toca =
          em.y <= ground(em.x) ||
          s.cars.some((c) => Math.abs(em.x - c.x) < A.VEH_LOOK[c.kind].w / 2 + 2 && em.y > c.y - 2 && em.y < c.y + A.VEH_LOOK[c.kind].h) ||
          s.gigantes.some((u) => { if (!u.viva) return false; const b = G.caja(u); return em.x > b.x0 && em.x < b.x1 && em.y > b.y0 && em.y < b.y1; }) ||
          s.fighters.some((f) => CZ.tocado(f, em.x, em.y, 2)) ||
          s.aereos.some((a) => a.hp > 0 && hyp(a.x - em.x, a.y - em.y) < AE.radio(a) + 2) ||
          (flying && hyp(em.x - p.x, em.y - p.y) < s.spec.hit + 3);
        if (toca) {
          em.t = -1;
          s.caidaXY = [em.x, em.y];
          blast(em.x, Math.max(em.y, ground(em.x)), Math.max(3, F.energia), 'caida', Math.max(2, F.danio * 2));
        }
        continue;
      }
      if (sh.enemy) {
        const em = sh.m;
        const F = MS.MISILES[em.tipo];
        if (!sh.sigilo && sh.tgt === p) {
          sh.sigilo = true;
          if (em.guiado && s.spec.sigilo > 0 && Math.random() < s.spec.sigilo * 0.6) {
            sh.tgt = null;
            if (flying) pop(em.x, em.y + 10, '¡No te ve!', '#9ad8ff');
          }
        }
        const r = MS.paso(em, flying || sh.tgt !== p ? sh.tgt : null, dt, s.wave, ground);
        // Fireworks that let go of balls/sparks while they keep flying (the Roman candle, the pinwheel).
        if (r.estado === 'vuela' && r.hijos) {
          for (const h of r.hijos) born.push({ m: h, enemy: true, tgt: sh.tgt, trail: 0, sigilo: true });
          if (em.tipo === 'candela') {
            FU.chispitas(s.fuegos, em.x + Math.cos(em.rumbo) * 6, em.y + Math.sin(em.rumbo) * 6, F.fuego.paleta, 6, 70);
            if (!s.attract) fx('bengalas', sfx.pop, { vol: 0.22, rate: 1.6 + Math.random() * 0.3 }, em.x);
          }
        }
        // Telegraphs: the cracker's lit fuse, the shooting star turning over to dive, the palm climbing.
        if (em.tipo === 'petardo' && em.mecha > 0) {
          FU.chispitas(s.fuegos, em.x - Math.cos(em.rumbo) * 6, em.y - Math.sin(em.rumbo) * 6, F.fuego.paleta, 1, 90);
          if (!sh.avisado) {
            sh.avisado = true;
            if (flying && sh.tgt === p) pop(em.x, em.y + 12, '¡Mecha!', '#ffd60a');
            if (!s.attract) AB.fuegoArtificial('chispa', hyp(em.x - p.x, em.y - p.y), panOf(em.x), true);
          }
        } else if (em.tipo === 'fugaz' && em.cuenta === 1 && !sh.avisado) {
          sh.avisado = true;
          FU.estallar(s.fuegos, em.x, em.y, 0, 0, 'chispazo', F.fuego.paleta, 1.4);
          L.luz(s.luces, em.x, em.y, 22, '#fff7c2', 0.25);
          if (!s.attract) AB.pitoFuego(panOf(em.x), 1.25);
        } else if (em.tipo === 'palmera' && !sh.avisado && em.t > 0.2) {
          sh.avisado = true;
          if (!s.attract) AB.pitoFuego(panOf(em.x), 0.8);
        }
        // The decoys already in the air also pull the seekers launched after they went
        // out (the ones in flight at that moment had their throw in stepSalva). Only the
        // salvo's decoys count, not the six flares that are there for the show.
        if (em.guiado && sh.tgt === p && s.flareBodies.length) {
          sh.mira = (sh.mira ?? 0) - dt;
          if (sh.mira <= 0) {
            sh.mira = 0.3;
            for (const fl of s.flareBodies) {
              if (!fl.cebo || em.t >= fl.t) continue;
              if (fl.t > 2.2 || hyp(fl.x - em.x, fl.y - em.y) > 260) continue;
              if (MS.engana(em, fl, p)) {
                sh.tgt = fl;
                pop(em.x, em.y + 10, '¡Misil engañado!', P.gold);
                break;
              }
            }
          }
        }
        // Friendly fire: a missile that brushes another mouse flyer goes off on it.
        // Its own launcher is never hit, and nothing is in the first second of flight.
        if (em.t > 1 && r.estado === 'vuela') {
          const rc = MS.MISILES[em.tipo].radioChoque;
          const toca = s.fighters.some((f) => f !== sh.dueno && f.hp > 0 && CZ.tocado(f, em.x, em.y, rc)) || s.aereos.some((a) => a.hp > 0 && hyp(a.x - em.x, a.y - em.y) < AE.radio(a) + rc);
          if (toca) {
            em.t = -1;
            blast(em.x, em.y, Math.max(3, F.energia), 'caida', Math.max(2, F.danio * 2));
            pop(em.x, em.y + 12, '¡Fuego amigo!', '#ffb070');
            continue;
          }
        }
        // Outrunning: fast and not flying into it, the missile bleeds energy (it
        // can't keep pulling lead) and falls behind — but it keeps chasing to the end.
        if (flying && sh.tgt === p && em.t > 0.6 && !sh.perdido) {
          const pv = hyp(p.vx, p.vy);
          const lx = p.x - em.x, ly = p.y - em.y;
          const ld = hyp(lx, ly) || 1;
          const away = pv > 1 ? (p.vx * lx + p.vy * ly) / (pv * ld) : 0;
          if (away > -0.2 && pv > FV.PARAMS[s.spec.id].velMax * 0.7) {
            const ms = hyp(em.vx, em.vy);
            const cap = pv * (away > 0.5 ? 0.8 : 0.95);
            if (ms > cap) {
              const k = Math.max(cap / ms, 1 - dt * 1.5);
              em.vx *= k;
              em.vy *= k;
            }
            // It never gives up: outrun, it only falls behind and keeps chasing.
          }
          sh.gap = ld;
        }
        if (r.estado === 'divide') {
          // The cluster opens: a pop and its bomblets carry on.
          em.t = -1;
          puff(em.x, em.y, 4, false, 0.6);
          fx('bengalas', sfx.pop, { vol: 0.35, rate: 1.4 }, em.x);
          for (const h of r.hijos ?? []) born.push({ m: h, enemy: true, tgt: sh.tgt, trail: 0 });
          continue;
        }
        if (r.estado === 'revienta') {
          // The cracker goes off where it is: a firework flash that hurts in a wide radius.
          em.t = -1;
          blast(em.x, em.y, 1.2, 'nadie', 0);
          s.shake = Math.max(s.shake, 2);
          if (flying && hyp(p.x - em.x, p.y - em.y) < MS.RADIO_TRUENO + s.spec.hit) {
            s.lastHit = 'misil';
            hurtPlane(F.danio, em.x, em.y);
          }
          continue;
        }
        if (r.estado === 'suelo') {
          em.t = -1;
          // A spark, ember or star that reaches the ground just fizzles out.
          if (F.fuego.efimero) continue;
          if (fallaEnAgua(em.x, em.y, em.vx, em.vy, 9, '#8a8a9a')) continue;
          // A spent one coming down hurts the mice it lands on too.
          if (em.combustible <= 0) blast(em.x, Math.max(em.y, ground(em.x)), Math.max(3, F.energia), 'caida', Math.max(2, F.danio * 2));
          else blast(em.x, Math.max(em.y, ground(em.x)), F.energia, 'raton', F.danio);
          continue;
        }
        // Boomerang: a dodged one turns round (about a second), relights and chases again.
        // A flare only fools it for a while: once the flare burns out, it hunts again.
        if (sh.vueltas && sh.tgt !== p && flying && !s.flareBodies.some((f) => f === sh.tgt)) {
          sh.tgt = p;
          sh.pasada = true;
        }
        if (sh.vueltas && sh.tgt === p && flying) {
          const dd = hyp(em.x - p.x, em.y - p.y);
          // Only a real miss counts: it went past and is now well away and leaving.
          const lejos = sh.pasada && dd > 120 && (em.vx * (p.x - em.x) + em.vy * (p.y - em.y)) < 0;
          if (!sh.girando && lejos) sh.girando = 1.5;
          if (sh.girando) {
            sh.girando -= dt;
            em.guiado = false;
            // A slow, wide loop the player can see coming.
            const sp = 140;
            const want = Math.atan2(p.y - em.y, p.x - em.x);
            const cur = Math.atan2(em.vy, em.vx);
            const turn = clamp(((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -3.2 * dt, 3.2 * dt);
            em.vx = Math.cos(cur + turn) * sp;
            em.vy = Math.sin(cur + turn) * sp;
            em.rumbo = cur + turn;
            em.combustible = Math.max(em.combustible, 1.5);
            em.t = Math.min(em.t, 2);
            if (sh.girando <= 0.4 && Math.abs(((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.3) {
              sh.girando = 0;
              sh.vueltas--;
              sh.pasada = false;
              em.guiado = true;
              pop(em.x, em.y + 10, '¡Vuelve!', P.r3);
              if (!s.attract) AB.bumeranVuelve(panOf(em.x));
            }
          }
        }
        if (r.estado === 'agotado') {
          // Sparks, embers, stars and bees burn out in the air with a little pop.
          if (F.fuego.efimero) {
            em.t = -1;
            continue;
          }
          // Out of fuel and lost: it doesn't vanish, it drops like a stone and goes off where it lands.
          if (em.combustible <= 0 && em.y > ground(em.x) + 6) {
            sh.cae = true;
            sh.tgt = null;
            em.guiado = false;
            continue;
          }
          em.t = -1;
          blast(em.x, em.y, Math.min(F.energia, 1.5), 'nadie', 0);
          continue;
        }
        if (flying && MS.distanciaMinima(em, p, dt) < MS.radioImpacto(em, s.spec.hit)) {
          em.t = -1;
          blast(em.x, em.y, F.energia, 'raton', F.danio);
          continue;
        }
        const dNow = hyp(em.x - p.x, em.y - p.y);
        // Warn by time to impact, early enough to react (≈2.8 s; the flare key blinks and the alarm sounds).
        const closing = dNow > 1 ? -((em.x - p.x) * (em.vx - p.vx) + (em.y - p.y) * (em.vy - p.vy)) / dNow : 0;
        if (flying && sh.tgt === p && em.guiado && (dNow < 200 || (closing > 0 && dNow / closing < 2.8))) warn = true;
        // A near miss: the whoosh of it going past.
        if (flying && !sh.pasada && dNow < MS.radioImpacto(em, s.spec.hit) * 3) {
          sh.pasada = true;
          AB.pasada(em.x - p.x, em.y - p.y, hyp(em.vx - p.vx, em.vy - p.vy));
        }
        // A really close shave that didn't hit: a little reward for nerve.
        if (flying && dNow < s.spec.hit + 14) sh.cerca = true;
        if (sh.cerca && !sh.uf && dNow > 60) {
          sh.uf = true;
          s.score += 25;
          pop(p.x, p.y + 20, '¡Uf! +25', '#7ad8ff');
          if (!s.attract) AB.uf();
        }
      } else {
        // The player's rockets fly straight where the nose pointed.
        // A missile only homes on what the pilot locked: before launch, or over the
        // datalink if the lock comes while it's already flying. Unlocked, it flies straight.
        const kit = sh.k ?? s.spec.kit.misil;
        if (!kit.cohete && !(sh.lock && sh.lock.vivo())) {
          if (s.lockT >= LOCK_TIME && s.lockCand && s.lockCand.vivo()) {
            sh.lock = s.lockCand;
            if (!sh.enlace) pop(m.x, m.y + 10, '📡 ¡Enlace!', '#9ad8ff');
            sh.enlace = true;
          }
        }
        const lk = sh.lock && sh.lock.vivo() ? sh.lock.pos() : null;
        // An unguided rocket wobbles on its motor (fins and an uneven burn); the fins drag it back on line.
        if (kit.cohete && m.combustible > 0 && m.t > 0.15) {
          const b = (sh.bam ?? 0) + m.t * 11;
          m.rumbo += (Math.sin(b) + 0.5 * Math.sin(b * 2.3 + 1)) * kit.cohete.bamboleo * 2 * dt;
        }
        const res = FA.pasoMisil(m, lk, dt, kit.opts, ground, !lk);
        // Out of fuel it keeps flying ballistic and, nose down, dives until it hits something.
        if (res === 'suelo' || m.t > 30 || m.y > CEIL + 400) {
          m.t = -1;
          if (res === 'suelo' && fallaEnAgua(m.x, m.y, m.vx, m.vy, 9, typeof kit.look === 'object' ? kit.look.cuerpo : '#c8a0ff')) continue;
          blast(m.x, Math.max(m.y, ground(m.x)), kit.energia, 'jugador', kit.dano);
          continue;
        }
        for (const c of s.cars) {
          const look = A.VEH_LOOK[c.kind];
          if (Math.abs(m.x - c.x) < look.w / 2 + 2 && m.y > c.y - 2 && m.y < c.y + look.h) {
            m.t = -1;
            blast(m.x, m.y, kit.energia, 'jugador', kit.dano);
            break;
          }
        }
        // …hit an enemy fighter…
        if (m.t >= 0) {
          for (const f of s.fighters) {
            if (CZ.tocado(f, m.x, m.y, 3)) {
              m.t = -1;
              blast(m.x, m.y, kit.energia, 'jugador', kit.dano);
              break;
            }
          }
        }
        // …hit the flying boss…
        if (m.t >= 0 && s.jefe && JF.tocado(s.jefe, m.x, m.y, 3)) {
          m.t = -1;
          blast(m.x, m.y, kit.energia, 'jugador', kit.dano);
        }
        // …hit mice of every size on the ground…
        if (m.t >= 0) {
          for (const u of s.gigantes) {
            if (!u.viva) continue;
            const b = G.caja(u);
            if (m.x > b.x0 && m.x < b.x1 && m.y > b.y0 && m.y < b.y1) {
              m.t = -1;
              giantHit(u, G.golpear(u, m.x, m.y, kit.dano), m.x, m.y);
              blast(m.x, m.y, kit.energia, 'jugador', kit.dano);
              break;
            }
          }
        }
        // …hit flying mice…
        if (m.t >= 0) {
          for (const a of s.aereos) {
            if (a.hp > 0 && hyp(m.x - a.x, m.y - a.y) < AE.radio(a) + 3) {
              m.t = -1;
              blast(m.x, m.y, kit.energia, 'jugador', kit.dano);
              break;
            }
          }
        }
        // …and can shoot enemy missiles down.
        if (m.t >= 0) {
          for (const o of s.shots) {
            if (!o.enemy || o.m.t < 0) continue;
            if (hyp(o.m.x - m.x, o.m.y - m.y) < 14 + MS.MISILES[o.m.tipo].radioChoque) {
              m.t = -1;
              blast(m.x, m.y, kit.energia, 'jugador', kit.dano);
              pop(m.x, m.y + 10, '¡Derribado!', P.gold);
              break;
            }
          }
        }
      }
    }
    // Enemy missiles never collide with each other: they fly through, all after the plane.
    // A cap keeps a sky full of fireworks playable on phones.
    if (born.length) {
      let vivos = 0;
      for (const sh of s.shots) if (sh.enemy && sh.m.t >= 0) vivos++;
      for (const b of born) if (vivos++ < 110) s.shots.push(b);
    }
    // Every enemy missile that went off this frame bursts in its own colours and shape.
    for (const sh of s.shots) if (sh.enemy && sh.m.t < 0 && !sh.estallo) estallidoFuego(sh);
    FU.actualizarFuegos(s.fuegos, dt, wind);
    // Trails of missiles that are gone stay behind and fade.
    for (const sh of s.shots) {
      if (sh.m.t < 0 && sh.estela) {
        E.soltar(sh.estela);
        s.estelas.push(sh.estela);
        sh.estela = undefined;
      }
    }
    if (s.estelas.length > 28) s.estelas.splice(0, s.estelas.length - 28);
    for (const e of s.estelas) E.actualizarEstela(e, dt, wind);
    quedar(s.estelas, E.viva);
    quedar(s.shots, (sh) => sh.m.t >= 0);
    if (warn) {
      s.warnT -= dt;
      if (s.warnT <= 0) {
        fx('alarma', sfx.warn, { vol: 0.3 });
        s.warnT = 0.6;
      }
    } else s.warnT = 0;
    s.warn = warn;

    // Bombs.
    const racimos: BombaJ[] = [];
    for (const b of s.bombs) {
      FA.pasoBomba(b, dt, wind);
      // The second batch (arsenal.ts) flies its own way; the piñata and the darts burst in the air.
      if (ARS.esNueva(b.tipo) && ars.vuelo(b, dt)) {
        b.t = -1;
        continue;
      }
      // A cluster canister opens over the target and sows its bomblets.
      if (b.tipo === 'racimo' && !b.sub && b.t > 0.3 && (b.y - ground(b.x) < 110 || b.t > 2.4)) {
        b.t = -1;
        for (let i = 0; i < 7; i++) {
          const k = (i - 3) / 3;
          racimos.push({ x: b.x, y: b.y, vx: b.vx * 0.8 + k * 70 + rand(-10, 10), vy: b.vy * 0.6 + rand(-15, 25), rumbo: b.rumbo, t: 0, tipo: 'racimo', sub: true });
        }
        puff(b.x, b.y, 2, false, 0.6);
        VFX.chispazo(s.fx, b.x, b.y, b.vx, b.vy, still || s.calma);
        if (!s.attract) AB.racimo(panOf(b.x), 7);
        continue;
      }
      // A laser-guided bomb nudges its fall towards the nearest ground target ahead.
      if (b.tipo === 'guiada') guiarBomba(b, dt);
      let hit = b.y <= ground(b.x);
      for (const c of s.cars) {
        const look = A.VEH_LOOK[c.kind];
        if (Math.abs(b.x - c.x) < look.w / 2 && b.y < c.y + look.h && b.y > c.y) hit = true;
      }
      // The bouncing bomb skips off the ground or the sea up to three times.
      if (b.tipo === 'rebote' && b.y <= ground(b.x) && (b.rebotes ?? 0) < 3 && !s.cars.some((c) => Math.abs(b.x - c.x) < A.VEH_LOOK[c.kind].w / 2)) {
        b.rebotes = (b.rebotes ?? 0) + 1;
        b.y = ground(b.x) + 1;
        b.vy = Math.abs(b.vy) * 0.55 + 25;
        b.vx *= 0.85;
        if (sobreMar(b.x)) {
          chapoteo(b.x, 0.8);
          AG.plop(mar, b.x, 1.4);
        }
        else puff(b.x, b.y, 2, false, 0.6);
        if (!s.attract) AB.reboteBomba(panOf(b.x));
        continue;
      }
      if (s.jefe && JF.tocado(s.jefe, b.x, b.y, 2)) hit = true;
      // Anything flying it runs into sets it off in mid-air.
      if (!hit && s.aereos.some((q) => q.hp > 0 && hyp(q.x - b.x, q.y - b.y) < AE.radio(q) + 3)) hit = true;
      if (!hit && s.fighters.some((f) => f.hp > 0 && CZ.tocado(f, b.x, b.y, 3))) hit = true;
      // Bombs also catch enemy missiles on their way down.
      for (const o of s.shots) if (o.enemy && o.m.t >= 0 && hyp(o.m.x - b.x, o.m.y - b.y) < 12 + MS.MISILES[o.m.tipo].radioChoque) hit = true;
      for (const u of s.gigantes) {
        if (!u.viva) continue;
        const bx = G.caja(u);
        if (b.x > bx.x0 && b.x < bx.x1 && b.y > bx.y0 && b.y < bx.y1) hit = true;
      }
      if (hit && bombaAlAgua(b)) {
        b.t = -1;
        continue;
      }
      if (hit) {
        b.t = -1;
        impactoBomba(b);
      }
    }
    s.bombs.push(...racimos);
    quedar(s.bombs, (b) => b.t >= 0 && b.x > 0 && b.x < LEVEL);
    stepZonas(dt);
    stepBullets(dt);

    // Flak shells burst when their fuse runs out.
    for (const sh of s.shells) {
      FA.pasoBalistico(sh, dt, FA.ARRASTRE_OBUS, wind);
      sh.t += dt;
      if (sh.t >= sh.fuse || sh.y <= ground(sh.x)) {
        sh.fuse = -1;
        blast(sh.x, sh.y, FA.ENERGIA.obus, 'raton', 1);
      }
    }
    quedar(s.shells, (sh) => sh.fuse >= 0);

    // Bailed-out pilots under their parachutes; the radio line fading.
    if (s.radio) s.radio.t += dt;
    for (const e of s.eyectados) {
      if (e.t < 0.55 && e.t + dt >= 0.55 && !s.attract) AB.paracaidas(panOf(e.x));
      e.t += dt;
      if (e.t < 0.55 || e.roto) {
        e.vy -= FA.GRAVEDAD * dt;
        e.vx *= 1 - Math.min(1, dt * 0.5);
      } else {
        // Canopy open: a slow swaying descent, drifting with the wind.
        e.vx += (wind * 0.5 - e.vx) * Math.min(1, dt * 1.2);
        e.vy += (-26 - e.vy) * Math.min(1, dt * 3);
      }
      e.x += (e.vx + Math.sin(e.t * 2.2) * 6) * dt;
      e.y += e.vy * dt;
    }
    s.eyectados = s.eyectados.filter((e) => {
      const llega = e.y <= ground(e.x) + 1;
      if (llega && sobreMar(e.x)) {
        chapoteo(e.x, e.roto ? 1.4 : 0.6);
        AG.plop(mar, e.x, e.roto ? 1.4 : 0.7);
      }
      // Without a canopy the landing is the end of him.
      if (llega && e.roto && e.t < 16) {
        if (s.gore) {
          GR.despedazar(s.sangre, e.x, Math.max(e.y, ground(e.x)) + 3, e.vx, -e.vy * 0.4, GR.PILOTO);
          if (sobreMar(e.x)) GR.marea(s.sangre, e.x, 10, 16);
          else {
            GR.charco(s.sangre, e.x, ground(e.x), 16);
            GR.salpicon(s.sangre, e.x + rand(-5, 5), ground(e.x) + rand(1, 3), 3);
          }
        }
        else puff(e.x, ground(e.x) + 3, 1.2, false, 0.7);
      }
      return !llega && e.t < 16;
    });
    // Flares, smoke, shards, crates.
    stepSalva(dt);
    stepNuke(dt);
    for (const f of s.flareBodies) {
      FV.pasoBengala(f, dt, wind);
      f.t += dt;
      if (f.tipo === 'holograma') L.luz(s.luces, f.x, f.y, 14, '#7af0ff', 0.05);
      else if (f.tipo !== 'chaff') {
        L.luz(s.luces, f.x, f.y, 10, f.tipo === 'trampa' ? '#ffc070' : '#fff2c0', 0.06);
        // A thick white smoke trail: the arcs of the burst stay drawn in the sky for a moment.
        if (Math.random() < dt * 40) puff(f.x, f.y, rand(0.4, 0.7), false, 0.6, 0, 3);
      }
    }
    quedar(s.flareBodies, (f) => f.t < 2.6 && f.y > ground(f.x));
    for (const h of s.puffs) {
      FA.pasoHumo(h, dt, wind);
      h.t += dt;
    }
    quedar(s.puffs, (h) => h.t < h.life);
    for (const e of s.shards) {
      FA.pasoEsquirla(e, dt, ground);
      e.t += dt;
    }
    quedar(s.shards, (e) => e.t < 1.6);
    for (const j of s.junk) {
      FA.pasoBalistico(j, dt, FA.ARRASTRE_OBUS, wind);
      j.t += dt;
      j.spin += dt * 12;
      const d = hyp(j.x - p.x, j.y - p.y);
      if (s.mode === 'play' && !s.dead && d < s.spec.hit + 4) {
        j.fuse = -1;
        hurtPlane(1, j.x, j.y);
        for (let i = 0; i < 6; i++) puff(j.x, j.y, 2, false, 0.6, rand(-30, 30), rand(-30, 30));
      } else if (j.t >= j.fuse) {
        j.fuse = -1;
        blast(j.x, j.y, FA.ENERGIA.obus, 'raton', 1);
      } else if (j.y <= ground(j.x)) {
        j.fuse = -1;
        puff(j.x, j.y + 2, 3, j.kind === 'macetero', 0.8);
      }
    }
    quedar(s.junk, (j) => j.fuse >= 0 && j.t < 8);
    const boss = s.cars.find((c) => isBoss(c.kind));
    if (s.say) {
      s.say.t += dt;
      if (boss) {
        s.say.x = boss.mid.x;
        s.say.y = boss.y;
      }
      if (s.say.t > 3.2) s.say = null;
    }
    if (boss && s.mode === 'play') {
      s.sayT -= dt;
      if (s.sayT <= 0) {
        const lista = boss?.kind === 'portaaviones' ? SAY.tauntsMar : SAY.taunts;
        let k = Math.floor(Math.random() * lista.length);
        if (k === s.lastTaunt) k = (k + 1) % lista.length;
        s.lastTaunt = k;
        talk(lista[k]);
        s.sayT = rand(3.8, 5.5);
      }
    }

    const iman = s.boost === 'iman' && s.mode === 'play' && !s.dead;
    for (const q of s.prizes) {
      q.t += dt;
      if (iman) atraer(q, dt);
      // Loose balloons never vanish: they rise (faster in thin air) until the cold
      // up high frosts them over, freezes them in place and they burst.
      const frio = q.y > FRIO_DESDE;
      if (frio) q.hielo = (q.hielo ?? 0) + dt;
      const sube = q.hielo ? 0 : 22 + Math.max(0, q.y) * 0.02;
      q.vy += (sube - q.vy) * Math.min(1, dt * 2);
      if (!q.hielo) q.x += (q.vx + wind * 0.4 + Math.sin(q.t * 2) * 6) * dt;
      q.y += q.vy * dt;
      if ((q.hielo ?? 0) > 1.5 && q.t < 99) {
        q.t = 99;
        for (let i = 0; i < 8; i++) s.shards.push({ x: q.x, y: q.y + 14, vx: rand(-60, 60), vy: rand(-20, 70), t: 0, c: i % 2 ? '#e6f6ff' : '#9ad8ff' });
        puff(q.x, q.y + 14, 2, false, 0.6);
        pop(q.x, q.y + 26, '❄️ ¡Pop!', '#bfe8ff');
        if (!s.attract) sfx.pop();
      }
      // Easy to catch: a wide grab radius and, close by, they drift toward the plane.
      const dq = hyp(q.x - p.x, q.y + 12 * PREMIO_SUELTO - p.y);
      if (s.mode === 'play' && !s.dead && q.t < 99 && dq < 110) {
        const k = Math.min(1, dt * 3);
        q.x += (p.x - q.x) * k * 0.6;
        q.y += (p.y - 12 - q.y) * k * 0.6;
      }
      if (s.mode === 'play' && !s.dead && q.t < 99 && dq < s.spec.hit + 34) {
        q.t = 99;
        catchPrize(q.kind, q.x, q.y);
      }
    }
    quedar(s.prizes, (q) => q.t < 99);
    for (const c of s.crates) {
      c.t += dt;
      if (iman) atraer(c, dt);
      if (c.landed) c.landed += dt;
      else if (c.vy > 0) {
        c.vy -= FA.GRAVEDAD * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
      } else if (FV.pasoParacaidas(c, dt, wind, ground)) {
        c.landed = 0.001;
        if (!s.attract) AB.cajaAterriza(panOf(c.x), hyp(c.x - p.x, c.y - p.y));
      }
      if (s.mode === 'play' && !s.dead && hyp(c.x - p.x, c.y - p.y) < s.spec.hit + 12) {
        c.landed = 99;
        VFX.premio(s.fx, c.x, c.y, VFX.BRILLO_CIELO, still || s.calma);
        sfx.star();
        S.suena('recoger', { vol: 0.6 });
        if (!s.attract) AB.premio('caja');
        // A wreck's crate holds whatever is needed most: a repair for a plane in a bad
        // way, else one round of the shortest weapon, else a repair, else points.
        const escasa = s.lost.length >= 2 ? null : armaEscasa();
        if (escasa) {
          sumarMunicion(escasa, 1);
          pop(c.x, c.y + 10, `📦 +1 ${PRIZE_NAME[escasa]}`, '#9ad8ff');
        } else if (!repair()) {
          s.score += 200;
          pop(c.x, c.y + 10, '+200');
        }
      }
    }
    quedar(s.crates, (c) => c.landed < 6);
    VFX.actualizar(s.fx, dt, wind, ground);
    if (s.gore || !GR.vacio(s.sangre)) {
      GR.camara(s.sangre, s.plane.x, s.plane.y, s.mode === 'play' && !s.attract && !s.dead && !s.calma && !still);
      // Blood on the plane washes off slowly in the air, faster in the storm's rain, at once in the sea.
      const enAgua = sobreMar(s.plane.x) && s.plane.y - OC.NIVEL_MAR < 8;
      GR.avion(s.sangre, s.spec.hit, enAgua ? 40 : s.mapa === 'tormenta' ? 1 + 5 * (1 - s.despeje) : 1, s.mode === 'play' && !s.attract && !s.dead);
      s.sangre.grito = gritoGore;
      GR.actualizar(s.sangre, dt, ground, sobreMar, OC.NIVEL_MAR);
    }
    L.pasoLuces(s.luces, dt);
    for (const q of s.pops) q.t += dt;
    quedar(s.pops, (q) => q.t < 1.3);

    // Camera: leads in the direction of flight, and climbs with the plane
    // once it's above the middle of the screen.
    // Phones: frame the plane in the part of the screen the thumb buttons leave free,
    // with more room ahead (smoothed, so a loop doesn't swing the view back and forth).
    let want: number;
    if (view.touch && s.mode === 'play') {
      leadK += (Math.cos(p.rumbo) - leadK) * Math.min(1, dt * 1.6);
      const libre = Math.max(view.vw * 0.6, view.vw - view.derecha / view.s);
      want = clamp(p.x - libre / 2 + leadK * libre * 0.25, 0, LEVEL - view.vw);
    } else {
      leadK = Math.cos(p.rumbo);
      want = clamp(p.x - view.vw / 2 + Math.cos(p.rumbo) * view.vw * 0.16, 0, LEVEL - view.vw);
    }
    s.camX += (want - s.camX) * Math.min(1, dt * 3);
    // The ground sits a little above the bottom edge (more on touch screens,
    // where the buttons are), and on tall screens the spare sky is shared out.
    const playH = view.vh - A.DIRT;
    const lift = Math.max(view.touch ? 70 : 14, (playH - (CEIL + 40)) * 0.5);
    // Low down the ground stays in view; higher up the plane is centred.
    const frame = 0.72 - 0.22 * clamp((p.y - 200) / 500, 0, 1);
    // On phones the HUD bar covers the top of the frame: at the ceiling, look a bit higher so the plane stays below it.
    const techo = view.touch ? view.arriba / view.s : 0;
    const wantY = clamp(p.y - playH * frame, -lift, Math.max(-lift, CEIL + 40 + techo - playH));
    s.camY += (wantY - s.camY) * Math.min(1, dt * 4);
    s.shake = Math.max(0, s.shake - dt * 14);
    s.hurtFlash = Math.max(0, s.hurtFlash - dt);
    s.stolenT = Math.max(0, s.stolenT - dt);
    s.cargaSuave += (s.plane.carga - s.cargaSuave) * Math.min(1, dt * 6);
    // The voyage up the coast: the shore drifts by; fighting the carrier brings Valparaíso near.
    if (s.mapa === 'oceano') {
      s.viaje += dt;
      const carrier = s.cars.find((c) => c.kind === 'portaaviones');
      const target = s.enValpo ? 1 : carrier ? 0.55 + 0.45 * (1 - clamp(carrier.hp / s.bossMax, 0, 1)) : clamp((s.wave - 2) * 0.22, 0, 0.5);
      s.costa += (target - s.costa) * Math.min(1, dt * 0.6);
    }
    for (const w of splashes) w.t += dt;
    if (sobreMar(ISLA + 1)) AG.actualizar(mar, dt, FV.viento(s.t, s.plane.x, 0), s.luces, s.camX, s.camX + view.vw, ISLA, s.mapa === 'tormenta' ? clamp(1 - s.despeje, 0, 1) : 0, s.mapa === 'oceano' || s.despeje > 0.2);
    else if (AG.cuantos(mar)) AG.limpiarMar(mar);
    s.relampago = Math.max(0, s.relampago - dt * 2.5);
    if (s.mapa === 'tormenta' && s.mode === 'play') {
      // Half the fighters down: the rain stops and the clouds part over a moonlit sea.
      const caidos = s.tormentaTot - s.fighterQueue - s.fighters.length;
      const quiere = s.tormentaTot > 0 && caidos >= s.tormentaTot / 2 ? 1 : 0;
      const antes = s.despeje;
      s.despeje = clamp(s.despeje + Math.sign(quiere - s.despeje) * dt / 6, 0, 1);
      if (antes === 0 && s.despeje > 0) {
        s.banner = '🌙 ¡Se despeja el cielo!';
        window.setTimeout(() => {
          if (s.banner.startsWith('🌙')) s.banner = '';
        }, 2400);
      }
      // No more lightning once it's clearing.
      if (s.despeje > 0.3) s.rayoT = Math.max(s.rayoT, 1);
      s.rayoT -= dt;
      const p = s.plane;
      if (!s.rayo && s.rayoT <= 0) {
        // A strike near the plane, with a glowing warning first; or a far flash.
        if (Math.random() < 0.6) {
          s.rayo = { x: p.x + rand(-140, 140), t: 0, tope: p.y + rand(120, 220) };
          if (!s.attract) AB.rayoAviso(panOf(s.rayo.x));
        }
        else {
          s.relampago = 0.35;
          const pan = rand(-1, 1);
          if (!s.attract) AB.trueno(rand(1100, 1800), pan);
        }
        s.rayoT = rand(3.5, 7);
      }
      if (s.rayo) {
        const r = s.rayo;
        const before = r.t;
        r.t += dt;
        if (before < 0.8 && r.t >= 0.8) {
          s.relampago = 0.9;
          if (!s.attract) AB.trueno(Math.abs(p.x - r.x), panOf(r.x));
          if (Math.abs(p.x - r.x) < 16 && p.y < r.tope && !s.dead) {
            s.lastHit = 'choque';
            hurtPlane(1, p.x, p.y);
            pop(p.x, p.y + 20, '⚡ ¡Rayo!', '#bfe8ff');
          }
          for (const f of s.fighters) if (Math.abs(f.a.x - r.x) < 16 && f.a.y < r.tope) hurtFighter(f, 99, false);
        }
        if (r.t > 1.05) s.rayo = null;
      }
    }
    for (let i = splashes.length - 1; i >= 0; i--) if (splashes[i].t > 0.9) splashes.splice(i, 1);
    s.flashMap = Math.max(0, s.flashMap - dt);
    s.revelar = Math.max(0, s.revelar - dt);
  }

  /* ── Drawing ── */

  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  /** The hour a map shows by itself on a wave (`atardecer`: at sea, the carrier fight's sunset). */
  function temaDe(mapa: Mapa, wave: number, atardecer: boolean): Theme {
    return mapa === 'tormenta' ? 'noche'
      : mapa === 'oceano' ? (atardecer ? 'tarde' : 'dia')
      // Valparaíso at dusk; on the third lap it's Año Nuevo, at midnight.
      : mapa === 'valparaiso' && wave % 4 === 3 ? (wave >= 9 ? 'noche' : 'tarde')
      : THEMES[Math.max(0, wave - 1) % 3];
  }
  const paisajeDe = (m: Mapa): Paisaje => (m === 'tormenta' ? 'oceano' : m);
  /**
   * The hour on screen and the one asked for. A new hour (next wave, the sky
   * button) waits, keeping the old sky, until its backdrop is painted (a few
   * frames, in the background: see `frame`), then cross-fades in as always.
   * Painting it all at once used to stall the frame for ~0.1–0.5 s on a phone.
   */
  let temaVisto: Theme | null = null;
  let temaQuiere: Theme = 'dia';
  /** Where a game from the title screen will start (map and wave), so its sky is painted ahead. */
  let fondoInicio: { mapa: Mapa; wave: number } = { mapa: 'valle', wave: 1 };
  /** What the backdrop must keep painted (fondo.ts drops the rest, ~70 MB of canvases when all were kept). */
  const pedidoFondo = { ambientes: [] as Theme[], altos: [] as Theme[], paisajes: [] as Paisaje[], tormenta: false };
  function actualizarPedidoFondo() {
    const P = pedidoFondo;
    P.ambientes.length = 0;
    P.paisajes.length = 0;
    const hora = (a: Theme) => {
      if (!P.ambientes.includes(a)) P.ambientes.push(a);
    };
    const mapa = (m: Mapa) => {
      if (!P.paisajes.includes(paisajeDe(m))) P.paisajes.push(paisajeDe(m));
    };
    // On screen first, then the one waiting to come in, then the next wave's (here or on the map we're flying to).
    hora(temaVisto ?? temaQuiere);
    hora(temaQuiere);
    const prox = s.toMapa || s.mapa;
    hora(s.themePick === 'auto' ? temaDe(prox, s.wave + 1, false) : s.themePick);
    mapa(s.mapa);
    mapa(prox);
    // Title screen: also the sky the game will start under.
    if (s.attract || s.mode !== 'play') {
      hora(s.themePick === 'auto' ? temaDe(fondoInicio.mapa, fondoInicio.wave, false) : s.themePick);
      mapa(fondoInicio.mapa);
    }
    P.altos = P.ambientes;
    P.tormenta = s.mapa === 'tormenta' || prox === 'tormenta' || (s.mode !== 'play' && fondoInicio.mapa === 'tormenta');
    pedirFondo(P);
  }
  function draw() {
    // World sprites shrink with filtering at the farthest zoom; the texts and markers on top
    // are drawn enlarged, and stay crisp (smoothing goes off again before them, below).
    suaveLejos = view.rx < 1 - 1e-6;
    g = gPantalla;
    const { vw, vh } = view;
    // Everything is drawn in virtual pixels; the canvas may have fewer real ones (quality, see `fit`).
    g.setTransform(view.rx, 0, 0, view.ry, 0, 0);
    // At sea the carrier fight turns to sunset as Valparaíso comes into view.
    let carrierK = 0;
    for (const c of s.cars)
      if (c.kind === 'portaaviones') {
        carrierK = 1 - clamp(c.hp / s.bossMax, 0, 1);
        break;
      }
    const atardecer = s.mapa === 'oceano' && (s.enValpo || carrierK > 0.35);
    temaQuiere = s.themePick === 'auto' ? temaDe(s.mapa, s.wave, atardecer) : s.themePick;
    let theme = temaQuiere;
    if (temaVisto && temaVisto !== theme) {
      const p = paisajeDe(s.mapa), torm = s.mapa === 'tormenta';
      if (!fondoListo(theme, p, torm) && fondoListo(temaVisto, p, torm)) theme = temaVisto;
    }
    temaVisto = theme;
    // The hour's light eases in (a theme change, or the storm clearing) instead of snapping.
    {
      const ahora = performance.now() / 1000;
      const dtL = Math.min(0.1, Math.max(0, ahora - tLuz));
      tLuz = ahora;
      dtLuz = dtL;
      const kq = still ? 1 : Math.min(1, dtL * 1.5);
      nocheK += ((theme === 'noche' ? 1 : theme === 'tarde' ? 0.5 : 0) - nocheK) * kq;
      tardeK += ((theme === 'tarde' ? 1 : 0) - tardeK) * kq;
    }
    L.intensidadNoche(Math.max(nocheK, s.plane.y > 2300 ? 1 : 0));
    CZ.nocheCazas(Math.max(nocheK, s.plane.y > 2300 ? 1 : 0));
    const shake = still || s.calma ? 0 : Math.min(9, s.shake);
    const shx = shake > 0.3 ? Math.round(rand(-shake, shake)) : 0;
    const shy = shake > 0.3 ? Math.round(rand(-shake, shake)) : 0;
    const cam = clamp(Math.round(s.camX) - shx, 0, LEVEL - vw);
    const sx = (x: number) => Math.round(x - cam);
    const sy = (y: number) => Math.round(toS(y) + shy);

    // The cozy backdrop: sky, clouds, mountains, the village and the woods.
    // The far layers move at half speed when the camera climbs.
    const horizon = Math.round(vh - A.DIRT - 18 + s.camY * 0.5 + shy);
    const optsFondo = { vw, vh, camX: cam, camY: s.camY, horizonte: horizon, t: s.t, ambiente: theme, quieto: still, paisaje: s.mapa === 'tormenta' ? ('oceano' as const) : s.mapa, costa: s.mapa === 'tormenta' ? 0.5 : s.costa, viaje: s.viaje, tormenta: s.mapa === 'tormenta', despeje: s.despeje, avion: s.dead || s.mode === 'demo' ? undefined : avionFondo };
    avionFondo.x = sx(s.plane.x);
    avionFondo.y = sy(s.plane.y);
    // The hour changed: freeze the old sky once and fade it out over the new one.
    if (temaPrevio && temaPrevio !== theme && !still) {
      fundido.width = canvas.width;
      fundido.height = canvas.height;
      const gf = fundido.getContext('2d')!;
      gf.setTransform(view.rx, 0, 0, view.ry, 0, 0);
      gf.imageSmoothingEnabled = false;
      dibujarFondo(gf, { ...optsFondo, ambiente: temaPrevio });
      fundidoT = FUNDIDO;
    }
    temaPrevio = theme;
    dibujarFondo(g, optsFondo);
    if (fundidoT > 0) {
      fundidoT = Math.max(0, fundidoT - dtLuz);
      const k = fundidoT / FUNDIDO;
      g.globalAlpha = k * k * (3 - 2 * k);
      g.drawImage(fundido, 0, 0, vw, vh);
      g.globalAlpha = 1;
    }
    // The life on the ground (vida.ts): cast for this map and wave; Año Nuevo's fireworks go behind the hills.
    const tierra = s.mapa === 'valle' || s.mapa === 'valparaiso';
    if (tierra) {
      const clave = (s.mapa === 'valle' ? 0 : 100000) + s.wave;
      if (clave !== vidaDe) {
        vidaDe = clave;
        VD.prepararVida(s.mapa, s.wave, cicatrices[s.mapa]);
      }
      opVida.mapa = s.mapa;
      opVida.cam = cam;
      opVida.vw = vw;
      opVida.vh = vh;
      opVida.yTop = sy(strip.top);
      opVida.sy = sy;
      opVida.t = s.t;
      opVida.quieto = still;
      opVida.noche = nocheK;
      opVida.avionX = s.plane.x;
      opVida.avionY = s.plane.y;
      opVida.peligros = s.cars;
      VD.dibujarFuegos(g, opVida);
    }
    // Backdrop filter: a little less colour and a soft dusk veil, so planes,
    // missiles, enemies and effects stand out against any scenery. San Antonio
    // (the brightest, busiest map) gets a stronger one; its layers are also
    // toned down when they're painted (fondo.ts, APAGADO_SA).
    if (!s.sinFiltro) {
      const sa = s.mapa === 'valle';
      g.globalCompositeOperation = 'saturation';
      g.globalAlpha = sa ? 0.5 : 0.45;
      g.fillStyle = '#808080';
      g.fillRect(0, 0, vw, vh);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = theme === 'noche' ? (sa ? 0.12 : 0.1) : sa ? 0.24 : 0.18;
      g.fillStyle = '#2a2048';
      g.fillRect(0, 0, vw, vh);
      g.globalAlpha = 1;
    }

    // Ground strip (painted once for the whole level) and the pantry's flag.
    g.drawImage(strip.canvas, cam, 0, vw, strip.canvas.height, 0, sy(strip.top), vw, strip.canvas.height);
    // Under the strip, a flat fill of its bottom colour (before the veil, so it darkens at night too).
    const below = sy(-A.DIRT);
    if (below < vh) {
      if (filaBajo) g.drawImage(filaBajo, cam, 0, vw, 1, 0, below, vw, vh - below);
      else A.R(g, 0, below, vw, vh - below, P.e1);
    }
    // The ground takes the light of the hour too (night, dusk). The busy ground
    // strips were toned down once when painted (see cambiarMapa).
    {
      const veil = theme === 'noche' ? 0.38 : theme === 'tarde' ? 0.14 : 0;
      if (veil > 0) {
        // Columns in one path and a single fill (like the storm floor below) instead of a
        // sloped clip path every frame: no screen-sized mask, and a crisp pixel edge.
        const nivel = s.mapa === 'oceano' || s.mapa === 'tormenta' ? OC.NIVEL_MAR : 0;
        const velo = new Path2D();
        for (let x = 0; x < vw; x += 2) {
          const top = sy(Math.max(ground(x + cam), nivel)) - 2;
          if (top < vh) velo.rect(x, top, 2, vh - top);
        }
        g.globalAlpha = veil;
        g.fillStyle = theme === 'noche' ? '#2a2048' : '#5a3048';
        g.fill(velo);
        g.globalAlpha = 1;
      }
    }
    // Dusk and night: the strip's windows light up (some at dusk, the rest after dark) and the street lamps come on.
    if (lucesSuelo && nocheK > 0.02 && strip !== marStrip) dibujarLucesSuelo(g, lucesSuelo, cam, sy(strip.top), vw, nocheK, still ? 0 : s.t, (x: number) => sy(ground(x)));
    if (s.mapa === 'valparaiso') VP.dibujarDetallesValpo(g, cam, (alt: number) => sy(alt), vw, s.t, still);
    if (tierra) VD.dibujarVida(g, opVida);
    // The storm: the sea is lost under a heaving floor of dark cloud.
    if (s.mapa === 'tormenta' && s.despeje < 1) {
      g.globalAlpha = 1 - s.despeje;
      // One path per colour (two fills) instead of two fillRects per 2 px column:
      // ~1400 columns at the 1/3 zoom. Same pixels (columns never overlap; the rim still goes over the body).
      const cuerpo = new Path2D(), borde = new Path2D();
      for (let x = 0; x < vw; x += 2) {
        const wx = x + cam;
        const top = sy(250 + 14 * Math.sin(wx / 37 + s.t * 0.4) + 8 * Math.sin(wx / 13 - s.t * 0.7));
        if (top < vh) {
          cuerpo.rect(x, top, 2, vh - top);
          borde.rect(x, top, 2, 2);
        }
      }
      g.fillStyle = '#2b2a48';
      g.fill(cuerpo);
      g.fillStyle = '#4a4870';
      g.fill(borde);
    }
    g.globalAlpha = 1;
    const marTormenta = s.mapa === 'tormenta' && s.despeje > 0;
    if (s.mapa === 'oceano' || marTormenta) {
      OC.dibujarOlas(g, cam, sy(OC.NIVEL_MAR), vw, s.t, still, marTormenta ? 'noche' : theme, marTormenta ? clamp(1 - s.despeje, 0, 1) : 0, marTormenta ? 0.72 : undefined);
      // Duds sinking and bubbles are drawn with the sea's effects (agua.ts), on the graded layer.
      g.globalAlpha = 1;
      // The cleared storm: bioluminescent sea and whales under the moon.
      if (marTormenta) {
        agitados.length = 0;
        for (const w of splashes) agitados.push(w.x);
        if (sobreMar(s.plane.x) && s.plane.y - OC.NIVEL_MAR < 40) agitados.push(s.plane.x);
        OC.dibujarMarMagico(g, cam, sy(OC.NIVEL_MAR), vw, vh, s.t, s.despeje, still, agitados);
      }
    }
    A.drawFlag(g, sx(PANTRY.x0 + 70), sy(ground(PANTRY.x0 + 70)), s.t);
    // The home runway: asphalt with a dashed centre line, at the start of San Antonio.
    if (s.mapa === 'valle') {
      for (let wx = PISTA0; wx < PISTA1; wx += 2) {
        const x = sx(wx);
        if (x < -2 || x > vw) continue;
        const y = sy(ground(wx));
        A.R(g, x, y - 1, 2, 3, '#5a5868');
        if (Math.floor(wx / 10) % 2 === 0) A.R(g, x, y, 2, 1, '#fff8e7');
      }
    }

    // From here to the plane, the world in front of the backdrop. At dusk and
    // night it's drawn on its own layer to be graded to the hour's light.
    const gradua = !s.sinFiltro && nocheK > 0.02;
    if (gradua) {
      if (frente.width !== canvas.width || frente.height !== canvas.height) {
        frente.width = canvas.width;
        frente.height = canvas.height;
      }
      fijarVista(frente, vw, vh);
      gFrente.setTransform(1, 0, 0, 1, 0, 0);
      gFrente.clearRect(0, 0, frente.width, frente.height);
      gFrente.setTransform(view.rx, 0, 0, view.ry, 0, 0);
      gFrente.imageSmoothingEnabled = false;
      g = gFrente;
    }
    // Splash columns on the sea (in front, so they take the hour's light).
    // (The richer sea effects live in agua.ts; `splashes` still stirs the magic sea.)
    if (s.mapa === 'oceano' || marTormenta) {
      const ys = sy(OC.NIVEL_MAR), hora = marTormenta ? 'noche' : theme;
      AG.dibujarBajo(g, mar, cam, ys, vw, vh, hora);
      for (const c of s.cars) {
        if ((c.kind !== 'lancha' && c.kind !== 'fragata' && c.kind !== 'portaaviones') || !sobreMar(c.mid.x)) continue;
        const X = sx(c.mid.x);
        if (X > -200 && X < vw + 200) AG.estelaBarco(g, X, ys, c.vx, A.VEH_LOOK[c.kind].w, s.t, hora);
      }
      AG.dibujarSobre(g, mar, cam, ys, vw, vh, s.t, hora);
      const pl = s.plane, alto = pl.y - OC.NIVEL_MAR;
      if (!s.dead && s.mode !== 'demo' && sobreMar(pl.x) && alto < 40) AG.soplo(g, sx(pl.x), ys, 1 - Math.max(0, alto) / 40, s.t, hora);
      for (const b of s.bullets) if (b.tr && b.y - OC.NIVEL_MAR < 80 && sobreMar(b.x)) AG.reflejoTrazadora(g, sx(b.x), ys, b.y - OC.NIVEL_MAR, b.k.c2);
    }
    // Gore mode: blood stains on the ground and pink patches on the water.
    GR.dibujarSuelo(g, s.sangre, sx, sy, vw, OC.NIVEL_MAR);

    const p = s.plane;

    // Shadows on the ground or the sea under everything that flies.
    const sombraDe = (x: number, y: number, w: number) => {
      const gy = Math.max(ground(x), s.mapa === 'oceano' ? OC.NIVEL_MAR : -99);
      if (y - gy < 220) L.sombra(g, sx(x), sy(gy), w, y - gy);
    };
    if (s.mode !== 'demo' && !s.dead) sombraDe(p.x, p.y, 22);
    for (const f of s.fighters) sombraDe(f.a.x, f.a.y, 18);
    for (const a of s.aereos) sombraDe(a.x, a.y, 16);
    if (s.jefe) sombraDe(s.jefe.x, s.jefe.y, 70);
    for (const sh of s.shots) if (sh.m.t >= 0) sombraDe(sh.m.x, sh.m.y, 6);

    // Vehicles.
    for (const c of s.cars) {
      const x = sx(c.x);
      if (x < -40 || x > vw + 40) continue;
      // Iced over: the glaze follows the sprite's silhouette and tilt (drawn inside drawVehicle).
      A.drawVehicle(g, c.kind, x, sy(c.y + c.suspension), -c.angulo, c.wheel, c.aim, s.t, c.flash > 0, c.mem.hielo > 0 ? Math.min(1, c.mem.hielo) : 0);
      if (c.mem.hielo > 0) {
        // A few icicles under the frozen vehicle.
        const lk = A.VEH_LOOK[c.kind];
        for (let i = -lk.w / 2 + 2; i < lk.w / 2; i += 5) A.R(g, Math.round(x + i), sy(c.y + c.suspension) - 1, 1, 2 + (Math.abs(i) % 2), '#e6f6ff');
      }
      const life = c.hp / (isBoss(c.kind) ? s.bossMax : VEH[c.kind].hp);
      if (life < 0.99) A.scorchMarks(g, c.kind, x, sy(c.y + c.suspension), c.id, 1 - life, s.t);
    }

    // Mice building a bridge: they come from the right (the truck's side), so
    // the planks reach out leftwards from the near edge as they work.
    for (const c of s.cars) {
      if (!(c.mem.puente > 0)) continue;
      const k = 1 - c.mem.puente / c.mem.puenteT;
      const x0 = c.mem.px0;
      const x1 = c.mem.px1;
      const done = Math.round(x1 - (x1 - x0) * k);
      const y0 = ground(x0);
      const y1 = ground(x1);
      for (let x = x1; x >= done; x--) A.bridgeColumn(g, sx(x), sy(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)), x0);
      // Two workers: one carrying planks from the truck, one hammering at the edge.
      const trip = (s.t * 0.8 + c.id * 0.37) % 1;
      const carryX = trip < 0.5 ? c.x - (c.x - done) * (trip * 2) : done + (c.x - done) * ((trip - 0.5) * 2);
      A.drawWorker(g, sx(carryX), sy(ground(carryX)), s.t, trip < 0.5, trip < 0.5 ? -1 : 1);
      A.drawWorker(g, sx(done + 3), sy(ground(done + 3) + 2), s.t * 0.3, false, -1);
      if (Math.floor(s.t * 6) % 2) A.R(g, sx(done) - 1, sy(ground(done)) - 4, 2, 1, P.gold);
    }
    for (const u of s.gigantes) {
      if (u.x < s.camX - 160 || u.x > s.camX + vw + 160) continue;
      G.dibujar(g, u, sx, sy, s.t, false);
    }
    for (const c of s.cars) {
      const prize = s.carPrize.get(c.id);
      if (prize) A.drawPrize(g, sx(c.x) + 4, sy(c.y + A.VEH_LOOK[c.kind].h - 2), prize, s.t, false, PREMIO_ATADO);
    }
    for (const q of s.prizes) {
      A.drawPrize(g, sx(q.x), sy(q.y), q.kind, s.t, true, PREMIO_SUELTO);
      // Frost creeping over a balloon that reached the cold.
      if (q.hielo) {
        const k = Math.min(1, q.hielo / 1.5);
        const bx = sx(q.x), by = sy(q.y) - 21;
        g.save();
        g.translate(bx, sy(q.y));
        g.scale(PREMIO_SUELTO, PREMIO_SUELTO);
        g.translate(-bx, -sy(q.y));
        g.globalAlpha = 0.35 + 0.45 * k;
        A.R(g, bx - 6, by - 6, 13, 12, '#bfe8ff');
        g.globalAlpha = 1;
        for (let i = 0; i < Math.round(10 * k); i++) A.R(g, bx - 6 + ((i * 7) % 13), by - 6 + ((i * 5) % 12), 1, 1, '#ffffff');
        g.restore();
      }
    }
    for (const a of s.aereos) {
      const prize = s.airPrize.get(a.id);
      if (prize) A.drawPrize(g, sx(a.x), sy(a.y + 6), prize, s.t, false, PREMIO_ATADO);
      AE.dibujar(g, a, sx(a.x), sy(a.y), s.t, (s.airFlash.get(a.id) ?? 0) > 0);
      AE.dibujarRayo(g, a, sx(a.x), sy(a.y), s.t);
    }
    if (s.jefe) JF.dibujar(g, s.jefe, sx(s.jefe.x), sy(s.jefe.y), s.t, s.jefeFlash > 0);
    for (const q of s.proy) AE.dibujarProyectil(g, q, sx(q.x), sy(q.y), s.t);

    // Crates, smoke, flares, bombs, shells, missiles.
    for (const c of s.crates) A.drawCrate(g, sx(c.x), sy(c.y), Math.sin(c.t * 2.5), !c.landed && c.vy <= 0);
    for (const h of s.puffs) A.drawPuff(g, sx(h.x), sy(h.y), h.r, h.dark, 1 - h.t / h.life);
    for (const z of s.zonas) {
      const k = Math.min(1, z.t / 0.4) * Math.min(1, (z.vida - z.t) / 1.2);
      if (z.tipo === 'fuego') AD.drawFuego(g, sx(z.x), sy(z.y), z.r * 2, s.t, k);
      else if (z.tipo === 'gas') {
        // The cloud stays above the surface: clip it at the ground under its middle.
        g.save();
        g.beginPath();
        g.rect(0, 0, vw, sy(ground(z.x)) + 2);
        g.clip();
        AD.drawGas(g, sx(z.x), sy(z.y), z.r, s.t, k);
        g.restore();
      }
      else if (z.tipo === 'hielo') {
        // Frost spread on the ground: pale crystals glinting.
        g.globalAlpha = 0.85 * k;
        // A continuous white-blue mantle hugging the ground, then the crystals on it.
        for (let i = -z.r; i <= z.r; i++) {
          const gy = sy(ground(z.x + i));
          const edge = 1 - Math.abs(i) / z.r;
          A.R(g, sx(z.x + i), gy - 1 - Math.round(edge * 2), 1, 2 + Math.round(edge * 2), i % 3 ? '#e6f6ff' : '#bfe8ff');
        }
        for (let i = -z.r; i <= z.r; i += 3) {
          const hgt = 1 + ((i * 7 + 13) & 3);
          A.R(g, sx(z.x + i), sy(ground(z.x + i)) - hgt, 2, hgt, i % 2 ? '#bfe8ff' : '#e6f6ff');
          if (((i * 13) & 7) === 0 && Math.floor(s.t * 4 + i) % 3 === 0) A.R(g, sx(z.x + i), sy(ground(z.x + i)) - hgt - 2, 1, 1, P.white);
        }
        g.globalAlpha = 1;
      } else {
        // The EMP: a cyan ring racing out, crackling.
        const k = Math.min(1, z.t / z.vida);
        g.globalAlpha = 0.9 * (1 - k);
        for (const [rr, c] of [[z.r * Math.sqrt(k), '#7af0ff'], [z.r * k * 0.7, '#e6fbff']] as const) {
          const n = Math.max(40, Math.round(rr * 0.9));
          for (let a = 0; a < n; a++) {
            const an = (a / n) * Math.PI * 2;
            const j = (a + Math.floor(s.t * 30)) % 3;
            A.R(g, Math.round(sx(z.x) + Math.cos(an) * rr), Math.round(sy(z.y) + Math.sin(an) * rr * 0.9) + j - 1, 2, 2, j ? c : P.white);
          }
        }
        g.globalAlpha = 1;
      }
    }
    ars.dibujar(g, sx, sy, s.t, s.bombs);
    ars.dibujarEncima(g, sx, sy, s.t);
    for (const f of s.flareBodies) AD.drawBengalaTipo(g, f.tipo, sx(f.x), sy(f.y), s.t + f.t);
    for (const b of s.bengalasR) AD.drawBengalaTipo(g, 'trampa', sx(b.x), sy(b.y), s.t + b.t);
    if (s.nuke) dibujarNuke(sx(s.nuke.x), sy(s.nuke.y), s.nuke.t);
    for (const b of s.bombs) {
      if (b.sub) AD.drawSubmunicion(g, sx(b.x), sy(b.y), -b.rumbo, s.t);
      else AD.drawBombaTipo(g, b.tipo, sx(b.x), sy(b.y), -b.rumbo);
    }
    // Machine-gun tracers: a glowing white-hot head and a long gold-to-red tail,
    // easy to see on any sky.
    for (const b of s.bullets) {
      if (b.c === 'laser') {
        AD.drawLaser(g, sx(b.x), sy(b.y), b.vx, -b.vy, s.t);
        continue;
      }
      const v = hyp(b.vx, b.vy) || 1;
      AD.drawTrazadora(g, sx(b.x), sy(b.y), b.vx / v, -b.vy / v, b.k, b.tr);
    }
    // Muzzle flash at the guns, sized by the weapon.
    const gkB = s.spec.kit.metralla;
    if (s.bocaT > 0 && gkB && !s.dead) {
      const gk = gkB, p = s.plane, nose = s.spec.hit + 3;
      const cs = Math.cos(p.rumbo), sn = Math.sin(p.rumbo);
      const lado = gk.traza.ancho ? ((s.gunN - 1) % 2 ? gk.traza.ancho : -gk.traza.ancho) : 0;
      AD.drawFogonazo(g, sx(p.x + cs * nose - sn * lado), sy(p.y + sn * nose + cs * lado), cs, -sn, gk.traza.boca, gk.traza.fogonazo, s.bocaT / 0.05, s.t);
    }
    for (const sh of s.shells) A.drawShell(g, sx(sh.x), sy(sh.y));
    const tup: [number, number] = [0, 0];
    const toScreen = (x: number, y: number) => {
      tup[0] = x - cam;
      tup[1] = toS(y) + shy;
      return tup;
    };
    // Open water under the action: the lights are mirrored on it.
    const ySuperficie = s.mapa === 'oceano' || (s.mapa === 'tormenta' && s.despeje > 0.2) ? sy(OC.NIVEL_MAR) : -1;
    // The trails' thousands of sprites go to the GPU in one batch (lote.ts), laid here in one piece.
    const lote = LT.empezar(g);
    for (const e of s.estelas) E.dibujarEstela(g, e, toScreen, s.t);
    for (const sh of s.shots) if (sh.estela) E.dibujarEstela(g, sh.estela, toScreen, s.t);
    if (lote) LT.terminar();
    for (const sh of s.shots) {
      if (sh.enemy) {
        const mx = sx(sh.m.x), my = sy(sh.m.y);
        if (mx > -24 && mx < vw + 24 && my > -24 && my < vh + 24) dibujarMisilEnemigo(g, sh.m, mx, my, s.t);
      } else {
        const look = (sh.k ?? s.spec.kit.misil).look;
        if (look === 'orbe') AD.drawOrbe(g, sx(sh.m.x), sy(sh.m.y), s.t);
        else AD.drawMisilKit(g, sx(sh.m.x), sy(sh.m.y), -sh.m.rumbo, sh.m.combustible > 0, s.t, look);
      }
    }

    for (const j of s.junk) A.drawJunk(g, j.kind, sx(j.x), sy(j.y), j.spin);

    // Blasts and shards, then the plane over them so it never gets lost.
    // Shards and the effects' hundreds of puffs, sparks and rings: one GPU batch too (lote.ts).
    const loteFx = LT.empezar(g);
    if (loteFx) for (const e of s.shards) LT.rect(Math.round(sx(e.x)), Math.round(sy(e.y)), 2, 2, e.c, 1);
    else for (const e of s.shards) A.R(g, sx(e.x), sy(e.y), 2, 2, e.c);
    // One reused tuple: the effects read it at once, so no array per particle per frame.
    const tupFx: [number, number] = [0, 0];
    VFX.dibujar(g, s.fx, (x, y) => {
      tupFx[0] = sx(x);
      tupFx[1] = sy(y);
      return tupFx;
    }, s.t);
    // The fireworks (up to 900 particles, 1–20 rects each) go into the same batch, in the same order as before.
    FU.dibujarFuegos(g, s.fuegos, sx, sy, s.t, vw, vh);
    if (loteFx) LT.terminar();
    // Fighters on top of the smoke, trails and sparks (all kept): in a dogfight those used
    // to bury the very planes the player is chasing.
    for (const f of s.fighters) CZ.dibujar(g, f, sx(f.a.x), sy(f.a.y), s.t);
    GR.dibujar(g, s.sangre, sx, sy, vw, vh);
    // By day the glows go here, under the plane; graded, they go on top (below).
    if (!gradua) L.dibujarLuces(g, s.luces, toScreen, s.t, ySuperficie);
    const blink = s.inv > 0 && Math.floor(s.t * 14) % 2 === 0;
    // Boarding: the pilot walks out of the house to the plane and hops in.
    if (s.despegue === 'subiendo') {
      const k = Math.min(1, s.despT / 2);
      const x0 = PANTRY.x0 + 34, x1 = p.x - 4;
      const wx = x0 + (x1 - x0) * k;
      const hop = s.despT > 2 ? Math.sin(Math.min(1, (s.despT - 2) / 0.4) * Math.PI) * 12 : 0;
      if (s.despT < 2.35) {
        const gy = sy(ground(wx)) - Math.round(hop);
        const paso = Math.floor(s.t * 8) % 2;
        A.R(g, sx(wx) - 3, gy - 7, 6, 5, '#6b4f3a');
        A.R(g, sx(wx) - 2, gy - 2, 1, 2 + paso, '#3a2a3a');
        A.R(g, sx(wx) + 1, gy - 2, 1, 3 - paso, '#3a2a3a');
        const head = A.pilotPortrait(s.piloto);
        g.drawImage(head, sx(wx) - 8, gy - 22 + paso);
      }
    }
    // Banked and top-view frames as it rolls or pulls hard (g smoothed so they don't flicker).
    // During a barrel roll the drawn bank spins a full turn (the physics keep flying straight).
    const giroVisual = s.tonelT > 0 ? Math.cos(Math.PI * 2 * (1 - s.tonelT / 0.55)) * (p.alabeo >= 0 ? 1 : -1) : p.alabeo;
    // Phones, while a half is held: which way the nose is swinging (drawn just under the plane).
    if (!s.dead && turn && view.touch && s.mode === 'play' && !s.despegue) dibujarGuiaGiro(sx(p.x), sy(p.y), p.rumbo);
    if (!s.dead) drawPlaneGiro(g, s.mode === 'demo' ? 'avioneta' : s.spec.id, sx(p.x), sy(p.y), -p.rumbo, giroVisual, s.cargaSuave, s.t, p.gas, blink, s.mode === 'demo' ? [] : s.lost);
    // Gore mode: red specks on the plane from bursts it flew through.
    if (!s.dead && s.gore) GR.dibujarAvion(g, s.sangre, sx(p.x), sy(p.y), p.rumbo);
    else if (s.hundido) {
      // Sinking: under the surface, nose dropping, tinted by the water, trailing bubbles.
      const h = s.hundido;
      const k = Math.min(1, s.deadT / 2.4);
      const hx = sx(h.x + h.vx * Math.min(s.deadT, 1.5));
      const surf = sy(OC.NIVEL_MAR);
      const hy = surf + 4 + k * 26;
      const nose = h.ang + (Math.cos(h.ang) >= 0 ? -1 : 1) * k * 0.9;
      g.save();
      g.beginPath();
      g.rect(0, surf + 1, vw, vh - surf);
      g.clip();
      // Tint only the plane's own pixels: paint it on a scratch canvas, wash it blue, then lay it down.
      const tg = aguaTinte.getContext('2d')!;
      tg.globalCompositeOperation = 'source-over';
      tg.clearRect(0, 0, 80, 60);
      drawPlaneGiro(tg, s.spec.id, 40, 30, -nose, p.alabeo, 1, s.t, 0, false, s.lost);
      tg.globalCompositeOperation = 'source-atop';
      tg.globalAlpha = 0.35 + k * 0.45;
      tg.fillStyle = '#2a6a9a';
      tg.fillRect(0, 0, 80, 60);
      tg.globalAlpha = 1;
      g.globalAlpha = 1 - k * 0.55;
      g.drawImage(aguaTinte, Math.round(hx - 40), Math.round(hy - 30));
      g.restore();
      g.globalAlpha = 1;
      // Bubbles rising to the surface.
      for (let i = 0; i < 9; i++) {
        const ph = (s.deadT * 0.9 + i * 0.37) % 1;
        const by = hy - ph * (hy - surf);
        if (by <= surf + 1) continue;
        A.R(g, Math.round(hx + Math.sin(i * 2.3 + s.deadT * 3) * 6), Math.round(by), i % 3 ? 1 : 2, i % 3 ? 1 : 2, '#cfefff');
      }
    }
    // Bubble shield from the special upgrade: a shimmering ring around the plane.
    if (s.boost === 'escudo' && !s.dead) {
      const cx = sx(p.x), cy = sy(p.y);
      const r = s.spec.hit + 6;
      g.globalAlpha = s.boostT < 2 && Math.floor(s.t * 8) % 2 ? 0.25 : 0.6;
      for (let a = 0; a < 28; a++) {
        const t = (a / 28) * Math.PI * 2 + s.t * 2;
        A.R(g, cx + Math.round(Math.cos(t) * r), cy + Math.round(Math.sin(t) * r), 1, 1, a % 3 ? '#9ad8ff' : P.white);
      }
      g.globalAlpha = 1;
    }
    // The nitro flame: a long flickering jet out of the tail.
    if (s.nitroT > 0 && !s.dead) {
      const ux = Math.cos(p.rumbo), uy = -Math.sin(p.rumbo);
      const bx = sx(p.x) - ux * (s.spec.hit + 2), by = sy(p.y) - uy * (s.spec.hit + 2);
      const len = 14 + Math.floor(Math.random() * 6);
      const cols = [P.white, P.white, '#bfe8ff', P.gold, P.gold, '#ff9a3c', '#ff9a3c', P.red];
      for (let i = 0; i < len; i++) {
        const w = i < 3 ? 3 : i < 9 ? 2 : 1;
        A.R(g, Math.round(bx - ux * i - w / 2), Math.round(by - uy * i - w / 2), w, w, cols[Math.min(cols.length - 1, Math.floor((i / len) * cols.length))]);
      }
    }
    // Engine cooling: the jet shrinks and reddens, the nozzle glows and fades, heat shimmers behind.
    if (s.enfriaT > 0 && s.nitroT <= 0 && !s.dead) {
      const k = s.enfriaT / ENFRIA_T;
      const ux = Math.cos(p.rumbo), uy = -Math.sin(p.rumbo);
      const bx = sx(p.x) - ux * (s.spec.hit + 2), by = sy(p.y) - uy * (s.spec.hit + 2);
      const len = Math.round(9 * k * k) + (Math.random() < 0.5 ? 1 : 0);
      const cols = k > 0.6 ? ['#ffe48a', '#ff9a3c', '#e05a3a'] : k > 0.3 ? ['#ff9a3c', '#e05a3a', '#8a3a5a'] : ['#e05a3a', '#8a3a5a', '#4a3a5a'];
      for (let i = 0; i < len; i++) A.R(g, Math.round(bx - ux * i - 1), Math.round(by - uy * i - 1), i < 3 ? 2 : 1, i < 3 ? 2 : 1, cols[Math.min(2, Math.floor((i / Math.max(1, len)) * 3))]);
      // The nozzle ring, cherry red going dark, with a blue flicker of the last fuel.
      g.globalAlpha = 0.5 + 0.5 * k;
      A.R(g, Math.round(bx - 1), Math.round(by - 2), 3, 4, k > 0.4 ? '#ff5a3c' : '#a8304a');
      if (Math.random() < 0.3 * k) A.R(g, Math.round(bx), Math.round(by - 1), 1, 2, '#7ad8ff');
      // Heat shimmer: a few wavering pale pixels trailing behind.
      g.globalAlpha = 0.35 * k;
      for (let i = 0; i < 6; i++) {
        const d = 5 + i * 3;
        const w = Math.sin(s.t * 30 + i * 1.7) * 2;
        A.R(g, Math.round(bx - ux * d - uy * w), Math.round(by - uy * d + ux * w), 1, 1, '#fff2e0');
      }
      g.globalAlpha = 1;
    }
    for (const e of s.eyectados) dibujarEyectado(sx(e.x), sy(e.y), e.t, e.jefa, e.roto);
    // The player's health bar, floating over the plane: one segment per point of hull,
    // green → yellow → red, blinking when it's nearly gone. Sized to stay readable at any zoom.
    if (s.mode === 'play' && !s.dead && !s.attract) {
      const u = clamp(Math.round(1.6 / view.s), 1, 3);
      const max = Math.max(1, s.spec.hp);
      const hp = clamp(s.hp, 0, max);
      const k = hp / max;
      const seg = 4 * u, gap = u, h = 2 * u;
      const w = max * seg + (max - 1) * gap;
      const X = Math.round(sx(s.plane.x) - w / 2), Y = Math.round(sy(s.plane.y) - (s.spec.hit + 10) * Math.max(1, u * 0.8));
      const parpadea = k <= 0.25 && Math.floor(s.t * 6) % 2 === 0;
      A.R(g, X - u, Y - u, w + 2 * u, h + 2 * u, 'rgba(26,20,40,0.75)');
      for (let i = 0; i < max; i++) {
        const lleno = i < hp;
        const c = !lleno ? '#4a3a5a' : parpadea ? '#ffffff' : k > 0.5 ? '#7af0a0' : k > 0.25 ? '#ffd84a' : '#ff5a6a';
        A.R(g, X + i * (seg + gap), Y, seg, h, c);
      }
    }
    if (s.say) {
      const esc = clamp(Math.round(2 / view.s), 1, 6);
      // Phones: pinned at the top centre under the HUD, so the thumb buttons never cover it,
      // and compact (about 14 CSS px text, a short wide box) so it doesn't hide the sky.
      // Below the boss bar when there is one, and below an urgent radio line that cut in.
      if (view.touch) {
        const bajo = (jefeEnHud() ? 50 : 0) + (s.radio && s.radio.t < 3.8 ? 64 : 0);
        A.drawBubble(g, vw / 2, Math.round((view.arriba + 4 + bajo) / view.s), s.say.text, vw, 1.15 / view.s, true, 1.6);
      }
      else A.drawBubble(g, sx(s.say.x), sy(s.say.y + 60), s.say.text, vw, esc);
    }

    if (s.mapa === 'tormenta') dibujarTormenta(vw, vh, sx, sy);

    // Sense of speed with the nitro: a few soft air streaks at the edges of the frame, fading
    // out at the tail and kept clear of the plane so they never clutter the action.
    if (s.mode === 'play' && !s.dead && s.nitroT > 0 && !(still || s.calma)) {
      const v = hyp(p.vx, p.vy);
      const ux = p.vx / (v || 1), uy = -p.vy / (v || 1);
      const px = sx(p.x), py = sy(p.y);
      const libre = Math.min(vw, vh) * 0.32;
      const fade = Math.min(1, s.nitroT / 0.4);
      for (let i = 0; i < 22; i++) {
        const seed = i * 97.31;
        const len = 18 + ((i * 37) % 26);
        const off = (s.t * 1100 + seed * 13) % (vw + vh);
        const cx = ((seed * 7.3) % vw) - ux * off * 0.6;
        const cy = ((seed * 3.1) % vh) - uy * off * 0.6;
        const x0 = ((cx % vw) + vw) % vw, y0 = ((cy % vh) + vh) % vh;
        if (hyp(x0 - px, y0 - py) < libre) continue;
        // Head bright, tail dissolving in 2-px steps: reads as pixel art, not as a vector line.
        for (let j = 0; j < len; j += 2) {
          g.globalAlpha = fade * 0.35 * (1 - j / len);
          A.R(g, Math.round(x0 - ux * j), Math.round(y0 - uy * j), 1, 1, i % 3 ? '#ffffff' : '#cfeeff');
        }
      }
      // A warm edge glow, like the air burning at the frame.
      g.globalAlpha = 0.1 * fade;
      g.fillStyle = '#ffb347';
      g.fillRect(0, 0, vw, 3);
      g.fillRect(0, vh - 3, vw, 3);
      g.globalAlpha = 1;
    }

    // Grade the world to the hour: only its own pixels (source-atop) take a cool
    // moonlit wash at night or a warm one at dusk; a lightning flash lifts it.
    // Then it goes on the screen and the lights (flames, blasts, muzzle flashes)
    // glow over everything they'd light, reflected on the water.
    if (gradua) {
      const flash = Math.min(1, s.relampago * 1.4);
      gFrente.globalCompositeOperation = 'source-atop';
      const kN = Math.max(0, nocheK - 0.5 * tardeK) * (1 - flash);
      if (kN > 0.01) {
        gFrente.globalAlpha = 0.4 * kN;
        gFrente.fillStyle = '#16123c';
        gFrente.fillRect(0, 0, vw, vh);
      }
      if (tardeK > 0.01) {
        gFrente.globalAlpha = 0.13 * tardeK;
        gFrente.fillStyle = '#7a3048';
        gFrente.fillRect(0, 0, vw, vh);
      }
      gFrente.globalAlpha = 1;
      gFrente.globalCompositeOperation = 'source-over';
      g = gPantalla;
      g.drawImage(frente, 0, 0, vw, vh);
      L.dibujarLuces(g, s.luces, toScreen, s.t, ySuperficie);
    }

    // Enemy markers: a small red chevron over every enemy in view, so none blends into the scenery.
    if (s.mode === 'play' && !s.dead) {
      const marca = (x: number, y: number) => {
        const X = sx(x), Y = sy(y);
        if (X < -10 || X > vw + 10 || Y < -10 || Y > vh + 10) return;
        const b = Math.floor(s.t * 3) % 2;
        A.R(g, X - 3, Y - 1 + b, 7, 1, '#3a1a2a');
        A.R(g, X - 2, Y + b, 5, 1, '#ff4a5a');
        A.R(g, X - 1, Y + 1 + b, 3, 1, '#ff4a5a');
        A.R(g, X, Y + 2 + b, 1, 1, '#3a1a2a');
      };
      for (const c of s.cars) marca(c.mid.x, c.y + A.VEH_LOOK[c.kind].h + 7);
      for (const a of s.aereos) marca(a.x, a.y + 14);
      for (const f of s.fighters) marca(f.a.x, f.a.y + 14);
      for (const u of s.gigantes) if (u.viva) marca(u.x, u.y + 22);
    }

    // Frost creeping in from the edges as the ice grows; cracks when frozen.
    if (s.hielo > 0.05 && s.mode === 'play') dibujarEscarcha(vw, vh);

    // The jump between maps: a curtain in the destination's style sweeps in, hides
    // the swap, and clears off the new place (transiciones.ts).
    const fase = s.transT > 0 ? 1 - s.transT / TRANS_T : s.revelar > 0 ? 2 - s.revelar : 0;
    if (fase > 0) {
      const hacia = (s.transT > 0 ? s.toMapa || 'oceano' : s.mapa) as MapaId;
      dibujarTransicion(g, vw, vh, fase, s.mapa as MapaId, hacia, s.t, still || s.calma);
    }
    // A plain white flash (the nuke).
    const white = s.flashMap;
    if (white > 0) {
      g.globalAlpha = white;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, vw, vh);
      g.globalAlpha = 1;
    }
    // Gore mode: blood splattered on the camera by a burst right next to the plane.
    GR.dibujarPantalla(g, s.sangre, vw, vh);
    // A red flash when the plane is hit.
    if (s.hurtFlash > 0) {
      g.globalAlpha = Math.round(s.hurtFlash * 4) / 4 * (still || s.calma ? 0.2 : 0.6);
      g.fillStyle = '#ff4a5a';
      g.fillRect(0, 0, vw, vh);
      g.globalAlpha = 1;
    }
    // White flash for big blasts.
    const flash = VFX.destello(s.fx);
    if (flash > 0) {
      g.globalAlpha = still || s.calma ? flash * 0.3 : flash;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, vw, vh);
      g.globalAlpha = 1;
    }

    // Floating score text (cached sprites with an eased pop: jugo.ts).
    // Scaled like the radar and the bubble, so they stay readable on PC at far zooms.
    suaveLejos = false;
    g.imageSmoothingEnabled = false;
    dibujarPops(g, s.pops, sx, sy, vw, still || s.calma, clamp(Math.round(2 / view.s), 1, 6));

    // Edge arrowheads for what matters off screen, at least 2 px a pixel-step so they read on
    // phones, kept clear of the HUD bar and (touch) the key column.
    const uBorde = Math.max(2, clamp(Math.round(2 / view.s), 1, 6));
    const bordeIzq = 6 * uBorde, bordeDer = vw - 7 * uBorde - (view.touch ? Math.round(view.derecha / view.s) : 0);
    const bordeArr = Math.max(30, Math.round(view.arriba / view.s) + 6 * uBorde), bordeAba = vh - A.DIRT - 6 * uBorde;
    const flecha = (x: number, y: number, oscuro: string, medio: string, punta: string) => {
      const u = uBorde;
      const cx = clamp(Math.round(x), bordeIzq, bordeDer);
      const cy = clamp(Math.round(y), bordeArr, bordeAba);
      const lateral = x < 0 || x >= vw || cx !== Math.round(x);
      const dir = lateral ? (x < vw / 2 ? -1 : 1) : y < vh / 2 ? -1 : 1;
      for (let i = 0; i < 4; i++) {
        const m = 3 - i;
        if (lateral) A.R(g, cx + dir * i * u - (dir < 0 ? u : 0) - u, cy - (m + 1) * u, 3 * u, (2 * m + 3) * u, oscuro);
        else A.R(g, cx - (m + 1) * u, cy + dir * i * u - (dir < 0 ? u : 0) - u, (2 * m + 3) * u, 3 * u, oscuro);
      }
      for (let i = 0; i < 4; i++) {
        const m = 3 - i;
        const c = i === 3 ? punta : medio;
        if (lateral) A.R(g, cx + dir * i * u - (dir < 0 ? u : 0), cy - m * u, u, (2 * m + 1) * u, c);
        else A.R(g, cx - m * u, cy + dir * i * u - (dir < 0 ? u : 0), (2 * m + 1) * u, u, c);
      }
    };
    const fuera = (x: number, y: number) => x < 0 || x >= vw || y < 0 || y >= vh;

    // Enemy fighters off screen (the phone view is only ~234 px tall): one arrowhead each,
    // up to two screens away; red and blinking while it is locking on to me.
    if (s.mode === 'play' && !s.dead && !s.attract) {
      let n = 0;
      for (const f of s.fighters) {
        const x = sx(f.a.x), y = sy(f.a.y);
        if (!fuera(x, y) || Math.abs(x - vw / 2) > vw * 2 || Math.abs(y - vh / 2) > vh * 2.5) continue;
        if (f.avisoMisil > 0) {
          if (Math.floor(s.t * 10) % 2) flecha(x, y, '#3a1a2a', P.red, P.white);
        } else flecha(x, y, '#22183f', f.jefa ? P.gold : '#c4a8ff', '#fff8e7');
        if (++n >= 6) break;
      }
    }

    // Far zoom: the sprites shrink to a few screen pixels (a fighter is ~8 CSS px at 1/3), so
    // the player and the enemies get markers that keep their size on screen. They fade in
    // from 0.85 CSS px per art pixel down to 0.55, where the sprites alone stop reading.
    const lejos = clamp((0.85 - view.s) / 0.3, 0, 1);
    if (lejos > 0 && s.mode === 'play' && !s.dead && !s.attract) {
      const u = uBorde;
      g.globalAlpha = lejos;
      // Me: four corner brackets (dark rim, mint core), breathing a little.
      const px = Math.round(sx(p.x)), py = Math.round(sy(p.y));
      const r = (6 + (still || s.calma ? 0 : Math.floor(s.t * 3) % 2)) * u;
      for (const [ex, ey] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const cx = px + ex * r, cy = py + ey * r;
        const x0 = ex < 0 ? cx : cx - 3 * u, y0 = ey < 0 ? cy : cy - 3 * u;
        A.R(g, x0 - u, (ey < 0 ? cy : cy - u) - u, 5 * u, 3 * u, '#14102a');
        A.R(g, (ex < 0 ? cx : cx - u) - u, y0 - u, 3 * u, 5 * u, '#14102a');
        A.R(g, x0, ey < 0 ? cy : cy - u, 3 * u, u, '#7af0a0');
        A.R(g, ex < 0 ? cx : cx - u, y0, u, 3 * u, '#7af0a0');
      }
      // Enemy fighters on screen: a small down-pointing marker above each one; red and
      // blinking while it locks on to me, gold for the boss.
      for (const f of s.fighters) {
        const x = Math.round(sx(f.a.x)), y = Math.round(sy(f.a.y));
        if (fuera(x, y)) continue;
        const fija = f.avisoMisil > 0;
        if (fija && !(Math.floor(s.t * 10) % 2)) continue;
        const c = fija ? P.red : f.jefa ? P.gold : '#c4a8ff';
        const top = y - 5 * u - (f.jefa ? 3 * u : 0);
        A.R(g, x - 3 * u, top - 3 * u, 7 * u, u, '#22183f');
        A.R(g, x - 3 * u, top - 2 * u, u, u, '#22183f');
        A.R(g, x + 3 * u, top - 2 * u, u, u, '#22183f');
        A.R(g, x - 2 * u, top - 2 * u, 5 * u, u, c);
        A.R(g, x - 2 * u, top - u, u, u, '#22183f');
        A.R(g, x + 2 * u, top - u, u, u, '#22183f');
        A.R(g, x - u, top - u, 3 * u, u, c);
        A.R(g, x - u, top, 3 * u, u, '#22183f');
        A.R(g, x, top, u, u, fija ? P.white : c);
      }
      // Missiles chasing me, on screen: a blinking red dot with a dark rim.
      if (Math.floor(s.t * 8) % 2) {
        for (const sh of s.shots) {
          if (!sh.enemy || sh.tgt !== p || sh.m.t < 0) continue;
          const x = Math.round(sx(sh.m.x)), y = Math.round(sy(sh.m.y));
          if (fuera(x, y)) continue;
          A.R(g, x - 2 * u, y - 2 * u, 4 * u, 4 * u, '#3a1a2a');
          A.R(g, x - u, y - u, 2 * u, 2 * u, P.red);
        }
      }
      g.globalAlpha = 1;
    }

    // Missiles coming at me from off screen: big red arrowheads, blinking.
    if (s.mode === 'play' && !s.dead && Math.floor(s.t * 8) % 2) {
      for (const sh of s.shots) {
        if (!sh.enemy || sh.tgt !== p) continue;
        const x = sx(sh.m.x), y = sy(sh.m.y);
        if (fuera(x, y)) flecha(x, y, '#3a1a2a', P.red, P.white);
      }
    }

    // A missile closing in: the screen edge pulses red (four flat strips, no gradient).
    if (s.mode === 'play' && !s.dead && s.warn) {
      const b = uBorde * 2;
      g.globalAlpha = (Math.floor(s.t * 6) % 2 ? 0.55 : 0.25) * (still || s.calma ? 0.4 : 1);
      g.fillStyle = '#ff2a3a';
      g.fillRect(0, 0, vw, b);
      g.fillRect(0, vh - b, vw, b);
      g.fillRect(0, b, b, vh - 2 * b);
      g.fillRect(vw - b, b, b, vh - 2 * b);
      g.globalAlpha = 1;
    }

    // Guns that fired from outside the view (flak, rockets, rifles): an orange arrowhead at
    // that edge, pointing out to where the shot came from. Same size rule as the missile warning.
    if (s.mode === 'play' && !s.dead && s.avisosBorde.length) {
      const u = clamp(Math.round(2 / view.s), 1, 6);
      for (const w of s.avisosBorde) {
        if (Math.floor(w.t * 10) % 2 === 0) continue;
        const x = sx(w.x);
        const y = sy(w.y);
        if (x >= 0 && x < vw && y >= 0 && y < vh) continue;
        const cx = clamp(x, 6 * u, vw - 7 * u);
        const cy = clamp(y, 30 * u, vh - A.DIRT - 6 * u);
        // Which edge it sits on decides where the arrowhead points.
        const lateral = x < 0 || x >= vw;
        const dir = lateral ? (x < 0 ? -1 : 1) : y < 0 ? -1 : 1;
        for (let i = 0; i < 4; i++) {
          const medio = 3 - i;
          if (lateral) {
            A.R(g, cx + dir * i * u - (dir < 0 ? u : 0) - u, cy - (medio + 1) * u, 3 * u, (2 * medio + 3) * u, '#3a1a2a');
          } else {
            A.R(g, cx - (medio + 1) * u, cy + dir * i * u - (dir < 0 ? u : 0) - u, (2 * medio + 3) * u, 3 * u, '#3a1a2a');
          }
        }
        for (let i = 0; i < 4; i++) {
          const medio = 3 - i;
          const c = i === 3 ? P.white : i === 0 ? '#ff7a2a' : '#ffb04a';
          if (lateral) A.R(g, cx + dir * i * u - (dir < 0 ? u : 0), cy - medio * u, u, (2 * medio + 1) * u, c);
          else A.R(g, cx - medio * u, cy + dir * i * u - (dir < 0 ? u : 0), (2 * medio + 1) * u, u, c);
        }
      }
    }

    // Flyers hidden behind the HUD pills get a pink marker just below them.
    if (s.mode === 'play' && !s.dead) {
      const band = Math.ceil(56 / view.s);
      for (const a of s.aereos) {
        const x = sx(a.x);
        const y = sy(a.y);
        if (x < 4 || x > vw - 4 || y > band || y < -40) continue;
        const k = Math.floor(s.t * 6) % 2;
        for (let i = 0; i < 4; i++) A.R(g, x - 3 + i, band + 2 + i + k, 7 - 2 * i, 1, i ? P.p1 : '#3a2a6a');
      }
    }

    // Lock-on reticle: brackets close in on the target, red and blinking once locked.
    if (s.mode === 'play' && !s.dead && s.lockCand && s.lockT > 0.1 && s.lockCand.vivo()) {
      const q = s.lockCand.pos();
      const cx = sx(q.x), cy = sy(q.y);
      const k = Math.min(1, s.lockT / LOCK_TIME);
      const locked = k >= 1;
      if (fuera(cx, cy)) {
        // Locked on something past the edge of the (small, on phones) view: point at it.
        if (!locked || Math.floor(s.t * 6) % 2) flecha(cx, cy, '#1a1438', locked ? P.red : P.gold, P.white);
      } else {
        // Acquiring: gold, blinking faster as it closes in. Locked: solid red, breathing.
        const ve = !locked && Math.floor(s.t * (4 + 12 * k)) % 2 === 0;
        const r = Math.round(s.lockCand.r + 6 + (1 - k) * 14 + (locked ? Math.floor(s.t * 5) % 2 : 0));
        const col = locked ? P.red : ve ? P.white : P.gold;
        for (const [ux, uy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const x0 = cx + ux * r - (ux > 0 ? 5 : 0), y0 = cy + uy * r - (uy > 0 ? 5 : 0);
          // Ink first, so the brackets read on a bright sky too.
          A.R(g, x0 - 1, cy + uy * r - (uy > 0 ? 1 : 0) - 1, 7, 4, '#1a1438');
          A.R(g, cx + ux * r - (ux > 0 ? 1 : 0) - 1, y0 - 1, 4, 7, '#1a1438');
          A.R(g, x0, cy + uy * r - (uy > 0 ? 1 : 0), 5, 2, col);
          A.R(g, cx + ux * r - (ux > 0 ? 1 : 0), y0, 2, 5, col);
        }
        // Pixel font (not an antialiased TrueType): the reticle is on screen all battle long.
        if (locked) escribir(g, 'FIJADO', cx - Math.round(anchoLetrero('FIJADO') / 2), cy - r - 10, P.red, '#1a1438');
      }
    }

    // No enemy in view: an arrow at the edge points to the nearest one, with the distance.
    if (s.mode === 'play' && !s.dead) {
      // (No lists built per frame: every enemy is looked at in place.)
      let visto = false, hay = false, bx = 0, by = 0, bd = Infinity;
      const mira = (x: number, y: number) => {
        hay = true;
        if (sx(x) >= 0 && sx(x) < vw && sy(y) >= 0 && sy(y) < vh) visto = true;
        const d = hyp(x - p.x, y - p.y);
        if (d < bd) {
          bd = d;
          bx = x;
          by = y;
        }
      };
      for (const c of s.cars) mira(c.x, c.y);
      for (const a of s.aereos) mira(a.x, a.y);
      for (const u of s.gigantes) if (u.viva) mira(u.x, u.y);
      for (const f of s.fighters) mira(f.a.x, f.a.y);
      if (s.jefe) mira(s.jefe.x, s.jefe.y);
      if (hay && !visto) {
        const best = { x: bx, y: by };
        const right = best.x > p.x;
        // On phones the weapon buttons cover the right edge: the arrow sits just left of them, under the HUD bar.
        const ax = right ? vw - 22 - (view.touch ? Math.round(view.derecha / view.s) : 0) : 14;
        const ay = view.touch
          ? clamp(sy(best.y), Math.round(view.arriba / view.s) + 8, vh - A.DIRT - 22)
          : clamp(sy(best.y), 40, vh - A.DIRT - 22);
        const bob = Math.round(Math.sin(s.t * 6) * 2) * (right ? 1 : -1);
        g.globalAlpha = 0.9;
        A.R(g, ax - 9 + bob, ay - 5, 18, 10, '#3a2a6a');
        g.globalAlpha = 1;
        for (let i = 0; i < 4; i++) A.R(g, ax + bob + (right ? 3 + i : -3 - i), ay - 3 + i, 1, 7 - 2 * i, P.p1);
        A.R(g, ax - 6 + bob + (right ? 0 : 6), ay - 1, 6, 2, P.p1);
        // Pixel font; LETRAS has no lower case, so the unit is 'M'.
        const dist = `${Math.round(hyp(best.x - p.x, best.y - p.y) * 3.5)} M`;
        escribir(g, dist, right ? ax - 11 - anchoLetrero(dist) : ax + 11, ay - 2, '#fff8e7', '#1a1438');
      }
    }

    // The boss bar sits below the HUD pills.
    if (s.jefe) {
      const bw = Math.min(170, vw - 40);
      JF.dibujarBarra(g, s.jefe, Math.round((vw - bw) / 2), Math.ceil(64 / view.s) + 4, bw, s.t);
    }

    // Altimeter along the right edge: the plane and the missiles after it.
    if (s.mode === 'play') {
      const ax = vw - 6;
      const top = 30;
      const bot = vh - A.DIRT - 6;
      const altY = (alt: number) => Math.round(bot - (clamp(alt, 0, CEIL) / CEIL) * (bot - top));
      g.globalAlpha = 0.5;
      A.R(g, ax - 1, top - 1, 4, bot - top + 2, '#3a2a6a');
      g.globalAlpha = 1;
      // Zone marks in the HUD's pale lilac: a solid palette colour, legible over clouds and night sky alike.
      for (const z of [950, 1700, 2300]) A.R(g, ax - 2, altY(z), 6, 1, '#c8c0e0');
      for (const sh of s.shots) if (sh.enemy && sh.tgt === p) A.R(g, ax, altY(sh.m.y), 2, 1, P.red);
      for (const a of s.aereos) A.R(g, ax, altY(a.y), 2, 1, P.p0);
      A.R(g, ax - 2, altY(p.y) - 1, 6, 3, P.gold);
    }

    // Radar (GTA-style): a square around the plane showing the ground or sea beneath,
    // nearby enemies and missiles, arrows at the rim pointing to the ones out of range,
    // and under it a thin strip with where the plane is along the whole map. It keeps
    // its size on screen at every zoom (u = virtual pixels per step). Not on the title screen.
    if (!s.attract && s.mode === 'play') {
      const u = clamp(Math.round(2 / view.s), 1, 6);
      // Phones get a slightly smaller one.
      const S = (view.touch ? 40 : 62) * u;
      const ALC = 760; // world px from the plane to the radar's edge
      const k = S / (2 * ALC);
      // Top-right corner, under the pause key and the HUD bar (the bottom is for the thumbs and the road).
      // Phones: in the slot the HUD bar keeps for it, left of the pause key, so the
      // thumb buttons below have the whole right edge (and the notch is respected).
      const slot = view.touch ? view.radar : null;
      const rx = slot ? Math.round(slot.x / view.s) - S - 3 * u : view.touch ? vw - S - 5 * u : vw - S - 8 * u;
      const ry = slot ? Math.round(slot.y / view.s) + 3 * u : view.touch ? 30 * u : Math.round((view.arriba + 8) / view.s);
      const cx = rx + S / 2, cy = ry + S / 2;
      const aX = (x: number) => Math.round(cx + (x - p.x) * k);
      const aY = (y: number) => Math.round(cy - (y - p.y) * k);
      const dentro = (X: number, Y: number) => X >= rx && X < rx + S && Y >= ry && Y < ry + S;
      // Frame: the same pixel instrument plate as the HUD.
      A.R(g, rx - 3 * u, ry - 3 * u, S + 6 * u, S + 6 * u, '#1a1438');
      A.R(g, rx - 2 * u, ry - 2 * u, S + 4 * u, S + 4 * u, '#3a2a6a');
      A.R(g, rx - 2 * u, ry - 2 * u, S + 4 * u, u, '#6a5aa8');
      g.save();
      g.beginPath();
      g.rect(rx, ry, S, S);
      g.clip();
      // Sky by altitude: deep blue high up, lighter near the ground.
      A.R(g, rx, ry, S, S, p.y > 1700 ? '#1a1848' : '#2a3a78');
      // Range rings and the cross-hair.
      g.globalAlpha = 0.18;
      A.R(g, rx, cy, S, 1, '#ffffff');
      A.R(g, cx, ry, 1, S, '#ffffff');
      g.globalAlpha = 1;
      // Ground and sea under the plane, one column per radar pixel.
      const conMar = mapaActual === 'oceano' || mapaActual === 'tormenta';
      const ciudad = mapaActual === 'valparaiso';
      for (let c = 0; c < S; c += u) {
        const wx = p.x + (c - S / 2) / k;
        if (wx < 0 || wx > LEVEL) {
          A.R(g, rx + c, ry, u, S, '#141030');
          continue;
        }
        const gy = aY(ground(wx));
        if (gy >= ry + S) continue;
        const sea = conMar && wx > ISLA;
        A.R(g, rx + c, Math.max(ry, gy), u, ry + S - Math.max(ry, gy), sea ? '#2f5aa8' : ciudad ? '#8a5a8a' : '#4f8a4a');
        if (gy >= ry) A.R(g, rx + c, gy, u, u, sea ? '#9ad8ff' : ciudad ? '#ffb4cc' : '#9ae08a');
      }
      // The pantry (home).
      const hx = aX(PANTRY.x0 + 30), hy = aY(ground(PANTRY.x0 + 30));
      A.R(g, hx - 2 * u, hy - 3 * u, 4 * u, 3 * u, P.b2);
      g.restore();
      // A blip; out of range it becomes a small arrow on the rim pointing at it.
      const blip = (x: number, y: number, w: number, c: string, borde = '#1a1438') => {
        const X = aX(x), Y = aY(y);
        if (dentro(X, Y)) {
          A.R(g, X - Math.floor(w / 2) - u, Y - Math.floor(w / 2) - u, w + 2 * u, w + 2 * u, borde);
          A.R(g, X - Math.floor(w / 2), Y - Math.floor(w / 2), w, w, c);
          return;
        }
        const dx = X - cx, dy = Y - cy;
        const m = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
        const ex = Math.round(cx + (dx / m) * (S / 2 - 2 * u)), ey = Math.round(cy + (dy / m) * (S / 2 - 2 * u));
        A.R(g, ex - u, ey - u, 2 * u, 2 * u, c);
      };
      const blink = Math.floor(s.t * 4) % 2 === 0;
      for (const c of s.cars) blip(c.mid.x, c.mid.y, (isBoss(c.kind) ? 4 : 2) * u, isBoss(c.kind) ? (blink ? P.red : P.r3) : '#c9b4ff');
      for (const v of s.gigantes) if (v.viva) blip(v.x, v.y + 6, 2 * u, P.r2);
      for (const a of s.aereos) if (a.hp > 0) blip(a.x, a.y, 2 * u, a.tipo === 'ovni' ? '#7af0ff' : P.p1);
      for (const f of s.fighters) blip(f.a.x, f.a.y, (f.jefa ? 3 : 2) * u, f.jefa && blink ? P.red : '#ff6ad5');
      if (s.jefe) blip(s.jefe.x, s.jefe.y, 5 * u, blink ? P.red : P.gold);
      for (const q of s.prizes) {
        const X = aX(q.x), Y = aY(q.y);
        if (dentro(X, Y)) A.R(g, X, Y, u, u, P.gold1);
      }
      for (const sh of s.shots) {
        if (!sh.enemy || sh.m.t < 0) continue;
        const X = aX(sh.m.x), Y = aY(sh.m.y);
        if (!dentro(X, Y) || (sh.tgt === p && !blink)) continue;
        A.R(g, X, Y, sh.tgt === p ? 2 * u : u, sh.tgt === p ? 2 * u : u, sh.tgt === p ? P.red : '#ff9a3c');
      }
      // The plane in the middle, with a little line where its nose points.
      A.R(g, cx - 2 * u, cy - 2 * u, 4 * u, 4 * u, '#1a1438');
      A.R(g, cx - u, cy - u, 2 * u, 2 * u, P.gold);
      for (let i = 2; i <= 5; i++) A.R(g, Math.round(cx + Math.cos(p.rumbo) * i * u), Math.round(cy - Math.sin(p.rumbo) * i * u), u, u, P.white);
      // Strip under the radar: where the plane is along the whole map, home at the left.
      const by = ry + S + 4 * u;
      A.R(g, rx - u, by - u, S + 2 * u, 4 * u, '#1a1438');
      A.R(g, rx, by, S, 2 * u, '#3a2a6a');
      A.R(g, rx, by, 2 * u, 2 * u, P.b2);
      if (s.jefe) A.R(g, rx + Math.round((s.jefe.x / LEVEL) * (S - u)), by, u, 2 * u, P.red);
      A.R(g, rx + Math.round((p.x / LEVEL) * (S - 2 * u)), by - u, 2 * u, 4 * u, P.gold);
    }
  }

  /** True while the HUD shows a boss bar (same rule as `hud().boss`). */
  function jefeEnHud() {
    return s.fighters.some((f) => f.jefa) || s.cars.some((c) => isBoss(c.kind));
  }

  /**
   * Phones, while a side of the screen is held: a short dotted arc from the nose, bending
   * the way the nose is turning, so it's plain which way the plane is going to swing.
   */
  function dibujarGuiaGiro(px: number, py: number, rumbo: number) {
    const r = s.spec.hit + 14;
    const lado = Math.sign(turn);
    const k = 0.45 + 0.55 * turnK;
    const punto = (x: number, y: number, c: string, a: number) => {
      g.globalAlpha = a;
      A.R(g, Math.round(x) - 2, Math.round(y) - 2, 4, 4, '#22183f');
      A.R(g, Math.round(x) - 1, Math.round(y) - 1, 2, 2, c);
    };
    let a = rumbo;
    for (let i = 0; i < 4; i++) {
      a = rumbo + lado * (0.15 + i * 0.22) * k;
      punto(px + Math.cos(a) * r, py - Math.sin(a) * r, '#fff8e7', 0.55 + i * 0.12);
    }
    // Arrow head at the end of the arc: two barbs behind the tip, one each side of the arc.
    const hx = px + Math.cos(a) * r, hy = py - Math.sin(a) * r;
    // Direction of travel along the arc (screen y points down).
    const tx = -Math.sin(a) * lado, ty = -Math.cos(a) * lado;
    for (const lat of [-1, 1]) punto(hx - tx * 4 + Math.cos(a) * lat * 4, hy - ty * 4 - Math.sin(a) * lat * 4, P.gold, 0.95);
    punto(hx + tx * 2, hy + ty * 2, P.gold, 0.95);
    g.globalAlpha = 1;
  }

  /** Rain, the lightning bolt (and its warning glow) and the sky flashing white. */
  function dibujarTormenta(vw: number, vh: number, sx: (x: number) => number, sy: (y: number) => number) {
    const calm = still || s.calma;
    const llueve = 1 - s.despeje;
    // A darker, wetter sky.
    g.globalAlpha = 0.3 * llueve;
    g.fillStyle = '#141226';
    g.fillRect(0, 0, vw, vh);
    // Rain: fine and faint, but it reacts — it falls with the wind, slides past with the
    // plane's speed (streaks lean along the relative wind), brightens in a lightning flash,
    // patters on the plane and pocks the sea.
    const p = s.plane;
    const viento = FV.viento(s.t, p.x, p.y);
    const rvx = viento * 0.6 - p.vx, rvy = -360 - p.vy;
    const rv = hyp(rvx, rvy) || 1;
    const ux = rvx / rv, uy = -rvy / rv;
    const largo = clamp(rv / 90, 2, 7);
    g.globalAlpha = (0.16 + 0.35 * s.relampago) * llueve;
    const n = Math.round(((vw * vh) / 1500) * llueve * NIVELES[calidad.nivel].lluvia);
    const W = vw + 40, H = vh + 40;
    // Thousands of 1 px dots when zoomed out: gathered into one path per colour
    // (two fills) instead of a fillStyle + fillRect each. A streak never hits
    // the same pixel twice, so the look is the same.
    const gotas = new Path2D(), claras = new Path2D();
    for (let i = 0; i < n; i++) {
      // World-anchored drops: the camera's motion shows in them, not just the clock.
      const bx = i * 73.13 - s.camX + (calm ? 0 : s.t * viento * 0.6);
      const by = i * 151.7 + s.camY + (calm ? 0 : s.t * 360);
      const x = (((bx % W) + W) % W) - 20;
      const y = (((by % H) + H) % H) - 20;
      const L2 = largo * (0.7 + ((i * 7) % 5) * 0.12);
      const ruta = i % 4 ? gotas : claras;
      // Pixels of the streak that fall one under the other in the same column go
      // in as one taller rect: the same pixels with about a third fewer rects.
      let cx = 0, cy0 = 0, cy1 = 0, hay = false;
      for (let j = 0; j < L2; j += 1.5) {
        const px = Math.round(x - ux * j), py = Math.round(y - uy * j);
        if (hay && px === cx && py === cy1 + 1) cy1 = py;
        else if (hay && px === cx && py === cy0 - 1) cy0 = py;
        else {
          if (hay) ruta.rect(cx, cy0, 1, cy1 - cy0 + 1);
          cx = px;
          cy0 = cy1 = py;
          hay = true;
        }
      }
      if (hay) ruta.rect(cx, cy0, 1, cy1 - cy0 + 1);
    }
    g.fillStyle = '#9ab4e0';
    g.fill(gotas);
    g.fillStyle = '#c8daf8';
    g.fill(claras);
    // Drops bursting on the plane's nose and wings.
    if (!s.dead && !calm && llueve > 0.3) {
      g.globalAlpha = 0.5;
      const px = sx(p.x), py = sy(p.y);
      for (let i = 0; i < 4; i++) {
        const ph = (s.t * 9 + i * 0.27) % 1;
        A.R(g, Math.round(px + Math.cos(p.rumbo) * 6 - ux * ph * 6 + (i - 2) * 3), Math.round(py - Math.sin(p.rumbo) * 6 - uy * ph * 6 - 3), 1, 1, '#e6f0ff');
      }
    }
    // Rings on the sea surface.
    g.globalAlpha = 0.35 * llueve;
    const mar = sy(OC.NIVEL_MAR);
    if (mar < vh) for (let i = 0; i < 14; i++) {
      const ph = (s.t * 1.7 + i * 0.37) % 1;
      const x = ((((i * 97.3 - s.camX) % vw) + vw) % vw);
      A.R(g, Math.round(x - ph * 3), mar + 1, 1 + Math.round(ph * 6), 1, '#cfe3f0');
    }
    g.globalAlpha = 1;
    const r = s.rayo;
    if (r) {
      const x = sx(r.x);
      if (r.t < 0.8) {
        // Warning: the cloud above glows and a faint guide line shows where it will fall.
        g.globalAlpha = 0.25 + 0.25 * (Math.floor(s.t * 12) % 2);
        for (let y = 0; y < sy(r.tope); y += 4) A.R(g, x, y, 1, 2, '#bfe8ff');
        A.R(g, x - 10, 0, 21, 6, '#e6f6ff');
        g.globalAlpha = 1;
      } else {
        // The bolt: a jagged white line with a blue glow.
        let px = x, py = 0;
        const bottom = sy(r.tope);
        while (py < bottom) {
          const nx = px + Math.round(rand(-5, 5));
          const ny = Math.min(bottom, py + Math.round(rand(6, 12)));
          g.strokeStyle = '#9ad8ff';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(nx, ny);
          g.stroke();
          g.strokeStyle = '#ffffff';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(nx, ny);
          g.stroke();
          px = nx;
          py = ny;
        }
      }
    }
    if (s.relampago > 0) {
      g.globalAlpha = (calm ? 0.25 : 0.7) * s.relampago;
      g.fillStyle = '#e6f0ff';
      g.fillRect(0, 0, vw, vh);
      g.globalAlpha = 1;
    }
  }

  /**
   * Frost on the screen: ice crystals from a fixed pattern, reaching further
   * in from each edge as the ice grows; frozen solid adds cracks and a blink.
   */
  const escarcha: [number, number, number][] = [];
  for (let i = 0; i < 900; i++) escarcha.push([Math.random(), Math.random(), Math.random()]);
  /*
   * The crystals are up to ~900 tiny rects, each with its own alpha: they're
   * painted into a screen-sized layer only when the ice grows a visible step
   * (1/48) or the screen changes, then laid with one drawImage.
   */
  let capaHielo: HTMLCanvasElement | null = null;
  let claveHielo = '';
  function cristales(q: CanvasRenderingContext2D, k: number, vw: number, vh: number) {
    const reach = 0.06 + k * 0.32;
    for (const [u, v, r] of escarcha) {
      const edge = Math.min(u, 1 - u, v, 1 - v);
      if (edge > reach * (0.55 + r * 0.45)) continue;
      const x = Math.round(u * vw), y = Math.round(v * vh);
      q.globalAlpha = clamp((reach - edge) / reach, 0, 1) * 0.85;
      A.R(q, x, y, r > 0.7 ? 2 : 1, 1, r > 0.5 ? '#ffffff' : '#bfe8ff');
      if (r > 0.85) {
        A.R(q, x - 1, y, 3, 1, '#e6f6ff');
        A.R(q, x, y - 1, 1, 3, '#e6f6ff');
      }
    }
  }
  function dibujarEscarcha(vw: number, vh: number) {
    const k = s.hielo;
    const kq = Math.round(k * 48) / 48;
    const m = g.getTransform();
    const W = g.canvas.width, H = g.canvas.height;
    const clave = `${kq}|${vw}|${vh}|${W}|${H}|${m.a}|${m.d}|${m.e}|${m.f}`;
    if (clave !== claveHielo) {
      capaHielo ??= document.createElement('canvas');
      if (capaHielo.width !== W || capaHielo.height !== H) {
        capaHielo.width = W;
        capaHielo.height = H;
      }
      const q = capaHielo.getContext('2d')!;
      q.setTransform(1, 0, 0, 1, 0, 0);
      q.clearRect(0, 0, W, H);
      q.setTransform(m);
      q.imageSmoothingEnabled = false;
      cristales(q, kq, vw, vh);
      q.globalAlpha = 1;
      claveHielo = clave;
    }
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(capaHielo!, 0, 0);
    g.restore();
    // A cold blue tint over everything.
    g.globalAlpha = k * 0.18;
    g.fillStyle = '#9ad8ff';
    g.fillRect(0, 0, vw, vh);
    if (s.congelado) {
      // Cracks across the glass and a slow pulse.
      g.globalAlpha = 0.55 + 0.25 * Math.sin(s.t * 6);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1;
      g.beginPath();
      const cx = vw * 0.5, cy = vh * 0.45;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.4;
        let x = cx, y = cy;
        g.moveTo(Math.round(x), Math.round(y));
        for (let j = 0; j < 5; j++) {
          x += Math.cos(a + (j % 2 ? 0.35 : -0.25)) * vw * 0.07;
          y += Math.sin(a + (j % 2 ? 0.35 : -0.25)) * vh * 0.09;
          g.lineTo(Math.round(x), Math.round(y));
        }
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  /* ── HUD ── */

  /*
   * The wind gauge only shows a direction and 0–3 bars, but the exact value
   * changed the HUD key five times a second and re-rendered the whole React
   * overlay each time. It's sent again when what's drawn would change, or once
   * a second (the screen reader's number), not on every 1 km/h wobble.
   */
  let vientoHud = 0;
  let vientoHudT = 0;
  const barrasViento = (w: number) => Math.sign(w) * Math.min(3, Math.ceil(Math.abs(w) / 4));
  function vientoParaHud() {
    const w = Math.round(FV.viento(s.t, s.plane.x, s.plane.y));
    const ahora = performance.now();
    if (barrasViento(w) !== barrasViento(vientoHud) || ahora - vientoHudT > 1000) {
      vientoHud = w;
      vientoHudT = ahora;
    }
    return vientoHud;
  }

  function hud() {
    const h: Hud = {
      hangar: hangarInfo(),
      score: s.score,
      best: s.best,
      wave: s.wave,
      stolen: s.stolenT > 0,
      hp: s.hp,
      hpMax: s.spec.hp,
      lives: s.lives,
      lost: s.lost.map((q) => PART_NAME[q]),
      meta: s.meta,
      metaMax: META_MAX,
      ammo: s.ammo,
      heat: Math.round(s.heat * 20) / 20,
      hot: s.hot,
      nitro: s.nitroT > 0 ? 'activo' : s.nitroQuemado ? 'carga' : 'listo',
      boost: s.boost ? MEJORA[s.boost].nombre : '',
      boostT: Math.ceil(s.boostT),
      nitroK: Math.round((1 - s.nitroCalor) * 20) / 20,
      rack: s.cap.misil,
      flares: s.flares,
      flareMax: s.cap.bengala,
      bombs: s.bombAmmo,
      bombMax: s.cap.bomba,
      // In eighths: the HUD redraws on every change of these.
      reserva: {
        misil: s.ammo < 1 ? Math.floor(clamp(s.reloadT / reservaT('misil'), 0, 1) * 8) / 8 : 0,
        bomba: s.bombAmmo < 1 ? Math.floor(clamp(s.bombReloadT / reservaT('bomba'), 0, 1) * 8) / 8 : 0,
        bengala: s.flares < 1 ? Math.floor(clamp(s.flareT / reservaT('bengala'), 0, 1) * 8) / 8 : 0,
      },
      left: (s.jefe ? 1 : 0) + s.queue.length + s.cars.length + s.aereos.length + s.airQueue.length + s.bigQueue.length + s.gigantes.filter((u) => u.viva).length,
      wind: vientoParaHud(),
      altitude: Math.round((s.plane.y * FV.ESCALA.metrosPorPx) / 50) * 50,
      sky: s.themePick,
      zone: s.mapa === 'tormenta' ? 'Tormenta' : nombreZona(zonaAltitud(s.plane.y), s.mapa),
      warn: s.warn,
      alertas: alertasCabina(),
      disparaYa: disparaYa(),
      stall: s.mode === 'play' && !s.dead && s.stallT > 0 && s.inv <= 0 && !s.congelado,
      hielo: Math.round(s.hielo * 20) / 20,
      nukes: s.nukes,
      mejoras: { puntos: s.puntosMejora, niv: { ...s.niv }, tienda: s.tienda, coraza: s.coraza },
      enTierra: !!s.despegue,
      congelado: s.congelado,
      zoom: [view.levels.length, view.zi],
      throttle: Math.sign(input.gas),
      nariz: Math.abs(Math.cos(s.plane.rumbo)) < 0.3 ? 0 : Math.sign(Math.cos(s.plane.rumbo)),
      boss: (() => {
        const jefa = s.fighters.find((f) => f.jefa);
        if (jefa) return { name: 'Margarita en su caza', hp: clamp(Math.round((jefa.hp / jefa.hpMax) * 100) / 100, 0, 1) };
        const b = s.cars.find((c) => isBoss(c.kind));
        return b ? { name: b.kind === 'portaaviones' ? 'Portaaviones de Margarita' : 'Vecina Margarita', hp: clamp(Math.round((b.hp / s.bossMax) * 100) / 100, 0, 1) } : null;
      })(),
      banner: s.mode === 'play' ? s.banner : '',
      resumen: s.mode === 'play' && s.phase === 'break' && s.breakT > 1 ? s.resumen : null,
      viaje: s.transT > 0,
      pista: s.mode !== 'play' || s.dead ? '' : s.despegue === 'subiendo' ? `${s.spec.pilot} sube al avión…` : s.despegue === 'pista'
        ? (view.touch ? 'Mantén Gas y, con velocidad, mantén el lado «Sube» para despegar' : 'Mantén E (o Shift) para acelerar y, con velocidad, ↑ o W para despegar')
        : s.pista ? textoPista(s.pista) : '',
      radio: s.mode === 'play' && s.radio && s.radio.t < 3.8 ? { quien: s.radio.quien, texto: s.radio.texto } : null,
      mision: s.mode === 'play' && s.mision ? { texto: s.mision.texto, prog: s.mision.prog, meta: s.mision.meta, hecha: s.mision.hecha, fallida: s.mision.fallida } : null,
    };
    const key = JSON.stringify(h);
    if (key === s.hudKey) return;
    // The numbers that tick while flying (altitude, heat, wind, score…) refresh
    // the HUD at most 4 times a second; anything else (alerts, ammo, banners,
    // buttons) goes through at once. Each refresh re-renders the whole React
    // HUD, which used to happen up to 12.5 times a second.
    const ahora = performance.now();
    const lenta = claveLenta(h);
    if (lenta === hudLenta && ahora - hudT < 250) return;
    s.hudKey = key;
    hudLenta = lenta;
    hudT = ahora;
    hooks.onHud(h);
  }
  let hudLenta = '';
  let hudT = 0;

  /*
   * Weapon keys (touch): how far each weapon is from ready, written straight into CSS
   * custom properties on the keys' column every frame — no React render. 1 = just fired
   * or empty, 0 = ready; an empty weapon shows its emergency reserve filling instead of
   * the short cooldown. When one becomes ready again its key pops (Web Animations API).
   */
  let armasEl: HTMLElement | null = null;
  const armasPrev: Record<string, number> = {};
  const POP: Keyframe[] = [
    { transform: 'scale(1.18)', backgroundColor: '#fff3b0', outline: '3px solid #ffd84a' },
    { transform: 'scale(1)', outline: '3px solid rgba(255,216,74,0)' },
  ];
  const armasDesde: Record<string, number> = {};
  function pintarArma(k: string, v: number, vacio: boolean) {
    const el = armasEl!;
    const q = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    const antes = armasPrev[k];
    if (antes === q) return;
    armasPrev[k] = q;
    el.style.setProperty(`--cd-${k}`, String(q));
    const tecla = el.querySelector<HTMLElement>(`[data-cd="${k}"]`);
    if (!tecla) return;
    tecla.toggleAttribute('data-vacio', vacio);
    if (q > 0 && !(antes > 0)) armasDesde[k] = s.t;
    // Ready again after a wait worth noticing (a reserve, the flares' 2 s), not a quick refire.
    if (q === 0 && antes > 0 && s.t - (armasDesde[k] ?? s.t) > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      tecla.animate(POP, { duration: 420, easing: 'ease-out' });
  }
  function pintarArmas() {
    if (!armasEl || s.mode !== 'play') return;
    const km = s.spec.kit.misil;
    const sinMisil = s.ammo < 1, sinBomba = s.bombAmmo < 1, sinBengala = s.flares < 1;
    pintarArma('misil', sinMisil ? 1 - s.reloadT / reservaT('misil') : s.fireT / km.cadencia, sinMisil);
    pintarArma('bomba', sinBomba ? 1 - s.bombReloadT / reservaT('bomba') : s.bombT / (s.spec.bombCd * (s.boost === 'bombas' ? 0.5 : 1)), sinBomba);
    pintarArma('bengala', sinBengala ? 1 - s.flareT / reservaT('bengala') : s.flareCd / FLARE_CD, sinBengala);
    pintarArma('metralla', s.heat, false);
    pintarArma('nitro', s.nitroCalor, false);
  }
  /** The HUD's key without the fast-ticking numbers. */
  function claveLenta(h: Hud) {
    const { altitude, heat, nitroK, wind, hielo, score, left, boostT, boss, mision } = h;
    const bossHp = boss?.hp ?? 0, prog = mision?.prog ?? 0;
    h.altitude = h.heat = h.nitroK = h.wind = h.hielo = h.score = h.left = h.boostT = 0;
    if (boss) boss.hp = 0;
    if (mision) mision.prog = 0;
    const k = JSON.stringify(h);
    Object.assign(h, { altitude, heat, nitroK, wind, hielo, score, left, boostT });
    if (boss) boss.hp = bossHp;
    if (mision) mision.prog = prog;
    return k;
  }

  /* ── Keyboard ── */

  const CODES: Record<string, string> = {
    ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd',
    Space: 'fire', KeyJ: 'fire', KeyK: 'bomb', KeyB: 'bomb', KeyL: 'flare', Enter: 'flare', NumpadEnter: 'flare', KeyH: 'gun', KeyF: 'gun', KeyN: 'nuke', KeyR: 'tonel',
    // No Ctrl for the brake: Ctrl+W (brake while climbing) closes the tab and can't be stopped.
    KeyE: 'acc', ShiftLeft: 'acc', ShiftRight: 'acc', KeyQ: 'brake', KeyZ: 'zoom',
  };
  /** True if any held key does this. */
  function tecla(k: string) {
    for (const c of keys) if (CODES[c] === k) return true;
    return false;
  }
  /** The arrows/WASD on their own (−1…1 each), and how far into the hold the turn is (0…1). */
  let teclaX = 0;
  let teclaY = 0;
  let teclaK = 0;
  const touch = { x: 0, y: 0, gas: 0, fire: false, bomb: false, flare: false, gun: false, nuke: false, tonel: false };
  /** The automatic machine gun's own trigger (phones), apart from the gun button. */
  let gunSola = false;
  let autoGunPref = true;
  /** PC mouse aiming: the cursor in CSS px inside the canvas (null = not aiming), and whether Space drops bombs. */
  let raton: { x: number; y: number } | null = null;
  let modoRaton = false;
  /** Touch turning: +1 counterclockwise (left half held), -1 clockwise (right half), 0 none; and how far into the hold (0…1). */
  let turn = 0;
  let turnK = 0;
  /** Phones: the camera's look-ahead, smoothed towards the nose's sideways direction. */
  let leadK = 0;
  /** True if an enemy is right in front of the nose, within gun range (the auto gun on phones). */
  function enemigoEnMira(p: Avion) {
    const cx = Math.cos(p.rumbo), cy = Math.sin(p.rumbo);
    const ok = (x: number, y: number, r: number) => {
      const dx = x - p.x, dy = y - p.y;
      const along = dx * cx + dy * cy;
      if (along < 20 || along > 520) return false;
      // Within the target's size (plus a little) of the line of fire.
      return Math.abs(dx * cy - dy * cx) < r + 6 + along * 0.03;
    };
    for (const c of s.cars) if (c.hp > 0 && ok(c.mid.x, c.mid.y, 10)) return true;
    for (const a of s.aereos) if (a.hp > 0 && ok(a.x, a.y, AE.radio(a))) return true;
    for (const f of s.fighters) if (f.hp > 0 && ok(f.a.x, f.a.y, CZ.RADIO)) return true;
    for (const u of s.gigantes) if (u.viva && ok(u.x, u.y + 8, 10)) return true;
    if (s.jefe && ok(s.jefe.x, s.jefe.y, 30)) return true;
    for (const sh of s.shots) if (sh.enemy && sh.m.t >= 0 && ok(sh.m.x, sh.m.y, 4)) return true;
    return false;
  }
  function syncInput() {
    teclaX = (tecla('r') ? 1 : 0) - (tecla('l') ? 1 : 0);
    teclaY = (tecla('u') ? 1 : 0) - (tecla('d') ? 1 : 0);
    if (!teclaX && !teclaY) teclaK = 0;
    input.x = teclaX || touch.x;
    input.y = teclaY || touch.y;
    input.gas = (tecla('acc') ? 1 : 0) - (tecla('brake') ? 1 : 0) || touch.gas;
    input.fire = tecla('fire') || touch.fire;
    input.bomb = tecla('bomb') || touch.bomb;
    input.flare = tecla('flare') || touch.flare;
    input.gun = tecla('gun') || touch.gun || gunSola;
    input.nuke = tecla('nuke') || touch.nuke;
    input.tonel = tecla('tonel') || touch.tonel;
  }
  /**
   * Keyboard: the turn ramps in. A tap nudges the nose a little toward the key (fine aim);
   * held, within ~0.16 s it pulls as hard as before (the quick loops stay quick).
   * Returns the direction to fly, or null to use the input as it is.
   */
  function rampaTeclado(p: Avion, dt: number): { x: number; y: number } | null {
    if ((!teclaX && !teclaY) || turn || s.despegue || s.attract) return null;
    teclaK = Math.min(1, teclaK + dt / 0.16);
    if (teclaK >= 1) return null;
    const v = hyp(p.vx, p.vy);
    const camino = v > 5 ? Math.atan2(p.vy, p.vx) : p.rumbo;
    let err = Math.atan2(teclaY, teclaX) - camino;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    // Straight behind: start over the top, as the flight model would.
    if (Math.abs(err) > 2.9) err = Math.cos(camino) >= 0 ? Math.PI : -Math.PI;
    const tope = 0.25 + 1.1 * teclaK;
    if (Math.abs(err) <= tope) return null;
    const a = camino + Math.sign(err) * tope;
    return { x: Math.cos(a), y: Math.sin(a) };
  }
  /** Cmd/Ctrl/Alt chords belong to the browser (Cmd+R, Ctrl+T…): the game lets them through. */
  const atajo = (e: KeyboardEvent) => e.metaKey || e.ctrlKey || e.altKey;
  const onKey = (e: KeyboardEvent) => {
    // Letting go always counts, wherever the focus is: no key stays stuck.
    if (e.type === 'keyup') {
      // macOS sends no «up» for keys released while Cmd is held: Cmd going up lets go of everything.
      if (e.key === 'Meta') keys.clear();
      if (!keys.delete(e.code) && e.key !== 'Meta') return;
      syncInput();
      if (CODES[e.code] && s.mode === 'play' && !s.attract) e.preventDefault();
      return;
    }
    const k = CODES[e.code];
    // Menus (the title's self-playing game) and the pause keep their keys for the buttons.
    if (!k || s.mode !== 'play' || s.attract || s.paused || atajo(e)) return;
    // With the wave card's shop (and its hangar) open, Enter presses the focused button.
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && s.tienda) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
    e.preventDefault();
    // Held keys repeat: one-shot actions only on the first press (a key held through
    // the pause still counts again through its repeats).
    if (k === 'zoom') {
      if (!e.repeat) zoom();
      return;
    }
    if (k === 'acc' && !e.repeat) tapAccel();
    keys.add(e.code);
    syncInput();
  };
  /**
   * Each press of the throttle. Overheated: a dry click so it's clear why nothing happens.
   * Three quick presses (each within ~0.35 s of the last), then holding: the super nitro.
   */
  let toques = 0;
  let ultimoToque = -1e9;
  function tapAccel() {
    if (s.nitroQuemado && s.mode === 'play' && !s.attract) {
      AB.nitroNoListo();
      return;
    }
    const now = performance.now();
    toques = now - ultimoToque < 350 ? toques + 1 : 1;
    ultimoToque = now;
    // 3 quick taps: super; 5: hiper; 7: mega. Each tier pushes harder and heats faster.
    const nivel = Math.min(nitroAvion().max, toques >= 7 ? 3 : toques >= 5 ? 2 : toques >= 3 ? 1 : 0);
    if (nivel > s.nitroNivel && s.mode === 'play' && !s.attract && !s.despegue) {
      s.nitroNivel = nivel;
      s.nitroSuper = true;
      const nv = NITRO_NIVEL[nivel];
      pop(s.plane.x, s.plane.y + 18, nv.texto, nv.luz);
      AB.nitro();
      AB.nitroNivel(nivel);
      VFX.explosion(s.fx, s.plane.x - Math.cos(s.plane.rumbo) * 14, s.plane.y - Math.sin(s.plane.rumbo) * 14, 1 + 0.5 * nivel, { quieto: still || s.calma, color: 'humo' });
      if (nivel === 3 && !s.calma && !still) s.shake = Math.max(s.shake, 3);
    }
  }
  /** Cuts the nitro (braking): the engine glows as it cools. */
  function apagarNitro() {
    if (s.nitroT <= 0) return;
    s.nitroT = 0;
    s.enfriaT = ENFRIA_T;
    pop(s.plane.x, s.plane.y + 18, 'Nitro apagado', '#9ad8ff');
    if (!s.attract) AB.nitroFin();
  }
  /** A scripted burst (the map trip, a free-nitro prize, the autopilot): NITRO_T seconds, heat aside. */
  function startNitro() {
    if (s.mode !== 'play' || s.dead) return false;
    if (s.nitroT <= 0) encenderNitro();
    s.nitroT = NITRO_T;
    s.nitroCalor = 0;
    s.nitroQuemado = false;
    // Its own burst: no auto-brake from an earlier held nitro working against it.
    nitroSostenido = false;
    s.frenoAutoT = 0;
    return true;
  }
  /** The nitro burning now was lit by holding the throttle (letting go auto-brakes), not a scripted burst. */
  let nitroSostenido = false;
  /** The nitro lights up (the throttle was just pressed): the roar, and a ring behind the plane on a cold start. */
  let ultimaIgnicion = -1e9;
  function encenderNitro() {
    usar('nitro');
    if (!s.attract) AB.nitro();
    const now = performance.now();
    const frio = now - ultimaIgnicion > 1500;
    ultimaIgnicion = now;
    if (!frio) return;
    pop(s.plane.x, s.plane.y + 18, '¡Nitro!', '#9ad8ff');
    // Ignition: a sonic ring and a flash behind the plane.
    VFX.explosion(s.fx, s.plane.x - Math.cos(s.plane.rumbo) * 14, s.plane.y - Math.sin(s.plane.rumbo) * 14, 1.2, { quieto: still || s.calma, color: 'humo' });
    return true;
  }
  const onHide = () => {
    if (document.visibilityState !== 'hidden') return;
    save();
    // Keys released while the tab was hidden never send their «up».
    onBlur();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', save);
  const onBlur = () => {
    keys.clear();
    // Buttons held when the window lost focus (Alt+Tab with the mouse pressed, a finger on a
    // touch button) never send their «up»: release them, but keep x/y/gas (they refresh on move).
    touch.gun = false; touch.flare = false; touch.bomb = false; touch.fire = false; touch.nuke = false;
    syncInput();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', onBlur);

  /** Steps the zoom: +1 out, -1 in, 0 cycles through every level. */
  function zoom(dir = 0) {
    const n = view.levels.length;
    view.zi = dir === 0 ? (view.zi + 1) % n : clamp(view.zi + dir, 0, n - 1);
    view.want = view.levels[view.zi];
    zoomSuave(() => fit());
    s.hudKey = '';
  }
  // Wheel/trackpad zoom: one step per ~60 px of accumulated scroll with a short cooldown, so a
  // two-finger swipe (dozens of tiny events plus inertia) doesn't run through every level at once.
  let ruedaAcc = 0, ruedaT = 0;
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) e.preventDefault(); // trackpad pinch / ctrl+wheel: game zoom, not page zoom
    if (s.mode !== 'play' || s.attract || s.paused || s.tienda) { ruedaAcc = 0; return; }
    const now = performance.now();
    if (now < ruedaT) return;
    // deltaMode 1 = lines (Firefox/Windows sends ±3): ~40 px per line; 2 = pages.
    const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    ruedaAcc += d;
    const umbral = e.ctrlKey ? 30 : 60; // the pinch sends small deltas
    if (Math.abs(ruedaAcc) < umbral) return;
    zoom(ruedaAcc > 0 ? 1 : -1);
    ruedaAcc = 0;
    ruedaT = now + 180;
  };
  box.addEventListener('wheel', onWheel, { passive: false });

  /* ── Loop ── */

  let raf = 0;
  let last = performance.now();
  /** The `q` quantile of the first `n` samples of `a` (sorted in a scratch array, nothing allocated). */
  function cuantil(a: Float32Array, n: number, q: number) {
    const tmp = calidad.tmp;
    for (let i = 0; i < tmp.length; i++) tmp[i] = i < n ? a[i] : Infinity;
    tmp.sort();
    return tmp[Math.min(n - 1, Math.floor(n * q))];
  }
  /*
   * Quality governor (all devices; phones are the ones that need it): the last
   * ~2 s of frames, in a ring, while a game is really being flown. Twice a
   * second it looks at the p90 frame interval:
   *  - over 21 ms (more than 1 frame in 10 missed a 60 Hz beat): one step
   *    lighter (see NIVELES), 2 s after the last change at the earliest (1 s
   *    when it's far over);
   *  - steady (p90 under 18 ms) with the frame's own work well under budget
   *    (p90 under 8 ms) for 8 s: one step back up.
   * Hysteresis so it never see-saws: if a step up doesn't hold for 15 s, that
   * step is off limits for 30 s, then 60 s, 120 s… (a GPU-bound phone reports
   * little work but still misses frames).
   */
  function gobernar(now: number, ms: number, trabajo: number) {
    const c = calidad;
    if (c.fijo >= 0) {
      if (c.fijo !== c.fijoVisto) aplicarCalidad(c.fijo);
      c.fijoVisto = c.fijo;
      return;
    }
    c.fijoVisto = -1;
    if (c.nivel < c.piso) aplicarCalidad(c.piso);
    if (s.mode !== 'play' || s.paused || s.attract || s.transT > 0 || document.visibilityState !== 'visible' || ms > 250) {
      c.n = c.i = 0;
      return;
    }
    c.iv[c.i] = ms;
    c.tr[c.i] = trabajo;
    c.i = (c.i + 1) % N_MUESTRAS;
    if (c.n < N_MUESTRAS) c.n++;
    if (c.n < 60 || now - c.evalT < 500) return;
    c.evalT = now;
    const p90 = cuantil(c.iv, c.n, 0.9);
    c.trabajoP90 = cuantil(c.tr, c.n, 0.9);
    const tope = view.touch ? NIVELES.length - 1 : NIVELES.length - 2;
    // (Far over budget, 1 frame in 10 over 33 ms: step down again sooner.)
    if (p90 > 21 && c.nivel < tope && now - c.cambioT > (p90 > 33 ? 1000 : 2000)) {
      if (now - c.subidaT < 15000) {
        c.bloqueo[c.nivel] = now + c.espera;
        c.espera = Math.min(c.espera * 2, 600000);
      }
      aplicarCalidad(c.nivel + 1);
      c.cambioT = now;
      c.n = c.i = 0;
    } else if (c.nivel > c.piso && p90 < 18 && c.trabajoP90 < 8 && now - c.cambioT > 8000 && now > c.bloqueo[c.nivel - 1]) {
      aplicarCalidad(c.nivel - 1);
      c.cambioT = c.subidaT = now;
      c.n = c.i = 0;
    } else if (!c.medio && view.touch && c.nivel >= tope && p90 > 24 && now - c.cambioT > 3000) {
      // Already at the lightest step and still late: 30 fps.
      c.medio = true;
      c.cambioT = now;
      c.n = c.i = 0;
    } else if (c.medio && c.trabajoP90 < 7 && now - c.cambioT > 10000) {
      // A frame's work now fits well inside 1/60 s: back to 60.
      c.medio = false;
      c.cambioT = now;
      c.n = c.i = 0;
    }
  }
  /*
   * Frame rate cap. rAF follows the screen: 120 Hz (and the Android app asks for the
   * panel's top rate) would draw twice as often as 60 for the same game, and a phone
   * that can't keep up would lose canvas resolution chasing it. On touch screens the
   * game draws at most at 60 fps (every 2nd refresh at 120 Hz, the physics runs in its
   * own fixed steps either way), at 30 in `calidad.medio`. The refresh interval is
   * estimated from the raw callbacks (a low quantile: our own slow frames don't count).
   */
  const RAW = new Float32Array(32);
  let rawI = 0, rawN = 0, rawPrev = 0, refresco = 1000 / 60, cuentaCuadro = 0;
  function saltarCuadro(now: number): boolean {
    if (rawPrev) {
      const d = now - rawPrev;
      if (d > 2 && d < 60) {
        RAW[rawI] = d;
        rawI = (rawI + 1) & 31;
        if (rawN < 32) rawN++;
        if (rawI === 0) refresco = cuantil(RAW, rawN, 0.25);
      }
    }
    rawPrev = now;
    const objetivo = calidad.medio ? 1000 / 30 : view.touch ? 1000 / 60 : 0;
    const cada = objetivo ? Math.max(1, Math.round(objetivo / Math.max(4, refresco))) : 1;
    if (cada === 1) {
      cuentaCuadro = 0;
      return false;
    }
    return ++cuentaCuadro % cada !== 0;
  }
  /** The frame before's own work (ms): the governor and the sky painted ahead look at it. */
  let trabajo = 0;
  /** Last frames' intervals and work (ms), always on: for the ?rendimiento overlay. */
  const MED = { iv: new Float32Array(90), tr: new Float32Array(90), i: 0, n: 0 };
  let precalT = 0;
  /** Saving (JSON + localStorage, a few ms on a phone) waits for a quiet moment. */
  const enReposo = (fn: () => void) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => fn(), { timeout: 2000 });
    else fn();
  };
  let antesCuadro = performance.now();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (saltarCuadro(now)) return;
    const t0 = performance.now();
    gobernar(now, now - last, trabajo);
    // Frame pacing: a late frame moves the world at most 50 ms (no jump after a
    // stall: the game slows for that frame instead), in substeps of ≤ 1/120 s.
    let dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    if (s.hitStop > 0) {
      // Hit-stop: a quarter-speed blink after a kill.
      s.hitStop -= dt;
      dt *= 0.25;
    } else if (s.slowT > 0) {
      // Slow motion when the plane is lost.
      s.slowT -= dt;
      dt *= 0.35;
    }
    const dtCuadro = dt;
    if (!s.paused) {
      s.comboT = Math.max(0, s.comboT - dt);
      // Small fixed-ish substeps keep fast missiles from tunnelling. A frame is
      // never exactly 1/60 or 1/120 s (16.7–16.8 ms): the tolerance keeps the
      // jitter from adding a whole extra substep (3 instead of 2 at 60 Hz, 2
      // instead of 1 at 120 Hz).
      const n = Math.max(1, Math.ceil(dt * 120 - 0.1));
      dt /= n;
      for (let i = 0; i < n; i++) step(dt);
    }
    draw();
    // Paint the coming skies ahead (fondo.ts; whole tasks of a few ms each):
    // freely in menus and pauses, under the curtain between maps, one task a
    // frame while a new hour waits for its sky, and otherwise only when the
    // frame has room to spare, a few times a second.
    if (s.mode !== 'play' || s.paused) precalentarFondo(4);
    else if (s.attract) precalentarFondo(2);
    else if (s.transT > 0 || temaVisto !== temaQuiere) precalentarFondo(0);
    else if (now - precalT > 250 && calidad.trabajoP90 < 6 && fondoPendiente()) {
      precalT = now;
      precalentarFondo(0);
    }
    pintarArmas();
    s.hudT -= dtCuadro;
    if (s.hudT <= 0) {
      s.hudT = 0.08;
      hud();
      engines();
      actualizarPedidoFondo();
      s.saveT -= 0.08;
      if (s.saveT <= 0) {
        s.saveT = 5;
        enReposo(save);
      }
    }
    trabajo = performance.now() - t0;
    MED.iv[MED.i] = now - antesCuadro;
    MED.tr[MED.i] = trabajo;
    MED.i = (MED.i + 1) % 90;
    if (MED.n < 90) MED.n++;
    antesCuadro = now;
  };
  raf = requestAnimationFrame(frame);

  if (import.meta.env.DEV || import.meta.env.VITE_PRUEBAS === "1") (window as unknown as { __vuelo: unknown }).__vuelo = { s, input, view, fit, zoom, calidad, MED, nuevoCaza, start, nextWave, presion, poder, step, draw, LT, JF, HG, cambiarMapa, prepararTormenta, cambiarAvion, impactoBomba, hurtFighter, MS, GR, G, AE, CZ, FA, AB, ground, abatirAereo, hurtCar, spawnAir, A, AD, drawPlaneGiro, mar, AG, blast };

  return {
    start,
    demo,
    attract,
    /** The touch keys' column: the engine paints each weapon's cooldown on it (see pintarArmas). */
    setArmasEl(el: HTMLElement | null) {
      armasEl = el;
      for (const k in armasPrev) delete armasPrev[k];
    },
    /** Touch controls write here; the keyboard is merged in. */
    /** The difficulty dial right now: 1 on wave 1 with a bare plane … PRESION_MAX (see `factorPresion`). */
    presion,
    /** The upgrade shop on the end-of-wave card. */
    mejorar(k: Mejorable) {
      const ok = mejorar(k);
      s.hudKey = '';
      return ok;
    },
    cerrarTienda() {
      s.tienda = false;
      s.hudKey = '';
    },
    /** The hangar on the end-of-wave card: another plane and/or bomb load. */
    elegirAvion(id: ModeloAvion, bomba?: BombaTipo) {
      return cambiarAvion(id, bomba);
    },
    /** Super nitro from a double tap on the sky (phones). */
    nitro() {
      return startNitro();
    },
    touch(t: Partial<typeof touch>) {
      if (t.gas === 1 && touch.gas !== 1) tapAccel();
      Object.assign(touch, t);
      syncInput();
    },
    /** «Menos movimiento»: no shake, no hit-stop or slow motion, softer flashes. */
    setCalma(on: boolean) {
      s.calma = on;
    },
    /** «Modo GORE»: blood and mice blown to pieces. Off clears whatever is on screen. */
    setGore(on: boolean) {
      s.gore = on;
      if (!on) GR.limpiar(s.sangre);
      else AB.precalentarLamentos();
    },
    setPaused(p: boolean) {
      s.paused = p;
      if (p) AB.detener();
      if (p) S.callar();
      if (p) S.silenciarMotores();
      // Gore mode: bake the mice's cries once the audio is awake (a few at a time).
      if (!p && s.gore) window.setTimeout(() => AB.precalentarLamentos(), 900);
      if (p) {
        // Nothing stays held across a pause: fingers lifted while paused never send their «up».
        Object.assign(touch, { x: 0, y: 0, gas: 0, fire: false, bomb: false, flare: false, gun: false, nuke: false, tonel: false });
        turn = 0;
        onBlur();
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      s.gen++;
      save();
      S.pararMotores();
      AB.detener();
      callarJuegoSi(null);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
      box.removeEventListener('wheel', onWheel);
    },
    zoom,
    /** Cycles the sky: auto → día → tarde → noche. */
    cycleSky() {
      const order: (Theme | 'auto')[] = ['auto', 'dia', 'tarde', 'noche'];
      s.themePick = order[(order.indexOf(s.themePick) + 1) % order.length];
      s.hudKey = '';
    },
    /** Touch screens lift the ground above the on-screen buttons. */
    /** Touch turning: +1 turns the nose counterclockwise, -1 clockwise, 0 lets go. */
    /** Tilt («volante»): a graded turn, -1…1 (0 lets go). */
    girar(k: number) {
      const v = clamp(k, -1, 1);
      turn = Math.abs(v) < 0.08 ? 0 : v;
      if (!turn) {
        touch.x = touch.y = 0;
        syncInput();
      }
    },
    /**
     * «Tocar»: fly towards a point on screen (CSS px inside the canvas), or let go with null.
     * The nose is steered at the finger, as if pointing with the arrow keys.
     */
    apuntar(px: number | null, py = 0) {
      if (px === null) {
        touch.x = touch.y = 0;
        syncInput();
        return;
      }
      const p = s.plane;
      const vx = px / view.s - (p.x - s.camX);
      const vy = toS(p.y) - py / view.s;
      const d = hyp(vx, vy);
      if (d < 6) return;
      turn = 0;
      touch.x = vx / d;
      touch.y = vy / d;
      syncInput();
    },
    /** Live numbers for the ?rendimiento overlay (cheap: read twice a second). */
    rendimiento() {
      const n = MED.n || 1;
      const orden = (a: Float32Array) => Array.from(a.subarray(0, n)).sort((x, y) => x - y);
      const iv = orden(MED.iv), tr = orden(MED.tr);
      const media = iv.reduce((x, y) => x + y, 0) / n;
      return {
        fps: Math.round(1000 / Math.max(1, media)),
        p90: Math.round(iv[Math.floor(n * 0.9)] ?? 0),
        peor: Math.round(iv[n - 1] ?? 0),
        trabajo: Math.round((tr[Math.floor(n * 0.9)] ?? 0) * 10) / 10,
        calidad: `${calidad.nivel}/${NIVELES.length - 1}${calidad.medio ? ' · 30 fps' : ''}`,
        pantalla: `${Math.round(1000 / refresco)} Hz`,
        lienzo: `${canvas.width}×${canvas.height}`,
        vista: `${view.vw}×${view.vh} @${view.s.toFixed(2)}`,
        dpr: Math.round((window.devicePixelRatio || 1) * 100) / 100,
      };
    },
    /** Auto zoom by speed on/off. */
    setZoomAuto(on: boolean) {
      view.autoOn = on;
      if (!on && view.auto) {
        view.auto = 0;
        fit();
      }
    },
    /** PC mouse mode on/off: the nose follows the cursor (`ratonEn`) and Space becomes the bomb key. */
    setModoRaton(on: boolean) {
      modoRaton = on;
      if (!on && raton) {
        raton = null;
        touch.x = touch.y = 0;
        syncInput();
      }
    },
    /** The cursor over the canvas (CSS px), or null when it leaves. */
    ratonEn(px: number | null, py = 0) {
      if (!modoRaton) return;
      if (px === null) {
        raton = null;
        touch.x = touch.y = 0;
        syncInput();
        return;
      }
      raton = { x: px, y: py };
    },
    steer(dir: number) {
      turn = Math.sign(dir);
      if (!turn) {
        touch.x = touch.y = 0;
        syncInput();
      }
    },
    setTouch(t: boolean) {
      // On a phone the camera starts closer than on a computer (about 1.6 CSS px per art
      // pixel: one step farther than the old 2, a little more sky around the plane).
      if (t && !view.touch) {
        view.want = Math.max(view.want, 1.6);
        fit();
      }
      view.touch = t;
      s.autoGun = t && autoGunPref;
      // Phones never start sharper than 2 canvas px per CSS px (see NIVELES).
      calidad.piso = t ? 1 : 0;
      aplicarCalidad(calidad.nivel);
    },
    /** Phones: whether the machine gun fires by itself (the gun button always works). */
    setAutoGun(on: boolean) {
      autoGunPref = on;
      s.autoGun = view.touch && on;
    },
    /** Height in CSS px of the HUD bar along the top, so the radar sits below it. */
    setArriba(px: number) {
      view.arriba = Math.max(0, px);
    },
    /** Phones: CSS px covered by the thumb buttons along the right edge (the camera frames the rest). */
    setDerecha(px: number) {
      view.derecha = Math.max(0, px);
    },
    /** Phones: top-right corner (CSS px) of the radar's slot in the HUD bar, or null. */
    setRadar(r: { x: number; y: number } | null) {
      view.radar = r;
    },
  };
}

export { A as dibujo };
