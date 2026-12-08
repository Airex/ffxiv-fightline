import { Subject } from "rxjs";
import { AddAbilityCommand } from "../../commands/AddAbilityCommand";
import { RemoveAbilityCommand } from "../../commands/RemoveAbilityCommand";
import {
  AvailabilityForAbilityResult,
  getTimeGoodAbilityToUse,
} from "../../Defensives/functions";
import {
  IExportCell,
  IExportColumn,
  ITableOptions,
} from "../../ExportModels";
import { Holders } from "../../Holders";
import { AbilityMap, AbilityUsageMap, BossAttackMap, JobMap } from "../../Maps";
import { IAbility, Role } from "../../Models";
import { BaseColumnTemplate, IColumnTemplate } from "../../TableModels";
import { Command } from "../../UndoRedo";

export class CheckBoxColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  constructor(
    private onExecuted: Subject<Command>,
    private job: JobMap,
    private ability: IAbility,
    private avails: AvailabilityForAbilityResult
  ) {
    super();
  }

  // looked up once for the table: the column is made again for every build
  private abilityMap: AbilityMap;
  private usages: AbilityUsageMap[];

  private abilityOf(data: Holders): AbilityMap {
    if (!this.abilityMap) {
      this.abilityMap = data.abilities.getByParentAndAbility(
        this.job.id,
        this.ability.name
      );
    }
    return this.abilityMap;
  }

  buildHeader(data: Holders): IExportColumn {
    const abilityMap = this.abilityOf(data);

    const jobMap = this.job;
    const backgroundColor =
      jobMap.job.role === Role.Tank
        ? "#0000ff54"
        : jobMap.job.role === Role.Healer
        ? "#00ff0054"
        : jobMap.job.role === Role.Melee
        ? "#ff000054"
        : jobMap.job.role === Role.Range
        ? "#ff00ff54"
        : jobMap.job.role === Role.Caster
        ? "#ffff0054"
        : undefined;

    return {
      name: this.ability.name,
      text: "",
      icon: this.ability.icon,
      width: "60px",
      refId: abilityMap.id,
      cursor: "pointer",
      backgroundColor,
    };
  }
  buildCell(
    data: Holders,
    attackMap: BossAttackMap,
    _options?: ITableOptions
  ): IExportCell {
    const ability = this.abilityOf(data);

    if (!this.usages) {
      this.usages = data.itemUsages.getByAbility(ability.id);
    }

    const attackCovered = this.usages.some((usage) =>
      this.covered(attackMap, usage)
    );
    // only asked when the attack is not covered: a covered attack is green either way
    const onCooldown =
      attackCovered ||
      this.usages.some((usage) => this.onCooldown(attackMap, usage));

    // optimization to avoid calculating this every time
    const safeToUse =
      !attackCovered &&
      !onCooldown &&
      this.safeToUse(this.avails, attackMap, this.ability);

    const color = attackCovered
      ? "#13761354" // green
      : onCooldown
      ? "#ff1e1e54" // red
      : safeToUse
      ? "#ffff0054" // yellow
      : "";

    const enabled = attackCovered || safeToUse;

    return this.checkbox({
      checked: attackCovered,
      id: `${attackMap.id}/${ability.id}`,
      disabled: !enabled,
      onChanged: (id, checked) => {
        const [, abilityId] = id.split("/");
        if (!checked) {
          const usage = data.itemUsages.getUsageThatCoversAttack(
            attackMap.start,
            abilityId
          );
          if (usage) {
            this.onExecuted.next(new RemoveAbilityCommand(usage.id, true));
          }
        } else {
          const date = getTimeGoodAbilityToUse(data, ability, attackMap);
          if (date) {
            this.onExecuted.next(
              new AddAbilityCommand(
                undefined,
                undefined,
                this.job.id,
                ability.ability.name,
                date,
                false,
                []
              )
            );
          }
        }
      },
      colorFn() {
        return color;
      },
      align: "center",
    });
  }

  getColumns(
    _data: Holders,
    _at: BossAttackMap,
    _options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    return undefined;
  }
}
