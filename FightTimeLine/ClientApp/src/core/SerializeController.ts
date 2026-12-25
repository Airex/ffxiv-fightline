import _ from "lodash";
import { IFightData, IFilter, IView, IFight, IBoss, IBossAbility, IAbilityFilter, IJobStats, DamageType, IPresenterData } from "./Models";
import { Utils } from "./Utils";
import * as Holders from "./Holders";
import { JobMap, BossAttackMap, AbilityUsageMap } from "./Maps";
import { ExportAbility, ExportData, ExportDataData } from "./ExportModels";
import type { AutoPlanPlanData } from "./Survival/AutoPlanSettings";
import type { AttackSequence } from "./AttackSequences";
import { templateTargets } from "./HitPattern";
import { jobsWithUnread } from "./Plan/UnreadJobs";

export class SerializeController {
  constructor(
    private holders: Holders.Holders,
    private gameName: string,
    private fraction,
    private data: IFightData,
    private presenter: IPresenterData
  ) {

  }

  public serializeForDownload() {

    const attacks = this.holders.bossAttacks.getAll();
    const abs = this.holders.itemUsages.getAll();
    const jobs = this.holders.jobs.getAll();

    const getTarget = (ab: AbilityUsageMap) => {
      const value = ab.getSettingData("target")?.value;
      if (value) {
        return this.holders.jobs.get(value).order;
      }
    };

    return {
      // the plan's notes; left out when it has none
      note: this.holders.note || undefined,
      party: jobs.map(m => ({
        name: m.job.name,
        id: m.order
      })),
      events: [
        ...attacks.map(at => ({
          source: "boss",
          name: at.attack.name,
          offset: at.offset,
          tags: at.attack.tags,
          description: at.attack.description,
          damageType: DamageType[at.attack.type]
        })),
        ...abs.map(ab => ({
          source: ab.ability.job.order,
          guid: +ab.ability.ability.xivDbId,
          name: ab.ability.ability.name,
          target: getTarget(ab),
          note: ab.getSettingData("note")?.value,
          offset: ab.offset
        }))
      ]
    };
  }

  serializeFight(position?: ISavePosition): IFight {
    const abilitymaps = this.holders.abilities
      .getNonStancesAbilities()
      .map((it) => {
        return {
          name: it.ability.name,
          job: it.job.id,
          compact: it.isCompact,
          hidden: it.hidden
        };
      });
    const abilities = this.holders.itemUsages
      .getAll()
      .map((value) => {
        const a = value.ability;
        if (a) {
          return {
            id: value.id,
            job: a.job.id,
            // canonical (English) name: the loader resolves abilities by it, whatever the UI language
            name: a.ability.name,
            start: Utils.formatTime(value.start),
            settings: JSON.stringify(value.settings),
          } as IAbilityUsageData;
        }
        return null;
      });
    const stances = this.holders.stances
      .getAll()
      .map((value) => {
        const a = value.ability;
        if (a) {
          return {
            id: value.id,
            job: a.job.id,
            ability: value.ability.ability.name,
            start: Utils.formatTime(value.start),
            end: Utils.formatTime(value.end),
          };
        }
        return null;
      });

    const fractionPart = this.fraction ? ":" + this.fraction.name : "";

    const fightData = {
      boss: this.serializeBoss(),
      initialTarget: this.holders.bossTargets.initialBossTarget,
      filter: this.presenter.filter,
      importedFrom: this.data.importedFrom,
      view: this.presenter.view,
      level: this.presenter.fightLevel,
      shieldsCarryOver: this.holders.shieldsCarryOver,
      fromPrivateReport: this.holders.fromPrivateReport || undefined,
      autoPlan: this.holders.autoPlan || undefined,
      sequences: this.holders.sequences.length ? this.holders.sequences : undefined,
      note: this.holders.note || undefined,
      // a job this version does not know stays in the plan with its uses, as they were read, in its row
      jobs: jobsWithUnread(this.serializeJobs(), this.holders.unreadJobs),
      abilityMaps: abilitymaps,
      abilities: [...abilities, ...this.holders.unreadJobs.abilities],
      stances,
      encounter: ""
    } as IFightSerializeData;
    if (position && typeof position.seq === "number") {
      fightData.seq = position.seq;
      fightData.own = position.own;
      if (position.sessions) {
        fightData.sessions = position.sessions;
      }
    }
    return {
      id: this.data.fight && this.data.fight.id || "",
      name: this.data.fight && this.data.fight.name || "",
      userName: this.data.fight && this.data.fight.userName || "",
      game: this.gameName + fractionPart,
      isPrivate: false,
      data: JSON.stringify(fightData)
    } as IFight;
  }

  /**
   * @param template for a boss template: what only this plan has (who is not healed
   * before an attack, the players an attack hits, what they took in a log) is left out; the groups
   * it hits are kept.
   */
  serializeBoss(template = false): IBoss {

    // every attack, also those the current filter hides: the filter decides
    // what is shown, saving only what is shown would delete the rest
    const attacks = this.holders.bossAttacks.getAll()
      .map(ab => {
        return {
          id: ab.id,
          ability: {
            name: ab.attack.name,
            type: ab.attack.type,
            tags: ab.attack.tags,
            offset: Utils.formatTime(ab.start),
            syncSettings: ab.attack.syncSettings,
            source: ab.attack.source,
            syncDowntime: ab.attack.syncDowntime,
            syncPreDowntime: ab.attack.syncPreDowntime,
            description: ab.attack.description,
            color: ab.attack.color,
            rawDamage: ab.attack.rawDamage,
            untargetable: ab.attack.untargetable,
            hitPattern: ab.attack.hitPattern,
            hitTargets: template
              ? templateTargets(ab.attack.hitTargets)
              : ab.attack.hitTargets?.length ? [...ab.attack.hitTargets] : undefined,
            notHealed: template || !ab.attack.notHealed?.length ? undefined : [...ab.attack.notHealed],
            pinned: ab.attack.pinned,
            fflogsAttackSource: ab.attack.fflogsAttackSource,
            // what each player took in the log, by the plan's jobs: a template has none of them
            fflogsData: template || _.isEmpty(ab.attack.fflogsData) ? undefined : ab.attack.fflogsData,
          } as IBossAbility
        } as IBossAbilityUsageData;
      });

    return {
      id: this.data.boss && this.data.boss.id || "",
      name: this.data.boss && this.data.boss.name || "",
      userName: this.data.boss && this.data.boss.userName || "",
      isPrivate: this.data.boss && this.data.boss.isPrivate || false,
      ref: this.data.boss && this.data.boss.ref || "",
      data: JSON.stringify({
        attacks,
        downTimes: this.holders.bossDownTime.getAll().map((it) => ({
          id: it.id,
          start: Utils.formatTime(it.start),
          end: Utils.formatTime(it.end),
          color: it.color,
          comment: it.comment,
          checkpoint: it.checkpoint || undefined
        }))
      })
    } as IBoss;
  }

  serializeJobs(): IJobSerializeData[] {
    const map = this.holders.jobs.getAll()
      .map((value: JobMap) => ({
        id: value.id,
        // canonical (English) name: the job registry is keyed by it, whatever the UI language
        name: value.job.name,
        order: value.order,
        pet: value.pet,
        actorName: value.actorName || undefined,
        // as the plan keeps them, not as this viewer's fight level shows them; none set is {}, so
        // that stats emptied on purpose do not come back as the defaults
        stats: value.storedStats,
        // filter: value.filter,
        compact: value.isCompact,
        collapsed: value.collapsed
      }) as IJobSerializeData);
    return map;
  }

  public serializeForExport(): ExportData {

    const attacks = this.holders.bossAttacks.getAll()
      .filter(ab => ab.visible)
      .map((ab: BossAttackMap) => ({
        id: ab.id,
        name: ab.attack.name,
        type: ab.attack.type,
        tags: ab.attack.tags,
        offset: ab.offset,
        desc: ab.attack.description,
        color: ab.attack.color,
        rawDamage: ab.attack.rawDamage,
        source: ab.attack.source,
        pinned: ab.attack.pinned,
        fflogsAttackSource: ab.attack.fflogsAttackSource,
      }));


    const downTimes = this.holders.bossDownTime.getAll()
      .map((it) => ({
        id: it.id,
        start: it.start < it.end ? Utils.formatTime(it.start) : Utils.formatTime(it.end),
        end: it.start > it.end ? Utils.formatTime(it.start) : Utils.formatTime(it.end),
        comment: it.comment,
        color: it.color
      }));

    const boss = {
      attacks,
      downTimes
    };


    const bossTargets = this.holders.bossTargets.getAll()
      .map((t) => ({
        target: t.target,
        start: Utils.formatTime(t.start as Date),
        end: Utils.formatTime(t.end as Date)
      }));

    const jobs = this.holders.jobs.getAll()
      .map((value: JobMap, index: number) => ({
        id: value.id,
        name: value.translated,
        role: value.job.role,
        order: index,
        pet: value.pet,
        icon: value.job.icon
      }));

    const abilities = this.holders.itemUsages.getAll()
      .map((value) => {
        const a = value.ability;
        return {
          id: value.id,
          job: a.job.id,
          name: a.translated,
          type: a.ability.abilityType,
          duration: value.calculatedDuration,
          start: Utils.formatTime(value.start),
          settings: value.settings,
          icon: value.ability.ability.icon,
          level: [value.ability.ability.levelAcquired, value.ability.ability.levelRemoved]
        } as ExportAbility;
      });

    const data = {
      boss,
      bossTargets,
      initialTarget: this.holders.bossTargets.initialBossTarget,
      jobs,
      abilities
    } as ExportDataData;

    return {
      name: this.data.fight && this.data.fight.name || "",
      userName: this.data.fight && this.data.fight.userName || "",
      data
    } as ExportData;
  }
}

export interface IFightSerializeData {
  initialTarget: string;
  encounter: string;
  importedFrom: string;
  jobs: IJobSerializeData[];
  abilities: IAbilityUsageData[];
  stances: IStanceUsageData[];
  abilityMaps: IAbilityMapData[];
  boss: IBoss;
  filter: IFilter;
  view: IView;
  // level of the fight; fights saved by older versions do not have it
  level?: number;
  /** Plan setting; missing in plans saved before it existed, which have it off. */
  shieldsCarryOver?: boolean;
  /** Something of the plan came from a report that is not public on FFLogs. */
  fromPrivateReport?: boolean;
  /** The settings the plan was last auto-planned with; missing when it never was. */
  autoPlan?: AutoPlanPlanData;
  /** The plan's sequences of boss attacks; missing when it has none. */
  sequences?: AttackSequence[];
  /** The plan's notes, as Markdown; missing when it has none. */
  note?: string;
  // Id of the last command of the fight that is in the saved data: the commands stored
  // after it are executed on top when the fight is loaded. Fights saved by older versions
  // do not have it: for them it is the commands stored after the time of the save.
  seq?: number;
  // The editing session that saved and the number of its last command then: its commands
  // up to that one are in the saved data, also those the server stored later.
  own?: { o: string; n: number };
  // By editing session, the number of its last command that is in the saved data: a command
  // the server stored again after the save is not executed again. Older versions do not have it.
  sessions?: { [origin: string]: number };
}

/** Where a fight is among its commands as it is saved. See IFightSerializeData. */
export interface ISavePosition {
  seq: number;
  own?: { o: string; n: number };
  sessions?: { [origin: string]: number };
}

export interface IBossSerializeData {
  attacks: IBossAbilityUsageData[];
  downTimes: IDowntimeSerializeData[];
}

export interface IDowntimeSerializeData {
  id: string;
  start: string;
  end: string;
  color: string;
  comment: string;
  /** The fight restarts when the phase ends; missing for a phase without it, and in older plans. */
  checkpoint?: boolean;
}

export interface IJobSerializeData {
  id: string;
  name: string;
  order: number;
  pet: string;
  /** The player's name; missing when the job has none, and in plans saved before it was kept. */
  actorName?: string;
  /** The stats with their gear set, {} for none set; missing in plans saved before they were kept. */
  stats?: IJobStats;
  filter: IAbilityFilter;
  compact: boolean;
  collapsed: boolean;
}

export interface IAbilityUsageData {
  id: string;
  job: string;
  name: string;
  start: string;
  settings: string;
}

export interface IStanceUsageData {
  id: string;
  job: string;
  ability: string;
  start: string;
  end: string;
}

export interface IAbilityMapData {
  name: string;
  job: string;
  compact: boolean;
  hidden: boolean;
}

export interface IBossAbilityUsageData {
  id: string;
  ability: IBossAbility;
}
