import type { Translation } from "../Models";

/*
  The rotation planner's model.

  Three layers:
   - Raw*: the game's own data, as tools/rotation-data saves it under ./data. Never edited by hand.
   - *Def: what a job's actions do (potency, gauges, statuses), written by hand in ./jobs and
     checked against the tooltips of the raw data by a spec.
   - RotationDoc: what a user builds and saves.
*/

// ---------------------------------------------------------------- game data

export interface RawAction {
  id: number;
  name: Translation;
  level: number;
  /** "Weaponskill", "Spell" or "Ability". */
  kind: string;
  /** Seconds. 2.5 for an action on the global cooldown. */
  recast: number;
  cast: number;
  /** The action it continues a combo from, 0 for none. */
  comboFrom: number;
  /** Actions with the same group share a recast. 58 is the global cooldown. */
  group: number;
  /** A weaponskill with a recast of its own is in two groups: its own, and here the global cooldown's. */
  group2: number;
  charges: number;
  /** False for an action the game swaps in for another (Scarlet Delirium for Bloodspiller). */
  player: boolean;
  /** Using it leaves a combo in progress as it is. */
  preservesCombo: boolean;
  /** An action every job of the role has (Rampart): its icon is in the role's folder. */
  role: boolean;
  description: string;
}

export interface RawStatus {
  id: number;
  name: Translation;
  maxStacks: number;
}

export interface RawJob {
  job: string;
  /** The game data version XIVAPI served. */
  version: string;
  actions: RawAction[];
  statuses: RawStatus[];
}

export interface RawPotion {
  id: number;
  name: Translation;
  stat: string;
  itemLevel: number;
  duration: number;
  /** Main stat bonus in percent, never more than `max`. */
  percent: number;
  max: number;
  recast: number;
}

// ---------------------------------------------------------------- job model

/** The cooldown group of the global cooldown in the game data. */
export const GCD_GROUP = 58;
/** The id of the potion in a rotation: which potion it is comes from the settings. */
export const POTION = -1;

export type ActionKind = "weaponskill" | "spell" | "ability" | "item";
export type MainStat = "Strength" | "Dexterity" | "Intelligence" | "Mind";

/** A gauge or MP. */
export interface ResourceDef {
  id: string;
  name: Translation;
  max: number;
  start: number;
  /** What it regains by itself every `every` seconds: `amount` in a fight, `before` before the pull. */
  regen?: { every: number; amount: number; before: number };
  /** A step of its chart: 10 for a gauge shown in tens. */
  step?: number;
  /** While this status is up the gauge holds more: Bloodfest and the Powder Gauge. */
  maxWith?: { status: string; max: number };
}

export interface Gain {
  resource: string;
  amount: number;
}

export interface StatusDef {
  id: string;
  /** Its row in the game data, for its name. */
  raw: number;
  duration: number;
  /** Granting it again adds to the time left, up to this many seconds. */
  maxDuration?: number;
  /** The stacks it is granted with. */
  stacks?: number;
  /** Damage dealt by the job's own actions while it lasts: 1.1 is 10% more. Pets do not get it. */
  damage?: number;
  /** While it lasts, each weaponskill or spell that hits spends a stack and gains these. */
  onGcd?: Gain[];
  /** A status the job keeps up through the fight: the time it is down is a warning. */
  upkeep?: boolean;
  /** The potion's status: the main stat bonus of the potion in the settings. */
  potion?: boolean;
  /** It ends when the next weaponskill or spell is used: Ready to Rip. */
  endsOnGcd?: boolean;
  /** Granted a stack at a time: with all its stacks it turns into this status. */
  full?: string;
}

export interface Requirement {
  /** A status that must be active... */
  status?: string;
  /** ...with exactly this many stacks. */
  stacks?: number;
  /** The status must not be active: the game shows another action in its place then. */
  not?: boolean;
}

export interface Cost {
  resource: string;
  amount: number;
  /** A status that pays instead, and is spent. */
  freeWith?: string;
}

export interface Grant {
  status: string;
  /** Seconds after the use. */
  delay?: number;
  /** The step option that must be on for it to happen. */
  option?: string;
  /** Only when this status was up as the action was used. */
  whenStatus?: string;
  /** Adds one stack to the status instead of granting it whole. */
  addStack?: boolean;
  /** Only prolongs the status by this many seconds, and only if it is up. */
  extend?: number;
}

/** What an action is while a status is up: Holy Spirit under Divine Might. The first that applies counts. */
export interface Variant {
  status: string;
  potency?: number;
  /** No cast time. */
  instant?: boolean;
  /** No cost. */
  free?: boolean;
  /** Always a critical hit, a direct hit. */
  critical?: boolean;
  direct?: boolean;
  /** The status is not spent by it; else it loses a stack, or ends. */
  keep?: boolean;
}

/** A hit that lands later than the use: a pet's attack. */
export interface DelayedHit {
  delay: number;
  potency: number;
  /** How its damage spreads over targets, as `ActionDef.targets`. */
  targets?: "all" | number;
}

export interface DotDef {
  /** Potency of one tick; ticks come every 3 seconds. */
  potency: number;
  duration: number;
  /** An area on the ground: its ticks take the buffs of the moment they land, not of the use. */
  ground?: boolean;
}

/** A switch on one step of a rotation, such as whether a shield breaks. */
export interface StepOptionDef {
  key: string;
  /** Translation key of its label. */
  label: string;
  default: boolean;
}

export interface ActionSpec {
  id: number;
  potency?: number;
  /** Potency when it continues its combo, and what it gains and grants then. */
  combo?: { potency: number; gain?: Gain[]; grant?: Grant[] };
  /** What it is while a status is up. */
  when?: Variant[];
  /** Always a critical hit, a direct hit. */
  critical?: boolean;
  direct?: boolean;
  /** Recasts of other actions it shortens. */
  reduce?: { action: number; seconds: number }[];
  /** Hits every enemy for the same ("all"), or the others for this many percent less. */
  targets?: "all" | number;
  requires?: Requirement[];
  cost?: Cost[];
  gain?: Gain[];
  grant?: Grant[];
  /** Statuses it spends: one stack, or the status when it has none. */
  consume?: string[];
  hits?: DelayedHit[];
  /** The hits are a pet's: no job statuses, the stats the pet copied when it was called. */
  pet?: boolean;
  dot?: DotDef;
  options?: StepOptionDef[];
  /** Seconds before another action can be used, when not the usual. */
  lock?: number;
  /** Not one Fill adds: it does no damage and feeds nothing that does. */
  utility?: boolean;
  /** Its combo is not the game data's: the game tracks it another way. */
  noCombo?: boolean;
}

export interface JobDef {
  job: string;
  mainStat: MainStat;
  /** "tank" changes how the main stat counts. */
  role: "tank" | "other";
  /** A tank or melee DPS: which side of an astrologian's cards it is on. */
  melee: boolean;
  /** The job's modifier of its main stat, in percent. */
  jobMod: number;
  /** The damage trait of the role: 1.2 ranged, 1.3 casters and healers, 1 others. */
  trait: number;
  autoAttack: { potency: number; delay: number };
  /** "sks": skill speed shortens the global cooldown; "sps": spell speed. */
  speed: "sks" | "sps";
  defaultStats: RotationStats;
  /** Folder of the job's icons under assets/images/ffhqicons, and that of its role's actions. */
  icons: string;
  roleIcons: string;
  resources: ResourceDef[];
  statuses: StatusDef[];
  actions: ActionSpec[];
  /** How the stats of a pet differ from the player's. */
  pet?: { mainStatOffset: number; jobMod: number };
  /** A rotation to start from: the job's usual opener. */
  example?: { prepull: PrepullStep[]; steps: number[] };
}

/** An action ready for the simulation: the game data and the job model in one. */
export interface RotationAction {
  id: number;
  name: Translation;
  icon: string;
  kind: ActionKind;
  /** On the global cooldown. */
  gcd: boolean;
  /** Its own recast, for an action with one (`cd` >= 0). */
  recast: number;
  /** Seconds of global cooldown it starts, before speed: 0 for an ability. */
  global: number;
  cast: number;
  /** At least 1. */
  charges: number;
  /** Index of its recast group in the state, -1 for none (a plain global cooldown action). */
  cd: number;
  lock: number;
  potency: number;
  comboFrom: number;
  comboPotency: number;
  comboGain: { resource: number; amount: number }[];
  comboGrant: CompiledGrant[];
  /** Another action continues a combo from it. */
  comboStarter: boolean;
  preservesCombo: boolean;
  /** The combo it is part of, -1 for none: a job can have several going at once. */
  chain: number;
  /** It can only be used as the next step of its combo: an action the game swaps in. */
  mustCombo: boolean;
  when: { status: number; potency?: number; instant?: boolean; free?: boolean; critical?: boolean; direct?: boolean; keep?: boolean }[];
  critical: boolean;
  direct: boolean;
  /** Recast groups it shortens. */
  reduce: { cd: number; seconds: number }[];
  targets?: "all" | number;
  /** It hits the boss: it waits while the boss cannot be targeted. */
  needsTarget: boolean;
  requires: { status: number; stacks: number; not: boolean }[];
  cost: { resource: number; amount: number; freeWith: number }[];
  gain: { resource: number; amount: number }[];
  grant: CompiledGrant[];
  consume: number[];
  hits: DelayedHit[];
  pet: boolean;
  dot?: DotDef;
  options: StepOptionDef[];
  utility: boolean;
  spec: ActionSpec;
}

/** A grant with its statuses looked up. */
export interface CompiledGrant {
  status: number;
  delay: number;
  option?: string;
  /** -1 for none. */
  whenStatus: number;
  addStack: boolean;
  extend: number;
}

export interface RotationStatus extends StatusDef {
  index: number;
  name: Translation;
  onGcdGain: { resource: number; amount: number }[];
  /** The status it turns into with all its stacks, -1 for none. */
  fullIndex: number;
}

export interface RotationResource extends ResourceDef {
  index: number;
  /** The status that raises its maximum, -1 for none. */
  maxStatus: number;
}

export interface RotationJob {
  def: JobDef;
  job: string;
  version: string;
  actions: RotationAction[];
  byId: Map<number, RotationAction>;
  statuses: RotationStatus[];
  resources: RotationResource[];
  /** Number of recast groups. */
  groups: number;
  /** For each combo of the job: true when using it leaves the other combos as they are. */
  chainKeeps: boolean[];
  potions: RawPotion[];
}

// ---------------------------------------------------------------- what a user builds

export interface RotationStats {
  weaponDamage: number;
  mainStat: number;
  determination: number;
  criticalHit: number;
  directHit: number;
  /** Skill speed or spell speed, whichever the job uses. */
  speed: number;
  tenacity: number;
}

export interface RotationStep {
  /** Action id; `POTION` for the potion. */
  a: number;
  /** Step options that differ from their default. */
  o?: Record<string, boolean>;
}

export interface PrepullStep extends RotationStep {
  /** Seconds from the pull, negative. */
  at: number;
}

/** A buff the user defines: what it adds, how long it lasts and how often it comes. */
export interface CustomBuff {
  name: string;
  duration: number;
  /** Seconds between its uses; 0 for a buff that comes once. */
  every: number;
  /** What it adds, as fractions: 0.05 is 5% more damage dealt, or 5 points of a hit rate. */
  damage: number;
  critical: number;
  directHit: number;
}

export interface PartyBuffSetting {
  /** Key of the buff in the catalogue of party buffs, or "custom:" and a number for the user's own. */
  buff: string;
  /** Seconds into the fight of its first use. */
  first: number;
  off?: boolean;
  /** Seconds each later use is held back: `delays[2]` before the third use. The uses after it move with it. */
  delays?: number[];
  /** What the buff is, when it is the user's own. */
  custom?: CustomBuff;
}

export interface RotationSettings {
  /** Fight length in seconds. */
  fight: number;
  stats: RotationStats;
  /** The 5% main stat a full party gives. */
  partyBonus: boolean;
  /** Seconds an action locks the next one out: the animation plus latency. */
  lock: number;
  targets: number;
  /** Item id of the potion. */
  potion: number;
  party: PartyBuffSetting[];
  /** Times the boss cannot be targeted, [from, to] in seconds. */
  downtime: [number, number][];
}

export interface RotationDoc {
  v: 1;
  job: string;
  name: string;
  prepull: PrepullStep[];
  /** The opener, then the loop. */
  steps: RotationStep[];
  /** Index in `steps` where the loop starts; `steps.length` when there is no loop. */
  loopStart: number;
  settings: RotationSettings;
}

export const DEFAULT_LOCK = 0.65;
export const DEFAULT_FIGHT = 600;

export function defaultSettings(job: RotationJob): RotationSettings {
  return {
    fight: DEFAULT_FIGHT,
    stats: { ...job.def.defaultStats },
    partyBonus: true,
    lock: DEFAULT_LOCK,
    targets: 1,
    potion: job.potions[0]?.id ?? 0,
    party: [],
    downtime: [],
  };
}

export function emptyRotation(job: RotationJob, name = ""): RotationDoc {
  return { v: 1, job: job.job, name, prepull: [], steps: [], loopStart: 0, settings: defaultSettings(job) };
}
