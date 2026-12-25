import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import {
  ExportTemplateContext,
  ffLogsSourceOf,
  ffLogsSourceOption,
  TableViewTemplate,
} from "../BaseExportTemplate";
import { planClock } from "../Checkpoints";
import { isLevelInRange } from "../Defensives/functions";
import {
  ChoiceOptionsSetting,
  IExportCell,
  IExportColumn,
  IExportResultSet,
  ITableOptionSettings,
  noTranslation,
  TableOptionSettingType,
  Translate,
} from "../ExportModels";
import { HitPlayer, playersHit } from "../HitPattern";
import { Holders } from "../Holders";
import { AbilityUsageMap, BossAttackMap, JobMap } from "../Maps";
import { AbilityType } from "../Models";
import { BaseColumnTemplate, IColumnTemplate, wholeSecond } from "../TableModels";
import { pickedPhase } from "../TablePhase";
import { isDefenceType, isHealingType, targetIconOf } from "./Columns/JobDefensivesColumn";

export const CheatSheetOptions = {
  /** the job whose uses the table lists, by its id */
  Player: "p",
} as const;

/** How many seconds before and after a heal an attack counts for it, as in Defensive cooldowns. */
const HEALING_RANGE: [number, number] = [-5, 5];

/** A row of the table: a use of the player, with the boss attacks it is for. */
export type CheatSheetRow = {
  /** The use's id: a click on the row selects it. */
  id: string;
  use: AbilityUsageMap;
};

/** The jobs of the party, tanks first, as the other tables list them. */
export function jobsByRole(holders: Holders): JobMap[] {
  return [...holders.jobs.getAll()].sort((a, b) => a.job.role - b.job.role);
}

/** The name of a player: the name given in the party, else the job's. */
export function playerName(job: JobMap): string {
  return job.actorName || job.translated;
}

/**
 * One player's uses in time order, each with the boss attacks it is for: what the player
 * presses and when, to save as a picture and read alone. Read only.
 */
export class CheatSheetTemplate extends TableViewTemplate<CheatSheetRow> {
  get name(): string {
    return "Cheat sheet";
  }

  public override get byPhase(): boolean {
    return true;
  }

  public loadOptions(holders?: Holders): ITableOptionSettings {
    const jobs = holders ? jobsByRole(holders) : [];
    const player: ChoiceOptionsSetting = {
      name: CheatSheetOptions.Player,
      defaultValue: jobs[0]?.id,
      displayName: marker("tableview.cheatSheet.player"),
      kind: TableOptionSettingType.Choice,
      visible: true,
      options: {
        items: jobs.map((j) => ({ id: j.id, text: playerName(j), icon: j.job.icon })),
      },
    };
    return [player, ffLogsSourceOption(holders)];
  }

  /** The player chosen; the first of the party when none is, or the one chosen has left. */
  public player(context: ExportTemplateContext): JobMap | undefined {
    const jobs = jobsByRole(context.holders);
    const id = context.options?.[CheatSheetOptions.Player];
    return jobs.find((j) => j.id === id) || jobs[0];
  }

  /** "Player — plan", above the picture. */
  public override imageTitle(context: ExportTemplateContext): string | undefined {
    const job = this.player(context);
    if (!job) {
      return undefined;
    }
    return [playerName(job), context.fightName].filter(Boolean).join(" — ");
  }

  getColumns(context: ExportTemplateContext): IColumnTemplate<CheatSheetRow>[] {
    const source = ffLogsSourceOf(context.options);
    const attacks = context.holders.bossAttacks
      .getAll()
      .filter((a) => a.isForFfLogs(source))
      .map((attack) => ({ attack, at: wholeSecond(attack.startAsNumber) }))
      .sort((a, b) => a.at - b.at)
      .map(({ attack }) => attack);
    return [new CheatSheetTimeColumn(), new CheatSheetAbilityColumn(context.translate), new CheatSheetForColumn(attacks)];
  }

  buildTable(context: ExportTemplateContext): IExportResultSet {
    const holders = context.holders;
    const columns = this.getColumns(context);
    const job = this.player(context);
    const level = context.options?.l || context.presenter?.fightLevel;
    const phase = pickedPhase(holders, context.options, context.presenter);
    const forColumn = columns.find((c): c is CheatSheetForColumn => c instanceof CheatSheetForColumn);
    // a shield pressed just before a phase for its first attack is listed in both phases
    const inPhase = (use: AbilityUsageMap) =>
      !phase ||
      phase.contains(use.startAsNumber) ||
      forColumn.attacksFor(holders, use).some((attack) => phase.contains(attack.startAsNumber));
    const rows = !job
      ? []
      : holders.itemUsages
          .filter(
            (use) =>
              use.ability.job.id === job.id &&
              // as in Defensive cooldowns: an ability the fight level does not have is left out
              isLevelInRange([use.ability.ability.levelAcquired, use.ability.ability.levelRemoved], level) &&
              inPhase(use)
          )
          .sort((a, b) => a.startAsNumber - b.startAsNumber)
          .map((use) => ({ id: use.id, use }) as CheatSheetRow)
          .map((row) => ({
            cells: columns.map((c) => c.buildCell(holders, row)),
            filterData: row,
          }));
    const headers = columns.map((c) => ({ ...c.buildHeader(holders), rowSpan: 1, colSpan: 1 }));
    return {
      headers: [headers],
      columns: headers,
      rows: this.withCheckpointRows(rows, context, (row) => (row.filterData as CheatSheetRow).use.startAsNumber),
      title: this.name,
      filterByFirstEntry: false,
    };
  }
}

/** A column of the table: none under it. */
abstract class CheatSheetColumn extends BaseColumnTemplate {
  override getColumns(): [] {
    return [];
  }
}

/** When to press: the start of the use. */
export class CheatSheetTimeColumn extends CheatSheetColumn implements IColumnTemplate<CheatSheetRow> {
  buildHeader(): IExportColumn {
    return { text: "Time", name: "time", width: "68px", align: "left" };
  }

  buildCell(_: Holders, row: CheatSheetRow): IExportCell {
    return this.text({
      text: planClock(row.use.presenter).offset(row.use.offset),
      align: "left",
      ignoreShowText: true,
      refId: row.use.id,
      disableUnique: true,
      noTag: true,
    });
  }
}

/**
 * The ability, as a tag with its icon and the job it is put on: a click selects the use. One
 * ended by hand says after how many seconds: "Passage of Arms · 5 s".
 */
export class CheatSheetAbilityColumn extends CheatSheetColumn implements IColumnTemplate<CheatSheetRow> {
  constructor(private readonly t: Translate = noTranslation) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "Ability", name: "ability", width: "220px" };
  }

  buildCell(data: Holders, row: CheatSheetRow): IExportCell {
    const ability = row.use.ability;
    const name = ability.translated || ability.ability.name;
    const seconds = row.use.endsAfter;
    const text = seconds === undefined ? name : this.t(marker("tableview.cheatSheet.endsAfter"), { name, seconds });
    return this.items(
      [
        {
          type: "common",
          text,
          icon: ability.ability.icon,
          tooltip: text,
          refId: row.use.id,
          targetIcon: targetIconOf(row.use, data.jobs),
        },
      ],
      { disableUnique: true }
    );
  }
}

/**
 * The boss attacks a use is for, one a line:
 * - a defensive whose effect lasts: the attacks while it is on that hit those it protects
 *   (everyone for a party one; else the player it is put on, its user without a Target);
 * - a heal that is no such defensive: the attacks from 5 s before to 5 s after it;
 * - anything else (Provoke, Sprint, a potion, a damage buff): none.
 */
export class CheatSheetForColumn extends CheatSheetColumn implements IColumnTemplate<CheatSheetRow> {
  /** who each attack hits, worked out once for the table */
  private hits = new Map<string, Set<string>>();

  /** @param attacks the attacks of the table, in time order */
  constructor(private attacks: BossAttackMap[]) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "For", name: "for", width: "260px" };
  }

  buildCell(data: Holders, row: CheatSheetRow): IExportCell {
    return this.items(
      this.attacksFor(data, row.use).map((attack) => ({
        type: "common",
        text: `${attack.attack.name} ${planClock(attack.presenter).offset(attack.offset)}`,
        refId: attack.id,
        ignoreShowText: true,
      })),
      // an attack can be for several uses: it shows in each
      { noTag: true, disableUnique: true, lines: true }
    );
  }

  /** The attacks the use is for, in time order. */
  attacksFor(data: Holders, use: AbilityUsageMap): BossAttackMap[] {
    const type = use.ability.ability.abilityType;
    const start = wholeSecond(use.startAsNumber);

    if (isDefenceType(type) && use.calculatedDuration > 0) {
      const end = this.effectEndMs(use);
      const party = hasType(type, AbilityType.PartyDefense) || hasType(type, AbilityType.PartyShield);
      // the player it lands on, as the survival code takes it: its Target, else its user
      const protects = use.target;
      return this.attacks.filter(
        (attack) =>
          this.inRangeMs(wholeSecond(attack.startAsNumber), start, end) &&
          (party || this.hitsOf(data, attack).has(protects))
      );
    }

    if (isHealingType(type)) {
      const [from, to] = HEALING_RANGE;
      return this.attacks.filter((attack) => {
        const at = wholeSecond(attack.startAsNumber);
        return start - at >= from * 1000 && start - at <= to * 1000;
      });
    }

    return [];
  }

  /** The players the attack hits, as its hit pattern says (see HitPattern). */
  private hitsOf(data: Holders, attack: BossAttackMap): Set<string> {
    let hit = this.hits.get(attack.id);
    if (!hit) {
      const players: HitPlayer[] = data.jobs.getAll().map((j) => ({ id: j.id, role: j.job?.role }));
      hit = playersHit(attack.hit, players, data.bossTargets.getTargetAt(attack.start));
      this.hits.set(attack.id, hit);
    }
    return hit;
  }
}

function hasType(type: AbilityType, flag: AbilityType): boolean {
  return (type & flag) === flag;
}
