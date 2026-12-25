import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { Subject } from "rxjs";
import { AddAbilityCommand } from "../../commands/AddAbilityCommand";
import { RemoveAbilityCommand } from "../../commands/RemoveAbilityCommand";
import {
  AvailabilityForAbilityResult,
  getTimeGoodAbilityToUse,
  UnavailableReason,
  unavailableReason,
} from "../../Defensives/functions";
import {
  IExportCell,
  IExportColumn,
  ITableOptions,
  noTranslation,
  Translate,
  UseState,
} from "../../ExportModels";
import { Holders } from "../../Holders";
import { AbilityMap, AbilityUsageMap, BossAttackMap, JobMap } from "../../Maps";
import { IAbility, Role } from "../../Models";
import { BaseColumnTemplate, IColumnTemplate } from "../../TableModels";
import { Command } from "../../UndoRedo";
import { PlanClock, planClock, runningClock } from "../../Checkpoints";

/** The class of the columns of a job, by its role: the page colours them. */
export function roleClass(role: Role): string {
  return role === Role.Tank
    ? "tv-role-tank"
    : role === Role.Healer
      ? "tv-role-healer"
      : "tv-role-dps";
}

/** A time as a cell has room for it: "00:30" is "0:30". */
export const shortTime = (date: Date | number, tell: PlanClock["at"] = runningClock.at): string =>
  tell(date).replace(/^(-?)0(\d:)/, "$1$2");

export type CheckBoxColumnSettings = {
  /** the first column of its job: the page draws a line before it */
  first?: boolean;
  /** the attacks the table has a row for */
  isRow?: (attack: BossAttackMap) => boolean;
  t?: Translate;
};

/**
 * An ability of a job: for each attack, whether it is used for it, on recast, or can be
 * used. A click uses it for the attack, or removes the use that covers the attack.
 */
export class CheckBoxColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  private readonly t: Translate;

  constructor(
    private onExecuted: Subject<Command>,
    private job: JobMap,
    private ability: IAbility,
    private avails: AvailabilityForAbilityResult,
    private settings: CheckBoxColumnSettings = {}
  ) {
    super();
    this.t = settings.t || noTranslation;
  }

  // looked up once for the table: the column is made again for every build
  private abilityMap: AbilityMap;
  private usages: AbilityUsageMap[];
  private rows: BossAttackMap[];

  private abilityOf(data: Holders): AbilityMap {
    if (!this.abilityMap) {
      this.abilityMap = data.abilities.getByParentAndAbility(
        this.job.id,
        this.ability.name
      );
    }
    return this.abilityMap;
  }

  /** The clock the plan's times are shown by. */
  private get clock(): PlanClock {
    return planClock(this.job.presenter);
  }

  private classes(): string {
    return roleClass(this.job.job.role) + (this.settings.first ? " tv-job-start" : "");
  }

  buildHeader(data: Holders): IExportColumn {
    const abilityMap = this.abilityOf(data);

    return {
      name: this.ability.name,
      text: "",
      icon: this.ability.icon,
      iconSize: 22,
      width: "40px",
      refId: abilityMap.id,
      cursor: "pointer",
      className: this.classes() + " tv-ability-head",
      tooltip: abilityMap.translated,
    };
  }

  /**
   * The state of the ability at the attack, and the use it comes from: the one that
   * covers the attack, else the one it is on recast from.
   */
  stateAt(data: Holders, attack: BossAttackMap): { state: UseState; usage?: AbilityUsageMap } {
    const ability = this.abilityOf(data);
    if (!this.usages) {
      this.usages = data.itemUsages.getByAbility(ability.id);
    }

    const covering = this.usages.find((usage) => this.covered(attack, usage));
    if (covering) {
      return {
        state: this.coversEarlierRow(data, covering, attack) ? "continued" : "covered",
        usage: covering,
      };
    }
    const cooling = this.usages.find((usage) => this.onCooldown(attack, usage));
    if (cooling) {
      return { state: "cooldown", usage: cooling };
    }
    return {
      state: this.safeToUse(data, this.avails, attack, this.ability) ? "available" : "blocked",
    };
  }

  /** Whether the use also covers an attack of an earlier row: then this row continues it. */
  private coversEarlierRow(data: Holders, usage: AbilityUsageMap, attack: BossAttackMap): boolean {
    if (!this.rows) {
      const isRow = this.settings.isRow || (() => true);
      this.rows = data.bossAttacks.getAll().filter(isRow);
    }
    return this.rows.some(
      (other) =>
        other !== attack &&
        other.startAsNumber < attack.startAsNumber &&
        this.covered(other, usage)
    );
  }

  private tooltip(state: UseState, usage: AbilityUsageMap | undefined, reason?: UnavailableReason | null): string {
    const clock = this.clock;
    const params = {
      ability: this.abilityMap?.translated || this.ability.name,
      time: usage ? shortTime(usage.startAsNumber, clock.at) : "",
      ready: usage ? shortTime(usage.endAsNumber, clock.end) : reason?.readyAt ? shortTime(reason.readyAt, clock.end) : "",
      with: reason?.kind === "shared" ? reason.with.map((a) => a.translated).join(", ") : "",
    };
    if (state === "blocked" && reason?.readyAt && reason.kind === "charges") {
      return this.t(marker("tableview.use.noCharge"), params);
    }
    if (state === "blocked" && reason?.readyAt && reason.kind === "shared") {
      return this.t(marker("tableview.use.shared"), params);
    }
    switch (state) {
      case "covered":
      case "continued":
        return this.t(marker("tableview.use.covered"), params);
      case "cooldown":
        return this.t(marker("tableview.use.cooldown"), params);
      case "available":
        return this.t(marker("tableview.use.available"), params);
      default:
        return this.t(marker("tableview.use.blocked"), params);
    }
  }

  buildCell(
    data: Holders,
    attackMap: BossAttackMap,
    _options?: ITableOptions
  ): IExportCell {
    const ability = this.abilityOf(data);
    const { state, usage } = this.stateAt(data, attackMap);
    const checked = state === "covered" || state === "continued";

    return this.checkbox({
      checked,
      state,
      label: state === "covered" ? shortTime(usage.startAsNumber, this.clock.at) : undefined,
      tooltip: this.tooltip(state, usage, state === "blocked" ? unavailableReason(data, ability, attackMap) : null),
      id: `${attackMap.id}/${ability.id}`,
      disabled: !(checked || state === "available"),
      onChanged: (_id, check) => {
        if (!check) {
          if (usage) {
            this.onExecuted.next(new RemoveAbilityCommand(usage.id, true));
          }
          return;
        }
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
      },
      cellClass: "tv-use-cell " + this.classes(),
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
