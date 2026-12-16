import * as UndoRedo from "./UndoRedo";
import * as SettingsService from "../services/SettingsService";
import * as FFLogsCollectors from "./FflogsCollectors/FFLogsCollectors";
import * as Generators from "./Generators";
import * as Commands from "./commands/Commands";
import * as AddJobCommand from "./commands/AddJobCommand";
import * as CombinedCommand from "./commands/CombinedCommand";
import * as Models from "./Models";

import * as Jobregistryserviceinterface from "../services/jobregistry.service-interface";
import * as Parser from "./Parser";
import { Holders } from "./Holders";
import { RemoveBossAttackCommand } from "./commands/RemoveBossAttackCommand";
import { ChangeJobStats } from "./commands/ChangeJobStats";
import { SetPlanSettingCommand } from "./commands/SetPlanSettingCommand";
import { defaultStats } from "../Jobs/FFXIV/defaults";

/** HP the log gives that can be a player's: a broken or differently scaled value is left out. */
export function isPlausibleHp(hp: number | undefined): hp is number {
  return typeof hp === "number" && Number.isFinite(hp) && hp >= 1000 && hp <= 9999999;
}

export class ImportController {

  constructor(
    private idgen: Generators.IdGenerator,
    private holders: Holders,
    private jobRegistry: Jobregistryserviceinterface.IJobRegistryService) {
  }

  private addJob(
    id: string,
    name: string,
    actorName?: string,
    pet?: string,
    collapsed: boolean = false,
    doUpdates: boolean = true): UndoRedo.Command {
    return new AddJobCommand.AddJobCommand(id, name, actorName, this.holders.bossTargets.initialBossTarget, doUpdates, pet, collapsed);
  }

  buildImportCommand(settings: SettingsService.ISettings, parser: Parser.Parser): UndoRedo.Command {
    try {
      const commands: UndoRedo.Command[] = [];

      const defaultOrder = ["Tank", "Heal", "DD"];
      const sortOrder = settings.fflogsImport.sortOrderAfterImport;
      const logHp = parser.playerMaxHp();

      parser.players.sort((a, b) => sortOrder.indexOf(defaultOrder[a.role]) - sortOrder.indexOf(defaultOrder[b.role])).forEach(it => {
        it.rid = this.idgen.getNextId(Models.EntryType.Job);
        commands.push(this.addJob(it.rid, it.job, it.actorName, null, false, false));
        // as a job added by hand: without stats every shield was 0 and no HP was set.
        // The HP is the player's own from the log when it has one
        const job = this.jobRegistry.getJob(it.job);
        if (job) {
          const stats = defaultStats(job, this.holders.level || 100);
          const hp = logHp.get(it.id);
          if (isPlausibleHp(hp)) {
            stats.hp = hp;
          }
          commands.push(new ChangeJobStats(it.rid, stats));
        }
      });

      const context: FFLogsCollectors.ICollectorContext = {
        parser,
        jobRegistry: this.jobRegistry,
        commands,
        settings,
        idgen: this.idgen
      };

      const collectors = [
        new FFLogsCollectors.AbilityUsagesCollector(context),
        new FFLogsCollectors.BossAttacksCollector(context),
      ];

      parser.processCollectors(collectors);
      this.markPrivate(parser, commands);

      return new CombinedCommand.CombinedCommand(commands);

    } catch (e) {
      console.error(e);
    }
  }

  buildImportBossAttacksCommand(settings: SettingsService.ISettings, parser: Parser.Parser): UndoRedo.Command {
    try {
      const commands: UndoRedo.Command[] = [];

      this.holders.bossAttacks.getAll().forEach(it => {
        commands.push(new RemoveBossAttackCommand(it.id, false));
      });

      const context: FFLogsCollectors.ICollectorContext = {
        parser,
        jobRegistry: this.jobRegistry,
        commands,
        settings,
        idgen: this.idgen
      };

      const collectors = [
        new FFLogsCollectors.BossAttacksCollector(context),
      ];

      parser.processCollectors(collectors);
      this.markPrivate(parser, commands);

      return new CombinedCommand.CombinedCommand(commands);

    } catch (e) {
      console.error(e);
    }
  }

  /**
   * A report that is not public on FFLogs marks the plan, for everyone who follows it, so that
   * sharing it asks first (FFLogs API terms, 5c). Undoing the import takes the mark away again.
   */
  private markPrivate(parser: Parser.Parser, commands: UndoRedo.Command[]): void {
    if (parser.privateReport && !this.holders.fromPrivateReport) {
      commands.push(new SetPlanSettingCommand("fromPrivateReport", false, true, false));
    }
  }
}
