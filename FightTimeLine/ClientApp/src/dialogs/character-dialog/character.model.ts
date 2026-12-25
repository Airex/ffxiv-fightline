import { sameGear } from "../../core/GearSet";
import { IJobStats, Role } from "../../core/Models";
import { findMember, MemberRef, PartyStorage } from "../../core/Parties";

/** The stats that are numbers: all but the gear set they came from. */
export type StatKey = Exclude<keyof IJobStats, "gear">;

/** The values of the form: an empty field is null. */
export type StatValues = Partial<Record<StatKey, number | null>>;

/** What the stats dialog is opened with. */
export interface CharacterDialogData {
  /** The job's stats now. */
  stats: IJobStats;
  /** The stats a new job of this kind starts with. */
  defaults: IJobStats;
  job: {
    icon?: string;
    /** The job's abbreviation in English, as gear sets have it. */
    name: string;
    /** The player's name, or the job's when there is none. */
    title: string;
    /** The job's name under a player's name. */
    subtitle?: string;
    role: Role;
    /** A role slot: it has no gear sets. */
    slot?: boolean;
  };
  /** The level of the fight, which the estimates use. */
  level: number;
  /** What 100 potency of healing or shield comes to with these stats, as the plan estimates it. */
  estimate: (stats: IJobStats) => number;
  /** The members of the saved parties; left out when there are none. */
  party?: {
    members: MemberOption[];
    /** The member the job is: the same name, found in the parties. */
    linked?: MemberRef;
  };
}

/** A member of a saved party, as the dialog offers it. */
export interface MemberOption {
  ref: MemberRef;
  name: string;
  party: string;
  /** The member's stats for the dialog's job, if they have some. */
  stats?: IJobStats;
}

/** What the stats dialog closes with. */
export interface CharacterDialogResult {
  stats: IJobStats;
  /** Whether the stats are not the ones the job had. */
  changed: boolean;
  /** The member to save the stats to as well. */
  saveTo?: MemberRef;
}

/**
 * The members of the saved parties for the dialog of one job of a plan, and the member the job
 * is: one with the player's name. Undefined without members.
 */
export function partyChoices(storage: PartyStorage, job: string, actorName?: string): CharacterDialogData["party"] {
  const members: MemberOption[] = storage.parties.flatMap((p) =>
    p.members.map((m) => ({
      ref: { partyId: p.id, memberId: m.id },
      name: m.name,
      party: p.name,
      ...(m.jobs[job] ? { stats: { ...m.jobs[job].stats } } : {}),
    })));
  if (members.length === 0) {
    return undefined;
  }
  const linked = findMember(storage.parties, actorName, job);
  return { members, ...(linked ? { linked: { partyId: linked.partyId, memberId: linked.memberId } } : {}) };
}

/** The key a member is chosen by in a select. */
export function memberKey(ref: MemberRef | undefined): string | null {
  return ref ? `${ref.partyId}/${ref.memberId}` : null;
}

/** The members by party, in the order of the parties. Two parties of the same name stay apart. */
export function membersByParty(members: readonly MemberOption[]): { id: string; party: string; members: MemberOption[] }[] {
  const groups: { id: string; party: string; members: MemberOption[] }[] = [];
  members.forEach((m) => {
    const group = groups.find((g) => g.id === m.ref.partyId);
    if (group) {
      group.members.push(m);
    } else {
      groups.push({ id: m.ref.partyId, party: m.party, members: [m] });
    }
  });
  return groups;
}

export interface StatField {
  key: StatKey;
  max: number;
}

export type StatGroupId = "survival" | "healing" | "other";

export interface StatGroup {
  id: StatGroupId;
  fields: StatField[];
}

const MAX_STAT = 99999;
const MAX_HP = 9999999;
const MAX_WEAPON_DAMAGE = 999;

/**
 * The stats in groups by what the plan does with them. Tenacity is left out for a job that is
 * not a tank: only a tank's tenacity changes its heals. Critical hit sizes critical heals
 * (Adloquium). A value the form leaves out is kept.
 */
export function statGroups(role: Role): StatGroup[] {
  const healing: StatField[] = [
    { key: "attackMagicPotency", max: MAX_STAT },
    { key: "weaponDamage", max: MAX_WEAPON_DAMAGE },
    { key: "determination", max: MAX_STAT },
    { key: "criticalHit", max: MAX_STAT },
  ];
  if (role === Role.Tank) {
    healing.push({ key: "tenacity", max: MAX_STAT });
  }
  return [
    { id: "survival", fields: [{ key: "hp", max: MAX_HP }] },
    { id: "healing", fields: healing },
    {
      id: "other",
      fields: [{ key: "directHit", max: MAX_STAT }],
    },
  ];
}

export function statKeys(groups: StatGroup[]): StatKey[] {
  return groups.flatMap((g) => g.fields.map((f) => f.key));
}

/** The values the form starts with: a stat that is not set is an empty field. */
export function toValues(stats: IJobStats, keys: StatKey[]): StatValues {
  const values: StatValues = {};
  keys.forEach((k) => (values[k] = isSet(stats[k]) ? stats[k] : null));
  return values;
}

/**
 * The stats to save: the stats the job had, with the fields of the form laid over them.
 * An empty field removes its stat; a number is rounded down and kept within 0 and its maximum.
 */
export function toStats(values: StatValues, fields: StatField[], previous: IJobStats): IJobStats {
  const stats: IJobStats = { ...previous };
  fields.forEach(({ key, max }) => {
    const value = values[key];
    if (isSet(value)) {
      stats[key] = Math.min(max, Math.max(0, Math.floor(value)));
    } else {
      delete stats[key];
    }
  });
  return stats;
}

/**
 * Whether two sets of stats are the same, and from the same gear set; a stat that is not set equals
 * one that is missing.
 */
export function sameStats(a: IJobStats, b: IJobStats): boolean {
  return sameNumbers(a, b) && sameGear(a?.gear, b?.gear);
}

/** Whether the numbers of two sets of stats are the same, wherever they came from. */
export function sameNumbers(a: IJobStats, b: IJobStats): boolean {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})].filter((k) => k !== "gear")) as Set<StatKey>;
  return [...keys].every((k) => valueOf(a, k) === valueOf(b, k));
}

/** Whether the value of a field is not the role's default. A default that is not set is not compared. */
export function differsFromDefault(values: StatValues, defaults: IJobStats, key: StatKey): boolean {
  return isSet(defaults[key]) && values[key] !== defaults[key];
}

/** The estimate to show: null when the stats do not give one. */
export function shownEstimate(value: number): number | null {
  return Number.isFinite(value) && value > 0 ? value : null;
}

function valueOf(stats: IJobStats, key: StatKey): number | undefined {
  const value = stats?.[key];
  return isSet(value) ? value : undefined;
}

function isSet(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
