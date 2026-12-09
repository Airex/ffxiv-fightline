import {
  IExportCell,
  IExportColumn,
  ITableOptions,
  noTranslation,
  Translate,
} from "../../ExportModels";
import { Holders } from "../../Holders";
import { BossAttackMap } from "../../Maps";
import { PresenterManager } from "../../PresentationManager";
import { BaseColumnTemplate, IColumnTemplate } from "../../TableModels";
import { CheckBoxColumn, roleClass } from "./CheckBoxColumn";
import { IAbility } from "../../Models";
import {
  abilityLevelValid,
  getAvailableRangesForAbility,
} from "../../Defensives/functions";
import { Subject } from "rxjs";
import { Command } from "../../UndoRedo";

/** A job, with a column under it for each of its abilities the template picks. */
export class JobWithActionsColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  constructor(
    private onExecuted: Subject<Command>,
    private presenter: PresenterManager,
    private jobId: string,
    private level: number | undefined,
    private abilitySelector: (a: IAbility) => boolean,
    private isRow: (attack: BossAttackMap) => boolean = () => true,
    private t: Translate = noTranslation
  ) {
    super();
  }
  buildHeader(data: Holders): IExportColumn {
    const jobMap = data.jobs.get(this.jobId);

    return {
      name: "job" + this.jobId,
      text: jobMap.translated,
      icon: jobMap.job.icon,
      refId: this.jobId,
      iconSize: 18,
      cursor: "pointer",
      className: roleClass(jobMap.job.role) + " tv-job-head",
      tooltip: jobMap.fullName,
      jobId: this.jobId,
    };
  }

  getColumns(
    data: Holders,
    _options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    const jobMap = data.jobs.get(this.jobId);

    return Object.values(jobMap.job.abilities)
      .filter(
        (x) =>
          abilityLevelValid(
            [x.levelAcquired, x.levelRemoved],
            this.level || this.presenter.fightLevel
          ) && this.abilitySelector(x)
      )
      .map((ability, index) => {
        const ab = data.abilities.getByParentAndAbility(
          jobMap.id,
          ability.name
        );
        const avails = getAvailableRangesForAbility(data)(ab);

        return new CheckBoxColumn(this.onExecuted, jobMap, ability, avails, {
          first: index === 0,
          isRow: this.isRow,
          t: this.t,
        });
      });
  }

  buildCell(
    _data: Holders,
    _attackMap: BossAttackMap,
    _options?: ITableOptions
  ): IExportCell {
    return undefined;
  }
}
