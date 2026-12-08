import {
  calculateDefsForAttack,
  calculateMitigationForAttack,
} from "../../Defensives/functions";
import { MitigationForAttack, MitigationsResult } from "../../Defensives/types";
import {
  IExportColumn,
  IExportCell,
  ITableOptions,
} from "../../ExportModels";
import { Holders } from "../../Holders";
import { BossAttackMap } from "../../Maps";
import { BaseColumnTemplate, IColumnTemplate } from "../../TableModels";

/**
 * The mitigation of each attack, worked out once for a table. Several columns show
 * parts of it: without this each of them works it all out again for every row.
 */
export class MitigationCache {
  private readonly byAttack = new Map<string, MitigationsResult>();

  get(data: Holders, attackId: string): MitigationsResult {
    let result = this.byAttack.get(attackId);
    if (!result) {
      const defs = calculateDefsForAttack(data, attackId);
      result = calculateMitigationForAttack(data, defs);
      this.byAttack.set(attackId, result);
    }
    return result;
  }
}

export class MitigationsCombinedColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  constructor(private cache: MitigationCache = new MitigationCache()) {
    super();
  }
  buildHeader(data: Holders): IExportColumn {
    return {
      text: "Mitigations",
      name: "mitigations",
      refId: "mitigations",
      width: "120px",
    } as IExportColumn;
  }
  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    const mts = this.cache.get(data, attack.id);
    return this.createJobCell(mts.mitigations);
  }

  private createJobCell(mts: MitigationForAttack[]) {
    const tags = this.items(
      mts
        .filter((m) => m.mitigation > 0 || m.shield > 0)
        .map((m) => {
          const name = m.id === "party" ? "Pty" : "";
          return {
            type: "common",
            icon: m.icon,
            ignoreIconScale: true,
            ignoreShowIcon: true,
            ignoreShowText: true,
            text: `${name} M: ${(
              m.mitigation * 100
            ).toFixed()}% S: ${(m.shield * 100).toFixed()}%`,
          };
        }),
      {}
    );

    return tags;
  }
}
