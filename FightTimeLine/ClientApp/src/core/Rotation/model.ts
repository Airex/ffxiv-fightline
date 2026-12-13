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
  /** It only holds anything while this status is up: Lemure Shroud and Enshroud. */
  needs?: string;
  /** Filling it when it is full is no loss worth telling: a Monk's Nadi opened a second time. */
  noWaste?: boolean;
  /** Not drawn as a chart: a count the model keeps beside the gauges the game shows. */
  hidden?: boolean;
}

export interface Gain {
  resource: string;
  amount: number;
  /** Only when one of these statuses was up as the action was used. */
  whenStatus?: string | string[];
  /** Only on a critical hit: counted at the chance of one, so a gauge fills by fractions. */
  onCritical?: boolean;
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
  /** ...and deals this much potency more: the shadow of Bunshin. */
  onGcdHit?: number;
  /** A status the job keeps up through the fight: the time it is down is a warning. */
  upkeep?: boolean;
  /** The potion's status: the main stat bonus of the potion in the settings. */
  potion?: boolean;
  /**
   * It ends when the next weaponskill or spell is used: Ready to Rip. "combo": only when one
   * that is part of a combo is (Raiju Ready and a Ninja's melee weaponskills).
   */
  endsOnGcd?: boolean | "combo";
  /** Granted a stack at a time: with all its stacks it turns into this status. */
  full?: string;
  /** Added to the rates of critical and direct hits of the job's own actions: 0.1 is 10 points. */
  critical?: number;
  directHit?: number;
  /** Percent it shortens the global cooldown, cast times and the auto-attack delay by. */
  haste?: number;
  /** Statuses of one group shut each other out: granting one ends the others (a Monk's forms). */
  group?: string;
  /**
   * The party buff of the catalogue this status is (Battle Litany for a Dragoon): the job gives
   * it itself, so the catalogue's is neither offered nor counted for it.
   */
  party?: string;
  /** While it lasts a weaponskill counts as continuing its combo, and spends a stack: Meikyo Shisui. */
  anyCombo?: boolean;
  /** While it lasts, gauges fill by themselves: a Monk's chakra from the party under Brotherhood. */
  tick?: { every: number; gain: Gain[] };
  /** Percent it shortens the auto-attack delay by, and nothing else: Riddle of Wind. */
  autoHaste?: number;
  /**
   * While it lasts, only actions that require this status can be used: Ten Chi Jin, with its
   * three ninjutsu.
   */
  exclusive?: boolean;
}

export interface Requirement {
  /** A status that must be active... */
  status?: string;
  /** ...or one of several, or all of several. */
  any?: string[];
  all?: string[];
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
  /**
   * The action can be used without it: when the gauge has it, it is spent and the action deals
   * this much more potency (Aeolian Edge and Kazematoi).
   */
  bonus?: number;
  /** With `bonus`: it takes all the gauge has, and the bonus counts for each `amount` of it (Six-sided Star). */
  all?: boolean;
}

/** Gauges an action empties together: a Samurai's Sen for Iaijutsu. */
export interface Spend {
  of: string[];
  /** It needs exactly this many of them to hold something; without it, at least one. */
  exactly?: number;
  /** What each gauge it empties gives. */
  gain?: Gain;
}

export interface Grant {
  status: string;
  /** Seconds after the use. */
  delay?: number;
  /** The step option that must be on for it to happen. */
  option?: string;
  /** Only when this status was up as the action was used; not when that one was. */
  whenStatus?: string;
  unlessStatus?: string;
  /** Adds one stack to the status instead of granting it whole. */
  addStack?: boolean;
  /** Only prolongs the status by this many seconds, and only if it is up. */
  extend?: number;
}

/** What an action is while a status is up: Holy Spirit under Divine Might. The first that applies counts. */
export interface Variant {
  status: string;
  potency?: number;
  /** Its potency from the right side, for an action with a positional. */
  positional?: number;
  /** No cast time. */
  instant?: boolean;
  /** No cost. */
  free?: boolean;
  /** Always a critical hit, a direct hit. */
  critical?: boolean;
  direct?: boolean;
  /** The status is not spent by it; else it loses a stack, or ends. */
  keep?: boolean;
  /** It deals this much more: 1.3 for a ninjutsu under Kassatsu. */
  damage?: number;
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
  /** Only when the action continues its combo: Chaotic Spring. */
  combo?: boolean;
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
  /** The name of its icon file, where that is not the action's English name letter for letter. */
  icon?: string;
  /** An action whose name is added to its own in brackets: the Raiton of Ten Chi Jin. */
  under?: number;
  /** It does not count as a weaponskill for the statuses that count them (`onGcd`). */
  noOnGcd?: boolean;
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
  /** The action its combo continues from, where the game data names what that one was at a lower level. */
  comboFrom?: number;
  /** For the combos it counts as this action: Raiden Thrust as True Thrust. */
  comboAs?: number;
  /** It can only be used as the next step of its combo, though the game data does not mark it. */
  mustCombo?: boolean;
  /** What it deals from the right side of the enemy; `potency` and `combo` are what it deals from elsewhere. */
  positional?: { side: "rear" | "flank"; potency?: number; combo?: number };
  spend?: Spend;
  /**
   * What gauges must look like for the game to show it: `empty`, these hold nothing (Perfect
   * Balance and the Beast Chakra); `notAllFull`, not every one of these is full (with both Nadi
   * open the game shows Phantom Rush in its place).
   */
  gauges?: { empty?: string[]; notAllFull?: string[] };
  /** Its cast time and its recast at level 100, where a trait changed what the game data has. */
  cast?: number;
  recast?: number;
  /** Seconds of global cooldown it starts, before speed, where the game data does not have it: Vicewinder's 3. */
  global?: number;
  /**
   * What the game shows after it, once each: Vicewinder readies Hunter's Coil and Swiftskin's
   * Coil. An action with `needsReady` can only be used when another readied it, and is then no
   * longer ready. An ability that is ready is so until the next weaponskill.
   */
  readies?: string[];
  needsReady?: string;
  /** A weaponskill whose own recast speed does not shorten: Soul Slice. */
  fixedRecast?: boolean;
  /** It has no cast time before the pull: Soulsow, which the game casts at once outside a fight. */
  instantBefore?: boolean;
  /** The action whose recast and charges it uses: a ninjutsu, the mudra's. */
  recastOf?: number;
  /**
   * Seconds on the global cooldown it takes whatever the game data says, and of those the seconds
   * before it lands (a ninjutsu's mudras). Speed does not shorten them.
   */
  fixed?: { global: number; cast?: number };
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
  /** Percent a trait shortens the global cooldown, cast times and the auto-attack delay by: Monk, Ninja. */
  haste?: number;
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
  /** Rotations to start from: the job's usual openers, the most usual first. */
  openers?: Opener[];
}

/** A rotation to start from. */
export interface Opener {
  /** What its chart is called, for a job that has several. */
  name?: string;
  prepull: PrepullStep[];
  steps: number[];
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
  /** What the combos take it for: its own id, or the action it stands in for. */
  comboAs: number;
  comboPotency: number;
  comboGain: CompiledGain[];
  comboGrant: CompiledGrant[];
  /** Another action continues a combo from it. */
  comboStarter: boolean;
  preservesCombo: boolean;
  /** The combo it is part of, -1 for none: a job can have several going at once. */
  chain: number;
  /** It can only be used as the next step of its combo: an action the game swaps in. */
  mustCombo: boolean;
  when: { status: number; potency?: number; positional?: number; instant?: boolean; free?: boolean; critical?: boolean; direct?: boolean; keep?: boolean; damage?: number }[];
  critical: boolean;
  direct: boolean;
  /** Recast groups it shortens. */
  reduce: { cd: number; seconds: number }[];
  targets?: "all" | number;
  /** It hits the boss: it waits while the boss cannot be targeted. */
  needsTarget: boolean;
  requires: CompiledRequirement[];
  cost: { resource: number; amount: number; freeWith: number; bonus: number; all: boolean }[];
  gauges?: { empty: number[]; notAllFull: number[] };
  gain: CompiledGain[];
  /** Potency and combo potency from the right side, when it has one. */
  positional?: { potency: number; combo: number };
  spend?: { of: number[]; exactly: number; gain?: CompiledGain };
  /** Speed does not shorten its recast, its cast or the global cooldown it starts. */
  fixed: boolean;
  /** The follow-ups it readies, and the one it needs to have been readied (-1 for none): indexes in the job's `ready`. */
  readies: number[];
  needsReady: number;
  grant: CompiledGrant[];
  consume: number[];
  hits: DelayedHit[];
  pet: boolean;
  dot?: DotDef;
  options: StepOptionDef[];
  utility: boolean;
  spec: ActionSpec;
}

/** A requirement with its statuses looked up: one of `statuses`, or with `all` every one. */
export interface CompiledRequirement {
  /** The first of `statuses`: the one a message names. */
  status: number;
  statuses: number[];
  all: boolean;
  stacks: number;
  not: boolean;
}

export interface CompiledGain {
  resource: number;
  amount: number;
  /** Statuses one of which must be up; empty for always. */
  when: number[];
  onCritical: boolean;
}

/** The key of the step option of an action with a positional: off when the side was missed. */
export const POSITIONAL = "positional";

/** A grant with its statuses looked up. */
export interface CompiledGrant {
  status: number;
  delay: number;
  option?: string;
  /** -1 for none. */
  whenStatus: number;
  unlessStatus: number;
  addStack: boolean;
  extend: number;
}

export interface RotationStatus extends StatusDef {
  index: number;
  name: Translation;
  onGcdGain: CompiledGain[];
  /** The status it turns into with all its stacks, -1 for none. */
  fullIndex: number;
  /** The other statuses of its group. */
  others: number[];
  tickGain: CompiledGain[];
}

export interface RotationResource extends ResourceDef {
  index: number;
  /** The status that raises its maximum, -1 for none. */
  maxStatus: number;
  /** The status it needs to hold anything, -1 for none. */
  needsStatus: number;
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
  /**
   * The follow-ups actions ready for each other, each with the first action that readies it
   * (for messages). `weave`: only abilities need it, and it is gone with the next weaponskill.
   */
  ready: { id: string; by: number; weave: boolean }[];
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

export const DEFAULT_LOCK = 0.5;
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
