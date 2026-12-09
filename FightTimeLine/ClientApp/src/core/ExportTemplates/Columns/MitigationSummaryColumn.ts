import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { MitigationsResult } from "../../Defensives/types";
import { IExportCell, IExportColumn, IExportItemCommon, noTranslation, Translate } from "../../ExportModels";
import { Holders } from "../../Holders";
import { BossAttackMap } from "../../Maps";
import { BaseColumnTemplate, IColumnTemplate } from "../../TableModels";
import { MitigationCache } from "./MitigationsCombinedColumn";

/** A share as the table writes it: 0.243 is "24%". */
export const percent = (value: number): string => `${Math.round(value * 100)}%`;

/** What an attack does to the party, as the summary column shows it. */
export type MitigationSummary = {
  /** the lowest mitigation and shield of the players the attack hits */
  mitigation: number;
  shield: number;
  /** the players it hits, with what each has */
  targets: { id: string; mitigation: number; shield: number; dies: boolean }[];
  /** whether the damage of the attack is known: without it nobody is known to die */
  damageKnown: boolean;
};

/** The job of a target, with the name of its player when it has one: a party can have a job twice. */
function targetName(data: Holders, id: string): string {
  const job = data.jobs.get(id);
  if (!job) {
    return id;
  }
  const actor = job.actorName;
  return actor && actor !== job.translated && actor !== job.job.name
    ? `${job.translated} (${actor})`
    : job.translated;
}

export function summarize(result: MitigationsResult, damageKnown: boolean): MitigationSummary {
  const dead = new Set(
    result.warnings.filter((w) => w.id?.startsWith("death_")).map((w) => w.source)
  );
  const targets = result.mitigations.map((m) => ({
    id: m.id,
    mitigation: m.mitigation,
    shield: m.shield,
    dies: dead.has(m.id),
  }));
  return {
    mitigation: targets.length ? Math.min(...targets.map((t) => t.mitigation)) : 0,
    shield: targets.length ? Math.min(...targets.map((t) => t.shield)) : 0,
    targets,
    damageKnown,
  };
}

/**
 * For each attack, the mitigation and shield of the player it hits worst, and how many
 * players it kills. The tooltip lists every player it hits.
 */
export class MitigationSummaryColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  constructor(
    private cache: MitigationCache = new MitigationCache(),
    private t: Translate = noTranslation
  ) {
    super();
  }

  buildHeader(_data: Holders): IExportColumn {
    return {
      name: "mitSummary",
      text: this.t(marker("tableview.mit.header")),
      tooltip: this.t(marker("tableview.mit.headerHint")),
      width: "124px",
      align: "left",
      sticky: true,
    };
  }

  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    const summary = summarize(this.cache.get(data, attack.id), !!attack.damageValue);
    const tooltip = this.tooltip(data, summary);
    const item = (text: string, tone: string): Partial<IExportItemCommon> => ({
      type: "common",
      text,
      tone,
      tooltip,
      refId: attack.id,
      ignoreShowText: true,
    });

    if (!summary.targets.length) {
      return this.items([item("–", "muted")], { noTag: true, disableUnique: true });
    }

    const deaths = summary.targets.filter((t) => t.dies).length;
    return this.items(
      [
        item(percent(summary.mitigation), summary.mitigation > 0 ? "mit" : "muted"),
        summary.shield > 0 ? item(percent(summary.shield), "shield") : null,
        deaths ? item(String(deaths), "death") : null,
      ].filter(Boolean),
      { noTag: true, disableUnique: true }
    );
  }

  private tooltip(data: Holders, summary: MitigationSummary): string {
    if (!summary.targets.length) {
      return this.t(marker("tableview.mit.nobody"));
    }
    const lines = summary.targets.map((target) =>
      this.t(
        target.dies ? marker("tableview.mit.targetDies") : marker("tableview.mit.target"),
        {
          name: targetName(data, target.id),
          mitigation: percent(target.mitigation),
          shield: percent(target.shield),
        }
      )
    );
    if (!summary.damageKnown) {
      lines.push(this.t(marker("tableview.mit.noDamage")));
    }
    return lines.join("\n");
  }
}
