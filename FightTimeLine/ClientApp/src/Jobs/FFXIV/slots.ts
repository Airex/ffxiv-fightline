import { DetectStrategies } from "../../core/AbilityDetectors";
import { isLevelInRange } from "../../core/Defensives/levels";
import { DamageType, EffectInfo, IAbility, IAbilityCharges, IJob, Role, settings, SettingsEnum, Translation } from "../../core/Models";
import { AllowOverlapStrategy, BaseOverlapStrategy } from "../../core/Overlap";
import { abilitySortFn, toAbilities } from "./shared";

/*
 * Role slots: a row of the party that stands for any job of a role or a kind of healer, for a plan
 * written before the party is known. A slot has the role actions its jobs share, and a stand-in for
 * each kind of ability every one of them has: "Major cooldown" for Damnation, Guardian, Shadowed
 * Vigil and Great Nebula. A stand-in counts as the weakest of its kind at the fight level, with the
 * longest recast and the shortest duration of its kind: a plan is to survive whichever of its jobs
 * comes. Change job turns a slot into a job and back, by the same named groups
 * (IAbility.counterpart).
 */

/** A role slot. Its English name is saved in plans, as a job's is: never rename one. */
interface SlotTemplate {
  translation: Translation;
  fullNameTranslation: Translation;
  role: Role;
  /** The jobs it stands for, by name. The role actions are taken from the first. */
  jobs: readonly string[];
  /** The file of its icon. */
  icon: string;
  /** The end of the file names of its stand-ins' icons: the colour of the role. */
  color: "tank" | "healer" | "dps";
  /** The groups it can have a stand-in for: it has one when each of its jobs has an ability of the group at some level. */
  groups: readonly string[];
}

/** The name of a stand-in. The English one is saved in plans as an ability's is: never rename one. */
interface StandInTemplate {
  translation: Translation;
  /** The start of the file name of its icon. */
  icon: string;
}

const IMAGES = "/assets/images/slots/";

export const SLOTS: readonly SlotTemplate[] = [
  {
    translation: { en: "Tank", de: "Tank", fr: "Tank", ja: "タンク", cn: "坦克" },
    fullNameTranslation: { en: "Any tank", de: "Beliebiger Tank", fr: "N'importe quel tank", ja: "タンク（ジョブ未定）", cn: "任意坦克" },
    role: Role.Tank,
    jobs: ["WAR", "PLD", "DRK", "GNB"],
    icon: "tank",
    color: "tank",
    groups: ["tank.major", "tank.short", "tank.second", "tank.invuln", "tank.party", "tank.ally"],
  },
  {
    translation: { en: "Pure healer", de: "Reiner Heiler", fr: "Soigneur pur", ja: "ピュアヒーラー", cn: "纯粹治疗" },
    fullNameTranslation: { en: "Pure healer", de: "Reiner Heiler", fr: "Soigneur pur", ja: "ピュアヒーラー", cn: "纯粹治疗" },
    role: Role.Healer,
    jobs: ["WHM", "AST"],
    icon: "pure-healer",
    color: "healer",
    groups: ["healer.party120", "healer.partyShort", "healer.single", "healer.singleShield", "healer.big"],
  },
  {
    translation: { en: "Barrier healer", de: "Barriere-Heiler", fr: "Soigneur barrière", ja: "バリアヒーラー", cn: "护盾治疗" },
    fullNameTranslation: { en: "Barrier healer", de: "Barriere-Heiler", fr: "Soigneur barrière", ja: "バリアヒーラー", cn: "护盾治疗" },
    role: Role.Healer,
    jobs: ["SCH", "SGE"],
    icon: "barrier-healer",
    color: "healer",
    groups: ["healer.party120", "healer.partyShort", "healer.single", "healer.gcdPartyShield", "healer.gcdSingleShield", "healer.big"],
  },
  {
    translation: { en: "Melee", de: "Nahkampf", fr: "Mêlée", ja: "近接", cn: "近战" },
    fullNameTranslation: { en: "Any melee", de: "Beliebiger Nahkämpfer", fr: "N'importe quel DPS de mêlée", ja: "近接DPS（ジョブ未定）", cn: "任意近战" },
    role: Role.Melee,
    jobs: ["DRG", "MNK", "NIN", "SAM", "RPR", "VPR"],
    icon: "melee",
    color: "dps",
    groups: [],
  },
  {
    translation: { en: "Ranged", de: "Fernkampf", fr: "Distance", ja: "遠隔物理", cn: "远程物理" },
    fullNameTranslation: { en: "Any ranged", de: "Beliebiger Fernkämpfer", fr: "N'importe quel DPS à distance", ja: "遠隔物理DPS（ジョブ未定）", cn: "任意远程物理" },
    role: Role.Range,
    jobs: ["BRD", "MCH", "DNC"],
    icon: "ranged",
    color: "dps",
    groups: ["ranged.party"],
  },
  {
    translation: { en: "Caster", de: "Magie", fr: "Magie", ja: "遠隔魔法", cn: "远程魔法" },
    fullNameTranslation: { en: "Any caster", de: "Beliebiger Magier", fr: "N'importe quel DPS de magie", ja: "遠隔魔法DPS（ジョブ未定）", cn: "任意远程魔法" },
    role: Role.Caster,
    jobs: ["BLM", "RDM", "SMN", "PCT"],
    icon: "caster",
    color: "dps",
    groups: [],
  },
];

const PARTY_MITIGATION: StandInTemplate = {
  translation: { en: "Party mitigation", de: "Gruppen-Mitigation", fr: "Atténuation de groupe", ja: "パーティー軽減", cn: "小队减伤" },
  icon: "party-mitigation",
};
const ALLY_MITIGATION: StandInTemplate = {
  translation: { en: "Ally mitigation", de: "Mitigation für andere", fr: "Atténuation sur un allié", ja: "味方への軽減", cn: "队友减伤" },
  icon: "ally-mitigation",
};
const ALLY_SHIELD: StandInTemplate = {
  translation: { en: "Ally shield", de: "Schild für andere", fr: "Bouclier sur un allié", ja: "味方へのバリア", cn: "队友护盾" },
  icon: "ally-shield",
};

/**
 * The stand-in of each counterpart group. Not here: tank.heal, which two tanks lack, and Feint's and
 * Addle's groups, which are role actions themselves.
 */
export const STAND_INS: Readonly<Record<string, StandInTemplate>> = {
  "tank.major": {
    translation: { en: "Major cooldown", de: "Starke Abwehr", fr: "Défense majeure", ja: "大型防御バフ", cn: "大减伤" },
    icon: "major-cooldown",
  },
  "tank.short": {
    translation: { en: "Short cooldown", de: "Kurze Abwehr", fr: "Défense courte", ja: "短リキャスト防御バフ", cn: "短减伤" },
    icon: "short-cooldown",
  },
  "tank.second": {
    translation: { en: "Second cooldown", de: "Zweite Abwehr", fr: "Défense secondaire", ja: "中型防御バフ", cn: "小减伤" },
    icon: "second-cooldown",
  },
  "tank.invuln": {
    translation: { en: "Invulnerability", de: "Unverwundbarkeit", fr: "Invulnérabilité", ja: "無敵", cn: "无敌" },
    icon: "invulnerability",
  },
  "tank.party": PARTY_MITIGATION,
  "tank.ally": ALLY_MITIGATION,
  "healer.party120": {
    translation: { en: "Major party mitigation", de: "Starke Gruppen-Mitigation", fr: "Atténuation de groupe majeure", ja: "大型パーティー軽減", cn: "强力小队减伤" },
    icon: "major-party-mitigation",
  },
  "healer.partyShort": PARTY_MITIGATION,
  "healer.single": ALLY_MITIGATION,
  "healer.singleShield": ALLY_SHIELD,
  "healer.gcdPartyShield": {
    translation: { en: "Party shield", de: "Gruppenschild", fr: "Bouclier de groupe", ja: "パーティーバリア", cn: "小队护盾" },
    icon: "party-shield",
  },
  "healer.gcdSingleShield": ALLY_SHIELD,
  "healer.big": {
    translation: { en: "Major healing cooldown", de: "Starke Heilfähigkeit", fr: "Capacité de soin majeure", ja: "大型回復アビリティ", cn: "大治疗技能" },
    icon: "major-healing-cooldown",
  },
  "ranged.party": PARTY_MITIGATION,
};

// ---- which of its kind is the weakest

/** What an effect does, with the potency of the heal a shield of it is a share of. */
type SizedEffect = EffectInfo & { potency?: number };

/** The effects of the ability. The potency is found as the calculation finds it (MitigationVisitor.calculateAbsorbFromPotency). */
const effectsOf = (a: IAbility): SizedEffect[] =>
  (a.statuses || []).flatMap((s) =>
    (s.effects || []).flatMap((e) => {
      const info = e.describe?.();
      return info ? [{ ...info, potency: e.potency || s.potency || a.potency }] : [];
    })
  );

/** The mitigation of the effects against one damage type, in percent, all on at once as at the moment of use. */
function mitigationAgainst(effects: readonly EffectInfo[], type: DamageType): number {
  const taken = effects
    .filter((e) => e.kind === "mitigation" && ((e.damageType ?? DamageType.All) & type) !== 0)
    .reduce((left, e) => left * (1 - e.value / 100), 1);
  return 100 * (1 - taken);
}

/**
 * How much an ability protects, in percent of max HP or so, to find the weakest of its kind: its
 * mitigation against the damage type it does the least against, its shields, and what more max HP is
 * worth. A shield worth a share of a heal depends on stats: it counts by the potency it comes to, a
 * percent for each 100 of it.
 */
export function protectionOf(a: IAbility): number {
  const effects = effectsOf(a);
  const sum = (kind: EffectInfo["kind"], worth: (value: number, potency?: number) => number) =>
    effects.filter((e) => e.kind === kind).reduce((total, e) => total + worth(e.value, e.potency), 0);
  const score =
    Math.min(mitigationAgainst(effects, DamageType.Physical), mitigationAgainst(effects, DamageType.Magical)) +
    sum("shield", (v) => v) +
    sum("hpIncrease", (v) => (100 * v) / (100 + v)) +
    sum("shieldFromHeal", (v, potency) => (potency ? 0.0001 * v * potency : 0.01 * v));
  // products and sums of decimals: equal scores are to be equal
  return Math.round(score * 1e6) / 1e6;
}

/** How much stronger it makes heals, done or received: that makes shields bigger too. */
const healingOf = (a: IAbility) =>
  effectsOf(a)
    .filter((e) => e.kind === "healingIncrease" || e.kind === "incomingHealingIncrease")
    .reduce((total, e) => total + e.value, 0);

/** How long the last of its statuses lasts; 0 without one. */
const lastDuration = (a: IAbility) => Math.max(0, ...(a.statuses || []).map((s) => s.duration));

/** Of several statuses the shortest: drawing an ability sorts them so (buildEffects), and it is to be the same before and after. */
const firstDuration = (a: IAbility) => (a.statuses?.length ? Math.min(...a.statuses.map((s) => s.duration)) : 0);

interface Member {
  job: string;
  ability: IAbility;
}

const compareNames = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The weakest first; of two alike the one that raises healing less, then the one that ends first, then by name. */
export function weakestFirst(x: Member, y: Member): number {
  return (
    protectionOf(x.ability) - protectionOf(y.ability) ||
    healingOf(x.ability) - healingOf(y.ability) ||
    firstDuration(x.ability) - firstDuration(y.ability) ||
    compareNames(x.ability.name, y.ability.name)
  );
}

// ---- building the slots

const groupsOf = (a: IAbility): readonly string[] =>
  !a.counterpart ? [] : typeof a.counterpart === "string" ? [a.counterpart] : a.counterpart;

/** What a stand-in takes as it is from the ability it is counted as: with the statuses, all that the calculation and the recast rules read. */
const COUNTED_FIELDS = [
  "abilityType", "settings", "potency", "requiresBossTarget", "bossDebuff", "gcd", "invuln", "cantUseOnSelf",
] as const satisfies readonly (keyof IAbility)[];

function countedFields(a: IAbility): Pick<IAbility, (typeof COUNTED_FIELDS)[number]> {
  const fields = Object.fromEntries(COUNTED_FIELDS.filter((key) => a[key] !== undefined).map((key) => [key, a[key]])) as ReturnType<typeof countedFields>;
  // ending an effect by hand is a matter of the job's own ability, not of each one the stand-in is for
  return fields.settings ? { ...fields, settings: fields.settings.filter((s) => s.name !== SettingsEnum.EndsAfter) } : fields;
}

/** The recast of an ability; of one with charges, the time a charge takes to come back. */
const recastOf = (a: IAbility) => a.charges?.cooldown ?? a.cooldown;

/** Charges only where each has them: the fewest, and the slowest to come back. */
function chargesOf(abilities: readonly IAbility[]): IAbilityCharges | undefined {
  return abilities.length && abilities.every((a) => a.charges)
    ? { count: Math.min(...abilities.map((a) => a.charges.count)), cooldown: Math.max(...abilities.map((a) => a.charges.cooldown)) }
    : undefined;
}

/** The stand-in of the group for these jobs, built for the level; undefined when one of them never has an ability of it. */
function standInOf(group: string, color: string, jobs: readonly IJob[], level: number): IAbility | undefined {
  const template = STAND_INS[group];
  const ofGroup = jobs.map((job) => ({
    job: job.name,
    abilities: Object.values(job.abilities).filter((a) => groupsOf(a).includes(group)),
  }));
  if (ofGroup.some((j) => !j.abilities.length)) {
    return undefined;
  }
  const members: Member[] = ofGroup.flatMap((j) =>
    j.abilities.filter((a) => isLevelInRange([a.levelAcquired, a.levelRemoved], level)).map((ability) => ({ job: j.job, ability }))
  );
  const counted = [...members].sort(weakestFirst)[0];
  // with none at the level the row is not shown: it only has to be there for its saved uses
  const every = members.length ? members.map((m) => m.ability) : ofGroup.flatMap((j) => j.abilities);
  const others = members.length
    ? groupsOf(members[0].ability).filter((g) => g !== group && members.every((m) => groupsOf(m.ability).includes(g)))
    : [];
  const charges = chargesOf(members.map((m) => m.ability));
  // no longer than the member that ends first: on copies, the job's own statuses stay as they are
  const limit = Math.min(...members.map((m) => lastDuration(m.ability)));
  const statuses = (counted?.ability.statuses || []).map((s) => ({ ...s, duration: Math.min(s.duration, limit) }));
  return {
    ...(counted ? countedFields(counted.ability) : { abilityType: every[0].abilityType, settings: [settings.note] }),
    statuses,
    name: template.translation.en,
    translation: template.translation,
    icon: `${IMAGES}${template.icon}-${color}.svg`,
    levelAcquired: Math.max(...ofGroup.map((j) => Math.min(...j.abilities.map((a) => a.levelAcquired)))),
    cooldown: Math.max(...every.map(recastOf)),
    ...(charges ? { charges } : {}),
    counterpart: [group, ...others],
    detectStrategy: DetectStrategies.never(),
    // a GCD can be used again at any time; a recast shared with another ability of the job is not the slot's
    overlapStrategy:
      counted?.ability.overlapStrategy instanceof AllowOverlapStrategy ? new AllowOverlapStrategy() : new BaseOverlapStrategy(),
    standIn: {
      group,
      for: members.map((m) => ({ job: m.job, ability: m.ability.name })),
      countedAs: counted ? { job: counted.job, ability: counted.ability.name } : null,
    },
  };
}

/** The role slots, from the jobs as built for the level. */
export function buildSlots(allJobs: Readonly<Record<string, IJob>>, level: number): IJob[] {
  return SLOTS.map((slot) => {
    const jobs = slot.jobs.map((name) => allJobs[name]);
    const [first, ...rest] = jobs;
    const shared = Object.values(first.abilities)
      .filter((a) => rest.every((job) => !!job.abilities[a.name]))
      .map((a) => ({ ...a }));
    const standIns = slot.groups.map((group) => standInOf(group, slot.color, jobs, level)).filter((a) => !!a);
    return {
      name: slot.translation.en,
      fullName: slot.fullNameTranslation.en,
      translation: slot.translation,
      fullNameTranslation: slot.fullNameTranslation,
      role: slot.role,
      icon: `${IMAGES}${slot.icon}.svg`,
      slot: { jobs: slot.jobs },
      abilities: toAbilities([...standIns, ...shared].sort(abilitySortFn)),
    };
  });
}
