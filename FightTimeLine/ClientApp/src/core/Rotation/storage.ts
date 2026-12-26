import { cleanGear } from "../GearSet";
import { defaultSettings, LATE_WEAVE, PrepullStep, RotationDoc, RotationJob, RotationSettings, RotationStats, RotationStep } from "./model";
import { cleanCustomBuff, isCustom, partyBuff } from "./partyBuffs";
import { isObject, MAX_NAME, numberOr } from "./library";

/*
  Keeping and sharing rotations.

  A rotation lives in the browser's storage, and travels in a link as text: its steps packed
  small, its settings only where they differ from the defaults. Nothing goes to the server.
  A link can come from anyone, so whatever is read goes through `cleanRotation` first, which
  keeps only what a rotation can hold, within sane limits.
  The browser's list of rotations is in `library.ts`, passed on from here.
*/

export {
  loadLibrary, MAX_NAME, newId, readLibrary, ROTATIONS_KEY, saveLibrary, withoutSaved, withPublished, withSaved,
} from "./library";
export type { RotationLibrary, RotationStore, SavedRotation } from "./library";

export const MAX_STEPS = 3000;
export const MAX_PREPULL = 20;
export const MIN_FIGHT = 10;
export const MAX_FIGHT = 1800;
/** How long before the pull an action can be placed. */
export const MAX_PREPULL_TIME = 30;
/** The most characters of the rotation's notes, and of the note on one ability. */
export const ROTATION_NOTES_MAX = 10_000;
export const STEP_NOTE_MAX = 300;

/** A text cut at its limit; a character of two halves (an emoji) is not cut in the middle. */
const cutAt = (text: string, max: number): string => (text.length > max ? text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "") : text);

/** The rotation's notes as they are kept: "" for none. */
export const cleanNotes = (raw: unknown): string =>
  typeof raw === "string" ? cutAt(raw.replace(/\r\n?/g, "\n").trimEnd(), ROTATION_NOTES_MAX).trimEnd() : "";

/** The note on an ability as it is kept, on one line: "" for none. */
export const cleanStepNote = (raw: unknown): string =>
  typeof raw === "string" ? cutAt(raw.replace(/\s+/g, " ").trim(), STEP_NOTE_MAX).trimEnd() : "";

/** A step's hold (`RotationStep.t`) as it is kept: in hundredths, within the longest fight, or none. */
function cleanHold(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0 || raw > MAX_FIGHT) {
    return undefined;
  }
  const t = Math.round(raw * 100) / 100;
  return t > 0 ? t : undefined;
}

/** A step of the opener and loop; one before the pull (`prepull`) has no hold. */
function cleanStep(raw: unknown, job: RotationJob, prepull = false): RotationStep | null {
  // an id the job does not have is kept (the page marks it), a value that is no id is not
  if (!isObject(raw) || typeof raw.a !== "number" || !Number.isInteger(raw.a) || Math.abs(raw.a) > 1e7) {
    return null;
  }
  const step: RotationStep = { a: raw.a };
  const action = job.byId.get(raw.a);
  const options = action?.options || [];
  if (isObject(raw.o)) {
    for (const option of options) {
      const value = raw.o[option.key];
      // only what differs from the default is kept
      if (typeof value === "boolean" && value !== option.default) {
        step.o = { ...step.o, [option.key]: value };
      }
    }
    // a late weave, which only an ability of the opener and the loop has; off by default
    if (raw.o[LATE_WEAVE] === true && !prepull && action && !action.gcd) {
      step.o = { ...step.o, [LATE_WEAVE]: true };
    }
  }
  const hold = prepull ? undefined : cleanHold(raw.t);
  if (hold !== undefined) {
    step.t = hold;
  }
  // the log's step: only `true` says so
  if (raw.log === true) {
    step.log = true;
  }
  const note = cleanStepNote(raw.n);
  if (note) {
    step.n = note;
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
  const gear = cleanGear(raw.gear);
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
    ...(gear ? { gear } : {}),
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
      const step = cleanStep(s, job, true);
      return step ? { ...step, at: numberOr((s as { at?: unknown }).at, -1, -MAX_PREPULL_TIME, 0) } : null;
    })
    .filter((s): s is PrepullStep => !!s);
  const notes = cleanNotes(source.notes);
  return {
    v: 1,
    job: job.job,
    name: typeof source.name === "string" ? source.name.trim().slice(0, MAX_NAME) : "",
    prepull,
    steps,
    loopStart: Math.round(numberOr(source.loopStart, steps.length, 0, steps.length)),
    settings: cleanSettings(source.settings, job),
    ...(notes ? { notes } : {}),
    ...(source.fromPrivateReport === true ? { fromPrivateReport: true as const } : {}),
  };
}

// ---------------------------------------------------------------- links

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** A rotation as it travels in a link: without its notes and the notes on its abilities, which would make it too long. */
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
  /**
   * Holds of the steps (`RotationStep.t`), in step order, to a tenth of a second: for a step with
   * none `HOLD_NONE`; else two digits of `DIGITS`, the tenths since the hold before (0 to 409.5 s);
   * when that does not fit (it is less, or more), `HOLD_AT` and three digits, the tenths since the
   * pull. Absent when no step has a hold.
   */
  h?: string;
  /**
   * The steps that are the log's (`RotationStep.log`): runs of them, each as [first index, count].
   * An untouched import is one run, `[[0, steps]]`. Absent when none is.
   */
  g?: [number, number][];
  /** The steps before the pull that are the log's: their indexes. Absent when none is. */
  gp?: number[];
}

const HOLD_NONE = ".";
const HOLD_AT = "~";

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

/** The holds of the steps as `Packed.h`, or "" when none has one. */
function packHolds(steps: RotationStep[]): string {
  const kept = steps.map((s) => cleanHold(s.t));
  if (kept.every((t) => t === undefined)) {
    return "";
  }
  const base = DIGITS.length;
  let text = "";
  let last = 0;
  for (const t of kept) {
    if (t === undefined) {
      text += HOLD_NONE;
      continue;
    }
    // (a hold is above 0: it never comes back as none)
    const tenths = Math.max(1, Math.round(t * 10));
    const since = tenths - last;
    if (since >= 0 && since < base * base) {
      text += DIGITS[Math.floor(since / base)] + DIGITS[since % base];
    } else {
      text += HOLD_AT + DIGITS[Math.floor(tenths / base / base) % base] + DIGITS[Math.floor(tenths / base) % base] + DIGITS[tenths % base];
    }
    last = tenths;
  }
  return text;
}

/** The holds of `Packed.h`, in seconds, one for each step it names (undefined for none); what cannot be read ends it. */
function unpackHolds(text: unknown): (number | undefined)[] {
  const holds: (number | undefined)[] = [];
  if (typeof text !== "string") {
    return holds;
  }
  const digit = (i: number) => DIGITS.indexOf(text[i]);
  let last = 0;
  for (let i = 0; i < text.length && holds.length < MAX_STEPS; ) {
    if (text[i] === HOLD_NONE) {
      holds.push(undefined);
      i++;
      continue;
    }
    const at = text[i] === HOLD_AT;
    const width = at ? 3 : 2;
    const from = at ? i + 1 : i;
    let value = 0;
    for (let k = 0; k < width; k++) {
      const d = digit(from + k);
      if (d < 0) {
        return holds;
      }
      value = value * DIGITS.length + d;
    }
    last = at ? value : last + value;
    holds.push(last / 10);
    i = from + width;
  }
  return holds;
}

/** The steps that are the log's as `Packed.g`: runs of [first index, count]. */
function packLogRuns(steps: RotationStep[]): [number, number][] {
  const runs: [number, number][] = [];
  steps.forEach((s, i) => {
    if (s.log !== true) {
      return;
    }
    const last = runs[runs.length - 1];
    if (last && last[0] + last[1] === i) {
      last[1]++;
    } else {
      runs.push([i, 1]);
    }
  });
  return runs;
}

/** The indexes `Packed.g` names, within `count` steps; what is not a run of whole numbers is left out. */
function unpackLogRuns(raw: unknown, count: number): Set<number> {
  const found = new Set<number>();
  for (const run of Array.isArray(raw) ? raw : []) {
    if (!Array.isArray(run) || !Number.isInteger(run[0]) || !Number.isInteger(run[1]) || run[0] < 0 || run[1] < 1) {
      continue;
    }
    for (let i = run[0]; i < Math.min(count, run[0] + run[1]); i++) {
      found.add(i);
    }
  }
  return found;
}

/** The rotation as the text of a link: its abilities and settings, not its notes (see `Packed`). */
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
  // no default has a gear set: it is written when there is one
  const gear = cleanGear(doc.settings.gear);
  if (gear) {
    settings.gear = gear;
  }
  const holds = packHolds(doc.steps);
  const logRuns = packLogRuns(doc.steps);
  const logBefore = doc.prepull.flatMap((s, i) => (s.log === true ? [i] : []));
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
    ...(holds ? { h: holds } : {}),
    ...(logRuns.length ? { g: logRuns } : {}),
    ...(logBefore.length ? { gp: logBefore } : {}),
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
  const holds = unpackHolds(packed.h);
  const fromLog = unpackLogRuns(packed.g, MAX_STEPS);
  const beforeFromLog = new Set((Array.isArray(packed.gp) ? packed.gp : []).filter((i) => Number.isInteger(i)));
  const steps: unknown[] = [];
  for (let i = 0; i + width <= packed.s.length && steps.length < MAX_STEPS; i += width) {
    let place = 0;
    for (let k = 0; k < width; k++) {
      place = place * DIGITS.length + DIGITS.indexOf(packed.s[i + k]);
    }
    steps.push({
      a: packed.t[place], o: isObject(packed.o) ? packed.o[steps.length] : undefined, t: holds[steps.length],
      ...(fromLog.has(steps.length) ? { log: true } : {}),
    });
  }
  const prepull = (Array.isArray(packed.p) ? packed.p : [])
    .filter((p) => Array.isArray(p))
    .map((p, i) => ({
      a: packed.t[p[0]], at: typeof p[1] === "number" ? p[1] / 100 : -1, o: isObject(packed.o) ? packed.o[-1 - i] : undefined,
      ...(beforeFromLog.has(i) ? { log: true } : {}),
    }));
  const settings = { ...defaultSettings(job), ...(isObject(packed.x) ? packed.x : {}) };
  return cleanRotation({ name: packed.n, steps, prepull, loopStart: packed.l, settings }, job);
}
