import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import type { DataItem } from "vis-timeline";
import type { Translate } from "./ExportModels";
import type { Holders } from "./Holders";
import { checkpointTimes, PlanClock, runningClock } from "./Checkpoints";
import type {
  IAbilityUsageData,
  IBossAbilityUsageData,
  IDowntimeSerializeData,
  IFightSerializeData,
  IJobSerializeData,
  IStanceUsageData,
} from "./SerializeController";
import { readPlanNote } from "./PlanNotes";
import { Utils } from "./Utils";
import { bossGroup } from "./Plan/PlanContext";

/*
 * What differs between two versions of a plan, or between a version and the plan as it is now.
 * Both sides are plans as Save writes them. Every job, use, stance, attack, phase and sequence
 * keeps its id from version to version, so they are matched by id: the same id in both is the
 * same thing, moved or changed; an id on one side only was added or removed.
 */

export type VersionChangeKind = "added" | "removed" | "moved" | "changed";

/** What a change is of: a job of the party, a use, a stance, a boss attack, a phase, a sequence, a plan setting or the plan's notes. */
export type VersionChangeSubject = "job" | "use" | "stance" | "attack" | "phase" | "sequence" | "setting";

/** The settings of the plan a change can be of, and its notes. */
export type VersionSetting =
  | "boss"
  | "initialTarget"
  | "level"
  | "shieldsCarryOver"
  | "fromPrivateReport"
  | "autoPlan"
  | "notes";

/** What of an attack, a job, a use or a phase changed, by the words the table uses. */
export type VersionChangeField =
  | "name"
  | "damage"
  | "damageType"
  | "tags"
  | "hits"
  | "description"
  | "player"
  | "stats"
  | "pet"
  | "job"
  | "settings"
  | "time"
  | "color"
  | "comment"
  | "checkpoint"
  | "other";

/** One difference: side A is the older one, or the version; side B the newer one, or the plan now. */
export interface VersionChange {
  subject: VersionChangeSubject;
  kind: VersionChangeKind;
  /** The id of what changed; for a setting, the setting. */
  id: string;
  /** For a job, a use and a stance: the job's id and its name (in English, as the plan keeps it). */
  jobId?: string;
  jobName?: string;
  /** The player of that job, from side B or, when it is gone there, from side A. */
  actorName?: string;
  /**
   * What it is: the ability (in English), the attack's name, the sequence's name; for a job its
   * name; for a setting, the setting.
   */
  name: string;
  /** Its time on side A and on side B, on the timeline's scale (see Utils.getDateFromOffset); none where it is not. */
  atA?: number;
  atB?: number;
  /** For a change: what of it changed. */
  fields?: VersionChangeField[];
  /** What it is on each side, as a short text where it can be said: a name, a time, a value. */
  valueA?: string;
  valueB?: string;
  /** For a phase: whether it had "Checkpoint when this phase ends" on side A and on side B. */
  checkpointA?: boolean;
  checkpointB?: boolean;
}

/** How many changes of each kind the bar says. */
export interface VersionDiffCounts {
  usesMoved: number;
  usesAdded: number;
  usesRemoved: number;
  /** Every change of a boss attack: added, removed, moved or changed. */
  attacks: number;
  /** The rest: the party, settings of uses, stances, phases, sequences, settings of the plan. */
  other: number;
}

/** A side of a comparison in the Version differences table: a version, or the plan as it is now. */
export interface VersionDiffSide {
  name: string;
  /** When the version was kept, as the server sends it; none for the plan as it is now. */
  createDate?: string;
  data: IFightSerializeData;
}

/** What the table's link gave: the two sides, or why there are none. */
export type VersionDiffInput =
  | { a: VersionDiffSide; b: VersionDiffSide }
  /** link: the link does not name two versions; notFound: the plan does not have one of them */
  | { problem: "link" | "notFound" };

export interface VersionDiff {
  /** In time order; those without a time (the plan's settings, the party, the sequences) first. */
  changes: VersionChange[];
  counts: VersionDiffCounts;
}

const list = <T>(value: unknown): T[] =>
  Array.isArray(value) ? (value.filter((it) => it && typeof it === "object") as T[]) : [];

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A time of a saved plan on the timeline's scale; undefined for a time that is not one. */
function timeOf(offset: unknown): number | undefined {
  if (typeof offset !== "string" || !/^-?\d+:\d{1,2}$/.test(offset.trim())) {
    return undefined;
  }
  const at = Utils.getDateFromOffset(offset.trim()).valueOf();
  return Number.isFinite(at) ? at : undefined;
}

const formatTime = (at: number | undefined, clock: PlanClock = runningClock): string => (at === undefined ? "" : clock.at(at));

/** JSON with the keys in order and without what is undefined: two objects that hold the same give the same text. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return "[" + value.map((it) => (it === undefined ? "null" : canonical(it))).join(",") + "]";
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value).filter((k) => (value as Record<string, unknown>)[k] !== undefined).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical((value as Record<string, unknown>)[k])).join(",") + "}";
  }
  return JSON.stringify(value ?? null);
}

const byId = <T extends { id?: unknown }>(items: T[]): Map<string, T> => {
  const map = new Map<string, T>();
  items.forEach((it) => {
    if (typeof it.id === "string" && it.id && !map.has(it.id)) {
      map.set(it.id, it);
    }
  });
  return map;
};

/** The boss attacks and phases a plan keeps in its boss, as Save writes them. */
export function bossPartsOf(plan: IFightSerializeData | undefined): {
  attacks: IBossAbilityUsageData[];
  downTimes: IDowntimeSerializeData[];
} {
  const data = plan?.boss?.data;
  let parsed: unknown = data;
  if (typeof data === "string") {
    try {
      parsed = data ? JSON.parse(data) : null;
    } catch {
      parsed = null;
    }
  }
  const boss = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
  return {
    attacks: list<IBossAbilityUsageData>(boss.attacks).filter((a) => a.ability && typeof a.ability === "object"),
    downTimes: list<IDowntimeSerializeData>(boss.downTimes),
  };
}

/** The checkpoints of a plan as Save writes it, on the timeline's scale. */
export function planCheckpoints(plan: IFightSerializeData | undefined): readonly number[] {
  return checkpointTimes(
    bossPartsOf(plan).downTimes.flatMap((d) => {
      const start = timeOf(d.start);
      const end = timeOf(d.end);
      return start === undefined || end === undefined
        ? []
        : [{ start: new Date(start), end: new Date(end), checkpoint: d.checkpoint === true }];
    })
  );
}

/** The keys of an attack, by the word the table says them with. */
const ATTACK_FIELDS: Record<string, VersionChangeField> = {
  name: "name",
  rawDamage: "damage",
  type: "damageType",
  tags: "tags",
  hitPattern: "hits",
  hitTargets: "hits",
  notHealed: "hits",
  description: "description",
};

const FIELD_ORDER: VersionChangeField[] = [
  "name", "damage", "damageType", "tags", "hits", "description", "player", "stats", "pet", "job",
  "settings", "time", "color", "comment", "checkpoint", "other",
];

const orderFields = (fields: Set<VersionChangeField>): VersionChangeField[] =>
  FIELD_ORDER.filter((f) => fields.has(f));

/** What of two attacks differs, apart from their time. */
function attackFields(a: Record<string, unknown>, b: Record<string, unknown>): VersionChangeField[] {
  const fields = new Set<VersionChangeField>();
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete("offset");
  keys.forEach((key) => {
    if (canonical(a[key]) !== canonical(b[key])) {
      fields.add(ATTACK_FIELDS[key] || "other");
    }
  });
  return orderFields(fields);
}

/** The short text of an attack on one side, by what changed of it: its name, and its damage when that changed. */
function attackValue(attack: Record<string, unknown>, fields: VersionChangeField[]): string {
  const parts = [text(attack.name)];
  if (fields.includes("damage") && typeof attack.rawDamage === "number") {
    parts.push(String(attack.rawDamage));
  }
  return parts.filter(Boolean).join(" · ");
}

/** The note of a use, from its settings as Save writes them (JSON of [{ name, value }]). */
function useSettings(settings: unknown): { key: string; note: string } {
  let parsed: unknown = settings;
  // settings written twice as JSON by older versions are read through
  for (let i = 0; i < 2 && typeof parsed === "string"; i++) {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      break;
    }
  }
  const items = list<{ name?: unknown; value?: unknown }>(parsed);
  const note = items.find((s) => s.name === "note");
  return { key: canonical(Array.isArray(parsed) ? parsed : parsed ?? null), note: typeof note?.value === "string" ? note.value : "" };
}

const statsOf = (job: IJobSerializeData): string => canonical(job.stats && typeof job.stats === "object" ? job.stats : {});

/**
 * What differs from plan `a` to plan `b`. Either can be anybody's plan as it was read: what is
 * not a list, or an entry without an id, is left out.
 * @param clocks the clocks the texts of side A and side B tell their times by; the times
 *   themselves, and what is a change, go by the time since the pull
 */
export function diffPlans(
  a: IFightSerializeData | undefined,
  b: IFightSerializeData | undefined,
  { a: clockA, b: clockB }: { a: PlanClock; b: PlanClock } = { a: runningClock, b: runningClock }
): VersionDiff {
  const changes: VersionChange[] = [];

  // ---- the party
  const jobsA = byId(list<IJobSerializeData>(a?.jobs));
  const jobsB = byId(list<IJobSerializeData>(b?.jobs));
  const jobOf = (id: string) => jobsB.get(id) || jobsA.get(id);
  const jobFields = (id: string) => {
    const job = jobOf(id);
    return job ? { jobId: id, jobName: text(job.name), actorName: text(job.actorName) || undefined } : { jobId: id };
  };

  jobsA.forEach((job, id) => {
    if (!jobsB.has(id)) {
      changes.push({ subject: "job", kind: "removed", id, ...jobFields(id), name: text(job.name), valueA: text(job.actorName) || undefined });
    }
  });
  jobsB.forEach((job, id) => {
    const was = jobsA.get(id);
    if (!was) {
      changes.push({ subject: "job", kind: "added", id, ...jobFields(id), name: text(job.name), valueB: text(job.actorName) || undefined });
      return;
    }
    const fields = new Set<VersionChangeField>();
    if (text(was.name) !== text(job.name)) {
      fields.add("job");
    }
    if (text(was.actorName) !== text(job.actorName)) {
      fields.add("player");
    }
    if (statsOf(was) !== statsOf(job)) {
      fields.add("stats");
    }
    if (text(was.pet) !== text(job.pet)) {
      fields.add("pet");
    }
    if (fields.size) {
      const ordered = orderFields(fields);
      const say = (j: IJobSerializeData) =>
        [ordered.includes("job") ? text(j.name) : "", ordered.includes("player") ? text(j.actorName) : "", ordered.includes("pet") ? text(j.pet) : ""]
          .filter(Boolean)
          .join(" · ") || undefined;
      changes.push({ subject: "job", kind: "changed", id, ...jobFields(id), name: text(job.name), fields: ordered, valueA: say(was), valueB: say(job) });
    }
  });

  // ---- uses
  const usesA = byId(list<IAbilityUsageData>(a?.abilities));
  const usesB = byId(list<IAbilityUsageData>(b?.abilities));
  const sameUse = (x: IAbilityUsageData, y: IAbilityUsageData) => text(x.job) === text(y.job) && text(x.name) === text(y.name);
  usesA.forEach((use, id) => {
    const now = usesB.get(id);
    if (!now || !sameUse(use, now)) {
      changes.push({ subject: "use", kind: "removed", id, ...jobFields(text(use.job)), name: text(use.name), atA: timeOf(use.start) });
    }
  });
  usesB.forEach((use, id) => {
    const was = usesA.get(id);
    if (!was || !sameUse(was, use)) {
      changes.push({ subject: "use", kind: "added", id, ...jobFields(text(use.job)), name: text(use.name), atB: timeOf(use.start) });
      return;
    }
    const atA = timeOf(was.start);
    const atB = timeOf(use.start);
    if (atA !== atB) {
      changes.push({
        subject: "use", kind: "moved", id, ...jobFields(text(use.job)), name: text(use.name), atA, atB,
        valueA: formatTime(atA, clockA), valueB: formatTime(atB, clockB),
      });
    }
    const settingsA = useSettings(was.settings);
    const settingsB = useSettings(use.settings);
    if (settingsA.key !== settingsB.key) {
      changes.push({
        subject: "use", kind: "changed", id, ...jobFields(text(use.job)), name: text(use.name), atA, atB,
        fields: ["settings"], valueA: settingsA.note || undefined, valueB: settingsB.note || undefined,
      });
    }
  });

  // ---- stances
  const stancesA = byId(list<IStanceUsageData>(a?.stances));
  const stancesB = byId(list<IStanceUsageData>(b?.stances));
  const span = (s: { start: string; end: string }, clock: PlanClock = runningClock) => {
    const end = timeOf(s.end);
    // an end at a checkpoint is told in the part it ends; where the clock did not restart it is as it was saved
    const shownEnd = end === undefined || clock === runningClock || clock.end(end) === formatTime(end) ? text(s.end) : clock.end(end);
    return `${clock.offset(text(s.start))}–${shownEnd}`;
  };
  const sameStance = (x: IStanceUsageData, y: IStanceUsageData) => text(x.job) === text(y.job) && text(x.ability) === text(y.ability);
  stancesA.forEach((stance, id) => {
    const now = stancesB.get(id);
    if (!now || !sameStance(stance, now)) {
      changes.push({ subject: "stance", kind: "removed", id, ...jobFields(text(stance.job)), name: text(stance.ability), atA: timeOf(stance.start), valueA: span(stance, clockA) });
    }
  });
  stancesB.forEach((stance, id) => {
    const was = stancesA.get(id);
    if (!was || !sameStance(was, stance)) {
      changes.push({ subject: "stance", kind: "added", id, ...jobFields(text(stance.job)), name: text(stance.ability), atB: timeOf(stance.start), valueB: span(stance, clockB) });
      return;
    }
    if (span(was) !== span(stance)) {
      changes.push({
        subject: "stance", kind: "moved", id, ...jobFields(text(stance.job)), name: text(stance.ability),
        atA: timeOf(was.start), atB: timeOf(stance.start), valueA: span(was, clockA), valueB: span(stance, clockB),
      });
    }
  });

  // ---- boss attacks and phases
  const bossA = bossPartsOf(a);
  const bossB = bossPartsOf(b);
  const attacksA = byId(bossA.attacks);
  const attacksB = byId(bossB.attacks);
  attacksA.forEach((attack, id) => {
    if (!attacksB.has(id)) {
      const ability = attack.ability as unknown as Record<string, unknown>;
      changes.push({ subject: "attack", kind: "removed", id, name: text(ability.name), atA: timeOf(ability.offset), valueA: text(ability.name) || undefined });
    }
  });
  attacksB.forEach((attack, id) => {
    const ability = attack.ability as unknown as Record<string, unknown>;
    const was = attacksA.get(id);
    if (!was) {
      changes.push({ subject: "attack", kind: "added", id, name: text(ability.name), atB: timeOf(ability.offset), valueB: text(ability.name) || undefined });
      return;
    }
    const before = was.ability as unknown as Record<string, unknown>;
    const atA = timeOf(before.offset);
    const atB = timeOf(ability.offset);
    if (atA !== atB) {
      changes.push({
        subject: "attack", kind: "moved", id, name: text(ability.name), atA, atB,
        valueA: formatTime(atA, clockA), valueB: formatTime(atB, clockB),
      });
    }
    const fields = attackFields(before, ability);
    if (fields.length) {
      changes.push({
        subject: "attack", kind: "changed", id, name: text(ability.name), atA, atB, fields,
        valueA: attackValue(before, fields) || undefined, valueB: attackValue(ability, fields) || undefined,
      });
    }
  });

  const phasesA = byId(bossA.downTimes);
  const phasesB = byId(bossB.downTimes);
  const phaseText = (d: IDowntimeSerializeData, clock: PlanClock) => [span(d, clock), text(d.comment)].filter(Boolean).join(" · ");
  phasesA.forEach((phase, id) => {
    if (!phasesB.has(id)) {
      changes.push({ subject: "phase", kind: "removed", id, name: text(phase.comment), atA: timeOf(phase.start), valueA: phaseText(phase, clockA),
        ...(phase.checkpoint === true ? { checkpointA: true } : {}) });
    }
  });
  phasesB.forEach((phase, id) => {
    const was = phasesA.get(id);
    if (!was) {
      changes.push({ subject: "phase", kind: "added", id, name: text(phase.comment), atB: timeOf(phase.start), valueB: phaseText(phase, clockB),
        ...(phase.checkpoint === true ? { checkpointB: true } : {}) });
      return;
    }
    const fields = new Set<VersionChangeField>();
    if (text(was.start) !== text(phase.start) || text(was.end) !== text(phase.end)) {
      fields.add("time");
    }
    if (text(was.color) !== text(phase.color)) {
      fields.add("color");
    }
    if (text(was.comment) !== text(phase.comment)) {
      fields.add("comment");
    }
    if ((was.checkpoint === true) !== (phase.checkpoint === true)) {
      fields.add("checkpoint");
    }
    if (fields.size) {
      changes.push({
        subject: "phase", kind: "changed", id, name: text(phase.comment), atA: timeOf(was.start), atB: timeOf(phase.start),
        fields: orderFields(fields), valueA: phaseText(was, clockA), valueB: phaseText(phase, clockB),
        ...(was.checkpoint === true ? { checkpointA: true } : {}),
        ...(phase.checkpoint === true ? { checkpointB: true } : {}),
      });
    }
  });

  // ---- sequences
  const sequencesA = byId(list<{ id?: string; name?: string }>(a?.sequences));
  const sequencesB = byId(list<{ id?: string; name?: string }>(b?.sequences));
  sequencesA.forEach((sequence, id) => {
    if (!sequencesB.has(id)) {
      changes.push({ subject: "sequence", kind: "removed", id, name: text(sequence.name), valueA: text(sequence.name) || undefined });
    }
  });
  sequencesB.forEach((sequence, id) => {
    const was = sequencesA.get(id);
    if (!was) {
      changes.push({ subject: "sequence", kind: "added", id, name: text(sequence.name), valueB: text(sequence.name) || undefined });
    } else if (canonical(was) !== canonical(sequence)) {
      changes.push({
        subject: "sequence", kind: "changed", id, name: text(sequence.name),
        valueA: text(was.name) || undefined, valueB: text(sequence.name) || undefined,
      });
    }
  });

  // ---- the plan's settings
  const setting = (id: VersionSetting, valueA: string | undefined, valueB: string | undefined, differs: boolean) => {
    if (differs) {
      changes.push({ subject: "setting", kind: "changed", id, name: id, valueA, valueB });
    }
  };
  const bossName = (plan: IFightSerializeData | undefined) => text(plan?.boss?.name) || undefined;
  const bossKey = (plan: IFightSerializeData | undefined) => canonical({ id: plan?.boss?.id || "", ref: plan?.boss?.ref || "" });
  setting("boss", bossName(a), bossName(b), bossKey(a) !== bossKey(b));
  const targetName = (plan: IFightSerializeData | undefined) => {
    const target = text(plan?.initialTarget);
    const job = target && target !== bossGroup ? jobsB.get(target) || jobsA.get(target) : undefined;
    return job ? text(job.actorName) || text(job.name) : undefined;
  };
  setting("initialTarget", targetName(a), targetName(b), (text(a?.initialTarget) || bossGroup) !== (text(b?.initialTarget) || bossGroup));
  const levelOf = (plan: IFightSerializeData | undefined) => (typeof plan?.level === "number" ? String(plan.level) : undefined);
  setting("level", levelOf(a), levelOf(b), (levelOf(a) ?? "") !== (levelOf(b) ?? ""));
  const onOff = (value: unknown) => (value === true ? "on" : "off");
  setting("shieldsCarryOver", onOff(a?.shieldsCarryOver), onOff(b?.shieldsCarryOver), !!a?.shieldsCarryOver !== !!b?.shieldsCarryOver);
  setting("fromPrivateReport", onOff(a?.fromPrivateReport), onOff(b?.fromPrivateReport), !!a?.fromPrivateReport !== !!b?.fromPrivateReport);
  setting("autoPlan", undefined, undefined, canonical(a?.autoPlan ?? null) !== canonical(b?.autoPlan ?? null));

  // ---- the plan's notes: that they differ, not what of the text does
  const notesA = readPlanNote(a?.note);
  const notesB = readPlanNote(b?.note);
  if (notesA !== notesB) {
    changes.push({ subject: "setting", kind: !notesA ? "added" : !notesB ? "removed" : "changed", id: "notes", name: "notes" });
  }

  return { changes: sortChanges(changes), counts: countChanges(changes) };
}

/** Those without a time first, in the order they were found (settings, party, sequences), then by time. */
function sortChanges(changes: VersionChange[]): VersionChange[] {
  const rank: Record<VersionChangeSubject, number> = { setting: 0, job: 1, sequence: 2, phase: 3, attack: 4, stance: 5, use: 6 };
  const at = (c: VersionChange) => Math.min(c.atA ?? Infinity, c.atB ?? Infinity);
  return changes
    .map((change, index) => ({ change, index }))
    .sort((x, y) => {
      const tx = at(x.change);
      const ty = at(y.change);
      if (tx !== ty) {
        // Infinity - Infinity is NaN: those without a time are equal here
        return tx === Infinity ? -1 : ty === Infinity ? 1 : tx - ty;
      }
      return rank[x.change.subject] - rank[y.change.subject] || x.index - y.index;
    })
    .map((it) => it.change);
}

export function countChanges(changes: readonly VersionChange[]): VersionDiffCounts {
  const counts: VersionDiffCounts = { usesMoved: 0, usesAdded: 0, usesRemoved: 0, attacks: 0, other: 0 };
  changes.forEach((c) => {
    if (c.subject === "use" && c.kind === "moved") {
      counts.usesMoved++;
    } else if (c.subject === "use" && c.kind === "added") {
      counts.usesAdded++;
    } else if (c.subject === "use" && c.kind === "removed") {
      counts.usesRemoved++;
    } else if (c.subject === "attack") {
      counts.attacks++;
    } else {
      counts.other++;
    }
  });
  return counts;
}

/** The ids of the marks of a comparison on the timeline, apart from those of other items. */
export const VERSION_MARK_PREFIX = "versionMark_";

/**
 * The marks of a comparison of a version (side A) with the plan as it is (side B), on the rows of
 * the plan: on an ability's row where a use was moved from (at its time in the version) or removed
 * (at its time in the version), and where one was added (at its time now); on the boss row the
 * same for boss attacks, and a changed attack at its time now. What has no row in the plan now (a
 * use of a job that is gone) is not marked: the list has it.
 * @param versionName the version's name, for the tooltips
 * @param clock the clock the version's times are told by
 */
export function versionMarkItems(
  holders: Holders,
  diff: VersionDiff,
  versionName: string,
  t: Translate,
  clock: PlanClock = runningClock
): { uses: DataItem[]; attacks: DataItem[] } {
  const item = (change: VersionChange, group: string, at: number, lines: string[]): DataItem =>
    ({
      id: VERSION_MARK_PREFIX + change.subject + "_" + change.kind + "_" + change.id,
      group,
      start: new Date(at),
      // a moment: the mark has a width of its own in CSS
      end: new Date(at + 1),
      type: "background",
      className: "versionMark " + change.kind,
      content: `<div class="vm" title="${Utils.escapeHtml(lines.filter(Boolean).join("\n"))}"></div>`,
    } as DataItem);

  const where = (change: VersionChange): number | undefined => (change.kind === "added" || change.kind === "changed" ? change.atB : change.atA);
  const line = (change: VersionChange): string => {
    switch (change.kind) {
      case "moved":
        return t(marker("versions.mark.moved"), { name: versionName, time: formatTime(change.atA, clock) });
      case "removed":
        return t(marker("versions.mark.removed"), { name: versionName, time: formatTime(change.atA, clock) });
      case "added":
        return t(marker("versions.mark.added"), { name: versionName });
      default:
        return t(marker("versions.mark.changed"), { name: versionName });
    }
  };

  const uses = diff.changes
    .filter((c) => c.subject === "use" && c.kind !== "changed")
    .map((c) => {
      const row = c.jobId ? holders.abilities.getByParentAndAbility(c.jobId, c.name) : undefined;
      const at = where(c);
      return row && at !== undefined ? item(c, row.id, at, [row.translated || c.name, line(c)]) : undefined;
    })
    .filter((it): it is DataItem => !!it);

  const attacks = diff.changes
    .filter((c) => c.subject === "attack")
    .map((c) => {
      const at = where(c);
      return at !== undefined ? item(c, bossGroup, at, [c.name, line(c)]) : undefined;
    })
    .filter((it): it is DataItem => !!it);

  return { uses, attacks };
}
