import { defaultSettings, PrepullStep, RotationDoc, RotationJob, RotationSettings, RotationStats, RotationStep } from "./model";
import { cleanCustomBuff, isCustom, partyBuff } from "./partyBuffs";

/*
  Keeping and sharing rotations.

  A rotation lives in the browser's storage, and travels in a link as text: its steps packed
  small, its settings only where they differ from the defaults. Nothing goes to the server.
  A link can come from anyone, so whatever is read goes through `cleanRotation` first, which
  keeps only what a rotation can hold, within sane limits.
*/

/** Where the rotations of this browser are kept. */
export const ROTATIONS_KEY = "rotations";

export const MAX_STEPS = 3000;
export const MAX_PREPULL = 20;
export const MAX_NAME = 80;
export const MIN_FIGHT = 10;
export const MAX_FIGHT = 1800;
/** How long before the pull an action can be placed. */
export const MAX_PREPULL_TIME = 30;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const numberOr = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

function cleanStep(raw: unknown, job: RotationJob): RotationStep | null {
  // an id the job does not have is kept (the page marks it), a value that is no id is not
  if (!isObject(raw) || typeof raw.a !== "number" || !Number.isInteger(raw.a) || Math.abs(raw.a) > 1e7) {
    return null;
  }
  const step: RotationStep = { a: raw.a };
  const options = job.byId.get(raw.a)?.options || [];
  if (isObject(raw.o)) {
    for (const option of options) {
      const value = raw.o[option.key];
      // only what differs from the default is kept
      if (typeof value === "boolean" && value !== option.default) {
        step.o = { ...step.o, [option.key]: value };
      }
    }
  }
  return step;
}

export function cleanSettings(raw: unknown, job: RotationJob): RotationSettings {
  const base = defaultSettings(job);
  if (!isObject(raw)) {
    return base;
  }
  const stats = { ...base.stats };
  if (isObject(raw.stats)) {
    for (const key of Object.keys(stats) as (keyof RotationStats)[]) {
      stats[key] = Math.round(numberOr(raw.stats[key], stats[key], 0, 99999));
    }
  }
  const fight = numberOr(raw.fight, base.fight, MIN_FIGHT, MAX_FIGHT);
  const potion = job.potions.some((p) => p.id === raw.potion) ? (raw.potion as number) : base.potion;
  const party = (Array.isArray(raw.party) ? raw.party : [])
    .filter(isObject)
    // a buff of the catalogue, or one of the user's own with its definition
    .filter((b) => typeof b.buff === "string" && (partyBuff(b.buff) || (isCustom(b.buff) && b.buff.length < 20 && isObject(b.custom))))
    .slice(0, 40)
    .map((b) => {
      const key = b.buff as string;
      const delays = (Array.isArray(b.delays) ? b.delays : []).slice(0, 30).map((d) => Math.round(numberOr(d, 0, 0, 600) * 10) / 10);
      return {
        buff: key,
        first: numberOr(b.first, partyBuff(key)?.first ?? 0, 0, MAX_FIGHT),
        ...(b.off === true ? { off: true } : {}),
        ...(delays.some((d) => d > 0) ? { delays } : {}),
        ...(isCustom(key) ? { custom: cleanCustomBuff(b.custom as object, "Buff") } : {}),
      };
    });
  const downtime = (Array.isArray(raw.downtime) ? raw.downtime : [])
    .filter((d): d is unknown[] => Array.isArray(d) && d.length === 2 && d.every((v) => typeof v === "number" && Number.isFinite(v)))
    .map((d) => [numberOr(d[0], 0, 0, MAX_FIGHT), numberOr(d[1], 0, 0, MAX_FIGHT)] as [number, number])
    .filter(([from, to]) => to > from)
    .slice(0, 30);
  return {
    fight,
    stats,
    partyBonus: typeof raw.partyBonus === "boolean" ? raw.partyBonus : base.partyBonus,
    lock: numberOr(raw.lock, base.lock, 0.3, 1.5),
    targets: Math.round(numberOr(raw.targets, base.targets, 1, 20)),
    potion,
    party: party.filter((b, i) => party.findIndex((o) => o.buff === b.buff) === i),
    downtime,
  };
}

/** A rotation from anything read from storage, a file or a link: what does not fit is left out. */
export function cleanRotation(raw: unknown, job: RotationJob): RotationDoc {
  const source = isObject(raw) ? raw : {};
  const steps = (Array.isArray(source.steps) ? source.steps : [])
    .slice(0, MAX_STEPS)
    .map((s) => cleanStep(s, job))
    .filter((s): s is RotationStep => !!s);
  const prepull = (Array.isArray(source.prepull) ? source.prepull : [])
    .slice(0, MAX_PREPULL)
    .map((s): PrepullStep | null => {
      const step = cleanStep(s, job);
      return step ? { ...step, at: numberOr((s as { at?: unknown }).at, -1, -MAX_PREPULL_TIME, 0) } : null;
    })
    .filter((s): s is PrepullStep => !!s);
  return {
    v: 1,
    job: job.job,
    name: typeof source.name === "string" ? source.name.trim().slice(0, MAX_NAME) : "",
    prepull,
    steps,
    loopStart: Math.round(numberOr(source.loopStart, steps.length, 0, steps.length)),
    settings: cleanSettings(source.settings, job),
  };
}

// ---------------------------------------------------------------- links

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** A rotation as it travels in a link. */
interface Packed {
  v: 1;
  j: string;
  n?: string;
  /** The actions used, each once. */
  t: number[];
  /** The steps: for each, the place of its action in `t`, as `w` characters. */
  s: string;
  w?: number;
  l: number;
  /** Before the pull: place in `t`, time in hundredths of a second. */
  p?: [number, number][];
  /** Options of steps: index (before the pull: -1 - index) to its options. */
  o?: Record<string, Record<string, boolean>>;
  /** Settings that are not the default. */
  x?: Partial<RotationSettings>;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): string {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** The rotation as the text of a link. */
export function packRotation(doc: RotationDoc, job: RotationJob): string {
  const table: number[] = [];
  const place = (action: number) => {
    let index = table.indexOf(action);
    if (index < 0) {
      index = table.push(action) - 1;
    }
    return index;
  };
  const places = doc.steps.map((s) => place(s.a));
  const prepull = doc.prepull.map((s): [number, number] => [place(s.a), Math.round(s.at * 100)]);
  const width = table.length > DIGITS.length ? 2 : 1;
  const digits = (n: number) => (width === 1 ? DIGITS[n] : DIGITS[Math.floor(n / DIGITS.length)] + DIGITS[n % DIGITS.length]);
  const options: Record<string, Record<string, boolean>> = {};
  doc.steps.forEach((s, i) => s.o && (options[i] = s.o));
  doc.prepull.forEach((s, i) => s.o && (options[-1 - i] = s.o));
  const defaults = defaultSettings(job);
  const settings: Partial<RotationSettings> = {};
  for (const key of Object.keys(defaults) as (keyof RotationSettings)[]) {
    if (JSON.stringify(doc.settings[key]) !== JSON.stringify(defaults[key])) {
      (settings as Record<string, unknown>)[key] = doc.settings[key];
    }
  }
  const packed: Packed = {
    v: 1,
    j: doc.job,
    ...(doc.name ? { n: doc.name } : {}),
    t: table,
    s: places.map(digits).join(""),
    ...(width > 1 ? { w: width } : {}),
    l: doc.loopStart,
    ...(prepull.length ? { p: prepull } : {}),
    ...(Object.keys(options).length ? { o: options } : {}),
    ...(Object.keys(settings).length ? { x: settings } : {}),
  };
  return toBase64Url(JSON.stringify(packed));
}

function readPacked(text: string): Packed | null {
  try {
    const packed = JSON.parse(fromBase64Url(text));
    return isObject(packed) && packed.v === 1 && typeof packed.j === "string" ? (packed as unknown as Packed) : null;
  } catch {
    return null;
  }
}

/** The job of the rotation in a link's text, or null when the text is not one. */
export function packedJob(text: string): string | null {
  return readPacked(text)?.j ?? null;
}

/** The rotation of a link's text, or null when it cannot be read or is for another job. */
export function unpackRotation(text: string, job: RotationJob): RotationDoc | null {
  const packed = readPacked(text);
  if (!packed || packed.j !== job.job || !Array.isArray(packed.t) || typeof packed.s !== "string") {
    return null;
  }
  const width = packed.w === 2 ? 2 : 1;
  const steps: unknown[] = [];
  for (let i = 0; i + width <= packed.s.length && steps.length < MAX_STEPS; i += width) {
    let place = 0;
    for (let k = 0; k < width; k++) {
      place = place * DIGITS.length + DIGITS.indexOf(packed.s[i + k]);
    }
    steps.push({ a: packed.t[place], o: isObject(packed.o) ? packed.o[steps.length] : undefined });
  }
  const prepull = (Array.isArray(packed.p) ? packed.p : [])
    .filter((p) => Array.isArray(p))
    .map((p, i) => ({ a: packed.t[p[0]], at: typeof p[1] === "number" ? p[1] / 100 : -1, o: isObject(packed.o) ? packed.o[-1 - i] : undefined }));
  const settings = { ...defaultSettings(job), ...(isObject(packed.x) ? packed.x : {}) };
  return cleanRotation({ name: packed.n, steps, prepull, loopStart: packed.l, settings }, job);
}

// ---------------------------------------------------------------- the browser's list

export interface SavedRotation {
  id: string;
  name: string;
  job: string;
  /** When it was last saved, in milliseconds since 1970. */
  modified: number;
  doc: RotationDoc;
}

export interface RotationLibrary {
  version: 1;
  items: SavedRotation[];
}

/** The part of the local storage the list needs. */
export interface RotationStore {
  getObject<T>(key: string): T;
  setObject(key: string, value: object): void;
}

export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return c?.randomUUID ? c.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The list as stored, whatever is stored: an entry that cannot be read is left out. */
export function readLibrary(raw: unknown): RotationLibrary {
  if (!isObject(raw) || !Array.isArray(raw.items)) {
    return { version: 1, items: [] };
  }
  const items = raw.items
    .filter(isObject)
    .filter((i) => typeof i.id === "string" && typeof i.job === "string" && isObject(i.doc))
    .map((i) => ({
      id: i.id as string,
      name: typeof i.name === "string" ? i.name.slice(0, MAX_NAME) : "",
      job: i.job as string,
      modified: numberOr(i.modified, 0, 0, Number.MAX_SAFE_INTEGER),
      // cleaned against its job when it is opened
      doc: i.doc as unknown as RotationDoc,
    }));
  return { version: 1, items };
}

export function loadLibrary(store: RotationStore): RotationLibrary {
  return readLibrary(store.getObject<unknown>(ROTATIONS_KEY));
}

export function saveLibrary(store: RotationStore, library: RotationLibrary): void {
  store.setObject(ROTATIONS_KEY, library);
}

/** The list with `doc` saved under `id`: over the entry with that id, or as a new one. Newest first. */
export function withSaved(library: RotationLibrary, id: string, doc: RotationDoc, now = Date.now()): RotationLibrary {
  const item: SavedRotation = { id, name: doc.name, job: doc.job, modified: now, doc };
  return { version: 1, items: [item, ...library.items.filter((i) => i.id !== id)] };
}

export function withoutSaved(library: RotationLibrary, id: string): RotationLibrary {
  return { version: 1, items: library.items.filter((i) => i.id !== id) };
}
