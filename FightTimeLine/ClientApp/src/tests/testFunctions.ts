import {
  calculateMitigationForAllAttacks,
  getTimeGoodAbilityToUse,
  mitigationForAttack,
  unavailableReason,
} from "../core/Defensives/functions";

import { Holders } from "../core/Holders";
import { FightTimeLineController, IDialogs } from "../core/FightTimeLineController";
import { ITimelineContainer } from "../core/Holders/BaseHolder";
import {
  DamageType,
  DefaultTags,
  IJobStats,
  ISettingData,
  TimeOffset,
} from "../core/Models";
import { DataGroup, DataItem } from "ngx-vis";
import { DataSet } from "vis-data";
import { IdGenerator } from "../core/Generators";
import { FFXIVGameService } from "../services/game-ffxiv.service";
import { PresenterManager } from "../core/PresentationManager";
import { LocalStorageService } from "../services/LocalStorageService";
import { SettingsService } from "../services/SettingsService";
import { Warnings } from "../core/Warnings";
import { Utils } from "../core/Utils";
import { buildHpBars } from "../core/Survival/HpBars";
import { HitPattern } from "../core/HitPattern";

type BossPlayData = {
  name?: string;
  time: TimeOffset;
  damage?: number;
  type: DamageType;
  tags: string[];
  untargetable?: boolean;
  notHealed?: string[];
  hitPattern?: HitPattern;
  hitTargets?: string[];
};

type JobPlayData = {
  stats: IJobStats;
  abilities: AbilityPlayData[];
};

type AbilityPlayData = {
  ability: string;
  time: TimeOffset;
  settings?: ISettingData[];
};

type PlanPlayData = { shieldsCarryOver?: boolean };

type Job = string;
type PlayData = Record<"boss", BossPlayData[]> | Record<Job, JobPlayData[]>;

type PlayFn = (a: PlayData) => PlayData;
type BossFn = (a: PlayData, b: BossPlayData) => BossPlayData;
type JobFn = (data: PlayData, a: JobPlayData) => JobPlayData;
type AbilityFn = (
  data: PlayData,
  job: JobPlayData,
  a: AbilityPlayData
) => AbilityPlayData;

export function createHolders() {
  const mainTimeline = {
    items: new DataSet<DataItem>([], {}),
    groups: new DataSet<DataGroup>([], {}),
  } as ITimelineContainer;

  const bossTimeline = {
    items: new DataSet<DataItem>([], {}),
    groups: new DataSet<DataGroup>([], {}),
  } as ITimelineContainer;

  return new Holders(mainTimeline, bossTimeline);
}

/**
 * A controller on these holders. `dialogs` stands for the page's dialogs (none by default);
 * `idgen` and `presenter` are given when the test needs the same ones as the controller.
 */
export function createController(
  holders,
  { dialogs = {} as IDialogs, idgen = new IdGenerator(), presenter }: { dialogs?: IDialogs; idgen?: IdGenerator; presenter?: PresenterManager } = {}
) {
  const storage = new LocalStorageService();
  const settingsService = new SettingsService(storage);
  const pm = presenter || new PresenterManager(storage);
  const c = new FightTimeLineController(
    idgen,
    holders,
    dialogs,
    new FFXIVGameService(null as any, settingsService, storage, null),
    settingsService,
    pm
  );
  return c;
}

function playRaw(data: PlayData) {
  const holders = createHolders();
  const c = createController(holders);

  for (const [key, value] of Object.entries(data)) {
    if (key === "plan") {
      holders.shieldsCarryOver = !!(value as PlanPlayData).shieldsCarryOver;
      continue;
    }
    if (key === "boss") {
      for (const boss of value) {
        c.attacks.addBossAttack("", {
          offset: boss.time,
          type: boss.type,
          rawDamage: boss.damage,
          name: boss.name,
          tags: boss.tags,
          untargetable: boss.untargetable,
          notHealed: boss.notHealed,
          hitPattern: boss.hitPattern,
          hitTargets: boss.hitTargets,
        });
      }
    } else {
      const job = value as JobPlayData;
      c.party.addJob(key, key);
      if (job.stats) {
        // a test names only the stats it is about: the others stay the role's.
        // setJobStats replaces the stats, so the merge is done here
        c.party.setJobStats(key, { ...holders.jobs.get(key).stats, ...job.stats });
      }
      const abs = job.abilities;
      for (const ability of abs) {
        const abilityData = holders.abilities.getByParentAndAbility(
          key,
          ability.ability
        );
        c.uses.addClassAbility(
          "",
          abilityData,
          ability.time,
          false,
          ability.settings && JSON.stringify(ability.settings)
        );
      }
    }
  }

  return {
    /** The plan's data, for a check the methods below do not make. */
    holders,
    /** The controller the plan was made with, for what the page asks of it. */
    controller: c,
    mitigate(name: string) {
      const atk = holders.bossAttacks.getByName(name)[0];
      return mitigationForAttack(holders, atk.id);
    },
    /** The HP bars of the plan, as View → HP Bars draws them. */
    bars() {
      return buildHpBars(holders, calculateMitigationForAllAttacks(holders));
    },
    /** Every warning of the plan, as the warnings panel lists them; close calls below the share of max HP, and the uses that look wasted when asked. */
    warnings(closeCallShare = 0, showWasted = false) {
      return Warnings.collectWarnings(holders, undefined, closeCallShare, showWasted);
    },
    /** Why the job's ability cannot cover the attack; null when it can. */
    unavailable(job: string, ability: string, name: string) {
      const atk = holders.bossAttacks.getByName(name)[0];
      return unavailableReason(holders, holders.abilities.getByParentAndAbility(job, ability), atk);
    },
    attackId(name: string) {
      return holders.bossAttacks.getByName(name)[0].id;
    },
    getGoodTimeForAbility(job: string, ability: string, name: string) {
      const atk = holders.bossAttacks.getByName(name)[0];
      const abilityMap = holders.abilities.getByParentAndAbility(job, ability);
      const time = getTimeGoodAbilityToUse(
        holders,
        abilityMap,
        atk
      );
      return Utils.formatTime(time);
    },
  };
}

/** A plan as `play` gives it, for the helpers that change it afterwards. */
type PlayedPlan = Pick<ReturnType<typeof playRaw>, "controller" | "holders">;

/** Adds a phase that ends with a checkpoint, as the Phases tool and the switch of its side panel do; returns its id. */
export function addCheckpoint({ controller, holders }: PlayedPlan, from: TimeOffset, to: TimeOffset): string {
  const before = new Set(holders.bossDownTime.getIds());
  controller.downtimes.addDownTime(
    { start: Utils.getDateFromOffset(from), startId: "start" + from, end: Utils.getDateFromOffset(to), endId: "end" + to },
    null
  );
  const id = holders.bossDownTime.getIds().find((it) => !before.has(it));
  controller.downtimes.setDownTimeCheckpoint(id, true);
  return id;
}

/** Adds a phase from one time to the other with its comment, as the Phases tool does; returns its id. */
export function addPhase({ controller, holders }: PlayedPlan, from: TimeOffset, to: TimeOffset, comment = ""): string {
  const before = new Set(holders.bossDownTime.getIds());
  controller.downtimes.addDownTime(
    { start: Utils.getDateFromOffset(from), startId: "start" + from + to, end: Utils.getDateFromOffset(to), endId: "end" + from + to },
    null,
    comment
  );
  return holders.bossDownTime.getIds().find((it) => !before.has(it));
}

/** Places a use as a double click does: refused where the recast does not allow it. Returns it, or undefined. */
export function placeUse({ controller, holders }: PlayedPlan, job: string, ability: string, time: TimeOffset) {
  const before = new Set(holders.itemUsages.getIds());
  controller.uses.addClassAbility("", holders.abilities.getByParentAndAbility(job, ability), time, false);
  return holders.itemUsages.getAll().find((it) => !before.has(it.id));
}

/** The plan setting "Shields carry over between hits" is on. */
export function shieldsCarryOver(data: PlayData) {
  (data as Record<string, unknown>).plan = { shieldsCarryOver: true } as PlanPlayData;
  return data;
}

export function play(...data: PlayFn[]) {
  const result = data.reduce((a, b) => b(a), {} as PlayData);
  return playRaw(result);
}

export function boss(time: TimeOffset, name: string, ...mods: BossFn[]) {
  return (data: PlayData) => {
    data.boss = data.boss || [];
    let bossData = { name, time, type: DamageType.All } as any;

    for (const mod of mods) {
      bossData = mod(data, bossData);
    }

    data.boss.push(bossData);
    return data;
  };
}

export function damage(value: number) {
  return (data: PlayData, boss: BossPlayData) => {
    boss.damage = value;
    return boss;
  };
}

export function tag(value: string) {
  return (data: PlayData, boss: BossPlayData) => {
    boss.tags = boss.tags || [];
    boss.tags.push(value);
    return boss;
  };
}

export function type(value: DamageType) {
  return (data: PlayData, boss: BossPlayData) => {
    boss.type = value;
    return boss;
  };
}

/** The boss cannot be targeted when the attack lands. */
export function untargetable(data: PlayData, boss: BossPlayData) {
  boss.untargetable = true;
  return boss;
}

/** These players are not healed before the attack: it hits them from what the hit before left. */
export function notHealed(...jobIds: string[]) {
  return (data: PlayData, boss: BossPlayData) => {
    boss.notHealed = jobIds;
    return boss;
  };
}

/** Who the attack hits: job ids (the job names in specs) and groups such as "@tanks". */
export function hits(pattern: HitPattern, ...targets: string[]) {
  return (data: PlayData, boss: BossPlayData) => {
    boss.hitPattern = pattern;
    boss.hitTargets = targets;
    return boss;
  };
}

export const aoe = tag(DefaultTags[1]);
export const tb = tag(DefaultTags[0]);
export const shared = tag(DefaultTags[2]);
export const physical = type(DamageType.Physical);
export const magical = type(DamageType.Magical);

function ability(
  job: Job,
  ability: string,
  time: TimeOffset,
  ...settings: AbilityFn[]
) {
  return (data: PlayData) => {
    data[job] = data[job] || { abilities: [] };

    let settingsData: ISettingData[] = [];
    let abilityData = {
      ability,
      time,
      settings: settingsData,
    } as AbilityPlayData;

    for (const fn of settings) {
      abilityData = fn(data, data[job], abilityData);
    }
    data[job].abilities = data[job].abilities || [];
    data[job].abilities.push(abilityData);
    return data;
  };
}

export function job(job: string, ...mods: JobFn[]) {
  return (data: PlayData) => {
    data[job] = data[job] || { abilities: [] };
    for (const mod of mods) {
      data[job] = mod(data, data[job]);
    }
    return data;
  };
}

export function hp(value: number) {
  return (data: PlayData, job: JobPlayData) => {
    job.stats = job.stats || {};
    job.stats.hp = value;
    return job;
  };
}

export function det(value: number) {
  return (data: PlayData, job: JobPlayData) => {
    job.stats = job.stats || {};
    job.stats.determination = value;
    return job;
  };
}

export function wd(value: number) {
  return (data: PlayData, job: JobPlayData) => {
    job.stats = job.stats || {};
    job.stats.weaponDamage = value;
    return job;
  };
}

export function main(value: number) {
  return (data: PlayData, job: JobPlayData) => {
    job.stats = job.stats || {};
    job.stats.attackMagicPotency = value;
    return job;
  };
}

export function crit(value: number) {
  return (data: PlayData, job: JobPlayData) => {
    job.stats = job.stats || {};
    job.stats.criticalHit = value;
    return job;
  };
}

export function dh(value: number) {
  return (data: PlayData, job: JobPlayData) => {
    job.stats = job.stats || {};
    job.stats.directHit = value;
    return job;
  };
}

export function tenacity(value: number) {
  return (data: PlayData, job: JobPlayData) => {
    job.stats = job.stats || {};
    job.stats.tenacity = value;
    return job;
  };
}

export function target(target: string) {
  return (data: PlayData, j: JobPlayData, ab: AbilityPlayData) => {
    if (!data[target]) {
      data[target] = { abilities: [] };
    }
    ab.settings = ab.settings || [];
    ab.settings.push({ name: "target", value: target });
    return ab;
  };
}

/** The use's Critical setting is on. */
export function critical(data: PlayData, j: JobPlayData, ab: AbilityPlayData) {
  ab.settings = ab.settings || [];
  ab.settings.push({ name: "critical", value: true });
  return ab;
}

/** The player ends the use's effect by hand after these seconds. */
export function endsAfter(seconds: unknown) {
  return (data: PlayData, j: JobPlayData, ab: AbilityPlayData) => {
    ab.settings = ab.settings || [];
    ab.settings.push({ name: "endsAfter", value: seconds });
    return ab;
  };
}

// Job-specific functions
const jobAbilities =
  (job: string) =>
  (time: TimeOffset, ab: string, ...settings: AbilityFn[]) =>
    ability(job, ab, time, ...settings);

export namespace jobs {
  export const AST = jobAbilities("AST");
  export const BLM = jobAbilities("BLM");
  export const BRD = jobAbilities("BRD");
  export const DNC = jobAbilities("DNC");
  export const DRG = jobAbilities("DRG");
  export const DRK = jobAbilities("DRK");
  export const GNB = jobAbilities("GNB");
  export const MCH = jobAbilities("MCH");
  export const MNK = jobAbilities("MNK");
  export const NIN = jobAbilities("NIN");
  export const PCT = jobAbilities("PCT");
  export const PLD = jobAbilities("PLD");
  export const RDM = jobAbilities("RDM");
  export const RPR = jobAbilities("RPR");
  export const SAM = jobAbilities("SAM");
  export const SCH = jobAbilities("SCH");
  export const SGE = jobAbilities("SGE");
  export const SMN = jobAbilities("SMN");
  export const WAR = jobAbilities("WAR");
  export const WHM = jobAbilities("WHM");
}

/** Uses of the role slots, as `jobs` has those of the jobs. */
export namespace slots {
  export const Tank = jobAbilities("Tank");
  export const PureHealer = jobAbilities("Pure healer");
  export const BarrierHealer = jobAbilities("Barrier healer");
  export const Melee = jobAbilities("Melee");
  export const Ranged = jobAbilities("Ranged");
}
