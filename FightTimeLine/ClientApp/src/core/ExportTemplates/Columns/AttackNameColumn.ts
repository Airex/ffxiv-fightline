import {
  IExportColumn,
  ITableOptions,
  IExportCell,
} from "../../ExportModels";
import { Holders } from "../../Holders";
import { BossAttackMap } from "../../Maps";
import { PresenterManager } from "../../PresentationManager";
import { BaseColumnTemplate, IColumnTemplate } from "../../TableModels";
import { lethalPlayerNames, showsLethalAttacks } from "../../Survival/Lethal";
import { MitigationCache } from "./MitigationsCombinedColumn";

export class AttackNameColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  /**
   * @param plain the name as text after a dot of its colour, in a column that stays at the
   *   left when the table scrolls sideways; else as a tag in the colour
   */
  constructor(
    private presenter: PresenterManager,
    private useAttackColor?: boolean,
    private plain = false,
    /** the results of the plan, shared with the other columns of the table that show them */
    private cache: MitigationCache = new MitigationCache()
  ) {
    super();
  }
  buildHeader(data: Holders): IExportColumn {
    return {
      name: "boss",
      text: "Attack",
      width: this.plain ? "170px" : "200px",
      align: this.plain ? "left" : undefined,
      sticky: this.plain || undefined,
      listOfFilter: (this.presenter?.tags || [])
        .concat(["Other"])
        .map((t) => ({ text: t, value: t, byDefault: true })),
      filterFn: (a, d) => {
        const visible =
          !a ||
          a.some(
            (value) =>
              ((!d.filterData.tags || d.filterData.tags.length === 0) &&
                value === "Other") ||
              (d.filterData.tags && d.filterData.tags.includes(value))
          );
        return visible;
      },
    };
  }
  buildCell(
    data: Holders,
    attack: BossAttackMap,
    options?: ITableOptions
  ): IExportCell {
    const color = this.useAttackColor
      ? attack.attack.color
      : this.getColor(attack.attack);

    // View → Lethal attacks: outlined in red, with who dies in the tooltip
    const lethal = showsLethalAttacks(this.presenter?.view)
      ? lethalPlayerNames(data, this.cache.get(data, attack.id))
      : [];
    const tooltip =
      [attack.attack.description, lethal.length ? "☠ " + lethal.join(", ") : ""]
        .filter(Boolean)
        .join(" · ") || undefined;

    const cell = this.plain
      ? this.text({
          text: attack.attack.name,
          ignoreShowText: true,
          // an attack without a colour of its own shows its damage type
          dot: color || this.getColor(attack.attack),
          refId: attack.id,
          tooltip,
          noTag: true,
        })
      : this.text({
          text: attack.attack.name,
          ignoreShowText: true,
          color,
          refId: attack.id,
          tooltip,
          fullWidth: true,
          align: "center",
        });
    if (lethal.length) {
      cell.cellClass = [cell.cellClass, "lethal"].filter(Boolean).join(" ");
    }
    return cell;
  }
  getColumns(
    data: Holders,
    at: BossAttackMap,
    options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    return undefined;
  }
}

export class AttackTagsColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  buildHeader(data: Holders): IExportColumn {
    return {
      name: "tags",
      text: "Tags",
    };
  }
  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    return this.items(
      attack.attack.tags?.map((t) => ({
        type: "common",
        text: t,
        ignoreShowText: true,
      })) || [],
      {}
    );
  }

  getColumns(
    data: Holders,
    at: BossAttackMap,
    options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    return undefined;
  }
}

/** The damage as a table writes it: digits grouped as the browser's language groups them. */
const damageFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

export function formatDamage(damage: number): string {
  return damageFormat.format(damage);
}

export class AttackDamageColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  /** @param plain grouped digits on the right, in a column that stays at the left; else a tag */
  constructor(private plain = false) {
    super();
  }

  buildHeader(data: Holders): IExportColumn {
    return {
      name: "bossDamage",
      text: "Damage",
      width: this.plain ? "84px" : "200px",
      align: this.plain ? "right" : undefined,
      sticky: this.plain || undefined,
    };
  }
  buildCell(
    data: Holders,
    attackMap: BossAttackMap,
    options?: ITableOptions
  ): IExportCell {
    const color = "";
    // an attack without damage set shows nothing, not "NaN" or "0"
    const damage = attackMap.attack.rawDamage;
    const hasDamage =
      damage !== undefined && damage !== null && Number.isFinite(Number(damage));

    if (this.plain) {
      return this.text({
        text: hasDamage ? formatDamage(Number(damage)) : "",
        ignoreShowText: true,
        // selects the attack too: the name of the row has the same id
        refId: attackMap.id,
        disableUnique: true,
        align: "right",
        noTag: true,
      });
    }

    return this.text({
      text: hasDamage ? Number(damage).toFixed() : "",
      ignoreShowText: true,
      color,
      fullWidth: true,
      align: "center",
    });
  }

  getColumns(
    data: Holders,
    at: BossAttackMap,
    options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    return undefined;
  }
}
