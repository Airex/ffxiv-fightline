import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { AttackRowExportTemplate, ExportTemplateContext } from "../BaseExportTemplate";
import {
  BooleanOptionsSetting,
  IExportCell,
  IExportColumn,
  IExportItemCommon,
  IExportResultSet,
  ITableLegendEntry,
  ITableOptionSettings,
  noTranslation,
  trimCheckpointRows,
  TableOptionSettingType,
  Translate,
} from "../ExportModels";
import { Holders } from "../Holders";
import { BossAttackMap } from "../Maps";
import { DamageHit, DamageRow, damageRows, hpPercent, signedAmount } from "../Survival/DamageTaken";
import { addCooldownAction, TableAction } from "../TableActions";
import { BaseColumnTemplate, IColumnTemplate } from "../TableModels";
import { AttackDamageColumn, AttackNameColumn } from "./Columns/AttackNameColumn";
import { roleClass } from "./Columns/CheckBoxColumn";
import { MitigationCache } from "./Columns/MitigationsCombinedColumn";
import { TimeColumn } from "./Columns/TimeColumn";

export const DamageTakenOptions = {
  /** leave out the attacks that hit nobody in the plan */
  HideNobody: "hideNobody",
  /** the "This pull" and "Logged" lines of imported attacks */
  Logged: "logged",
} as const;

/**
 * One row per boss attack, one column per player: the damage each player takes and the HP
 * it leaves, red when the hit kills. For an attack imported from FFLogs, the player's
 * "This pull" and logged damage are under it. A cell adds a defensive of its player.
 */
export class DamageTakenTemplate extends AttackRowExportTemplate {
  /** the results of the plan for one build, shared by its columns and the row filter */
  private cache = new MitigationCache();

  get name(): string {
    return "Damage taken";
  }

  public override loadOptions(holders?: Holders): ITableOptionSettings {
    const hideNobody: BooleanOptionsSetting = {
      name: DamageTakenOptions.HideNobody,
      defaultValue: false,
      displayName: marker("tableview.dmg.hideNobody"),
      visible: true,
      kind: TableOptionSettingType.Boolean,
    };
    const logged: BooleanOptionsSetting = {
      name: DamageTakenOptions.Logged,
      defaultValue: true,
      displayName: marker("tableview.dmg.showLogged"),
      // only imported attacks have logged damage
      visible: !holders || holders.bossAttacks.getAll().some((a) => a.fromFFLogs),
      kind: TableOptionSettingType.Boolean,
    };
    return [...super.loadOptions(holders), hideNobody, logged];
  }

  /** Attacks, and a defensive of the cell's player. */
  public override getActions(): TableAction[] {
    return [...super.getActions(), addCooldownAction];
  }

  public override getLegend(): ITableLegendEntry[] {
    return [{ state: "death", labelKey: marker("tableview.legend.death") }];
  }

  public override getLegendHint(): string {
    return marker("tableview.dmg.hint");
  }

  override buildTable(context: ExportTemplateContext): IExportResultSet {
    this.cache = new MitigationCache();
    const table = super.buildTable(context);
    if (context.options?.[DamageTakenOptions.HideNobody]) {
      table.rows = trimCheckpointRows(
        table.rows.filter(
          (row) =>
            !!row.checkpoint ||
            this.cache.get(context.holders, (row.filterData as BossAttackMap).id).mitigations.length > 0
        ),
        (row) => !!row.checkpoint
      );
    }
    return table;
  }

  getColumns(context: ExportTemplateContext): IColumnTemplate<BossAttackMap>[] {
    const jobs = context.holders.jobs.getAll().sort((a, b) => a.job.role - b.job.role);
    const showLogged = context.options?.[DamageTakenOptions.Logged] ?? true;
    const t = context.translate || noTranslation;
    return [
      new TimeColumn(true),
      new AttackNameColumn(context.presenter, true, true, this.cache),
      new AttackDamageColumn(true),
      ...jobs.map((j) => new DamageTakenColumn(j.id, this.cache, showLogged, t)),
    ];
  }
}

/** The damage one player takes from each attack. */
export class DamageTakenColumn extends BaseColumnTemplate implements IColumnTemplate<BossAttackMap> {
  constructor(
    private jobId: string,
    private cache: MitigationCache,
    private showLogged: boolean,
    private t: Translate = noTranslation
  ) {
    super();
  }

  buildHeader(data: Holders): IExportColumn {
    const job = data.jobs.get(this.jobId);
    return {
      name: "dmg" + this.jobId,
      text: job.translated,
      icon: job.job.icon,
      refId: this.jobId,
      iconSize: 18,
      className: roleClass(job.job.role) + " tv-job-head",
      tooltip: job.fullName,
      jobId: this.jobId,
      // a width in pixels, as every column of the table: the headers then line up with the cells
      width: "150px",
    };
  }

  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    const result = this.cache.get(data, attack.id);
    const row = damageRows(result.mitigations, attack.attack.fflogsData).find((r) => r.id === this.jobId);
    const cell = { noTag: true, disableUnique: true, lines: true } as const;
    if (!row) {
      // not hit: an empty cell, where a defensive can still be added
      return this.items([], cell);
    }
    const tooltip = this.tooltip(row);
    const item = (text: string, tone: string): Partial<IExportItemCommon> => ({
      type: "common",
      text,
      tone,
      tooltip,
      refId: attack.id,
      ignoreShowText: true,
    });
    const lines: Partial<IExportItemCommon>[] = [];
    if (row.plan) {
      lines.push(item(this.hitText(row.plan, row.maxHp), row.plan.dies ? "dmg-dead" : "dmg"));
    } else {
      lines.push(item("—", "muted"));
    }
    if (this.showLogged && row.pull) {
      lines.push(
        item(this.t(marker("tableview.dmg.pullLine"), { hit: this.hitText(row.pull, row.maxHp) }), row.pull.dies ? "dmg-sub-dead" : "dmg-sub")
      );
    }
    if (this.showLogged && row.logged !== undefined) {
      lines.push(item(this.t(marker("tableview.dmg.loggedLine"), { amount: signedAmount(row.logged) }), "dmg-sub"));
    }
    return this.items(lines, cell);
  }

  /** "90k → 30k 25%", or "200k → ☠ -80k" when the hit kills. */
  private hitText(hit: DamageHit, maxHp: number): string {
    const left = hit.dies ? "☠ " + signedAmount(hit.hpLeft) : `${signedAmount(hit.hpLeft)} ${hpPercent(hit.hpLeft, maxHp)}%`;
    return `${signedAmount(hit.damage)} → ${left}`;
  }

  private tooltip(row: DamageRow): string {
    if (!row.plan) {
      return [this.t(marker("component.singleAttack.noHp")), ...this.loggedTip(row)].join("\n");
    }
    const line = (key: string, hit: DamageHit) =>
      this.t(key, {
        damage: signedAmount(hit.damage),
        left: signedAmount(hit.hpLeft),
        max: signedAmount(row.maxHp),
        percent: hpPercent(hit.hpLeft, row.maxHp),
      });
    const lines = [line(row.plan.dies ? marker("tableview.dmg.tipPlanDies") : marker("tableview.dmg.tipPlan"), row.plan)];
    if (this.showLogged && row.pull) {
      lines.push(line(row.pull.dies ? marker("tableview.dmg.tipPullDies") : marker("tableview.dmg.tipPull"), row.pull));
    }
    lines.push(...this.loggedTip(row));
    return lines.join("\n");
  }

  private loggedTip(row: DamageRow): string[] {
    return this.showLogged && row.logged !== undefined
      ? [this.t(marker("tableview.dmg.tipLogged"), { amount: signedAmount(row.logged) })]
      : [];
  }
}
