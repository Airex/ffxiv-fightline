import { Command } from "../UndoRedo";
import * as M from "../Models";
import * as S from "../../services/SettingsService";
import { Utils } from "../Utils";
import { AddAbilityCommand } from "../commands/AddAbilityCommand";
import { AddBatchUsagesCommand } from "../commands/AddBatchUsagesCommand";
import { AddBatchAttacksCommand } from "../commands/AddBatchAttacksCommand";
import { AddBossAttackCommand } from "../commands/AddBossAttackCommand";
import * as FF from "../FFLogs";
import * as Parser from "../Parser";
import * as Generators from "../Generators";
import { BossAttackEvents } from "../BossAttackImport";
import { IJobRegistryService } from "../../services/jobregistry.service-interface";

export interface IFFLogsCollector {
  collect(data: FF.BaseEventFields): void;
  process(): void;
}

export interface ICollectorContext {
  parser: Parser.Parser;
  jobRegistry: IJobRegistryService;
  commands: Command[];
  settings: S.ISettings;
  idgen: Generators.IdGenerator;
}

export abstract class BaseCollector implements IFFLogsCollector {
  constructor(protected context: ICollectorContext) {}

  abstract collect(data: FF.AbilityEvent): void;
  abstract process(): void;
}

export class AbilityUsagesCollector extends BaseCollector {
  private commands: AddAbilityCommand[] = [];
  jobs: { [name: string]: M.IJob } = {};

  detectAbility(job: M.IJob, event: any): { offset: number; name: string } {
    const data = Object.values(job.abilities)
      .map((a) => a.detectStrategy?.process(event))
      .filter((a) => !!a);
    if (data.length > 1) {
      throw Error("More then 1 ability");
    }
    return data[0];
  }

  public getSettingOfType(
    ability: M.IAbility,
    type: string
  ): M.IAbilitySetting {
    return ability.settings?.find((it) => it.type === type);
  }

  /** The player and the ability of a cast of the pull; undefined for anything else. */
  protected detectUse(
    data: FF.AbilityEvent
  ): { player: M.IJobInfo; ability: M.IAbility; offset: number } | undefined {
    if (!data.sourceIsFriendly) {
      return undefined;
    }

    const foundJob = this.context.parser.players.find(
      (it1) =>
        it1.petids.some((it2) => it2 === data.sourceID) ||
        it1.id === data.sourceID
    );
    if (!foundJob) {
      return undefined;
    }

    const job =
      this.jobs[foundJob.job] ||
      (this.jobs[foundJob.job] = this.context.jobRegistry.getJob(foundJob.job));

    const detectedAbility = this.detectAbility(job, data);
    if (!detectedAbility) {
      return undefined;
    }

    const ability = this.context.jobRegistry.getAbilityForJob(
      job.name,
      detectedAbility.name
    );
    if (!ability) {
      return undefined;
    }
    return { player: foundJob, ability, offset: detectedAbility.offset };
  }

  collect(data: FF.AbilityEvent): void {
    const use = this.detectUse(data);
    if (!use) {
      return;
    }
    const { player: foundJob, ability } = use;

    const settingsData: M.ISettingData[] = [];

    if (ability.settings) {
      ability.settings.forEach((setting) => {
        const value = setting.process && setting.process(this.context, data);
        if (value) {
          settingsData.push({
            name: setting.name,
            value,
          });
        }
      });
    }

    this.commands.push(
      new AddAbilityCommand(
        this.context.idgen.getNextId(M.EntryType.AbilityUsage),
        foundJob.actorName,
        null,
        ability.name,
        Utils.getDateFromOffset(
          (use.offset - this.context.parser.fight.start_time) / 1000
        ),
        true,
        settingsData
      )
    );
  }

  process(): void {
    this.context.commands.push(new AddBatchUsagesCommand(this.commands));
  }
}

/** A cast of a pull: who used which ability, and when. */
export interface PullCast {
  /** The player's name in the report. */
  player: string;
  /** The job, as "WAR". */
  job: string;
  /** The ability's name in the job data. */
  ability: string;
  /** When, as a time of the plan (the pull at startOffsetConst). */
  at: number;
}

/** The casts of a pull, found as the import finds them, for comparing the pull with a plan. */
export class PullUsesCollector extends AbilityUsagesCollector {
  readonly casts: PullCast[] = [];

  override collect(data: FF.AbilityEvent): void {
    const use = this.detectUse(data);
    if (use) {
      this.casts.push({
        player: use.player.actorName,
        job: use.player.job,
        ability: use.ability.name,
        at: Utils.getDateFromOffset((use.offset - this.context.parser.fight.start_time) / 1000).valueOf() as number,
      });
    }
  }

  override process(): void {
    // nothing goes into the plan
  }
}

/** The boss's casts of a pull, gathered as the import gathers them into attacks, for aligning the pull with a plan. */
export class BossCastsCollector extends BaseCollector {
  private events = new BossAttackEvents();

  collect(data: FF.AbilityEvent): void {
    if (data.type === "cast") {
      this.events.add(data);
    }
  }

  process(): void {
    // nothing goes into the plan
  }

  /** The casts, in ms from the pull, cut to whole seconds as PullCast.at is. */
  get casts(): { name: string; ms: number }[] {
    return this.events.casts(this.context.parser.fight.start_time);
  }
}

/** The boss attacks of the pull, as core/BossAttackImport finds them, put in the plan. */
export class BossAttacksCollector extends BaseCollector {
  private events = new BossAttackEvents();

  collect(data: FF.AbilityEvent): void {
    this.events.add(data);
  }

  process(): void {
    const attacks = this.events.attacks(
      this.context.parser.fight.start_time,
      (targetId) => this.context.parser.players.find((it) => it.id === targetId)?.rid
    );
    const commands = attacks.map(
      (attack) => new AddBossAttackCommand(this.context.idgen.getNextId(M.EntryType.BossAttack), attack)
    );
    this.context.commands.push(new AddBatchAttacksCommand(commands));
  }
}

// the spec and older callers read these from here
export { sumHits } from "../BossAttackImport";
export type { TargetHits } from "../BossAttackImport";
