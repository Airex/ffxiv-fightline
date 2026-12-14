/**
 * The dance of job icons in the corner of the home page: a party of eight that moves
 * between raid formations on a beat, and hides behind the command bar between its outings.
 * Framework free, so it can be tested on its own.
 *
 * Slots are always in party order: tank, tank, healer, healer, melee, melee, ranged, caster.
 * Points are in percent of the stage, so the dance scales with the room it has.
 */

export const PARTY_SIZE = 8;

/** How a dancer moves on the beat while the party holds a formation. */
export type DanceMove =
  | "bounce" | "jump" | "spin" | "sway" | "pulse"
  | "stomp" | "wiggle" | "cheer" | "glide" | "kick" | "twist";

export interface DancePoint {
  x: number;
  y: number;
}

export interface Formation {
  name: string;
  move: DanceMove;
  /** One point per slot. */
  points: DancePoint[];
  /** Per slot, how far behind the beat the dancer moves, in beats (0 = on the beat). */
  phases: number[];
}

export interface PartyPools<T> {
  tanks: T[];
  healers: T[];
  melee: T[];
  ranged: T[];
  casters: T[];
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Points on an ellipse, the first one at the top, going clockwise. */
export function ring(cx: number, cy: number, rx: number, ry: number, count: number, startDeg = -90): DancePoint[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = ((startDeg + (360 / count) * i) * Math.PI) / 180;
    return { x: round(cx + rx * Math.cos(angle)), y: round(cy + ry * Math.sin(angle)) };
  });
}

/** The classic heart curve, sampled at eight points and fitted into the box. */
function heart(): DancePoint[] {
  const raw = Array.from({ length: PARTY_SIZE }, (_, i) => {
    const t = (2 * Math.PI * i) / PARTY_SIZE;
    return {
      x: 16 * Math.sin(t) ** 3,
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
    };
  });
  return fit(raw, 18, 82, 14, 88);
}

/** Scales points so they fill the box given in percent. */
function fit(points: DancePoint[], x0: number, x1: number, y0: number, y1: number): DancePoint[] {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return points.map(p => ({
    x: round(x0 + ((p.x - minX) / (maxX - minX || 1)) * (x1 - x0)),
    y: round(y0 + ((p.y - minY) / (maxY - minY || 1)) * (y1 - y0)),
  }));
}

/** Two groups of four: tank, healer and two DPS each. */
function lightParties(): DancePoint[] {
  const left = ring(25, 50, 11, 20, 4, -45);
  const right = ring(75, 50, 11, 20, 4, -45);
  // slots: T1 T2 H1 H2 M1 M2 R C -> group 1 = T1 H1 M1 R, group 2 = T2 H2 M2 C
  return [left[0], right[0], left[1], right[1], left[2], right[2], left[3], right[3]];
}

/** A figure eight lying down, eight points round it; shifted so none falls on the crossing. */
function infinity(): DancePoint[] {
  const raw = Array.from({ length: PARTY_SIZE }, (_, i) => {
    const t = (2 * Math.PI * i) / PARTY_SIZE + Math.PI / 8;
    const d = 1 + Math.sin(t) ** 2;
    return { x: Math.cos(t) / d, y: (Math.sin(t) * Math.cos(t)) / d };
  });
  return fit(raw, 8, 92, 18, 82);
}

/** The party behind its tanks: tanks up front, the rest on an arc at the back. */
function tankBuster(): DancePoint[] {
  const arc = [12, 40, 68, 112, 140, 168].map(deg => {
    const angle = (deg * Math.PI) / 180;
    return { x: round(50 + 43 * Math.cos(angle)), y: round(38 + 52 * Math.sin(angle)) };
  });
  // slots: T1 T2 H1 H2 M1 M2 R C: healers at the ends of the arc, DPS in the middle
  return [{ x: 38, y: 14 }, { x: 62, y: 14 }, arc[0], arc[5], arc[1], arc[4], arc[2], arc[3]];
}

const ON_BEAT = Array<number>(PARTY_SIZE).fill(0);
const ALTERNATE = Array.from({ length: PARTY_SIZE }, (_, i) => (i % 2) / 2);

export const FORMATIONS: Formation[] = [
  { name: "stack", move: "jump", points: ring(50, 52, 9, 13, PARTY_SIZE), phases: ON_BEAT },
  { name: "spread", move: "spin", points: ring(50, 50, 38, 36, PARTY_SIZE), phases: ON_BEAT },
  { name: "lightParties", move: "bounce", points: lightParties(), phases: [0, 0.5, 0, 0.5, 0, 0.5, 0, 0.5] },
  {
    name: "conga",
    move: "bounce",
    points: Array.from({ length: PARTY_SIZE }, (_, i) => ({
      x: round(8 + (84 / (PARTY_SIZE - 1)) * i),
      y: round(62 - 26 * Math.sin((Math.PI * i) / (PARTY_SIZE - 1))),
    })),
    phases: Array.from({ length: PARTY_SIZE }, (_, i) => i / PARTY_SIZE),
  },
  {
    name: "rows",
    move: "sway",
    points: [
      { x: 38, y: 18 }, { x: 62, y: 18 },
      { x: 28, y: 84 }, { x: 72, y: 84 },
      { x: 14, y: 50 }, { x: 38, y: 50 }, { x: 62, y: 50 }, { x: 86, y: 50 },
    ],
    phases: [0, 0, 0.5, 0.5, 0, 0, 0, 0],
  },
  { name: "heart", move: "pulse", points: heart(), phases: ON_BEAT },
  {
    // four towers, each soaked by a pair: T1+M1, T2+M2, H1+R, H2+C
    name: "towers",
    move: "stomp",
    points: [
      { x: 13, y: 20 }, { x: 73, y: 20 },
      { x: 13, y: 80 }, { x: 73, y: 80 },
      { x: 27, y: 20 }, { x: 87, y: 20 },
      { x: 27, y: 80 }, { x: 87, y: 80 },
    ],
    phases: [0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0],
  },
  {
    // the eight waymarks of an arena: tanks north and south, healers west and east
    name: "square",
    move: "wiggle",
    points: [
      { x: 50, y: 12 }, { x: 50, y: 88 },
      { x: 12, y: 50 }, { x: 88, y: 50 },
      { x: 12, y: 12 }, { x: 88, y: 12 }, { x: 88, y: 88 }, { x: 12, y: 88 },
    ],
    phases: [0, 0, 0.5, 0.5, 0.25, 0.25, 0.75, 0.75],
  },
  { name: "tankBuster", move: "cheer", points: tankBuster(), phases: [0, 0, 0.5, 0.5, 0.25, 0.25, 0.75, 0.75] },
  {
    // a flying V: tanks at the tip, healers at the back
    name: "chevron",
    move: "glide",
    points: [
      { x: 40, y: 14 }, { x: 60, y: 14 },
      { x: 10, y: 86 }, { x: 90, y: 86 },
      { x: 30, y: 38 }, { x: 70, y: 38 }, { x: 20, y: 62 }, { x: 80, y: 62 },
    ],
    phases: [0, 0, 0.75, 0.75, 0.25, 0.25, 0.5, 0.5],
  },
  {
    // a zigzag line: every other dancer kicks on the off-beat
    name: "kickline",
    move: "kick",
    points: Array.from({ length: PARTY_SIZE }, (_, i) => ({
      x: round(8 + (84 / (PARTY_SIZE - 1)) * i),
      y: i % 2 ? 66 : 34,
    })),
    phases: ALTERNATE,
  },
  {
    name: "infinity",
    move: "twist",
    points: infinity(),
    phases: Array.from({ length: PARTY_SIZE }, (_, i) => i / PARTY_SIZE),
  },
];

// ---- hiding behind the command bar ----------------------------------------------------------

/** A box on the page in px, as getBoundingClientRect gives it. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A point on the page in px. */
export interface PixelPoint {
  x: number;
  y: number;
}

/** Where a peeking dancer shows: its upper half over the top edge, or half out of the right end. */
export type PeekSide = "top" | "end";

/** The hide spots spread along the bar, from this share of its width to that one. */
const HIDE_FROM = 0.12;
const HIDE_TO = 0.88;
/** The line-up starts this far right of the bar's end; its dancers stand this share of an icon apart. */
const QUEUE_GAP = 8;
const QUEUE_STEP = 0.75;

/**
 * A dancer's point, in percent of its frame, from the place of its icon's center on the page.
 * A dancer's frame is the stage inset by half an icon on each side, so 0% and 100% keep the icon
 * on the stage; places off the stage give percents below 0 or above 100.
 */
export function toStagePoint(at: PixelPoint, stage: Rect, icon: number): DancePoint {
  return {
    x: ((at.x - stage.left - icon / 2) / (stage.width - icon)) * 100,
    y: ((at.y - stage.top - icon / 2) / (stage.height - icon)) * 100,
  };
}

/** The place on the page of the icon's center of a dancer at this point; see toStagePoint. */
export function toPixels(point: DancePoint, stage: Rect, icon: number): PixelPoint {
  return {
    x: stage.left + icon / 2 + (point.x / 100) * (stage.width - icon),
    y: stage.top + icon / 2 + (point.y / 100) * (stage.height - icon),
  };
}

/**
 * Spots behind the bar, left to right, where the icons are wholly covered: spread along the
 * bar's width at its vertical middle, and kept as far from its ends as from its top and bottom.
 */
export function hideSpots(bar: Rect, stage: Rect, icon: number, count: number): DancePoint[] {
  const margin = icon / 2 + Math.max(0, (bar.height - icon) / 2);
  const low = bar.left + margin;
  const high = bar.left + bar.width - margin;
  const y = bar.top + bar.height / 2;
  return Array.from({ length: count }, (_, i) => {
    const share = count > 1 ? HIDE_FROM + ((HIDE_TO - HIDE_FROM) * i) / (count - 1) : 0.5;
    const x = low > high ? bar.left + bar.width / 2 : Math.min(high, Math.max(low, bar.left + bar.width * share));
    return toStagePoint({ x, y }, stage, icon);
  });
}

/** Where a dancer hidden at the spot peeks out: the icon's center on the bar's top edge or right end. */
export function peekSpot(spot: DancePoint, side: PeekSide, bar: Rect, stage: Rect, icon: number): DancePoint {
  const at = toPixels(spot, stage, icon);
  return toStagePoint(side === "top" ? { x: at.x, y: bar.top } : { x: bar.left + bar.width, y: at.y }, stage, icon);
}

/**
 * A short line-up just right of the bar's end, at its height, nearest the bar first: the party
 * waits there before it slips behind the bar, and comes out there before it dances.
 */
export function queueSpots(bar: Rect, stage: Rect, icon: number, count: number): DancePoint[] {
  const first = bar.left + bar.width + QUEUE_GAP + icon / 2;
  const y = bar.top + bar.height / 2;
  return Array.from({ length: count }, (_, i) => toStagePoint({ x: first + i * icon * QUEUE_STEP, y }, stage, icon));
}

/** A formation other than the current one, picked at random. */
export function nextFormation(current: number, count: number, random: () => number = Math.random): number {
  if (count < 2) {
    return 0;
  }
  const step = 1 + Math.floor(random() * (count - 1));
  return (current + step) % count;
}

/** A few distinct items of the pool, in random order. */
export function pick<T>(pool: T[], count: number, random: () => number = Math.random): T[] {
  const rest = [...pool];
  const out: T[] = [];
  while (out.length < count && rest.length) {
    out.push(rest.splice(Math.floor(random() * rest.length), 1)[0]);
  }
  return out;
}

export interface Swap<T> {
  slot: number;
  job: T;
}

/**
 * Party swaps: up to `count` dancers, each replaced by a job of its own role that is not in
 * the party yet. `sameRole` gives the jobs that may stand in for a job. Fewer swaps, or none,
 * when no role has a job to spare.
 */
export function pickSwaps<T>(party: T[], sameRole: (job: T) => T[], count: number, random: () => number = Math.random): Swap<T>[] {
  const taken = new Set(party);
  const swaps: Swap<T>[] = [];
  for (const slot of pick(party.map((_, i) => i), party.length, random)) {
    if (swaps.length >= count) {
      break;
    }
    const candidates = sameRole(party[slot]).filter(j => !taken.has(j));
    if (candidates.length) {
      const job = pick(candidates, 1, random)[0];
      taken.add(job);
      swaps.push({ slot, job });
    }
  }
  return swaps;
}

/**
 * A standard party in slot order: two tanks, two healers, two melee, a ranged and a caster.
 * A role with too few jobs is filled from the other DPS, so the party stays eight when it can.
 */
export function pickParty<T>(pools: PartyPools<T>, random: () => number = Math.random): T[] {
  const tanks = pick(pools.tanks, 2, random);
  const healers = pick(pools.healers, 2, random);
  const melee = pick(pools.melee, 2, random);
  const ranged = pick(pools.ranged, 1, random);
  const casters = pick(pools.casters, 1, random);
  const dps = [...melee, ...ranged, ...casters];
  const spare = [...pools.melee, ...pools.ranged, ...pools.casters].filter(j => !dps.includes(j));
  dps.push(...pick(spare, 4 - dps.length, random));
  return [...tanks, ...healers, ...dps].slice(0, PARTY_SIZE);
}
