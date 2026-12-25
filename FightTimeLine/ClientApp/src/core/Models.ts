import type { GearSource } from "./GearSet";
import type { HitPattern } from "./HitPattern";
import type { PlanRole } from "./PlanAccess";
import type { PublishedPlan } from "./Gallery";
import * as FFLogs from "./FFLogs";
import * as FFLogsCollectors from "./FflogsCollectors/FFLogsCollectors";
import { Holders } from "./Holders";
import { AbilityUsageMap } from "./Maps";
import { IOverlapCheckData } from "./Maps/BaseMap";

type Map<T, U> = {
  [Prop in keyof T]: U;
};

export function MapStatuses<T extends JobStatuses>(
  input: T
): Map<T, IAbilityStatus> {
  return input;
}

export enum Role {
  Tank,
  Healer,
  Melee,
  Range,
  Caster,
}

export interface IJob {
  name: string;
  translation?: Translation;
  fullName?: string;
  fullNameTranslation?: Translation;
  icon?: string;
  abilities: Record<string, IAbility>;
  role: Role;
  pets?: IPet[];
  defaultPet?: string;
  stances?: IStance[];
  traits?: ITrait[];
  /** Set on a role slot, a row that stands for any job of a role: the names of those jobs. */
  slot?: { jobs: readonly string[] };
}

export interface IJobTemplate {
  translation?: Translation;
  fullNameTranslation?: Translation;
  abilities: IAbility[];
  role: Role;
  pets?: IPet[];
  defaultPet?: string;
  stances?: IStance[];
  traits?: ITrait[];
}

export type TraitFunction = (job: IJob) => void;

export interface ITrait {
  level: number;
  name: string;
  apply: TraitFunction;
}

export interface IJobStats {
  attackMagicPotency?: number;
  weaponDamage?: number;
  criticalHit?: number;
  determination?: number;
  tenacity?: number;
  directHit?: number;
  hp?: number;
  /** The gear set they came from, when they came from one. The only one that is no number. */
  gear?: GearSource;
}

export interface IFraction {
  name: string;
  icon: string;
}

export interface IPet {
  name: string;
  icon?: string;
}

export interface IStance {
  ability: IAbility;
}

export enum AbilityType {
  SelfDefense = 1,
  PartyDefense = 256,
  SelfShield = 1024,
  PartyShield = 2048,
  TargetDefense = 4096,
  SelfDamageBuff = 2,
  PartyDamageBuff = 64,
  Healing = 4,
  PartyHealing = 16384,
  Utility = 8,
  Damage = 16,
  HealingBuff = 32,
  PartyHealingBuff = 8192,
  Pet = 128,
  Enmity = 512,
}

export interface IBoss {
  id: string;
  name: string;
  userName: string;
  data: string;
  isPrivate: boolean;
  ref: number;
  game: string;
}

export interface IBossSearchEntry {
  id: string;
  name: string;
  /** The user name of who made the template. */
  owner?: string;
  /** The user who is signed in may delete it: its author, or an administrator. */
  canRemove?: boolean;
  createDate?: Date;
  modifiedDate?: Date;
}

export interface IFight {
  id: string;
  name: string;
  userName: string;
  data: string;
  isDraft?: boolean;
  dateModified?: Date;
  dateCreated?: Date;
  game: string;
  level?: number;
  /** For a new fight: its commands all get an id above this one. */
  seq?: number;
  /** The plan is set to Only editors (see core/PlanAccess). */
  editorsOnly?: boolean;
  /** Whether the user can change the plan. Absent for a new plan and from an older server: they can. */
  canEdit?: boolean;
  role?: PlanRole;
  /** In the list of saved plans, for a plan the user is an editor of: whose it is. */
  owner?: string | null;
  /** Set when this is not a plan but its published copy: nobody changes it (see core/Gallery). */
  published?: PublishedPlan;
}

export interface ICommandEntry {
  userName: string;
  fight: string;
  data: string;
  timeStamp?: Date;
}

/** The "access" hub event: who can change the fight was changed. */
export interface IHubAccess {
  fight: string;
}

/** The "command" hub event of clients that send each command on its own. */
export interface IHubCommand {
  id: string;
  userId: string;
}

export interface IHubUser {
  /** The hub connection. A client that reconnects gets another one. */
  id: string;
  name: string;
  /** The editing session of the client. It stays when the client reconnects. */
  origin?: string;
}

/** The "commands" hub event: commands of a fight the server stored one after another. */
export interface IHubCommands {
  fight: string;
  /** Id of the command of the fight stored before the first item, null when the server does not know. */
  prev: number | null;
  /** The editing session the commands come from. */
  origin?: string;
  /** The hub connection they come from. */
  user?: string;
  items: { id: number; data: string | null }[];
}

export interface IDetectionDependencies {
  abilities: number[];
  buffs: number[];
}

export interface IDetectionStrategy {
  deps: IDetectionDependencies;
  process(ev: FFLogs.BaseEventFields): { offset: number; name: string } | null;
}

export type IOverlapCheckContext = IOverlapCheckData & {
  ability: IAbility;
};

export interface IOverlapStrategy {
  check(context: IOverlapCheckContext): boolean;
  getDependencies(): string[];
}

export type JobStatuses = {
  [name: string]: IAbilityStatus;
};

export interface IJobInfo {
  id: number;
  petids: number[];
  guid: number;
  petguids: number[];
  job: string;
  actorName: string;
  role?: number;
  rid?: string;
}

export enum SupportedLanguages {
  en = "en",
  fr = "fr",
  de = "de",
  ja = "ja",
  cn = "cn",
}

export type Translation = Record<SupportedLanguages, string>;

/**
 * An ability usable only within `window` seconds after the job uses `of`: Divine Caress after
 * Temperance (Divine Grace), Sun Sign after Neutral Sect (Suntouched), Consolation while the
 * Seraph of Summon Seraph is out. With `once` one use spends the window.
 */
export interface IFollowUp {
  of: string;
  window: number;
  once?: boolean;
}

export interface IAbility {
  name: string;
  cooldown: number;
  requiresBossTarget?: boolean;
  /**
   * The ability works by putting a debuff on the boss (Reprisal, Feint, Addle, Dismantle):
   * it does nothing against an attack the boss makes while it cannot be targeted.
   */
  bossDebuff?: boolean;
  iconPrefix?: string;
  icon?: string;
  xivDbId?: string | number;
  xivDbType?: string;
  relatedAbilities?: IRelatedAbilitiesOptions;
  extendDurationOnNextAbility?: number;
  settings?: IAbilitySetting[] | null;
  abilityType: AbilityType;
  resetsPrevious?: boolean;
  detectStrategy?: IDetectionStrategy;
  overlapStrategy?: IOverlapStrategy;
  charges?: IAbilityCharges;
  /**
   * Names the ability had in German, French or Japanese before a rename: a plan saved by an
   * older version may hold the name in the saver's UI language (getByParentAndTranslatedAbility).
   */
  formerNames?: readonly string[];
  /** Usable only for a while after another ability of the same job, such as Divine Caress after Temperance. */
  followUp?: IFollowUp;
  /**
   * The named groups it belongs to, in order: when a player's job is changed, it stands for the
   * other job's ability of the same group (Vengeance for Sentinel, both "tank.major"). A job has at
   * most one ability of a group at a level. Abilities without a group are compared by their numbers
   * (core/JobChange.ts).
   */
  counterpart?: string | readonly string[];
  /** Set on a stand-in, an ability of a role slot that stands for each job's ability of one group. */
  standIn?: IStandIn;
  /** A better source for its values than the job's official guide, linked in the help's reference. */
  source?: string;
  /** The translation key of a note on how FTL approximates it, shown in the help's reference. */
  note?: string;
  /**
   * The first use of one of these abilities of the same job while its status lasts is a
   * critical heal, as after Recitation.
   */
  guaranteesCritical?: readonly string[];
  levelAcquired: number;
  levelRemoved?: number;
  statuses?: IAbilityStatus[] | null;
  isOgcd?: boolean;
  /**
   * Keeps the player alive whatever the hit: an invulnerability (Hallowed Ground, Holmgang...),
   * or Cover, which the calculation counts as 100% on the target. Auto-plan leaves it out unless asked.
   */
  invuln?: boolean;
  /** A GCD (Succor, Eukrasian Prognosis...): the data gives it a cooldown only so uses don't pile up. */
  gcd?: boolean;
  translation?: Translation;
  potency?: number;
  cantUseOnSelf?: boolean;
  /** Its recast and status run on across a checkpoint, where everything else is reset: Medicine only. */
  keepsRecastAtCheckpoint?: boolean;
}

/** What a stand-in of a role slot stands for (Jobs/FFXIV/slots.ts). */
export interface IStandIn {
  /** The counterpart group, such as "tank.major". */
  group: string;
  /** The ability of the group each job of the slot has at the fight level. */
  for: readonly { job: string; ability: string }[];
  /** The weakest of them, whose numbers it has; null when no job has one at the level. */
  countedAs: { job: string; ability: string } | null;
}

export interface IAbilityStatus {
  delay?: number;
  name?: string;
  xivDbId?: string;
  duration: number;
  effects?: IAbilityEffect[] | null;
  potency?: number;
  shareGroup?: string;
}

export interface IStatusSnapshot {
  status: IAbilityStatus;
  source: AbilityUsageMap;
  start: Date;
  target: string;
}

export interface IMitigator {
  apply(context: MitigationVisitorContext): void;
}

export interface IMitigatorOverride {
  apply(context: MitigationVisitorContext, original: IMitigator): void;
}

export type MitigationVisitorContext = MitigationCalculateContext & {
  addMitigationForTarget(value: number, damageType: DamageType): void;
  addMitigationForParty(value: number, damageType: DamageType): void;
  addShieldForTarget(value: number, hpFromJob?: string): void;
  addShieldForParty(value: number, hpFromJob?: string): void;
  addAbsorbFromAbilityForTarget(value: number): void;
  addAbsorbFromAbilityForParty(value: number): void;
  addHealIncreaseForTarget(value: number): void;
  addHealIncreaseForParty(value: number): void;
  addHealIncreaseForOwner(value: number): void;
  addHealIncreaseForSelf(value: number): void;
  addHpIncreaseForOwner(value: number): void;
  addHpIncreaseForTarget(value: number): void;
  addHpIncreaseForParty(value: number): void;
};

export type MitigationCalculateContext = {
  targetJobId: string | "party";
  attackAt?: Date;
  attackDamageType?: DamageType;
  sourceAbilityId: string;
  sourceJobId: string;
  status?: IAbilityStatus;
  effect?: IAbilityEffect;
  holders: Holders;
};
export interface IEffectVisitor {
  accept(mitigator: IMitigator, target: MitigationCalculateContext): void;
  delay(value: number): void;
}

export function runEffectVisitor<T extends IEffectVisitor>(
  t: new () => T,
  input: IAbility | IAbility[],
  context?: MitigationCalculateContext
) : T  {
  const visitor = new t();

  const iter = Array.isArray(input) ? input : [input];
  iter.forEach((ab) => {
    ab.statuses?.forEach((st) => {
      st.effects?.forEach((ef) => {
        ef.visit(visitor, context);
      });
    });
  });
  return visitor;
}

/** What an effect does, for the mitigation reference in the help. */
export interface EffectInfo {
  kind: "mitigation" | "shield" | "shieldFromHeal" | "healingIncrease" | "incomingHealingIncrease" | "hpIncrease" | "delay";
  value: number;
  damageType?: DamageType;
  /** solo: the ability's target, or its user when it has none; owner and self: its user. */
  target?: "solo" | "party" | "owner" | "self";
  /** The translation key of what makes the value depend on other abilities, from its modifier. */
  noteKey?: string;
  /** For a shield: how many times a new one is put on when a hit uses it up (Haima). */
  renewals?: number;
}

export interface IAbilityEffect {
  potency?: number;
  /**
   * For a shield: how many times a new one, as big as the first, is put on when a hit uses it
   * up, while its status lasts (Haima's Haimatinon). Only with shields carrying over between
   * hits: otherwise every hit meets the whole shield anyway.
   */
  renewals?: number;
  describe?(): EffectInfo;
  visit(
    visitor: IEffectVisitor,
    targetContext: MitigationCalculateContext
  ): void;
}

export interface IAbilityCharges {
  initialCount?: number;
  count: number;
  cooldown: number;
  /**
   * The names of the job's abilities that draw on the same charges, as Afflatus Solace and
   * Afflatus Rapture share the Lilies: a use of any of them takes one, and they come back one
   * every `cooldown` seconds for all of them. Each of them names the others.
   */
  sharesWith?: string[];
}

export type SettingValue = any;
export interface IAbilitySetting<T extends any = any> {
  name: string;
  displayName: string;
  description: string;
  type: string;
  default: T;
  process?: (
    context: FFLogsCollectors.ICollectorContext,
    data: FFLogs.AbilityEvent
  ) => SettingValue;
}

export interface ISettingData<T extends any = any> {
  name: string;
  value: T;
}

export interface IRelatedAbilitiesOptions {
  affectedBy?: string[];
  affects?: string[];
  abilities?: string[];
  parentOnly?: boolean;
}

export enum EntryType {
  Unknown = "unknown",
  BossAttack = "b",
  AbilityUsage = "u",
  BossTarget = "t",
  BossDownTime = "d",
  BuffMap = "hm",
  CompactViewAbilityUsage = "c",
  Job = "j",
  Ability = "a",
  StanceUsage = "s",
  AbilityAvailability = "v",
}

export enum DefaultTagsEnum {
  TankBuster,
  AoE,
  ShareDamage,
}

export const DefaultTags = ["Tank Buster", "AoE", "Share Damage"];

export interface IFightData {
  fight?: IFight;
  boss?: IBoss;
  importedFrom?: string;
}

export type BossAttackFFlogsData = {
  amount: number;
  unmitigated?: number;
  mitigated?: number;
  absorbed?: number;
  multiplier?: number;
  /** How many times the attack hit the player in the second it is drawn at, when more than once. */
  hits?: number;
};

export type BossAttackFFlogs = {
  [jobId: string]: BossAttackFFlogsData;
};

export interface IBossAbility {
  name?: string;
  type?: DamageType;
  offset: TimeOffset;
  tags?: string[];
  syncSettings?: string;
  syncDowntime?: string;
  syncPreDowntime?: string;
  description?: string;
  source?: string;
  rawDamage?: number;
  /** The boss cannot be targeted when the attack lands: boss debuffs do not count against it. */
  untargetable?: boolean;
  /**
   * Who the attack hits (see HitPattern). Missing in attacks saved before hit patterns:
   * those are read from their tags.
   */
  hitPattern?: HitPattern;
  /** The players (job ids) and groups a targeted or stack attack hits. */
  hitTargets?: string[];
  /**
   * The players (job ids) not healed before the attack: it hits them from the HP the
   * previous hit left, not from full HP.
   */
  notHealed?: string[];
  pinned?: boolean;
  color?: string;
  fflogsData?: BossAttackFFlogs;
  fflogsAttackSource?: "cast" | "damage";
}

export type TimeOffset<
  T extends number = number,
  D extends number = number
> = `${"+" | "-" | ""}${T}:${D}` & { minutes?: T; seconds?: D };

export interface ISyncData {
  offset: string;
  condition: Combined;
}

export interface ISyncSettingGroup {
  operation: SyncOperation;
  operands: Combined[];
}

export interface ISyncSetting {
  type: string;
  description: string;
  payload: any;
}

export type Combined = ISyncSetting | ISyncSettingGroup;

export const isSetting = (c: Combined): c is ISyncSetting => {
  return !!(c as ISyncSetting).type;
};

export const isSettingGroup = (c: Combined): c is ISyncSettingGroup => {
  return !!(c as ISyncSettingGroup).operation;
};

export enum SyncOperation {
  And = "and",
  Or = "or",
}

export enum DamageType {
  None = 0,
  Physical = 1,
  Magical = 2,
  All = DamageType.Physical | DamageType.Magical,
}

export interface IAbilityFilter {
  selfDefence?: boolean;
  partyDefence?: boolean;
  selfDamageBuff?: boolean;
  partyDamageBuff?: boolean;
  damage?: boolean;
  healing?: boolean;
  partyHealing?: boolean;
  healingBuff?: boolean;
  partyHealingBuff?: boolean;
  utility?: boolean;
  unused?: boolean;
  enmity?: boolean;
}

export interface IBossAttackFilter {
  tags: string[];
  sources: string[];
  isMagical: boolean;
  isPhysical: boolean;
  isUnaspected: boolean;
  fflogsSource?: "cast" | "damage";
  keywords: string[];
}

export interface JobPreset {
  filter?: IAbilityFilter;
  isCollapsed?: boolean;
  isCompact?: boolean;
  abilityCompact?: string[];
  abilityHidden?: string[];
  order?: number;
  abilityOrder?: Record<string, number>;
}

export type JobPresets = {
  [id: string]: JobPreset;
};

export interface IFilter {
  abilities: IAbilityFilter;
  attacks?: IBossAttackFilter;
}

export const defaultFilter: () => IFilter = () => ({
  abilities: {
    damage: true,
    selfDefence: true,
    partyDefence: true,
    enmity: true,
    healing: true,
    healingBuff: true,
    partyDamageBuff: true,
    selfDamageBuff: true,
    unused: true,
    utility: true,
  },
  attacks: {
    tags: DefaultTags.concat("Other"),
    sources: ["Other"],
    isMagical: true,
    isPhysical: true,
    isUnaspected: true,
    fflogsSource: "damage",
    keywords: [],
  },
});

export interface IView {
  statusesAsRows: boolean;
  buffmap: boolean;
  ogcdAsPoints: boolean;
  showDowntimesInPartyArea: boolean;
  verticalBossAttacks: boolean;
  compactView: boolean;
  /** A line on the bar of a use ended by hand (its setting Ends after), where its effect ends. */
  endedByHandMark: boolean;
  /** The party's rows start right under the boss row; the empty space goes to the bottom. */
  partyAtTop: boolean;
  highlightLoaded: boolean;
  showAbilityAvailablity: boolean;
  colorfulDurations: boolean;
  /** The attack's side panel also lists the defensives that cannot cover it, with why. */
  showUnavailableAbilities: boolean;
  /** A bar of HP and shield on each player's row at every hit. */
  hpBars: boolean;
  /** An amber mark on the HP bars of the hits a player survives with little HP (Settings: close calls). */
  closeCalls: boolean;
  /** A red outline on the attacks that kill, with the names in their tooltip. */
  lethalAttacks: boolean;
  /** What the dot before a boss attack's name shows. */
  attackColorBy: AttackColorBy;
  /**
   * Marks of an FFLogs pull compared with the plan, on the ability rows. Draws nothing without a
   * comparison; opening one turns it on for that tab only.
   */
  pullComparison: boolean;
  /**
   * Marks of the report statistics (every pull of a report against the plan): on the ability rows
   * how often each planned use was not on time, on the boss row where players die. Draws nothing
   * without statistics; opening them turns it on for that tab only.
   */
  reportStats: boolean;
  /**
   * Marks of a version of the plan compared with the plan as it is: on the ability rows where a
   * use was in the version, was added or removed, on the boss row the same for attacks. Draws
   * nothing without a comparison; starting one turns it on for that tab only.
   */
  versionDiff: boolean;
  /** A row under the boss attacks: the mitigation every player has over time, and each attack as a spike. */
  mitigationCurve: boolean;
  /**
   * A strip of chips above the boss attacks: the plan's attacks, each once, to add again. A
   * table has a switch of its own for its strip.
   */
  attackChips: boolean;
  /**
   * After a checkpoint times are shown as the time since it, as the game's own clock runs. Draws
   * nothing else in a plan without one. A table has a switch of its own for its times.
   */
  checkpointClock: boolean;
}

/** What the dot before a boss attack's name shows: its damage type, its hit pattern, or nothing. */
export type AttackColorBy = "damageType" | "hitPattern" | "none";

export const defaultView: () => IView = () => ({
  buffmap: false,
  ogcdAsPoints: false,
  showDowntimesInPartyArea: false,
  verticalBossAttacks: false,
  compactView: false,
  partyAtTop: false,
  highlightLoaded: false,
  showAbilityAvailablity: false,
  colorfulDurations: false,
  statusesAsRows: false,
  // it draws nothing until a use is ended by hand
  endedByHandMark: true,
  showUnavailableAbilities: true,
  hpBars: false,
  closeCalls: false,
  lethalAttacks: true,
  attackColorBy: "damageType",
  pullComparison: false,
  reportStats: false,
  versionDiff: false,
  mitigationCurve: false,
  attackChips: false,
  checkpointClock: true,
});

export interface ITools {
  downtime: boolean;
  stickyAttacks: boolean;
  copypaste: boolean;
}

export interface IBossTemplate {
  name: string;
  encounter: number;
  rootPhase: IPhase;
}

export interface IPhase {
  name: string;
  nextPhases: IPhase[];
  syncData: ISyncData;
}

export interface IStorage {
  setString(key: string, value: string): void;
  getString(key: string): string;
  setObject(key: string, value: object): void;
  getObject<T>(key: string): T;
}

export interface IPresenterData {
  language: SupportedLanguages;
  tags: string[];
  sources: string[];
  filter: IFilter;
  fightLevel: number;
  view: IView;
  /** The checkpoints of the plan as it is now (core/Checkpoints), for what is drawn and shown of it. */
  checkpoints?(): readonly number[];
  jobFilter(jobId: string): JobPreset;

  addPreset(id: string, preset: IPresetTemplate);
}

export interface IPresetTemplate {
  filter: IFilter;
  view: IView;
  jobFilters: { [job: string]: JobPreset };
}

export interface IPresetStorage {
  [name: string]: IPresetTemplate;
}

export enum SettingsEnum {
  Target = "target",
  ChangesTarget = "changesTarget",
  HealShield = "healShield",
  Note = "note",
  Activation = "activation",
  ImprovisationStacks = "improvisationStacks",
  Critical = "critical",
  EndsAfter = "endsAfter",
}

export type SettingsType = { [T in SettingsEnum]: IAbilitySetting };

export const settings: SettingsType = {
  target: {
    name: "target",
    displayName: "Target",
    description: "Determines target of ability",
    type: "partyMember",
    default: "",
    process: (context, data) => {
      const target = context.parser.players.find(
        (it1) => it1.id === data.targetID
      );
      return (target && target.rid) || null;
    },
  },
  changesTarget: {
    name: "changesTarget",
    displayName: "Changes target",
    description: "Determines if ability changes boss target",
    type: "boolean",
    default: true,
  } ,
  improvisationStacks: {
    name: "improvisationStacks",
    displayName: "Improvisation stacks",
    description: "Number of stacks of improvisation",
    type: "number",
    default: 1,
  } as IAbilitySetting,
  healShield: {
    name: "healShield",
    displayName: "Shield?",
    description: "Determines if ability applies shield",
    type: "boolean",
    default: false,
  } as IAbilitySetting,
  note: {
    name: "note",
    displayName: "Note",
    description: "",
    type: "text",
    default: "",
  },
  activation: {
    name: "activation",
    displayName: "Activated in",
    description: "Sets delay of status activation in seconds",
    type: "number",
    default: 0,
  },
  critical: {
    name: "critical",
    displayName: "Critical",
    description: "Determines if ability is critical",
    type: "boolean",
    default: false,
  },
  /** Only on abilities whose effect the player can end early by their own doing (see AbilityUsageMap.endsAfter). */
  endsAfter: {
    name: "endsAfter",
    displayName: "Ends after",
    description: "Seconds after which the player ends the effect; empty for its full time",
    type: "number",
    default: null,
  },
} as const;
