/*
 * The settings of auto-plan (see AutoPlan.ts): what it aims for, what it may use and how it
 * runs. A preset is a named set of them kept in the user's settings; the plan keeps the set it
 * was last auto-planned with, along with the players left out, which only mean something there.
 */

/** Which hits it plans first. */
export type AutoPlanOrder = "hardest" | "time";
/** What happens to the uses already in the plan, before it plans. */
export type AutoPlanExisting = "keep" | "replaceAuto" | "empty";
/** Which abilities it tries first: the short cooldowns, the party ones, or the personal ones. */
export type AutoPlanPreference = "shortCooldown" | "party" | "personal";

export const AUTO_PLAN_ORDERS: readonly AutoPlanOrder[] = ["hardest", "time"];
export const AUTO_PLAN_EXISTING: readonly AutoPlanExisting[] = ["keep", "replaceAuto", "empty"];
export const AUTO_PLAN_PREFERENCES: readonly AutoPlanPreference[] = ["shortCooldown", "party", "personal"];

export interface AutoPlanSettings {
  /** The least HP, in percent of max HP, a raidwide may leave a player with. */
  raidwideFloor: number;
  /** The same for any other hit: tankbusters, stacks, hits on picked players. */
  targetedFloor: number;
  /** Plan as if hits were this many percent harder: real hits vary. */
  margin: number;
  /** At most this much mitigation, in percent, on a player at a hit; null for no cap. Shields do not count. */
  cap: number | null;
  /**
   * Abilities switched on or off by hand, keyed by abilityKey ("WAR/Holmgang"). Without a key an
   * ability is on, unless it is an invulnerability.
   */
  abilities: Record<string, boolean>;
  /** Healer GCD shields (Succor, Eukrasian Prognosis...) may be added. */
  gcdShields: boolean;
  preference: AutoPlanPreference;
  order: AutoPlanOrder;
  existing: AutoPlanExisting;
}

/** Which attacks it plans: all, those in a time range (seconds from the pull), or the ones picked. */
export type AutoPlanScope =
  | { kind: "all" }
  | { kind: "range"; from: number; to: number }
  | { kind: "selected"; attackIds: string[] };

/** One run: the settings, plus what only makes sense in this plan. */
export interface AutoPlanRun {
  settings: AutoPlanSettings;
  scope: AutoPlanScope;
  /** Job ids of the players it adds no uses for. They are still kept above the floor. */
  excludedPlayers: string[];
}

/** What the plan keeps of its last auto-plan, to start the dialog from next time. */
export interface AutoPlanPlanData {
  settings: AutoPlanSettings;
  excludedPlayers: string[];
  /** The preset the settings came from, when they were not changed after picking it. */
  preset?: string;
}

/** A named set of settings. A built-in one has an id and a translated name, a user's one its own name. */
export interface AutoPlanPreset {
  id: string;
  /** The user's name for it; missing for a built-in one, which is named by its translation key. */
  name?: string;
  builtIn?: boolean;
  settings: AutoPlanSettings;
}

export const FLOOR_MAX = 90;
export const MARGIN_MAX = 50;
export const CAP_MIN = 10;
export const CAP_MAX = 100;

function base(): Omit<AutoPlanSettings, "raidwideFloor" | "targetedFloor"> {
  return {
    margin: 5,
    cap: null,
    abilities: {},
    gcdShields: true,
    preference: "shortCooldown",
    order: "hardest",
    existing: "keep",
  };
}

/** The built-in presets: Average is the one a plan starts with. */
export function builtInPresets(): AutoPlanPreset[] {
  return [
    { id: "safe", builtIn: true, settings: { ...base(), raidwideFloor: 50, targetedFloor: 25 } },
    { id: "average", builtIn: true, settings: { ...base(), raidwideFloor: 25, targetedFloor: 10 } },
    { id: "limitBreak", builtIn: true, settings: { ...base(), raidwideFloor: 5, targetedFloor: 5 } },
  ];
}

export const DEFAULT_PRESET = "average";

/** The settings a plan never auto-planned starts the dialog with: a new object every call. */
export function defaultAutoPlanSettings(): AutoPlanSettings {
  return copySettings(builtInPresets().find((p) => p.id === DEFAULT_PRESET).settings);
}

/** The key of an ability in `abilities`: its job's short name and its own name. */
export function abilityKey(jobName: string, abilityName: string): string {
  return `${jobName}/${abilityName}`;
}

/** Whether the settings let it add the ability: switched on by hand, or on unless an invulnerability. */
export function abilityAllowed(settings: AutoPlanSettings, key: string, invuln: boolean): boolean {
  const set = settings.abilities[key];
  return set === undefined ? !invuln : set;
}

export function copySettings(s: AutoPlanSettings): AutoPlanSettings {
  return { ...s, abilities: { ...s.abilities } };
}

/** Whether two sets of settings plan the same. */
export function sameSettings(a: AutoPlanSettings, b: AutoPlanSettings): boolean {
  return JSON.stringify(normalizeSettings(a)) === JSON.stringify(normalizeSettings(b));
}

const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

const oneOf = <T>(value: unknown, list: readonly T[], fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;

/**
 * Settings that can be trusted: from storage, a shared plan or a half-typed form. What is
 * missing or out of range takes the default's value; ability keys are sorted so equal
 * settings compare equal.
 */
export function normalizeSettings(value: unknown): AutoPlanSettings {
  const d = defaultAutoPlanSettings();
  const v = (value && typeof value === "object" ? value : {}) as Partial<AutoPlanSettings>;
  const abilities: Record<string, boolean> = {};
  if (v.abilities && typeof v.abilities === "object") {
    for (const key of Object.keys(v.abilities).sort()) {
      if (typeof v.abilities[key] === "boolean") {
        abilities[key] = v.abilities[key];
      }
    }
  }
  return {
    raidwideFloor: clamp(v.raidwideFloor, 0, FLOOR_MAX, d.raidwideFloor),
    targetedFloor: clamp(v.targetedFloor, 0, FLOOR_MAX, d.targetedFloor),
    margin: clamp(v.margin, 0, MARGIN_MAX, d.margin),
    cap:
      v.cap === null || v.cap === undefined || (v.cap as unknown) === ""
        ? null
        : clamp(v.cap, CAP_MIN, CAP_MAX, CAP_MAX),
    abilities,
    gcdShields: typeof v.gcdShields === "boolean" ? v.gcdShields : d.gcdShields,
    preference: oneOf(v.preference, AUTO_PLAN_PREFERENCES, d.preference),
    order: oneOf(v.order, AUTO_PLAN_ORDERS, d.order),
    existing: oneOf(v.existing, AUTO_PLAN_EXISTING, d.existing),
  };
}

/** The plan's stored auto-plan data, checked; null when it has none. */
export function normalizePlanData(value: unknown): AutoPlanPlanData | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const v = value as Partial<AutoPlanPlanData>;
  const data: AutoPlanPlanData = {
    settings: normalizeSettings(v.settings),
    excludedPlayers: Array.isArray(v.excludedPlayers)
      ? v.excludedPlayers.filter((p) => typeof p === "string")
      : [],
  };
  if (typeof v.preset === "string" && v.preset) {
    data.preset = v.preset;
  }
  return data;
}

/** The user's own presets, checked: a preset needs an id and a name. */
export function normalizeUserPresets(value: unknown): AutoPlanPreset[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.name.trim())
    .map((p) => ({ id: p.id, name: p.name.trim(), settings: normalizeSettings(p.settings) }));
}

/** The user's presets with one more, or with the one of that name replaced (names are matched case-blind). */
export function savePreset(presets: AutoPlanPreset[], name: string, settings: AutoPlanSettings, newId: () => string): {
  presets: AutoPlanPreset[];
  id: string;
} {
  const trimmed = name.trim();
  const same = presets.find((p) => p.name.toLowerCase() === trimmed.toLowerCase());
  const id = same?.id ?? newId();
  const preset: AutoPlanPreset = { id, name: trimmed, settings: copySettings(normalizeSettings(settings)) };
  return {
    presets: same ? presets.map((p) => (p.id === id ? preset : p)) : [...presets, preset],
    id,
  };
}

/** The settings of a run, checked against the plan: players not in it are dropped. */
export function runFor(settings: AutoPlanSettings, scope: AutoPlanScope, excluded: string[], jobIds: string[]): AutoPlanRun {
  return {
    settings: normalizeSettings(settings),
    scope,
    excludedPlayers: excluded.filter((id) => jobIds.includes(id)),
  };
}
