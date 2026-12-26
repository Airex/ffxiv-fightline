import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import type { Translation } from "../../core/Models";
import { POTION, RotationAction, RotationDoc, RotationJob, RotationStats } from "../../core/Rotation/model";
import { AbilityNote, abilityNotes } from "../../core/Rotation/notes";
import { DamageEvent, PlacedStep, SimResult } from "../../core/Rotation/simulate";
import { imageBuffs, OpenerChart, openerChart, OpenerChartOptions, timeText, usable } from "../rotation/image/openerChart";
import { clock } from "../rotation/rotation.view";

/*
  What the page of a published rotation shows, worked out from the rotation as the planner plays
  it: the order of its opener and loop, where its damage comes from and what it was made with.
  Nothing here touches the page.
*/

// ---------------------------------------------------------------- the opener and the loop

/** The most GCDs the chart draws: what the opener has after them follows as rows of icons. */
export const MAX_CHART_GCDS = 24;
/** The chart is not drawn smaller than this: its names could not be read. It scrolls instead. */
export const MIN_CHART_SCALE = 0.75;

/** The GCDs of the opener the chart draws. Without a loop, everything after the pull is the opener. */
export function chartGcds(result: SimResult): number {
  const gcds = result.placed.filter((p) => usable(p) && p.action.gcd && p.part === "opener" && p.pass === 0).length;
  return Math.min(MAX_CHART_GCDS, gcds);
}

/** The sizes of the icons of the chart on a phone. */
const PHONE_ICONS = { gcdSize: 34, weaveSize: 24 };

/** A chart that is too wide for its room even at the smallest it is drawn: a tighter one takes its place. */
export function needsTight(room: number, width: number): boolean {
  // no room is one that was not measured
  return room > 0 && width * MIN_CHART_SCALE > room;
}

/** How large a chart is drawn in the room it has: never larger than it is made, and never too small to read. */
export function chartScale(room: number, width: number): number {
  // no room is one that was not measured
  return room > 0 && width > 0 ? Math.max(MIN_CHART_SCALE, Math.min(1, room / width)) : 1;
}

/** An ability of a row of icons. */
export interface IconStep {
  action: RotationAction;
  /** The number of the note on it. */
  mark?: number;
}

/** A GCD with the abilities after it, up to the next GCD; those before the first GCD have none. */
export interface IconGroup {
  gcd: IconStep | null;
  weaves: IconStep[];
}

/** A step as an icon, with the number of the note on it. */
function iconStep(placed: PlacedStep, marks?: ReadonlyMap<PlacedStep, number>): IconStep {
  const mark = marks?.get(placed);
  return { action: placed.action, ...(mark ? { mark } : {}) };
}

/**
 * The steps that are used, in the order of their time, a GCD and what is woven after it together.
 * `marks`: the numbers of the notes on them.
 */
export function iconGroups(steps: readonly PlacedStep[], marks?: ReadonlyMap<PlacedStep, number>): IconGroup[] {
  const groups: IconGroup[] = [];
  for (const placed of steps.filter(usable).sort((a, b) => a.at - b.at)) {
    const step = iconStep(placed, marks);
    if (placed.action.gcd) {
      groups.push({ gcd: step, weaves: [] });
    } else if (groups.length) {
      groups[groups.length - 1].weaves.push(step);
    } else {
      groups.push({ gcd: null, weaves: [step] });
    }
  }
  return groups;
}

/** What is used before the pull, with its seconds before it as the chart writes them. */
export interface BeforeStep extends IconStep {
  time: string;
}

/** The opener as rows of icons: what is used before the pull, then all of its GCDs. */
export interface OpenerRows {
  before: BeforeStep[];
  groups: IconGroup[];
}

/** A status the chart draws a line for, told once: its icon there, and how long it lasts. */
export interface StatusChip {
  id: string;
  name: Translation;
  icon?: string;
  seconds: number;
}

/** The statuses of the chart's lines, in the order they start, each as at its first use. */
export function statusChips(chart: OpenerChart | null): StatusChip[] {
  const chips = new Map<string, StatusChip>();
  for (const { statusId: id, name, icon, seconds } of chart?.bars || []) {
    if (!chips.has(id)) {
      chips.set(id, { id, name, seconds, ...(icon ? { icon } : {}) });
    }
  }
  return [...chips.values()];
}

/** The order of a rotation, as the page shows it. */
export interface RotationOrder {
  /** The opener as the opener image draws it; null when it has nothing to draw. */
  chart: OpenerChart | null;
  /** What the opener has after the chart's last ability. */
  after: IconGroup[];
  /** The whole opener as rows of icons, in place of the chart and what is after it. */
  rows: OpenerRows;
  /** What the lines of the chart tell, for the rows. */
  statuses: StatusChip[];
  /** One pass of the loop; empty without a loop. */
  loop: IconGroup[];
  /** Abilities that cannot be used where they are placed: left out of all three. */
  left: number;
  /** The notes on the abilities: their numbers stand at the icons of all three. */
  notes: AbilityNote[];
}

/**
 * The chart of the opener: as the opener image draws it; tighter, for a card it does not fit into;
 * or tighter still, without names and with smaller icons, for a phone.
 */
export type ChartFit = "full" | "tight" | "phone";

const FIT_OPTIONS: Record<ChartFit, Pick<OpenerChartOptions, "names" | "tight" | "gcdSize" | "weaveSize">> = {
  full: { names: true },
  tight: { names: true, tight: true },
  phone: { names: false, tight: true, ...PHONE_ICONS },
};

/** The opener as a chart; null when it has nothing to draw. */
export function orderChart(job: RotationJob, result: SimResult, doc: RotationDoc, fit: ChartFit): OpenerChart | null {
  const gcds = chartGcds(result);
  if (!gcds && !result.placed.some((p) => p.part === "prepull" && usable(p))) {
    return null;
  }
  return openerChart(job, result, doc, {
    gcds,
    buffs: new Set(imageBuffs(job).filter((b) => b.on).map((b) => b.status.id)),
    header: false,
    marks: new Map(abilityNotes(result, doc).map((note) => [note.index, note.number])),
    ...FIT_OPTIONS[fit],
  });
}

/** The opener as a chart and what follows it as rows of icons, and all of it as rows: every step of the first pass once in each. */
export function rotationOrder(job: RotationJob, result: SimResult, doc: RotationDoc): RotationOrder {
  const notes = abilityNotes(result, doc);
  const marks = new Map(notes.map((note) => [result.placed[note.index], note.number]));
  const chart = orderChart(job, result, doc, "full");
  const drawn = new Set(chart?.steps.map((s) => s.index));
  const opener = result.placed.filter((p) => p.part === "opener" && p.pass === 0);
  return {
    chart,
    after: iconGroups(result.placed.filter((p, i) => p.part === "opener" && p.pass === 0 && !drawn.has(i)), marks),
    rows: {
      before: result.placed
        .filter((p) => p.part === "prepull" && usable(p))
        .sort((a, b) => a.at - b.at)
        .map((p) => ({ ...iconStep(p, marks), time: timeText(p.at) })),
      groups: iconGroups(opener, marks),
    },
    statuses: statusChips(chart),
    loop: result.loop ? iconGroups(result.placed.filter((p) => p.part === "loop" && p.pass === 0), marks) : [],
    left: result.placed.filter((p) => p.pass === 0 && !p.skipped && !usable(p)).length,
    notes,
  };
}

// ---------------------------------------------------------------- where the damage comes from

/** What one ability deals over the fight, or the auto-attacks. */
export interface DamageShare {
  /** None for the damage no step deals. */
  action: RotationAction | null;
  /** What kind of damage it is; without an action, only auto-attacks. */
  kind: DamageEvent["kind"];
  /** How often the ability is used, every pass of the loop counted; 0 without one. */
  uses: number;
  damage: number;
  /** Its part of all damage, 0 to 1. */
  share: number;
}

/**
 * The damage of the whole fight by ability, the largest first. A hit counts for the ability its
 * step used: damage over time for the one that put it on or renewed it (a Bard's Iron Jaws), a
 * pet's hits for the one that called it.
 */
export function damageShares(result: SimResult): DamageShare[] {
  const rows = new Map<string, DamageShare>();
  let total = 0;
  for (const event of result.events) {
    const action = event.src >= 0 ? result.placed[event.src].action : null;
    const key = action ? String(action.id) : event.kind;
    const row = rows.get(key) ?? { action, kind: event.kind, uses: 0, damage: 0, share: 0 };
    row.damage += event.damage;
    total += event.damage;
    rows.set(key, row);
  }
  for (const step of result.placed.filter(usable)) {
    const row = rows.get(String(step.action.id));
    if (row) {
      row.uses++;
    }
  }
  return [...rows.values()]
    .filter((row) => row.damage > 0)
    .map((row) => ({ ...row, share: row.damage / total }))
    .sort((a, b) => b.damage - a.damage);
}

// ---------------------------------------------------------------- what it was made with

/** A setting and its value: a text as it is, or the key of one. */
export interface MadeWithRow {
  labelKey: string;
  value?: string;
  valueKey?: string;
}

/** How the values are written in the page's language. */
export interface MadeWithTexts {
  number(value: number): string;
  name(translation: Translation): string;
  /** The name of a party buff, by its key. */
  buff(key: string): string;
}

/** The stats of the planner's settings for a job, with the labels it gives them there. */
export function statRows(job: RotationJob): { key: keyof RotationStats; labelKey: string }[] {
  return [
    { key: "weaponDamage", labelKey: marker("component.job.stat.weaponDamage") },
    { key: "mainStat", labelKey: `rotation.settings.stat.${job.def.mainStat}` },
    { key: "criticalHit", labelKey: marker("component.job.stat.criticalHit") },
    { key: "determination", labelKey: marker("component.job.stat.determination") },
    { key: "directHit", labelKey: marker("component.job.stat.directHit") },
    { key: "speed", labelKey: job.def.speed === "sks" ? marker("rotation.settings.skillSpeed") : marker("rotation.settings.spellSpeed") },
    ...(job.def.role === "tank" ? [{ key: "tenacity" as const, labelKey: marker("component.job.stat.tenacity") }] : []),
  ];
}

/** What the owner set: the fight, the stats, the potion and the party. */
export function madeWith(job: RotationJob, doc: RotationDoc, texts: MadeWithTexts): MadeWithRow[] {
  const { settings } = doc;
  const none = marker("publishedRotation.none");
  // the settings always have a potion: it is none when the rotation does not drink it
  const drunk = [...doc.prepull, ...doc.steps].some((s) => s.a === POTION);
  const potion = drunk ? job.potions.find((p) => p.id === settings.potion) : undefined;
  const buffs = settings.party.filter((b) => !b.off).map((b) => texts.buff(b.buff));
  const rows: MadeWithRow[] = [
    { labelKey: marker("rotation.settings.fight"), value: clock(settings.fight) },
    ...statRows(job).map(({ key, labelKey }) => ({ labelKey, value: texts.number(settings.stats[key]) })),
    { labelKey: marker("rotation.settings.potion"), ...(potion ? { value: texts.name(potion.name) } : { valueKey: none }) },
    {
      labelKey: marker("rotation.settings.partyBonus"),
      valueKey: settings.partyBonus ? marker("publishedRotation.yes") : marker("publishedRotation.no"),
    },
    { labelKey: marker("rotation.settings.party"), ...(buffs.length ? { value: buffs.join(", ") } : { valueKey: none }) },
  ];
  if (settings.targets > 1) {
    rows.push({ labelKey: marker("rotation.settings.targets"), value: texts.number(settings.targets) });
  }
  if (settings.downtime.length) {
    rows.push({
      labelKey: marker("rotation.settings.downtime"),
      value: settings.downtime.map(([from, to]) => `${clock(from)}–${clock(to)}`).join(", "),
    });
  }
  return rows;
}
