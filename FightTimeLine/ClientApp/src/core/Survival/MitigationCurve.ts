import { DataItem } from "vis-timeline";
import type { Holders } from "../Holders";
import { DamageType } from "../Models";
import { Utils, startOffsetConst } from "../Utils";
import { PlanClock, runningClock } from "../Checkpoints";
import { Translate } from "../ExportModels";
import { attacksInOrder, defsAt, visitDefensives } from "../Defensives/functions";
import { MitigationVisitor } from "../Defensives/visitors";

/** The id of the boss timeline row the curve is drawn in, and of its one item. */
export const CURVE_GROUP = "mitigationCurve";
export const CURVE_ITEM = "mitigationCurve_item";

/** What every player of the party has, from `start` to `end` (ms, as the timeline's dates). */
export interface CurveStep {
  start: number;
  end: number;
  /** Mitigation of a physical hit, 0..1: the lowest of any player. */
  physical: number;
  /** Mitigation of a magical hit, 0..1. */
  magical: number;
  /** Shields as a share of max HP: the lowest of any player with HP. */
  shield: number;
}

/** A boss attack, as a spike of the damage left after the party's mitigation. */
export interface CurveSpike {
  id: string;
  name: string;
  at: number;
  type: DamageType;
  raw: number;
  /** The mitigation every player has at the attack, for its damage type. */
  mitigation: number;
  /** Raw damage less that mitigation, before shields. */
  damage: number;
}

export interface MitigationCurve {
  steps: CurveStep[];
  spikes: CurveSpike[];
}

/**
 * The mitigation and shields every player has at `at` for a hit of this damage type: the
 * lowest of the party, so a personal cooldown does not lift it. Shields count in full, as
 * when they do not carry over between hits.
 */
export function partyMitigationAt(
  holders: Holders,
  at: Date,
  damageType: DamageType
): { mitigation: number; shield: number } {
  const visitor = new MitigationVisitor(holders);
  const abs = defsAt(holders, at).flatMap((d) => d.abilities);
  visitDefensives(holders, abs, { at, damageType }, visitor);
  const players = visitor.build();
  if (!players.length) {
    return { mitigation: 0, shield: 0 };
  }
  const withHp = players.filter((p) => (holders.jobs.get(p.id)?.stats.hp || 0) > 0);
  return {
    mitigation: Math.min(...players.map((p) => p.mitigation)),
    shield: withHp.length ? Math.min(...withHp.map((p) => p.shield)) : 0,
  };
}

/**
 * The times a defensive's effect starts or ends: between two of them what the party has
 * does not change, so it is worked out once for each stretch.
 */
function breakpoints(holders: Holders): number[] {
  const times = new Set<number>([startOffsetConst]);
  holders.itemUsages
    .filter((it) => it.ability.isDef)
    .forEach((it) =>
      it.ability.ability.statuses?.forEach((st) => {
        times.add(it.startAsNumber);
        times.add(Math.min(it.startAsNumber + it.durationOf(st) * 1000, it.resetAt ?? Infinity));
      })
    );
  return Array.from(times)
    .filter((t) => t >= startOffsetConst)
    .sort((a, b) => a - b);
}

/** The party's mitigation over the plan, and its boss attacks as spikes. */
export function mitigationCurve(holders: Holders): MitigationCurve {
  const attacks = attacksInOrder(holders);
  const times = breakpoints(holders);
  const lastAttack = attacks.length ? attacks[attacks.length - 1].startAsNumber : startOffsetConst;
  // the curve runs a little past the last attack or effect
  times.push(Math.max(times[times.length - 1], lastAttack) + 10_000);

  const steps: CurveStep[] = [];
  for (let i = 0; i + 1 < times.length; i++) {
    const start = times[i];
    const end = times[i + 1];
    const middle = new Date((start + end) / 2);
    const physical = partyMitigationAt(holders, middle, DamageType.Physical);
    const magical = partyMitigationAt(holders, middle, DamageType.Magical).mitigation;
    const last = steps[steps.length - 1];
    if (last && last.physical === physical.mitigation && last.magical === magical && last.shield === physical.shield) {
      last.end = end;
    } else {
      steps.push({ start, end, physical: physical.mitigation, magical, shield: physical.shield });
    }
  }

  const spikes = attacks
    .filter((a) => (a.damageValue || 0) > 0)
    .map((a) => {
      const raw = a.damageValue;
      const mitigation = partyMitigationAt(holders, a.start, a.type).mitigation;
      return {
        id: a.id,
        name: a.attack.name,
        at: a.startAsNumber,
        type: a.type,
        raw,
        mitigation,
        damage: raw * (1 - mitigation),
      };
    });

  return { steps, spikes };
}

/** The curve's top, as a share: half at least, so a quiet plan does not look stacked. */
export function curveScale(steps: readonly CurveStep[]): number {
  const top = Math.max(0.5, ...steps.map((s) => Math.max(s.physical, s.magical, s.shield)));
  return Math.min(1, Math.ceil(top * 10) / 10);
}

/**
 * For each damage type, the stretches it is drawn strongly in: up to an attack of that type,
 * from the attack before it. An attack of both types makes both strong; past the last attack
 * neither is.
 */
export function strongRanges(spikes: readonly CurveSpike[], type: DamageType.Physical | DamageType.Magical): [number, number][] {
  const ranges: [number, number][] = [];
  let from = startOffsetConst;
  for (const s of spikes) {
    if ((s.type & type) === type) {
      ranges.push([from, s.at]);
    }
    from = s.at;
  }
  return ranges;
}

/** In the SVG a unit across is a tenth of a second from the start of the fight. */
const X_UNIT_MS = 100;
/** The bottom of the curve's box; its top is 0. */
const HEIGHT = 100;

const x = (t: number) => ((t - startOffsetConst) / X_UNIT_MS).toFixed(1);
const y = (value: number, scale: number) => (HEIGHT - (Math.min(value, scale) / scale) * (HEIGHT - 4)).toFixed(1);

/** A step line of `key` over the steps, kept to `from`..`to`. */
export function stepPath(
  steps: readonly CurveStep[],
  key: "physical" | "magical" | "shield",
  scale: number,
  from = -Infinity,
  to = Infinity
): string {
  const parts: string[] = [];
  for (const s of steps) {
    const start = Math.max(s.start, from);
    const end = Math.min(s.end, to);
    if (end <= start) {
      continue;
    }
    const level = y(s[key], scale);
    parts.push(parts.length ? `L${x(start)} ${level}` : `M${x(start)} ${level}`);
    parts.push(`L${x(end)} ${level}`);
  }
  return parts.join(" ");
}

/** The area under the shields line, down to the bottom: one shape for each stretch with a shield. */
export function shieldArea(steps: readonly CurveStep[], scale: number): string {
  const shapes: string[] = [];
  let run: CurveStep[] = [];
  const close = () => {
    if (run.length) {
      const top = run.map((s) => `L${x(s.start)} ${y(s.shield, scale)} L${x(s.end)} ${y(s.shield, scale)}`).join(" ");
      shapes.push(`M${x(run[0].start)} ${HEIGHT} ${top} L${x(run[run.length - 1].end)} ${HEIGHT} Z`);
      run = [];
    }
  };
  for (const s of steps) {
    if (s.shield > 0 && (!run.length || run[run.length - 1].end === s.start)) {
      run.push(s);
    } else {
      close();
      if (s.shield > 0) {
        run.push(s);
      }
    }
  }
  close();
  return shapes.join(" ");
}

const percent = (v: number) => `${Math.round(v * 100)}%`;

const TYPE_CLASS: Partial<Record<DamageType, string>> = {
  [DamageType.Physical]: "phys",
  [DamageType.Magical]: "mag",
};

function stepTitle(s: CurveStep, t: Translate, clock: PlanClock): string {
  return t("mitigationCurve.step", {
    from: clock.at(s.start),
    to: clock.end(s.end),
    physical: percent(s.physical),
    magical: percent(s.magical),
    shield: percent(s.shield),
  });
}

function spikeTitle(s: CurveSpike, t: Translate, clock: PlanClock): string {
  return t("mitigationCurve.spike", {
    name: s.name,
    time: clock.at(s.at),
    raw: Math.round(s.raw),
    mitigation: percent(s.mitigation),
    damage: Math.round(s.damage),
  });
}

/**
 * The curve as one background item over the whole fight. Its SVG is drawn in time units
 * and stretched to the item, so a zoom draws it again without working it out again.
 */
export function mitigationCurveItem(curve: MitigationCurve, t: Translate, clock: PlanClock = runningClock): DataItem | undefined {
  const { steps, spikes } = curve;
  if (!steps.length) {
    return undefined;
  }
  const start = steps[0].start;
  const end = steps[steps.length - 1].end;
  const scale = curveScale(steps);
  const topRaw = Math.max(0, ...spikes.map((s) => s.raw));

  const strong = (type: DamageType.Physical | DamageType.Magical, cls: string) =>
    strongRanges(spikes, type)
      .map(([from, to]) => stepPath(steps, cls === "phys" ? "physical" : "magical", scale, from, to))
      .filter(Boolean)
      .map((d) => `<path class="mc-line ${cls} strong" d="${d}"/>`)
      .join("");

  const stretches = steps
    .map(
      (s) =>
        `<rect class="mc-hover" x="${x(s.start)}" y="0" width="${((s.end - s.start) / X_UNIT_MS).toFixed(1)}" height="${HEIGHT}">` +
        `<title>${Utils.escapeHtml(stepTitle(s, t, clock))}</title></rect>`
    )
    .join("");

  const spikeMarks = spikes
    .map((s) => {
      const cls = TYPE_CLASS[s.type] ?? "other";
      const at = x(s.at);
      const rawTop = (HEIGHT - (s.raw / topRaw) * (HEIGHT - 4)).toFixed(1);
      const top = (HEIGHT - (s.damage / topRaw) * (HEIGHT - 4)).toFixed(1);
      return (
        `<g class="mc-spike ${cls}"><title>${Utils.escapeHtml(spikeTitle(s, t, clock))}</title>` +
        `<line class="raw" x1="${at}" x2="${at}" y1="${HEIGHT}" y2="${rawTop}"/>` +
        `<line class="hit" x1="${at}" x2="${at}" y1="${HEIGHT}" y2="${top}"/>` +
        `<line class="grip" x1="${at}" x2="${at}" y1="${HEIGHT}" y2="${rawTop}"/></g>`
      );
    })
    .join("");

  const width = ((end - start) / X_UNIT_MS).toFixed(1);
  const content =
    `<svg class="mc" viewBox="0 0 ${width} ${HEIGHT}" preserveAspectRatio="none" data-scale="${scale}">` +
    stretches +
    `<path class="mc-shield" d="${shieldArea(steps, scale)}"/>` +
    `<path class="mc-line phys" d="${stepPath(steps, "physical", scale)}"/>` +
    `<path class="mc-line mag" d="${stepPath(steps, "magical", scale)}"/>` +
    strong(DamageType.Physical, "phys") +
    strong(DamageType.Magical, "mag") +
    spikeMarks +
    `</svg>`;

  return {
    id: CURVE_ITEM,
    group: CURVE_GROUP,
    type: "background",
    start: new Date(start),
    end: new Date(end),
    content,
    className: "mitigationCurve",
  };
}

/** The row's label: its name, the top of its scale and what each line is. */
export function mitigationCurveLabel(scale: number, t: Translate): string {
  const e = (key: string, params?: Record<string, unknown>) => Utils.escapeHtml(t(key, params));
  return (
    `<div class="mc-label">` +
    `<span class="mc-name">${e("mitigationCurve.label")}</span>` +
    `<span class="mc-key phys">${e("mitigationCurve.physical")}</span>` +
    `<span class="mc-key mag">${e("mitigationCurve.magical")}</span>` +
    `<span class="mc-key shield">${e("mitigationCurve.shield")}</span>` +
    `<span class="mc-top">${e("mitigationCurve.top", { top: percent(scale) })}</span>` +
    `</div>`
  );
}
