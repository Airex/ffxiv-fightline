import { isLevelInRange } from "../../Defensives/functions";
import {
  IExportCell,
  IExportColumn,
  IExportItem,
  IExportItemCommon,
  ITableOptions,
} from "../../ExportModels";
import { Holders } from "../../Holders";
import { JobsMapHolder } from "../../Holders/JobsMapHolder";
import { AbilityUsageMap, BossAttackMap, JobMap } from "../../Maps";
import { AbilityType, SettingsEnum } from "../../Models";
import {
  BaseColumnTemplate,
  IColumnTemplate,
  wholeSecond,
} from "../../TableModels";
import { Utils } from "../../Utils";
import { IJobRegistryService } from "../../../services/jobregistry.service-interface";

/** A defensive: it mitigates, shields or raises max HP, of its user, its target or the party. */
export function isDefenceType(type: AbilityType): boolean {
  return (
    (type & AbilityType.SelfDefense) === AbilityType.SelfDefense ||
    (type & AbilityType.PartyDefense) === AbilityType.PartyDefense ||
    (type & AbilityType.SelfShield) === AbilityType.SelfShield ||
    (type & AbilityType.TargetDefense) === AbilityType.TargetDefense ||
    (type & AbilityType.PartyShield) === AbilityType.PartyShield
  );
}

/** A healing ability: it heals, or makes heals stronger, for one player or the party. */
export function isHealingType(type: AbilityType): boolean {
  return (
    (type & AbilityType.HealingBuff) === AbilityType.HealingBuff ||
    (type & AbilityType.PartyHealing) === AbilityType.PartyHealing ||
    (type & AbilityType.PartyHealingBuff) === AbilityType.PartyHealingBuff ||
    (type & AbilityType.Healing) === AbilityType.Healing
  );
}

/** The icon of the job a use is put on, when the use has a Target setting. */
export function targetIconOf(usage: AbilityUsageMap, jobs: JobsMapHolder): string | undefined {
  const targetJobId = usage.getSettingData(SettingsEnum.Target)?.value;
  const job = targetJobId && jobs.get(targetJobId);
  return job?.job?.icon;
}

type Candidate = {
  usage: AbilityUsageMap;
  isDefence: boolean;
  isHealing: boolean;
  /** when the effect starts and ends, cut to whole seconds */
  start: number;
  end: number;
  levelValid: boolean;
  validForColumn: boolean;
  targetIcon?: string;
  filterFn?: (a: string[]) => boolean;
};

export class JobDefensivesColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  constructor(
    private job: JobMap,
    private jobRegistry: IJobRegistryService,
    private afFilter: boolean,
    private coverAll: boolean,
    private showHealing: boolean,
    private healingRange: [number, number],
    private level: number
  ) {
    super();
  }
  used = new Set<string>();
  /** The usages of the job that can show in the column, worked out once for the table. */
  private candidates: Candidate[];

  buildHeader(data: Holders): IExportColumn {
    const filters = !this.afFilter
      ? this.createSoloPartFilter()
      : Object.values(this.jobRegistry.getJob(this.job.job.name).abilities)
          .filter((jab) => this.isValidForColumn(jab.abilityType))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((jab) => ({
            text: jab.name,
            value: jab.name,
            byDefault: true,
          }));

    return {
      text: this.job.translated,
      name: this.job.id,
      icon: this.job.job.icon,
      refId: this.job.id,
      cursor: "pointer",
      width: "auto",
      listOfFilter: filters,
    };
  }

  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    if (!this.candidates) {
      this.candidates = this.createCandidates(data);
    }

    const items = this.createItems(attack);
    return this.items(items, { disableUnique: this.coverAll });
  }

  /**
   * What does not depend on the attack: the type, the level and the times of each
   * usage. Usages that never show in the column are left out.
   */
  private createCandidates(data: Holders): Candidate[] {
    return data.itemUsages
      .filter((usage) => usage.ability.job.id === this.job.id)
      .map((usage) => {
        const type = usage.ability.ability.abilityType;
        const start = wholeSecond(usage.startAsNumber);
        return {
          usage,
          isDefence: this.isDefence(type),
          isHealing: this.isHealing(type),
          start,
          end: this.endOfMs(start, usage.calculatedDuration),
          levelValid: isLevelInRange(
            [
              usage.ability.ability.levelAcquired,
              usage.ability.ability.levelRemoved,
            ],
            this.level
          ),
          validForColumn: this.isValidForColumn(type),
        } as Candidate;
      })
      .filter((c) => c.levelValid && c.validForColumn)
      .map((c) => ({
        ...c,
        targetIcon: this.buildTargetIcon(c.usage, data.jobs),
        filterFn: this.createItemFilter(c.usage),
      }));
  }

  private createItems(attack: BossAttackMap): IExportItemCommon[] {
    const at = wholeSecond(attack.startAsNumber);
    const [nearFrom, nearTo] = this.healingRange || [-5, 5];

    return this.candidates.reduce((acc, c) => {
      const usage = c.usage;
      const coverAll = this.coverAll || !this.used.has(usage.id);
      const goodForDefence = c.isDefence && this.inRangeMs(at, c.start, c.end);
      const goodForHealing =
        this.showHealing &&
        c.isHealing &&
        c.start - at >= nearFrom * 1000 &&
        c.start - at <= nearTo * 1000;

      if (
        !coverAll ||
        !(goodForDefence || goodForHealing) ||
        acc.some((a) => a.text === usage.ability.translated)
      ) {
        return acc;
      }

      const result = {
        type: "common",
        text: usage.ability.translated,
        icon: usage.ability.ability.icon,
        refId: usage.id,
        tooltip: usage.ability.translated,
        color: c.isHealing ? "green" : undefined,
        targetIcon: c.targetIcon,
        usageOffset: Utils.offsetDiff(
          Utils.formatTime(usage.start),
          Utils.formatTime(attack.start)
        ),
        clone: this.used.has(usage.id),
        filterFn: c.filterFn,
      } as IExportItemCommon;

      this.used.add(usage.id);
      acc.push(result);

      return acc;
    }, [] as IExportItemCommon[]);
  }

  /** The column filter: by solo or party effect, or by the name of the ability. */
  private createItemFilter(usage: AbilityUsageMap) {
    return (a: string[]) => {
      if (!this.afFilter) {
        const solo =
          (usage.ability.hasValue(AbilityType.SelfDefense) ||
            usage.ability.hasValue(AbilityType.TargetDefense) ||
            usage.ability.hasValue(AbilityType.SelfShield)) &&
          a.indexOf("solo") >= 0;
        const party =
          ((usage.ability.ability.abilityType & AbilityType.PartyDefense) ===
            AbilityType.PartyDefense ||
            (usage.ability.ability.abilityType & AbilityType.PartyShield) ===
              AbilityType.PartyShield) &&
          a.indexOf("party") >= 0;

        return solo || party;
      } else {
        return a.indexOf(usage.ability.ability.name) >= 0;
      }
    };
  }

  private isValidForColumn(type: AbilityType) {
    return this.isDefence(type) || this.isHealing(type);
  }

  private isDefence(type: AbilityType) {
    return isDefenceType(type);
  }

  private isHealing(type: AbilityType) {
    return isHealingType(type);
  }

  private buildTargetIcon(
    ability: AbilityUsageMap,
    jobs: JobsMapHolder
  ): string {
    return targetIconOf(ability, jobs);
  }

  private createSoloPartFilter() {
    return [
      {
        text: "solo",
        value: "solo",
        byDefault: true,
      },
      {
        text: "party",
        value: "party",
        byDefault: true,
      },
    ];
  }
}
