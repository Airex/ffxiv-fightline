import type { Translation } from "../../../core/Models";
import { RotationAction, RotationDoc, RotationJob, RotationStatus } from "../../../core/Rotation/model";
import { PlacedStep, SimResult } from "../../../core/Rotation/simulate";

/*
  The opener image of the rotation planner, as numbers: what is drawn, and where.

  The image shows the order of the rotation, not its times: the weaponskills and spells (GCDs) are
  evenly spaced on a rail, numbered from 1, each with the abilities woven after it drawn smaller
  above the rail; an ability woven alone is drawn on the side of the gap it was used on, early or
  late. What is used before the pull stands on the left, with its seconds before the pull. Under
  the rail, a line for each use of a status switched on, from where it was granted to where it
  ends: at first the job's own statuses that raise its damage or speed; any other status of the
  job, a party buff it gives among them, can be switched on.

  A chart that is asked to be `tight` (the page of a published rotation, where the usual one does
  not fit) draws the same in less width: the names of the GCDs take turns on two levels too, and
  without names a GCD with nothing woven after it takes no more than its icon.

  Everything is in CSS pixels; the component only places what it is given here.
*/

const EPS = 1e-6;

/** The most GCDs an image draws. */
export const MAX_IMAGE_GCDS = 60;
/** The GCDs an image draws of a rotation without an opener part. */
export const DEFAULT_IMAGE_GCDS = 15;

// ---- the layout
const PAD_X = 32;
const PAD_BOTTOM = 24;
/** The title and the subtitle, with the margin above them. */
export const HEADER_HEIGHT = 112;
/** The margin at the top of a chart without them. */
export const BARE_MARGIN = 16;
const MIN_WIDTH = 760;
/** The size of the icons of the GCDs and of the abilities woven between them (oGCDs), at first, and their bounds. */
export const DEFAULT_GCD_SIZE = 48;
export const DEFAULT_WEAVE_SIZE = 32;
export const GCD_SIZES = { min: 32, max: 72 };
export const WEAVE_SIZES = { min: 20, max: 56 };
const WEAVE_GAP = 4;
/** Between a GCD's icon and the abilities beside it. */
const GAP_MARGIN = 6;
/** The box of a GCD's name under the rail, two lines at most. */
const NAME_WIDTH = 104;
/** The box of a woven ability's name above it: two that follow each other take turns on two levels. */
const WEAVE_NAME_WIDTH = 88;
/** A column of what is used before the pull. */
const PREPULL_COLUMN = 92;
const PREPULL_COLUMN_NO_NAMES = 56;
/** Of a tight chart without names: what a column before the pull has besides its icon, and a GCD with nothing woven after it. */
const TIGHT_PREPULL_GAP = 10;
const TIGHT_GAP = 6;
const TIME_HEIGHT = 28;
/** One level of the names above the rail. */
const LEVEL_HEIGHT = 34;
const NAME_HEIGHT = 32;
/** One level of the names under the rail. */
const GCD_LEVEL_HEIGHT = NAME_HEIGHT + 2;
const NUMBER_HEIGHT = 18;
const BAR_ROW = 28;
/** Where a bar's icon and name start, right of where it starts. */
const BAR_LABEL_OFFSET = 14;
const BAR_FONT = 13;

/** A status of the job that the image can draw, and whether it is drawn unless switched. */
export interface ImageBuff {
  status: RotationStatus;
  on: boolean;
}

/** What the image is made with. */
export interface OpenerChartOptions {
  /** The GCDs after the pull to draw. */
  gcds: number;
  /** The names of the abilities are written. */
  names: boolean;
  /** The ids of the statuses whose lines are drawn. */
  buffs: ReadonlySet<string>;
  /** The size of the GCDs' icons and of the oGCDs', in CSS pixels; the defaults without (see `iconSizes`). */
  gcdSize?: number;
  weaveSize?: number;
  /** Room for the title above the chart; without it (`false`) the chart starts at the top. True when left out. */
  header?: boolean;
  /** Numbers of notes on the abilities: the step's index in `placed` to its number. None are drawn without. */
  marks?: ReadonlyMap<number, number>;
  /** The chart takes less width, for a place the usual one does not fit into. False when left out. */
  tight?: boolean;
}

const clamp = (value: number, bounds: { min: number; max: number }, fallback: number) =>
  Number.isFinite(value) ? Math.max(bounds.min, Math.min(bounds.max, Math.round(value))) : fallback;

/** The sizes of the icons within their bounds, an oGCD's never larger than a GCD's. */
export function iconSizes(gcdSize = DEFAULT_GCD_SIZE, weaveSize = DEFAULT_WEAVE_SIZE): { gcd: number; weave: number } {
  const gcd = clamp(gcdSize, GCD_SIZES, DEFAULT_GCD_SIZE);
  const weave = Math.min(gcd, clamp(weaveSize, WEAVE_SIZES, DEFAULT_WEAVE_SIZE));
  return { gcd, weave };
}

/** An ability drawn on the image. */
export interface ChartStep {
  /** Its index in the simulation's `placed`. */
  index: number;
  /** A GCD on the rail, an ability woven above it, or anything used before the pull. */
  kind: "gcd" | "weave" | "prepull";
  id: number;
  icon: string;
  name: Translation;
  /** The centre of its icon. */
  x: number;
  /** The top of its icon. */
  y: number;
  size: number;
  /** The GCD's number, from 1; 0 for the rest. */
  number: number;
  /** The box of its name: its top; its centre is `x`. Under the rail for a GCD, above the icon for the rest. */
  nameY: number;
  nameWidth: number;
  /**
   * A name on the level away from its icon, with a line between the two: from under the name down to
   * the icon for a woven ability, from the icon down to the name for a GCD of a tight chart.
   */
  leader?: { y1: number; y2: number };
  /** The number of the note on it, for a badge at its icon. */
  mark?: number;
}

/** The seconds before the pull, over the steps used then. */
export interface ChartTime {
  text: string;
  x: number;
}

/** The line of one use of a status. */
export interface ChartBar {
  statusId: string;
  name: Translation;
  /** The icon of the ability that granted it; none when that is not drawn. */
  icon?: string;
  /** Where it starts and ends; with `arrow`, it lasts past the last ability drawn. */
  x1: number;
  x2: number;
  arrow: boolean;
  /** Its row: the line, and where the line down from the rail starts. */
  y: number;
  top: number;
  /** How long it lasts, rounded: to a whole second, or to a tenth under 10 s. */
  seconds: number;
  /** Its colour in the palette of the image, by its order. */
  color: number;
}

export interface OpenerChart {
  width: number;
  height: number;
  steps: ChartStep[];
  /** The seconds before the pull, and the top of their row; "Pull" stands there too. */
  times: ChartTime[];
  timeY: number;
  /** The line of the pull. */
  pull: { x: number; y1: number; y2: number };
  /** The rail the GCDs stand on: its middle. */
  rail: { x1: number; x2: number; y: number };
  /** The top of the row of the GCDs' numbers. */
  numberY: number;
  bars: ChartBar[];
  /** The GCDs drawn. */
  gcds: number;
  /** Abilities that cannot be used, in the part drawn: left out, and told in the dialog. */
  left: number;
  /** The statuses that can be drawn and have a use in the part drawn, switched on or not. */
  buffsInRange: string[];
}

// ---------------------------------------------------------------- the statuses

/** What makes a status worth a line by default: it raises damage, a hit rate or speed. */
const RAISES: (keyof RotationStatus)[] = [
  "damage", "critical", "directHit", "damageByStacks", "haste", "hasteByStacks", "hastePer", "autoHaste",
  "weaponskillPotency", "onGcdHit", "detonate",
];

/**
 * The statuses an image can draw, in the job's order: every status of the job's model but the
 * hidden ones, the party buffs the job gives (Battle Voice, Technical Finish...), its procs and the
 * potion among them. Drawn unless switched off are those that raise the job's damage, a hit rate
 * or speed, or as the model says (`StatusDef.image`), but not a party buff, one the job keeps up
 * all fight or the potion; the rest are drawn only when switched on.
 */
export function imageBuffs(job: RotationJob): ImageBuff[] {
  const byRule = (s: RotationStatus) => RAISES.some((key) => !!s[key]);
  return job.statuses
    .filter((s) => !s.hidden)
    .map((status) => ({
      status,
      on: !status.party && !status.upkeep && !status.potion && (status.image === true || (status.image !== false && byRule(status))),
    }));
}

// ---------------------------------------------------------------- how many GCDs

/** A step that was used: it could be, and the pass did not pass it over. */
export const usable = (p: PlacedStep) => !!p.action && p.ok && !p.skipped;
const isGcd = (p: PlacedStep) => usable(p) && p.action.gcd;

/** The GCDs used after the pull, in the whole fight. */
export function gcdsPlaced(result: SimResult): number {
  return result.placed.filter((p) => isGcd(p) && p.part !== "prepull").length;
}

/**
 * The GCDs an image draws at first: those of the opener when the rotation has a loop after it,
 * else the first 15. At least one when anything is placed, at most 60.
 */
export function defaultGcds(job: RotationJob, result: SimResult, doc: RotationDoc): number {
  const placed = gcdsPlaced(result);
  const opener = result.placed.filter((p) => isGcd(p) && p.part === "opener" && p.pass === 0).length;
  const count = doc.loopStart < doc.steps.length && opener > 0 ? opener : Math.min(DEFAULT_IMAGE_GCDS, placed);
  return Math.min(MAX_IMAGE_GCDS, Math.max(result.placed.length ? 1 : 0, count));
}

// ---------------------------------------------------------------- the image

/** Seconds before the pull as the charts write them: "-5", "-2", "-0.7". */
export function timeText(at: number): string {
  const seconds = Math.round(-at * 10) / 10;
  return seconds <= 0 ? "0" : `-${seconds}`;
}

/** How long a status lasts, rounded: to a whole second, or to a tenth when under 10 s and not whole. */
export function roundSeconds(seconds: number): number {
  const tenths = Math.round(seconds * 10) / 10;
  return seconds < 10 && Math.abs(tenths - Math.round(tenths)) > EPS ? tenths : Math.round(seconds);
}

/** About how wide a text is, for the room a line's name takes: wide for CJK, narrow for the rest. */
function textWidth(text: string, size: number): number {
  let width = 0;
  for (const ch of text) {
    width += ch.codePointAt(0) >= 0x2e80 ? size : size * 0.58;
  }
  return width;
}

/** Whether an action grants a status, or puts on the damage over time it shows: what a status's line shows the icon of. */
function grants(action: RotationAction, status: number): boolean {
  return (
    action.grant.some((g) => g.status === status) || action.comboGrant.some((g) => g.status === status) ||
    action.dotStatus === status || action.dotShows === status
  );
}

/** The width of `count` abilities woven side by side, `step` from the centre of one to the next one's. */
const block = (count: number, size: number, step = size + WEAVE_GAP) => (count ? size + (count - 1) * step : 0);

/** The distance from a GCD's centre to the next one's, with `weaves` abilities between them. */
function slot(weaves: number, names: boolean, sizes: { gcd: number; weave: number }): number {
  return Math.max(names ? NAME_WIDTH + 8 : Math.max(64, sizes.gcd + 16), sizes.gcd + 2 * GAP_MARGIN + block(weaves, sizes.weave));
}

/**
 * The same of a tight chart. With names, a GCD has half a name's width, as the next name is on the
 * other level, and the last woven ability's name keeps clear of the first one's in the next gap.
 */
function tightSlot(weaves: number, names: boolean, sizes: { gcd: number; weave: number }, step: number): number {
  const icons = weaves ? sizes.gcd + 2 * GAP_MARGIN + block(weaves, sizes.weave, step) : sizes.gcd + TIGHT_GAP;
  return names ? Math.max(NAME_WIDTH / 2 + 8, icons, weaves ? (weaves - 1) * step + WEAVE_NAME_WIDTH + 4 : 0) : icons;
}

/** The centres of `count` abilities woven in the gap from `from` to `to`, side by side in its middle. */
function weaveCentres(count: number, from: number, to: number, size: number, step = size + WEAVE_GAP): number[] {
  const start = (from + to) / 2 - block(count, size, step) / 2 + size / 2;
  return Array.from({ length: count }, (_, i) => start + i * step);
}

/**
 * The opener image of a rotation as it was played: what is drawn, and where.
 *
 * Drawn are the steps used, in the order of their time: all those before the pull, then the
 * first `options.gcds` GCDs after it, each with the abilities after it and before the next GCD
 * (those after the pull and before the first GCD stand right after the Pull line). After the last
 * GCD drawn its abilities are drawn too, up to the next GCD; but when that GCD is the opener's
 * last, only the opener's are: the loop's first abilities are not part of an opener.
 */
export function openerChart(job: RotationJob, result: SimResult, doc: RotationDoc, options: OpenerChartOptions): OpenerChart {
  const names = options.names;
  const tight = !!options.tight;
  const sizes = iconSizes(options.gcdSize, options.weaveSize);
  const byTime = (a: { p: PlacedStep; i: number }, b: { p: PlacedStep; i: number }) => a.p.at - b.p.at || a.i - b.i;
  const all = result.placed.map((p, i) => ({ p, i })).filter(({ p }) => !p.skipped);
  const before = all.filter(({ p }) => p.part === "prepull").sort(byTime);
  const after = all.filter(({ p }) => p.part !== "prepull").sort(byTime);

  // the opener's last GCD: after it, an opener image draws no ability of the loop
  const openerGcds = after.filter(({ p }) => isGcd(p) && p.part === "opener" && p.pass === 0);
  const openerLast = openerGcds.length ? openerGcds[openerGcds.length - 1].i : -1;

  let left = 0;
  const prepull = before.filter(({ p }) => {
    if (!usable(p)) {
      left++;
    }
    return usable(p);
  });

  // after the pull: the abilities before the first GCD, then each GCD with what follows it
  const lead: number[] = [];
  const gcds: { i: number; weaves: number[] }[] = [];
  /** The time the next GCD after those drawn is used; none when there is none. */
  let next: number | null = null;
  for (const { p, i } of after) {
    const gcd = isGcd(p);
    if (gcd && gcds.length >= options.gcds) {
      next = p.at;
      break;
    }
    const last = gcds[gcds.length - 1];
    if (last && gcds.length >= options.gcds && last.i === openerLast && p.part !== "opener") {
      continue;
    }
    if (!usable(p)) {
      left++;
    } else if (gcd) {
      gcds.push({ i, weaves: [] });
    } else if (last) {
      last.weaves.push(i);
    } else {
      lead.push(i);
    }
  }

  // ---- the rows, from the top
  const timeY = options.header === false ? BARE_MARGIN : HEADER_HEIGHT;
  const namesTop = timeY + TIME_HEIGHT;
  const upperY = namesTop;
  const lowerY = namesTop + (names ? LEVEL_HEIGHT : 0);
  const weaveY = namesTop + (names ? 2 * LEVEL_HEIGHT : 0) + 4;
  // the oGCDs stand above the rail, the GCDs on it: a large GCD icon keeps clear of the names above
  const railY = weaveY + Math.max(sizes.weave + 6, sizes.gcd / 2 + 4);
  const gcdNameY = railY + sizes.gcd / 2 + 6;
  const numberY = gcdNameY + (names ? (tight ? 2 : 1) * GCD_LEVEL_HEIGHT : 0);
  const barsTop = numberY + NUMBER_HEIGHT + 14;

  const steps: ChartStep[] = [];
  const step = (i: number, kind: ChartStep["kind"], x: number, extra: Partial<ChartStep> = {}): ChartStep => {
    const action = result.placed[i].action;
    const mark = options.marks?.get(i);
    const s: ChartStep = {
      index: i, kind, id: action.id, icon: action.icon, name: action.name, x,
      y: kind === "gcd" ? railY - sizes.gcd / 2 : weaveY,
      size: kind === "gcd" ? sizes.gcd : sizes.weave,
      number: 0,
      nameY: kind === "gcd" ? gcdNameY : lowerY,
      nameWidth: kind === "gcd" ? NAME_WIDTH : WEAVE_NAME_WIDTH,
      ...(mark ? { mark } : {}),
      ...extra,
    };
    steps.push(s);
    return s;
  };
  // names on one level are two abilities apart: of three woven side by side, a tight chart moves the
  // icons apart so that the names of the first and the third do not run into each other
  const weaveStep = (count: number) =>
    Math.max(sizes.weave + WEAVE_GAP, tight && names && count > 2 ? WEAVE_NAME_WIDTH / 2 + 2 : 0);
  /**
   * Abilities woven side by side, or at the centres given (`places`): their names take turns on the
   * lower and the upper level.
   */
  const weaves = (
    indexes: number[], from: number, to: number,
    places = weaveCentres(indexes.length, from, to, sizes.weave, weaveStep(indexes.length))
  ) => {
    indexes.forEach((index, k) => {
      const upper = names && k % 2 === 1;
      step(index, "weave", places[k], upper ? { nameY: upperY, leader: { y1: upperY + LEVEL_HEIGHT, y2: weaveY } } : {});
    });
  };

  // ---- before the pull: a column each, the seconds over those used at the same time
  // the size of an oGCD, or of a GCD for one cast before the pull, their tops in line
  const prepullSize = (i: number) => (result.placed[i].action.gcd ? sizes.gcd : sizes.weave);
  const column = Math.max(
    names ? PREPULL_COLUMN : PREPULL_COLUMN_NO_NAMES,
    ...prepull.map(({ i }) => prepullSize(i) + 12)
  );
  const columnOf = (i: number) => (tight && !names ? prepullSize(i) + TIGHT_PREPULL_GAP : column);
  const times: ChartTime[] = [];
  let prepullEnd = PAD_X;
  prepull.forEach(({ p, i }) => {
    const width = columnOf(i);
    const x = prepullEnd + width / 2;
    prepullEnd += width;
    step(i, "prepull", x, { nameWidth: width - 4, size: prepullSize(i) });
    const text = timeText(p.at);
    const previous = times[times.length - 1];
    if (previous && previous.text === text) {
      // a label over the columns of the steps used at that time
      const same = steps.filter((s) => s.kind === "prepull" && timeText(result.placed[s.index].at) === text);
      previous.x = (same[0].x + same[same.length - 1].x) / 2;
    } else {
      times.push({ text, x });
    }
  });
  const pullX = PAD_X + (prepull.length ? prepullEnd - PAD_X + 14 : 4);

  // ---- after the pull (the names of abilities right after it keep clear of its line)
  let x = pullX + (names ? 30 : 14);
  if (lead.length) {
    const to = x + block(lead.length, sizes.weave, weaveStep(lead.length));
    weaves(lead, x, to);
    x = to + GAP_MARGIN;
  }
  let centre = x + sizes.gcd / 2;
  let railEnd = Math.max(pullX + 60, x + 16);
  gcds.forEach((g, k) => {
    // in a tight chart the names take turns on two levels, the lower one with a line up to its icon
    const lowerName = tight && names && k % 2 === 1 ? gcdNameY + GCD_LEVEL_HEIGHT : 0;
    step(g.i, "gcd", centre, {
      number: k + 1,
      ...(lowerName ? { nameY: lowerName, leader: { y1: railY + sizes.gcd / 2, y2: lowerName } } : {}),
    });
    // an ability woven alone has the room of two, and stands in the first place when it was used
    // early, in the second when it was used late (`PlacedStep.late`); two whose second was used late
    // have the room of three, in the first and the third place, so the space between them shows. In
    // a tight chart one used early has the room of one: a late one still shows by the space before it
    const alone = g.weaves.length === 1;
    const late = alone && !!result.placed[g.weaves[0]].late;
    const apart = g.weaves.length === 2 && !!result.placed[g.weaves[1]].late;
    const places = alone ? (tight && !late ? 1 : 2) : apart ? 3 : g.weaves.length;
    const distance = tight
      ? tightSlot(places, names, sizes, apart ? sizes.weave + WEAVE_GAP : weaveStep(places))
      : slot(places, names, sizes);
    const from = centre + sizes.gcd / 2;
    const to = centre + distance - sizes.gcd / 2;
    if (alone) {
      step(g.weaves[0], "weave", weaveCentres(places, from, to, sizes.weave)[late ? 1 : 0]);
    } else if (apart) {
      const centres = weaveCentres(places, from, to, sizes.weave);
      weaves(g.weaves, from, to, [centres[0], centres[2]]);
    } else if (g.weaves.length) {
      weaves(g.weaves, from, to);
    }
    railEnd = centre + distance - sizes.gcd / 2;
    centre += distance;
  });

  // ---- time to x: straight between the steps drawn, the pull and the end of what is drawn
  const drawn = steps.map((s) => ({ at: result.placed[s.index].at, x: s.x }));
  const firstTime = drawn.length ? Math.min(...drawn.map((d) => d.at)) : 0;
  const lastDrawnEnd = steps.length ? Math.max(...steps.map((s) => result.placed[s.index].end)) : 0;
  // the end of what is drawn: when the next GCD is used, or with none, when the rotation is over
  // (its last GCD's recast included)
  const endTime = Math.max(next ?? Math.max(lastDrawnEnd, result.end), lastDrawnEnd);
  const anchors = [...drawn, { at: 0, x: pullX }].sort((a, b) => a.at - b.at || a.x - b.x);
  if (endTime > anchors[anchors.length - 1].at + EPS) {
    anchors.push({ at: endTime, x: railEnd });
  }
  const xAt = (t: number): number => {
    if (t <= anchors[0].at) {
      return anchors[0].x;
    }
    let k = 0;
    while (k + 1 < anchors.length && anchors[k + 1].at <= t + EPS) {
      k++;
    }
    const a = anchors[k];
    const b = anchors[k + 1];
    return !b || b.at - a.at < EPS ? a.x : a.x + ((t - a.at) / (b.at - a.at)) * (b.x - a.x);
  };

  // ---- the statuses' lines
  const listed = imageBuffs(job);
  const listedIds = new Set(listed.map((b) => b.status.id));
  const inRange = (from: number, to: number) => steps.length > 0 && from < endTime - EPS && to > firstTime + EPS;
  const buffsInRange = listed
    .filter((b) => result.spans.some((span) => span.status === b.status.index && inRange(span.from, span.to)))
    .map((b) => b.status.id);
  const spans = result.spans
    .filter((span) => {
      const status = job.statuses[span.status];
      return status && listedIds.has(status.id) && options.buffs.has(status.id) && inRange(span.from, span.to);
    })
    .map((span) => {
      const status = job.statuses[span.status];
      // a rotation without a loop ends with its last action, and the simulation's spans with it:
      // a status still up then lasts on, for its whole time when that is longer
      const cut = span.to >= result.end - EPS;
      const arrow = cut || span.to > endTime + EPS;
      const seconds = cut ? Math.max(span.to - span.from, status.duration) : span.to - span.from;
      const x1 = xAt(span.from);
      // the ability drawn that granted it, at or just before it started
      const by = steps
        .filter((s) => result.placed[s.index].at <= span.from + EPS && grants(result.placed[s.index].action, span.status))
        .pop();
      return {
        statusId: status.id,
        name: status.name,
        ...(by ? { icon: by.icon } : {}),
        x1,
        x2: arrow ? railEnd : Math.max(x1 + 4, xAt(span.to)),
        arrow,
        seconds: roundSeconds(seconds),
      };
    })
    .sort((a, b) => a.x1 - b.x1 || a.x2 - b.x2);
  // in the order they start, the first at the bottom: the line down to a row then never crosses
  // the line of a row above it, which starts later (as on The Balance's charts)
  const bars: ChartBar[] = spans.map((bar, k) => ({
    ...bar,
    y: barsTop + (spans.length - 1 - k) * BAR_ROW + BAR_ROW / 2,
    top: numberY + NUMBER_HEIGHT + 2,
    color: k,
  }));

  // the image is as wide as its rail, and as its widest line's name in any language
  const labelEnd = Math.max(
    0,
    ...bars.map((bar) => {
      const longest = Math.max(...Object.values(bar.name).map((text) => textWidth(String(text), BAR_FONT)));
      return bar.x1 + BAR_LABEL_OFFSET + 24 + longest + textWidth(` ${bar.seconds} s`, BAR_FONT) + 12;
    })
  );
  const width = Math.ceil(Math.max(MIN_WIDTH, railEnd + PAD_X, labelEnd + PAD_X));
  const height = Math.ceil(barsTop + bars.length * BAR_ROW + PAD_BOTTOM);

  return {
    width,
    height,
    steps,
    times,
    timeY,
    pull: { x: pullX, y1: timeY + 4, y2: railY + sizes.gcd / 2 },
    rail: { x1: pullX + 4, x2: railEnd, y: railY },
    numberY,
    bars,
    gcds: gcds.length,
    left,
    buffsInRange,
  };
}
