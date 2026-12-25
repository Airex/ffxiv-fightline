import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { ExportTemplateContext, TableViewTemplate } from "../BaseExportTemplate";
import { IExportCell, IExportColumn, IExportResultSet, ITableOptionSettings, noTranslation, Translate } from "../ExportModels";
import { Holders } from "../Holders";
import { IJob } from "../Models";
import { clockCheckpoints, clockWith, PlanClock, runningClock } from "../Checkpoints";
import { diffPlans, planCheckpoints, VersionChange } from "../PlanVersionDiff";
import { BaseColumnTemplate, IColumnTemplate } from "../TableModels";
import { IJobRegistryService } from "../../services/jobregistry.service-interface";
import { roleClass } from "./Columns/CheckBoxColumn";

/** A row: a change, with what the table says of it. */
export type VersionDiffRow = VersionChange & { rowId: string };

/** The words of a setting of the plan, and of its notes, as the table says them. */
const SETTING_KEYS: Record<string, string> = {
  boss: marker("versions.setting.boss"),
  initialTarget: marker("versions.setting.initialTarget"),
  level: marker("versions.setting.level"),
  shieldsCarryOver: marker("versions.setting.shieldsCarryOver"),
  fromPrivateReport: marker("versions.setting.fromPrivateReport"),
  autoPlan: marker("versions.setting.autoPlan"),
  notes: marker("versions.setting.notes"),
};

const ON_OFF_KEYS: Record<string, string> = {
  on: marker("versions.value.on"),
  off: marker("versions.value.off"),
};

const KIND_KEYS: Record<string, string> = {
  added: marker("versions.kind.added"),
  removed: marker("versions.kind.removed"),
  moved: marker("versions.kind.moved"),
  changed: marker("versions.kind.changed"),
};

const FIELD_KEYS: Record<string, string> = {
  name: marker("versions.field.name"),
  damage: marker("versions.field.damage"),
  damageType: marker("versions.field.damageType"),
  tags: marker("versions.field.tags"),
  hits: marker("versions.field.hits"),
  description: marker("versions.field.description"),
  player: marker("versions.field.player"),
  stats: marker("versions.field.stats"),
  pet: marker("versions.field.pet"),
  job: marker("versions.field.job"),
  settings: marker("versions.field.settings"),
  time: marker("versions.field.time"),
  color: marker("versions.field.color"),
  comment: marker("versions.field.comment"),
  checkpoint: marker("versions.field.checkpoint"),
  other: marker("versions.field.other"),
};

/**
 * What differs between two versions of the plan, or a version and the plan as it is: one row
 * per change, those without a time first (the plan's settings, the party, the sequences), then
 * by time. Read only; the versions are read from the table's link and are not part of the plan.
 */
export class VersionDiffTemplate extends TableViewTemplate<VersionDiffRow> {
  get name(): string {
    return "Version differences";
  }

  public loadOptions(): ITableOptionSettings {
    return [];
  }

  public override getLegendHint(): string {
    return marker("tableview.versionDiff.hint");
  }

  /** Why the table has no rows: no link, a version the plan does not have, still reading, or no change. */
  public override getEmptyText(context: ExportTemplateContext): string {
    const input = context.versionDiff;
    if (!input) {
      return marker("tableview.versionDiff.loading");
    }
    if ("problem" in input) {
      return input.problem === "link" ? marker("tableview.versionDiff.badLink") : marker("tableview.versionDiff.notFound");
    }
    return marker("tableview.versionDiff.same");
  }

  public override imageTitle(context: ExportTemplateContext): string | undefined {
    const input = context.versionDiff;
    if (!input || "problem" in input) {
      return undefined;
    }
    const t = context.translate || noTranslation;
    return t(marker("tableview.versionDiff.title"), { a: input.a.name, b: input.b.name });
  }

  getColumns(context: ExportTemplateContext): IColumnTemplate<VersionDiffRow>[] {
    const t = context.translate || noTranslation;
    const input = context.versionDiff;
    const sides = input && !("problem" in input) ? input : undefined;
    const clocks = this.clocks(context);
    return [
      new WhatColumn(t, context.jobRegistry, language(context)),
      new ItemColumn(t, context.jobRegistry, language(context)),
      new ChangeColumn(t),
      new SideColumn("a", sides?.a.name || "A", t, clocks.a),
      new SideColumn("b", sides?.b.name || "B", t, clocks.b),
    ];
  }

  /** The clock of each side: it restarts at the checkpoints that side has. */
  private clocks(context: ExportTemplateContext): { a: PlanClock; b: PlanClock } {
    const input = context.versionDiff;
    if (!input || "problem" in input) {
      return { a: runningClock, b: runningClock };
    }
    const clock = (side: "a" | "b") => {
      const checkpoints = clockCheckpoints(context.presenter, planCheckpoints(input[side].data));
      return checkpoints.length ? clockWith(checkpoints) : runningClock;
    };
    return { a: clock("a"), b: clock("b") };
  }

  buildTable(context: ExportTemplateContext): IExportResultSet {
    const holders = context.holders;
    const columns = this.getColumns(context);
    const input = context.versionDiff;
    const rows: VersionDiffRow[] =
      input && !("problem" in input)
        ? diffPlans(input.a.data, input.b.data, this.clocks(context)).changes.map((c, i) => ({ ...c, rowId: `${c.subject}_${c.kind}_${c.id}_${i}` }))
        : [];
    const headers = columns.map((c) => ({ ...c.buildHeader(holders), rowSpan: 1, colSpan: 1 }));
    return {
      headers: [headers],
      columns: headers,
      rows: this.withCheckpointRows(
        rows.map((row) => ({
          cells: columns.map((c) => c.buildCell(holders, row)),
          filterData: row,
        })),
        context,
        ({ filterData }) => {
          const { atA, atB } = filterData as VersionDiffRow;
          return atA === undefined ? atB : atB === undefined ? atA : Math.min(atA, atB);
        },
        input && !("problem" in input) ? planCheckpoints(input.b.data) : []
      ),
      title: this.name,
      filterByFirstEntry: false,
    };
  }
}

/** The language the page shows names in. */
const language = (context: ExportTemplateContext): string => context.presenter?.language || "en";

/** A column of the table: none under it. */
abstract class DiffColumn extends BaseColumnTemplate {
  override getColumns(): [] {
    return [];
  }
}

/** The job of a change by its name as the plan keeps it, from the registry; none for a job this page does not know. */
function jobOf(registry: IJobRegistryService | null | undefined, row: VersionChange): IJob | undefined {
  const name = row.subject === "job" ? row.name : row.jobName;
  return name && registry ? registry.getJob(name) : undefined;
}

/** Who or what it is of: the player's job, the boss, or the plan. */
class WhatColumn extends DiffColumn implements IColumnTemplate<VersionDiffRow> {
  constructor(private t: Translate, private registry: IJobRegistryService | null | undefined, private language: string) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: this.t(marker("tableview.versionDiff.what")), name: "what", width: "150px", sticky: true };
  }

  buildCell(_: Holders, row: VersionDiffRow): IExportCell {
    if (row.subject === "setting") {
      return this.items([{ type: "common", text: this.t(marker("tableview.versionDiff.plan")), ignoreShowText: true }], { noTag: true, disableUnique: true });
    }
    if (row.subject === "attack" || row.subject === "phase" || row.subject === "sequence") {
      return this.items([{ type: "common", text: this.t(marker("tableview.versionDiff.boss")), ignoreShowText: true }], { noTag: true, disableUnique: true });
    }
    const job = jobOf(this.registry, row);
    const name = row.actorName || (job ? job.translation?.[this.language] || job.name : row.jobName || row.name);
    return this.items([{ type: "common", text: name, icon: job?.icon, ignoreShowText: true }], {
      disableUnique: true,
      cellClass: job ? roleClass(job.role) : undefined,
    });
  }
}

/** What changed: the ability, the attack, the phase, the sequence, the job or the setting. */
class ItemColumn extends DiffColumn implements IColumnTemplate<VersionDiffRow> {
  constructor(private t: Translate, private registry: IJobRegistryService | null | undefined, private language: string) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: this.t(marker("tableview.versionDiff.item")), name: "item", width: "220px" };
  }

  buildCell(_: Holders, row: VersionDiffRow): IExportCell {
    const plain = (text: string) => this.items([{ type: "common", text, ignoreShowText: true }], { noTag: true, disableUnique: true });
    switch (row.subject) {
      case "setting":
        return plain(this.t(SETTING_KEYS[row.id] || row.id));
      case "job": {
        const job = jobOf(this.registry, row);
        return plain(job?.fullName || row.name);
      }
      case "phase":
        return plain(row.name || this.t(marker("tableview.versionDiff.phase")));
      case "sequence":
        return plain(row.name || this.t(marker("tableview.versionDiff.sequence")));
      case "attack":
        return plain(row.name);
      default: {
        const ability = jobOf(this.registry, row)?.abilities?.[row.name];
        return this.items(
          [{ type: "common", text: ability?.translation?.[this.language] || row.name, icon: ability?.icon, ignoreShowText: true }],
          { disableUnique: true }
        );
      }
    }
  }
}

/** Added, removed, moved, or changed with what of it changed. */
class ChangeColumn extends DiffColumn implements IColumnTemplate<VersionDiffRow> {
  constructor(private t: Translate) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: this.t(marker("tableview.versionDiff.change")), name: "change", width: "200px" };
  }

  buildCell(_: Holders, row: VersionDiffRow): IExportCell {
    const kind = this.t(KIND_KEYS[row.kind]);
    const fields = (row.fields || []).map((f) => this.t(FIELD_KEYS[f] || f)).join(", ");
    return this.items([{ type: "common", text: fields ? `${kind}: ${fields}` : kind, tone: "version-" + row.kind, ignoreShowText: true }], {
      noTag: true,
      disableUnique: true,
    });
  }
}

/** What it is on one side: its time and what it was, as far as it can be said; empty where it is not. */
class SideColumn extends DiffColumn implements IColumnTemplate<VersionDiffRow> {
  constructor(private side: "a" | "b", private header: string, private t: Translate, private clock: PlanClock = runningClock) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: this.header, name: this.side, width: "200px" };
  }

  buildCell(_: Holders, row: VersionDiffRow): IExportCell {
    const at = this.side === "a" ? row.atA : row.atB;
    const value = this.side === "a" ? row.valueA : row.valueB;
    const there = this.side === "a" ? row.kind !== "added" : row.kind !== "removed";
    const parts: string[] = [];
    if (there) {
      // a moved use or attack says its time as its value
      if (at !== undefined && row.kind !== "moved") {
        parts.push(this.clock.at(at));
      }
      if (value) {
        parts.push(row.subject === "setting" && ON_OFF_KEYS[value] ? this.t(ON_OFF_KEYS[value]) : value);
      }
      if (this.side === "a" ? row.checkpointA : row.checkpointB) {
        parts.push(this.t(marker("checkpoint.label")));
      }
    }
    return this.items(parts.length ? [{ type: "common", text: parts.join(" · "), ignoreShowText: true }] : [], {
      noTag: true,
      disableUnique: true,
    });
  }
}
