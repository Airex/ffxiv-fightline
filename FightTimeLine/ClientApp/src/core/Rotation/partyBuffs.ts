import type { Translation } from "../Models";
import { CustomBuff, JobDef, PartyBuffSetting } from "./model";

/*
  The damage buffs other jobs give the player whose rotation is planned.

  Values are the tooltips of patch 7.4 (percent, duration, recast). `first` is when the buff
  usually goes out in an opener, taken from the community's sims; a user moves it.
  A buff is used again every `every` seconds: the two-minute rhythm of a party, which for
  Radiant Finale is longer than its recast of 110 s.
*/
export interface PartyBuffDef {
  key: string;
  /** The job that gives it, and its ability in the app's job data (for its name and icon). */
  job: string;
  ability: string;
  /** Name for an action the job data does not have, and an icon for where its status has none. */
  name?: Translation;
  icon?: string;
  duration: number;
  every: number;
  first: number;
  /** Damage dealt, as a fraction: 0.05 is 5% more. For a card: by who gets it. */
  damage?: number | { melee: number; ranged: number };
  /** Added to the critical hit rate and the direct hit rate. */
  critical?: number;
  directHit?: number;
  /**
   * The status it puts on the player, or on the target, in the game data (./data/partyStatuses.json):
   * its icon is the buff's. 0 for a buff of the user's own.
   */
  status: number;
  /** Given to one player, not the party: off until the user says they get it. */
  single?: boolean;
  /**
   * The game ids of the actions whose use gives it, as an FFLogs log shows them (from the game
   * data under ./data): an import from a log finds the party's buffs by them.
   */
  actions: number[];
}

export const PARTY_BUFFS: PartyBuffDef[] = [
  { key: "AST.divination", job: "AST", ability: "Divination", duration: 20, every: 120, first: 7, damage: 0.06, status: 1878, actions: [16552] },
  { key: "SCH.chain", job: "SCH", ability: "Chain Stratagem", duration: 20, every: 120, first: 7, critical: 0.1, status: 1221, actions: [7436] },
  { key: "DRG.litany", job: "DRG", ability: "Battle Litany", duration: 20, every: 120, first: 5.6, critical: 0.1, status: 786, actions: [3557] },
  { key: "MNK.brotherhood", job: "MNK", ability: "Brotherhood", duration: 20, every: 120, first: 7.5, damage: 0.05, status: 1185, actions: [7396] },
  { key: "NIN.dokumori", job: "NIN", ability: "Dokumori", duration: 20, every: 120, first: 5.5, damage: 0.05, status: 3849, actions: [36957] },
  { key: "RPR.circle", job: "RPR", ability: "Arcane Circle", duration: 20, every: 120, first: 4.6, damage: 0.03, status: 2599, actions: [24405] },
  { key: "BRD.voice", job: "BRD", ability: "Battle Voice", duration: 20, every: 120, first: 6.4, directHit: 0.2, status: 141, actions: [118] },
  { key: "BRD.finale", job: "BRD", ability: "Radiant Finale", duration: 20, every: 120, first: 5.7, damage: 0.06, status: 2964, actions: [25785] },
  // Technical Finish after four steps; the buff comes with the finish, whatever its steps (all of its ids in the game data)
  {
    key: "DNC.technical", job: "DNC", ability: "Technical Step", duration: 20, every: 120, first: 7, damage: 0.05,
    status: 1822, actions: [16004, 16193, 16194, 16195, 16196, 33215, 33216, 33217, 33218],
  },
  { key: "RDM.embolden", job: "RDM", ability: "Embolden", duration: 20, every: 120, first: 6.5, damage: 0.05, status: 1297, actions: [7520] },
  { key: "SMN.searing", job: "SMN", ability: "Searing Light", duration: 20, every: 120, first: 4.7, damage: 0.05, status: 2703, actions: [25801] },
  { key: "PCT.muse", job: "PCT", ability: "Starry Muse", duration: 20, every: 120, first: 5, damage: 0.05, status: 3685, actions: [34675] },
  // for the dancer's partner: Standard Finish is danced again before it runs out (Finishing Move grants it too)
  {
    key: "DNC.standard", job: "DNC", ability: "Standard Step", duration: 60, every: 30, first: 0, damage: 0.05, single: true,
    status: 2105, actions: [16003, 16191, 16192, 36984],
  },
  { key: "DNC.devilment", job: "DNC", ability: "Devilment", duration: 20, every: 120, first: 7.2, critical: 0.2, directHit: 0.2, single: true, status: 1825, actions: [16011] },
  // an astrologian draws every 55 s, the Balance and the Spear in turn
  {
    key: "AST.balance",
    job: "AST",
    ability: "The Balance",
    name: { en: "The Balance", de: "Waage", fr: "La Balance", ja: "アーゼマの均衡", cn: "太阳神之衡" },
    icon: "/assets/images/ffhqicons/Astrologian/pve_The%20Balance.png",
    duration: 15,
    every: 110,
    first: 4,
    damage: { melee: 0.06, ranged: 0.03 },
    single: true,
    status: 3887,
    actions: [37023],
  },
  {
    key: "AST.spear",
    job: "AST",
    ability: "The Spear",
    name: { en: "The Spear", de: "Speer", fr: "L'Épieu", ja: "ハルオーネの槍", cn: "战争神之枪" },
    icon: "/assets/images/ffhqicons/Astrologian/pve_The%20Spear.png",
    duration: 15,
    every: 110,
    first: 59,
    damage: { melee: 0.03, ranged: 0.06 },
    single: true,
    status: 3889,
    actions: [37026],
  },
];

/**
 * A dancer's Closed Position and Ending (game data, ./data/DNC.json): whom the buffs for the dance
 * partner go to, as a log shows it.
 */
export const CLOSED_POSITION = 16006;
export const ENDING = 18073;

const BY_KEY = new Map(PARTY_BUFFS.map((b) => [b.key, b]));

export function partyBuff(key: string): PartyBuffDef | undefined {
  return BY_KEY.get(key);
}

/** The key of a buff the user defines starts with this. */
export const CUSTOM = "custom:";

export const isCustom = (key: string): boolean => key.startsWith(CUSTOM);

/** What a buff of the settings is: the catalogue's entry, or the user's own definition. */
export function defOf(setting: PartyBuffSetting): PartyBuffDef | undefined {
  const custom = setting.custom;
  if (!isCustom(setting.buff) || !custom) {
    return BY_KEY.get(setting.buff);
  }
  const name = custom.name;
  return {
    key: setting.buff,
    job: "",
    ability: name,
    name: { en: name, de: name, fr: name, ja: name, cn: name },
    duration: custom.duration,
    every: custom.every,
    first: setting.first,
    damage: custom.damage,
    critical: custom.critical,
    directHit: custom.directHit,
    status: 0,
    actions: [],
  };
}

/** The settings of every buff of `job`, at its usual time. The party-wide ones are on. */
export function buffsOfJob(job: string): PartyBuffSetting[] {
  return PARTY_BUFFS.filter((b) => b.job === job).map((b) => (b.single ? { buff: b.key, first: b.first, off: true } : { buff: b.key, first: b.first }));
}

/** The keys of the catalogue's buffs a job gives itself: they are statuses of its own rotation. */
export function ownBuffs(job: { def: Pick<JobDef, "statuses"> } | undefined): string[] {
  return (job?.def.statuses || []).filter((s) => s.party).map((s) => s.party);
}

/** The catalogue for a player of `job`: without the buffs the job gives itself. */
export function partyBuffsFor(job: { def: Pick<JobDef, "statuses"> } | undefined): PartyBuffDef[] {
  const own = ownBuffs(job);
  return own.length ? PARTY_BUFFS.filter((b) => !own.includes(b.key)) : PARTY_BUFFS;
}

/** The buffs of the settings without the ones the job gives itself. */
export function withoutOwnBuffs(job: { def: Pick<JobDef, "statuses"> } | undefined, settings: PartyBuffSetting[]): PartyBuffSetting[] {
  const own = ownBuffs(job);
  return own.length ? settings.filter((b) => !own.includes(b.buff)) : settings;
}

// ---------------------------------------------------------------- changing the party's buffs

/** A new buff of the user's own, with a key no buff of `settings` has. */
export function newCustomBuff(settings: PartyBuffSetting[], name: string, first: number): PartyBuffSetting {
  let n = 1;
  while (settings.some((b) => b.buff === CUSTOM + n)) {
    n++;
  }
  return { buff: CUSTOM + n, first: Math.max(0, Math.round(first * 10) / 10), custom: { name, duration: 20, every: 120, damage: 0.05, critical: 0, directHit: 0 } };
}

/** The settings with `buff` added, or put in the place of the one with its key. */
export function withBuff(settings: PartyBuffSetting[], buff: PartyBuffSetting): PartyBuffSetting[] {
  return settings.some((b) => b.buff === buff.buff) ? settings.map((b) => (b.buff === buff.buff ? buff : b)) : [...settings, buff];
}

export function withoutBuff(settings: PartyBuffSetting[], key: string): PartyBuffSetting[] {
  return settings.filter((b) => b.buff !== key);
}

/**
 * Moves the use number `index` of a buff by `seconds`. The first use moves freely, and all the
 * others with it. A later use can only be held back, not come before its recast is over; the
 * uses after it move with it.
 */
export function moveBuffUse(settings: PartyBuffSetting[], key: string, index: number, seconds: number): PartyBuffSetting[] {
  const round = (value: number) => Math.round(value * 10) / 10;
  return settings.map((b) => {
    if (b.buff !== key) {
      return b;
    }
    if (index <= 0) {
      return { ...b, first: Math.max(0, round(b.first + seconds)) };
    }
    const delays = (b.delays || []).slice();
    for (let i = delays.length; i <= index; i++) {
      delays[i] = 0;
    }
    delays[index] = Math.max(0, round((delays[index] || 0) + seconds));
    // nothing held back: no list to keep
    return delays.some((d) => d > 0) ? { ...b, delays } : { buff: b.buff, first: b.first, ...(b.off ? { off: true } : {}), ...(b.custom ? { custom: b.custom } : {}) };
  });
}

// ---------------------------------------------------------------- the buffs over a fight

/** One stretch of time a buff is up. */
export interface BuffWindow {
  key: string;
  /** Which use of the buff it is, from 0. */
  index: number;
  from: number;
  to: number;
  /** A buff for one player: not part of the shade that marks the party's burst. */
  single: boolean;
}

export interface BuffValues {
  /** Multiplier of damage dealt. */
  damage: number;
  critical: number;
  directHit: number;
}

/** What the party's buffs add up to at every moment of the fight. */
export interface BuffTimeline {
  windows: BuffWindow[];
  /** Times the total changes, ascending; `values[i]` holds from `points[i]` to the next. */
  points: number[];
  values: BuffValues[];
}

const NONE: BuffValues = { damage: 1, critical: 0, directHit: 0 };

/**
 * The buffs of the settings over a fight of `fight` seconds, for a player who is on the
 * "melee DPS or tank" side of an astrologian's cards or not.
 */
export function buildBuffTimeline(settings: PartyBuffSetting[], fight: number, melee: boolean): BuffTimeline {
  const windows: BuffWindow[] = [];
  const defs = new Map<string, PartyBuffDef>();
  for (const setting of settings) {
    const def = defOf(setting);
    if (!def || setting.off || defs.has(setting.buff) || !(def.duration > 0)) {
      continue;
    }
    defs.set(setting.buff, def);
    let from = Math.max(0, setting.first);
    for (let index = 0; from < fight && index < 500; index++) {
      windows.push({ key: setting.buff, index, from, to: from + def.duration, single: !!def.single });
      if (!(def.every > 0)) {
        break;
      }
      from += def.every + Math.max(0, setting.delays?.[index + 1] || 0);
    }
  }
  windows.sort((a, b) => a.from - b.from || a.key.localeCompare(b.key));

  const points = [...new Set(windows.flatMap((w) => [w.from, w.to]))].sort((a, b) => a - b);
  const values = points.map((point) => {
    const total: BuffValues = { damage: 1, critical: 0, directHit: 0 };
    // a buff whose uses overlap counts once
    const seen = new Set<string>();
    for (const w of windows) {
      if (w.from <= point && point < w.to && !seen.has(w.key)) {
        seen.add(w.key);
        const def = defs.get(w.key);
        const damage = typeof def.damage === "object" ? (melee ? def.damage.melee : def.damage.ranged) : def.damage;
        total.damage *= 1 + (damage || 0);
        total.critical += def.critical || 0;
        total.directHit += def.directHit || 0;
      }
    }
    return total;
  });
  return { windows, points, values };
}

/** The buffs at `time`. */
export function buffsAt(timeline: BuffTimeline, time: number): BuffValues {
  const points = timeline.points;
  if (!points.length || time < points[0]) {
    return NONE;
  }
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (points[middle] <= time) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return timeline.values[low];
}

/** The start of the next buff window at or after `time`, or Infinity. */
export function nextBuffStart(timeline: BuffTimeline, time: number): number {
  for (const w of timeline.windows) {
    if (w.from >= time) {
      return w.from;
    }
  }
  return Infinity;
}

/** A custom buff with every number within what makes sense. */
export function cleanCustomBuff(raw: Partial<CustomBuff> | undefined, fallbackName: string): CustomBuff {
  const number = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  return {
    name: (typeof raw?.name === "string" ? raw.name.trim().slice(0, 40) : "") || fallbackName,
    duration: number(raw?.duration, 20, 1, 600),
    every: number(raw?.every, 120, 0, 1800),
    damage: number(raw?.damage, 0, 0, 1),
    critical: number(raw?.critical, 0, 0, 1),
    directHit: number(raw?.directHit, 0, 0, 1),
  };
}
