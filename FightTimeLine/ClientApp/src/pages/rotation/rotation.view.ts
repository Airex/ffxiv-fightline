import type { Translation } from "../../core/Models";
import type { StepPick } from "../../core/Rotation/edit";
import { RotationAction, RotationDoc, RotationJob, RotationStatus } from "../../core/Rotation/model";
import { BuffWindow, PartyBuffDef } from "../../core/Rotation/partyBuffs";
import { DamageEvent, PlacedStep, SimResult, StatusSpan, StepError } from "../../core/Rotation/simulate";
import { statusIcon } from "../../core/Rotation/statusIcons";

/*
  What the rotation page draws, worked out from a simulation: nothing here touches the page.
*/

// ---------------------------------------------------------------- what is shown

/** The parts of the page a user can switch off, kept in this browser. */
export interface RotationView {
  /** The name of each action under or over its icon. */
  names: boolean;
  statuses: boolean;
  party: boolean;
  /** The game's icon at each status: by the names of the job's own, and on the bars with its stacks. On unless the user turns it off. */
  statusIcons: boolean;
  gauges: boolean;
  damage: boolean;
  /** The passes of the loop after the first. */
  repeats: boolean;
  /** The shade behind the track while a party buff is up. */
  bursts: boolean;
  /** A pin on each step held to its time in an FFLogs log. Off unless the user turns it on. */
  holds: boolean;
  /** A mark on each ability with a note, and the note on the card under the pointer. On: there is something to draw only where the user wrote one. */
  notes: boolean;
}

export const VIEW_KEY = "rotationView";

export const DEFAULT_VIEW: RotationView = { names: true, statuses: true, party: true, statusIcons: true, gauges: true, damage: true, repeats: true, bursts: true, holds: false, notes: true };

export const VIEW_OPTIONS: { key: keyof RotationView; label: string; hint: string }[] = [
  { key: "names", label: "rotation.view.names", hint: "rotation.view.namesHint" },
  { key: "statuses", label: "rotation.view.statuses", hint: "rotation.view.statusesHint" },
  { key: "party", label: "rotation.view.party", hint: "rotation.view.partyHint" },
  { key: "statusIcons", label: "rotation.view.statusIcons", hint: "rotation.view.statusIconsHint" },
  { key: "bursts", label: "rotation.view.bursts", hint: "rotation.view.burstsHint" },
  { key: "gauges", label: "rotation.view.gauges", hint: "rotation.view.gaugesHint" },
  { key: "damage", label: "rotation.view.damage", hint: "rotation.view.damageHint" },
  { key: "repeats", label: "rotation.view.repeats", hint: "rotation.view.repeatsHint" },
  { key: "holds", label: "rotation.view.holds", hint: "rotation.view.holdsHint" },
  { key: "notes", label: "rotation.notes.view", hint: "rotation.notes.viewHint" },
];

/** The view as stored, whatever is stored: a missing or broken value is the default. */
export function readView(raw: unknown): RotationView {
  const view = { ...DEFAULT_VIEW };
  if (raw && typeof raw === "object") {
    for (const key of Object.keys(view) as (keyof RotationView)[]) {
      const value = (raw as Record<string, unknown>)[key];
      if (typeof value === "boolean") {
        view[key] = value;
      }
    }
  }
  return view;
}

// ---------------------------------------------------------------- scale

export const MIN_ZOOM = 14;
export const MAX_ZOOM = 64;
export const DEFAULT_ZOOM = 44;

/** How the track turns time into pixels. */
export interface Scale {
  /** Pixels a second. */
  pps: number;
  /** Seconds shown before the pull. */
  before: number;
  /** Seconds shown in all, from `-before`. */
  span: number;
  width: number;
  /** Icon sizes: a weaponskill's and an ability's. */
  gcd: number;
  weave: number;
}

export function makeScale(pps: number, earliest: number, end: number, lock: number): Scale {
  // room before the pull for what is there, and to drop more
  const before = Math.max(5, Math.ceil(-earliest + 2));
  const span = before + Math.max(end, 10) + 6;
  // two abilities side by side fit between two weaponskills at any zoom
  const weave = Math.max(14, Math.min(30, Math.floor(lock * pps) - 1));
  return { pps, before, span, width: Math.round(span * pps), gcd: Math.round(Math.min(42, weave * 1.4)), weave };
}

/**
 * Where the track ends. With the repeats of the loop hidden it ends where the loop starts again,
 * for every lane; the numbers of the page still cover the whole fight.
 */
export function shownEnd(result: SimResult, repeats: boolean): number {
  const loop = result.loop;
  if (repeats || !loop || loop.passes < 2) {
    return result.end;
  }
  // with two passes or more, the period is the time from the first pass's start to the second's
  return Math.min(result.end, loop.at + loop.period);
}

export const toX = (scale: Scale, time: number): number => (time + scale.before) * scale.pps;
export const toTime = (scale: Scale, x: number): number => x / scale.pps - scale.before;

export interface Tick {
  time: number;
  x: number;
  /** A labelled tick. */
  major: boolean;
  label: string;
}

/** "1:05" for a time after the pull, "-3" before it. */
export function clock(time: number): string {
  if (time < 0) {
    return String(Math.round(time * 10) / 10);
  }
  const seconds = Math.floor(time + 1e-6);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** A time after the pull as a clock with tenths of a second: "1:23.4", as a hold is shown. */
export function clockTenths(time: number): string {
  const tenths = Math.round(Math.max(0, time) * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

/** Seconds with one decimal: "12.5". */
export function seconds(time: number): string {
  return (Math.round(time * 10) / 10).toFixed(1);
}

export function ticks(scale: Scale): Tick[] {
  // a label about every 80 pixels, on a round number of seconds
  const major = [5, 10, 15, 30, 60, 120].find((step) => step * scale.pps >= 70) ?? 120;
  const minor = major / 5 >= 1 ? major / 5 : major;
  // before the pull every second counts: each has its number when there is room
  const eachSecond = scale.pps >= 30;
  const result: Tick[] = [];
  for (let time = -Math.floor(scale.before / minor) * minor; time <= scale.span - scale.before; time += minor) {
    const whole = Math.abs(time / major - Math.round(time / major)) < 1e-6;
    const isMajor = whole || (time < 0 && eachSecond && Number.isInteger(time));
    const x = toX(scale, time);
    // the first label would sit half under the names of the lanes
    result.push({ time, x, major: isMajor, label: time === 0 || x < 12 || !isMajor ? "" : clock(time) });
  }
  return result;
}

// ---------------------------------------------------------------- the track

export interface StepBox {
  placed: PlacedStep;
  /** Its place in `SimResult.placed`. */
  id: number;
  x: number;
  /** Width of the bar of its recast (a weaponskill's) or of its cast. */
  rail: number;
  /** 0 or 1: abilities woven after a weaponskill alternate, so their names do not collide. */
  lane: number;
  /** Count of the weaponskill from the pull, 0 for none. */
  number: number;
  /**
   * 0 normally. A step that cannot be used is drawn where it was pressed, which is mostly where
   * the next step that is used is drawn too: then it moves out of the way, a level up for an
   * ability, a level down for a weaponskill, the first free one of its row.
   */
  stack: number;
}

/** The steps to draw, each with its place. The repeats of the loop are left out when hidden. */
export function stepBoxes(result: SimResult, scale: Scale, repeats: boolean): StepBox[] {
  const boxes: StepBox[] = [];
  let lane = 0;
  let count = 0;
  let lastGcd: StepBox | null = null;
  result.placed.forEach((placed, id) => {
    if (placed.pass > 0 && !repeats) {
      return;
    }
    if (!placed.action) {
      boxes.push({ placed, id, x: toX(scale, placed.at), rail: 0, lane: 0, number: 0, stack: 0 });
      return;
    }
    const box: StepBox = { placed, id, x: toX(scale, placed.at), rail: 0, lane: 0, number: 0, stack: 0 };
    if (placed.action.gcd) {
      if (lastGcd) {
        lastGcd.rail = Math.max(0, box.x - lastGcd.x);
      }
      lane = 0;
      if (placed.ok) {
        lastGcd = box;
        box.number = placed.at >= 0 ? ++count : 0;
        box.rail = scale.pps * 2.5;
      }
    } else {
      box.lane = lane++ % 2;
    }
    boxes.push(box);
  });
  if (lastGcd) {
    // the last one drawn stops where the track ends
    lastGcd.rail = Math.min(lastGcd.rail, Math.max(0, toX(scale, shownEnd(result, repeats)) - lastGcd.x));
  }
  stack(boxes.filter((b) => b.placed.action?.gcd), scale.gcd);
  stack(boxes.filter((b) => !b.placed.action?.gcd), scale.weave);
  return boxes;
}

/**
 * Gives each step of one row that cannot be used the first level where it covers no other box of
 * the row. Steps that are used stay on the row even where they cover each other: that is the zoom.
 */
function stack(row: StepBox[], width: number): void {
  // boxes that only touch do not cover each other
  const reach = width - 1;
  const used = (b: StepBox) => b.placed.ok && !b.placed.skipped;
  // the boxes with a level, by x
  const laid = row.filter(used).sort((a, b) => a.x - b.x);
  const firstFrom = (x: number) => {
    let lo = 0;
    let hi = laid.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (laid[mid].x < x) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  };
  for (const box of row) {
    if (used(box)) {
      continue;
    }
    const taken = new Set<number>();
    for (let i = firstFrom(box.x - reach + 1e-6); i < laid.length && laid[i].x < box.x + reach; i++) {
      taken.add(laid[i].stack);
    }
    let level = 0;
    while (taken.has(level)) {
      level++;
    }
    box.stack = level;
    laid.splice(firstFrom(box.x), 0, box);
  }
}

/**
 * Where an action dropped at `time` goes among the opener and loop: the index to insert at,
 * and whether that is in the loop. A step counts as before the drop when its middle is.
 */
export function dropIndex(result: SimResult, time: number, steps: number, loopStart: number, half: number): { index: number; intoLoop: boolean } {
  let index = steps;
  for (const placed of result.placed) {
    if (placed.part === "prepull" || placed.pass > 0) {
      continue;
    }
    if (placed.at + half > time) {
      index = placed.index;
      break;
    }
  }
  return { index, intoLoop: intoLoopAt(result, time, steps, loopStart, half, index) };
}

/** A drop at `time` going in before the step at `index` joins the loop: at its border, when it is over the loop's first step. */
function intoLoopAt(result: SimResult, time: number, steps: number, loopStart: number, half: number, index: number): boolean {
  const loopAt = result.loop?.at ?? Infinity;
  return loopStart < steps && index >= loopStart && (index > loopStart || time >= loopAt - half);
}

/**
 * Where an action dropped at `time` goes in the gap between two GCDs after the pull (first pass),
 * from the middle of one's icon to the middle of the next one's (`half`: half an icon, in seconds).
 * The gap is cut in equal zones, one more than the abilities in it, wherever they stand: with one,
 * its left half puts the drop in front of it and its right half behind it, be it woven early or
 * late. The step being dragged (`dragged`) does not count, so it can change places with another.
 * A drop that goes last in the gap, in its right half, asks for a late weave (`wantsLate`): alone,
 * or behind the ability there, to stand apart from it. Whether the ability is woven late, and where
 * it lands, is the simulation's to say. Null outside a gap: before the middle of the first GCD
 * after the pull, after the middle of the last one and before the pull (`dropIndex`).
 */
export function gapDrop(
  result: SimResult, time: number, steps: number, loopStart: number, half: number, dragged?: StepPick | null,
): { index: number; intoLoop: boolean; wantsLate: boolean } | null {
  if (time < 0) {
    return null;
  }
  const first = result.placed.filter((p) => p.part !== "prepull" && p.pass === 0);
  const gcds = first.filter((p) => p.action?.gcd && !p.skipped);
  const isDragged = (p: PlacedStep) => dragged?.part === "main" && p.index === dragged.index;
  for (let i = 0; i + 1 < gcds.length; i++) {
    const from = gcds[i].at + half;
    const to = gcds[i + 1].at + half;
    if (time < from || time >= to) {
      continue;
    }
    const between = first.filter((p) => p.index > gcds[i].index && p.index < gcds[i + 1].index && !isDragged(p));
    const zone = Math.min(between.length, Math.floor(((time - from) / (to - from)) * (between.length + 1)));
    const index = zone < between.length ? between[zone].index : gcds[i + 1].index;
    const wantsLate = zone === between.length && time >= (from + to) / 2;
    return { index, intoLoop: intoLoopAt(result, time, steps, loopStart, half, index), wantsLate };
  }
  return null;
}

// ---------------------------------------------------------------- lanes

/** A status's icon drawn on its bar. */
export interface BarMark {
  /** Pixels from the bar's start. */
  x: number;
  icon: string;
}

export interface LaneBar {
  from: number;
  to: number;
  x: number;
  width: number;
  /** For a party buff: which of its uses this is, from 0. */
  index?: number;
  /** The status's icon, at the start and wherever its picture changes: with the View option "Status icons" on. */
  marks?: BarMark[];
}

export interface Lane {
  key: string;
  name: Translation;
  icon?: string;
  bars: LaneBar[];
}

const bar = (scale: Scale, from: number, to: number): LaneBar => ({ from, to, x: toX(scale, from), width: Math.max(2, (to - from) * scale.pps) });

/** The room a status's icon takes on a bar, in pixels (.rt-status in the track's styles is a little narrower). */
export const MARK_WIDTH = 14;

/**
 * The icons that are drawn of `wanted` on a bar `width` wide: each stands until the next one, and
 * is left out where that is too narrow for it, so none covers another or stands where its number is
 * no longer true. A bar that has room for one but would have none gets its first.
 */
function marksThatFit(wanted: BarMark[], width: number): BarMark[] {
  const fitting = wanted.filter((mark, i) => (wanted[i + 1]?.x ?? width) - mark.x >= MARK_WIDTH);
  return fitting.length || width < MARK_WIDTH ? fitting : wanted.slice(0, 1);
}

/** The icons on the bar of one time a status is up: the first, and one wherever the count changes the picture. */
function marksOf(status: RotationStatus, span: StatusSpan, laneBar: LaneBar, scale: Scale): BarMark[] {
  const wanted: BarMark[] = [];
  // a status without a count has its one icon
  const points = span.stacks?.length ? span.stacks : [[span.from, null] as [number, number | null]];
  for (const [at, count] of points) {
    const icon = count !== null && status.gameIcon ? statusIcon(status.gameIcon, count) : status.icon;
    if (!icon || at >= laneBar.to) {
      continue;
    }
    // what changed before the track begins is seen at the bar's start
    const x = Math.max(0, (at - laneBar.from) * scale.pps);
    if (wanted.length && wanted[wanted.length - 1].x === x) {
      wanted.pop();
    }
    // the same picture as before (a count the game draws no numbers for: Wildfire) is not drawn again
    if (!wanted.length || wanted[wanted.length - 1].icon !== icon) {
      wanted.push({ x, icon });
    }
  }
  return marksThatFit(wanted, laneBar.width);
}

/**
 * One lane for each status of the job that was up before `end`, in the job's order; a status up at
 * `end` ends there. Not for a mark the model keeps (`hidden`). With `icons` each has the status's
 * icon at its name and on its bars.
 */
export function statusLanes(result: SimResult, job: RotationJob, scale: Scale, end = result.end, icons = false): Lane[] {
  return job.statuses
    .filter((status) => !status.hidden)
    .map((status) => ({
      key: status.id,
      name: status.name,
      ...(icons ? { icon: status.icon } : {}),
      bars: result.spans
        .filter((s) => s.status === status.index && s.from < end)
        .map((s) => {
          const drawn = bar(scale, Math.max(s.from, -scale.before), Math.min(s.to, end));
          return icons ? { ...drawn, marks: marksOf(status, s, drawn, scale) } : drawn;
        }),
    }))
    .filter((lane) => lane.bars.length);
}

/** The phases the boss cannot be attacked in, as bands behind the track, up to `end`. */
export function downtimeBands(downtime: [number, number][], scale: Scale, end: number): LaneBar[] {
  return downtime
    .filter(([from]) => from < end)
    .map(([from, to]) => {
      const until = Math.min(to, end);
      return { from, to: until, x: toX(scale, from), width: (until - from) * scale.pps };
    });
}

/**
 * One lane for each party buff of `keys`, in that order; a buff that is off has no bars. Its icon is
 * at its name always, and with `icons` on its bars too.
 */
export function partyLanes(
  windows: BuffWindow[], keys: string[], scale: Scale, end: number, names: (key: string) => { name: Translation; icon?: string }, icons = false,
): Lane[] {
  return keys.map((key) => {
    const named = names(key);
    return {
      key,
      ...named,
      bars: windows.filter((w) => w.key === key && w.from < end).map((w) => {
        const drawn = { ...bar(scale, w.from, Math.min(w.to, end)), index: w.index };
        return icons ? { ...drawn, marks: marksThatFit(named.icon ? [{ x: 0, icon: named.icon }] : [], drawn.width) } : drawn;
      }),
    };
  });
}

/** The stretches of time a party buff is up, merged: the shade behind the track. */
export function burstBands(windows: BuffWindow[], scale: Scale, end: number): LaneBar[] {
  const sorted = windows.filter((w) => w.from < end && !w.single).sort((a, b) => a.from - b.from);
  const merged: [number, number][] = [];
  for (const w of sorted) {
    const last = merged[merged.length - 1];
    if (last && w.from <= last[1]) {
      last[1] = Math.max(last[1], Math.min(w.to, end));
    } else {
      merged.push([w.from, Math.min(w.to, end)]);
    }
  }
  return merged.map(([from, to]) => bar(scale, from, to));
}

/** What a buff does, from its numbers, as texts to translate. `melee`: the side of the cards the job is on. */
export function effectParts(def: PartyBuffDef, melee: boolean): { key: string; params: Record<string, number> }[] {
  const parts: { key: string; params: Record<string, number> }[] = [];
  const percent = (value: number) => Math.round(value * 1000) / 10;
  const damage = typeof def.damage === "object" ? (melee ? def.damage.melee : def.damage.ranged) : def.damage;
  if (damage) {
    parts.push({ key: "rotation.settings.effect.damage", params: { percent: percent(damage) } });
  }
  if (def.critical) {
    parts.push({ key: "rotation.settings.effect.critical", params: { percent: percent(def.critical) } });
  }
  if (def.directHit) {
    parts.push({ key: "rotation.settings.effect.directHit", params: { percent: percent(def.directHit) } });
  }
  parts.push(def.every > 0
    ? { key: "rotation.settings.effect.timing", params: { duration: def.duration, every: def.every } }
    : { key: "rotation.settings.effect.once", params: { duration: def.duration } });
  if (def.single) {
    parts.push({ key: "rotation.settings.single", params: {} });
  }
  return parts;
}

export interface GaugeChart {
  key: string;
  name: Translation;
  max: number;
  /** The line of its value as an SVG path, in a box `height` tall. */
  path: string;
  /** The same closed down to the baseline, to fill. */
  area: string;
  points: [number, number][];
}

/** The value of each gauge over time as a stepped line, up to `end`: a gauge changes at once, not gradually. */
export function gaugeCharts(result: SimResult, job: RotationJob, scale: Scale, height: number, end = result.end): GaugeChart[] {
  return job.resources.filter((resource) => !resource.hidden).map((resource) => {
    // the first point is kept whatever its time: it is the value the line starts from
    const points = result.series[resource.index].filter(([time], i) => i === 0 || time < end);
    // a gauge that can hold more for a while is drawn to that
    const max = Math.max(resource.max, resource.maxWith?.max ?? 0);
    const y = (value: number) => +(height - 1 - (value / max) * (height - 2)).toFixed(1);
    let path = "";
    let lastY = 0;
    points.forEach(([time, value], i) => {
      const x = +toX(scale, time).toFixed(1);
      path += i === 0 ? `M${x},${y(value)}` : `H${x}V${y(value)}`;
      lastY = y(value);
    });
    const endX = +toX(scale, end).toFixed(1);
    path += `H${endX}`;
    const startX = points.length ? +toX(scale, points[0][0]).toFixed(1) : 0;
    return { key: resource.id, name: resource.name, max, path, area: `${path}V${height}H${startX}Z`, points: points.length ? points : [[0, lastY]] };
  });
}

/** The value of a stepped series at `time`. */
export function valueAt(points: [number, number][], time: number): number {
  let value = points.length ? points[0][1] : 0;
  for (const [at, v] of points) {
    if (at > time) {
      break;
    }
    value = v;
  }
  return value;
}

export interface DamageBar {
  from: number;
  to: number;
  x: number;
  width: number;
  /** Damage a second in the bucket, and the same in potency. */
  dps: number;
  pps: number;
  /** Height as a share of the tallest bar. */
  share: number;
}

/** Damage a second in buckets of `size` seconds from the pull to `end`; damage after `end` is left out. */
export function damageBars(events: DamageEvent[], perPotency: number, scale: Scale, end: number, size: number): DamageBar[] {
  const count = Math.max(0, Math.ceil(end / size - 1e-6));
  const sums = new Array(count).fill(0);
  for (const e of events) {
    if (e.at >= end) {
      continue;
    }
    const bucket = Math.min(count - 1, Math.floor(e.at / size));
    if (bucket >= 0) {
      sums[bucket] += e.damage;
    }
  }
  const rates = sums.map((sum, i) => sum / Math.max(1e-6, Math.min(size, end - i * size)));
  const top = Math.max(1, ...rates);
  return rates.map((dps, i) => {
    const from = i * size;
    const to = Math.min(end, from + size);
    return { from, to, x: toX(scale, from), width: (to - from) * scale.pps, dps, pps: dps / perPotency, share: dps / top };
  });
}

// ---------------------------------------------------------------- warnings

export interface RotationWarning {
  level: "error" | "warning";
  /** Translation key and its parameters; names are filled in by the page in its language. */
  key: string;
  params: Record<string, string | number>;
  /** Names to translate into `params`: an action, status or gauge of the job. */
  action?: RotationAction;
  other?: Translation;
  at: number;
  /** The placed step to show, -1 for the whole rotation. */
  id: number;
  /** The pass of the loop it first happens in. */
  pass: number;
}

const SMALL = 0.011;

/**
 * What a step loses over a gauge's cap that is worth telling: at least one whole unit once rounded.
 * A gain by chance (Monk's Chakra on a critical hit) loses a share of one: that is not told.
 */
export function wastedToTell(placed: PlacedStep): PlacedStep["wasted"] {
  return placed.wasted.filter((w) => Math.round(w.amount) >= 1);
}

/** What a step that cannot be used is told with: the text of its error and what it names. */
export function errorText(error: StepError, job: RotationJob): Pick<RotationWarning, "key" | "params" | "other"> {
  switch (error.code) {
    case "notReady":
      return { key: "rotation.warning.notReady", params: { seconds: seconds(error.wait) } };
    case "noRoom":
      return { key: "rotation.warning.noRoom", params: {} };
    case "status":
      return { key: error.not ? "rotation.warning.blockedBy" : "rotation.warning.needsStatus", params: {}, other: job.statuses[error.status].name };
    case "gauge":
      return { key: error.full ? "rotation.warning.gaugeFull" : "rotation.warning.gaugeHeld", params: {}, other: job.resources[error.resource].name };
    case "combat":
      return { key: "rotation.warning.inCombat", params: {} };
    case "combo":
      return { key: "rotation.warning.needsCombo", params: {}, other: job.byId.get(error.from)?.name };
    case "resource":
      return { key: "rotation.warning.needsResource", params: { amount: error.amount, has: Math.floor(error.has) }, other: job.resources[error.resource].name };
    default:
      return { key: "rotation.warning.unknown", params: {} };
  }
}

/** The step of `doc` a placed step plays: before the pull, or of the opener and loop. */
function stepOf(doc: RotationDoc, placed: PlacedStep) {
  return placed.part === "prepull" ? doc.prepull[placed.index] : doc.steps[placed.index];
}

/**
 * Everything about the rotation a user would want to fix: what cannot be used first, then by time.
 * With `doc`, nothing is told of a step that is the log's (`RotationStep.log`): the player used it
 * so. When every step is, a status that was down is not told either: that was the player's fight.
 */
export function warningsOf(result: SimResult, job: RotationJob, doc?: RotationDoc): RotationWarning[] {
  const list: RotationWarning[] = [];
  // the same trouble with the same step in every pass of the loop is told once
  const seen = new Set<string>();
  const once = (placed: PlacedStep, code: string) => {
    const key = `${placed.part}:${placed.index}:${code}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  };
  result.placed.forEach((placed, id) => {
    const base = { action: placed.action, at: placed.at, id, pass: placed.pass };
    if (placed.skipped) {
      // a potion of the loop that waits for a later pass: nothing to fix
      return;
    }
    if (doc && stepOf(doc, placed)?.log) {
      // the log's step, as the player used it: nothing to fix
      return;
    }
    if (!placed.ok) {
      const error = placed.error;
      if (once(placed, error.code)) {
        list.push({ ...base, level: "error", ...errorText(error, job) });
      }
      return;
    }
    if (placed.clip > SMALL && once(placed, "clip")) {
      list.push({ ...base, level: "warning", key: "rotation.warning.clip", params: { seconds: (Math.round(placed.clip * 100) / 100).toFixed(2) } });
    }
    if (placed.comboMissed && once(placed, "combo")) {
      list.push({ ...base, level: "warning", key: "rotation.warning.combo", params: {}, other: job.byId.get(placed.action.comboFrom)?.name });
    }
    for (const wasted of wastedToTell(placed)) {
      if (once(placed, `wasted${wasted.resource}`)) {
        list.push({ ...base, level: "warning", key: "rotation.warning.wasted", params: { amount: Math.round(wasted.amount) }, other: job.resources[wasted.resource].name });
      }
    }
  });
  // an untouched import: every step the log's
  const allFromLog = !!doc && doc.prepull.length + doc.steps.length > 0 && doc.prepull.every((s) => s.log) && doc.steps.every((s) => s.log);
  for (const down of allFromLog ? [] : result.down) {
    if (down.seconds > 0.5 && result.placed.length) {
      list.push({ level: "warning", key: "rotation.warning.down", params: { seconds: seconds(down.seconds) }, other: job.statuses[down.status].name, at: 0, id: -1, pass: 0 });
    }
  }
  // errors first; in each kind by time, what is about the whole rotation last
  const whole = (w: RotationWarning) => (w.id < 0 ? 1 : 0);
  return list.sort((a, b) => (a.level !== b.level ? (a.level === "error" ? -1 : 1) : whole(a) - whole(b) || a.at - b.at));
}
