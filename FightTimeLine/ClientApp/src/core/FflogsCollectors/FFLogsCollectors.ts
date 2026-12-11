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
import { BossAttackFFlogs } from "../Models";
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

export class BossAttacksCollector extends BaseCollector {
  private bossAttacks: { [id: string]: Array<FF.AbilityEvent> } = {};
  private attackTimestamps: { [id: string]: number } = {};

  getAttackGroup(data: FF.AbilityEvent): string {
    const key = `${data.ability.name}_${data.type}`;

    let tk = this.attackTimestamps[key] ?? data.timestamp;

    if (data.timestamp - tk > 1000) {
      tk = data.timestamp;
    }

    this.attackTimestamps[key] = tk;

    const keyWithTime = `${key}_${tk}`;
    return keyWithTime;
  }
  getAttackValid(data: FF.AbilityEvent): boolean {
    const ability = data.ability;
    const valid =
      ability &&
      ability.name.toLowerCase() !== "attack" &&
      ability.name.trim() !== "" &&
      ability.name.indexOf("Unknown_") < 0 &&
      ability.name.indexOf("unknown_") < 0 &&
      ability.name.indexOf("Combined DoTs") < 0 &&
      // exclude dots
      ability.type !== 1 &&
      ability.type !== 64;

    return valid;
  }

  collect(data: FF.AbilityEvent): void {
    // if (data.type !== this.context.settings.fflogsImport.bossAttacksSource) return;
    if (data.sourceIsFriendly) {
      return;
    }

    if (!this.getAttackValid(data)) return;

    // const attackGroup = data.packetID || Math.trunc(data.timestamp / 1000);

    const keyWithTime = this.getAttackGroup(data);

    this.bossAttacks[keyWithTime] = this.bossAttacks[keyWithTime] || [];
    this.bossAttacks[keyWithTime].push(data);
  }

  process(): void {
    const groups = Object.values(this.bossAttacks).filter((attacks) => attacks.length > 0);
    const summed = new Map(groups.map((attacks) => [attacks, sumHits(attacks)] as const));

    // a tank buster hits one or two players for most of their HP; then every attack of that name is one
    const tbs = groups
      .filter((attacks) => {
        const targets = summed.get(attacks);
        return (
          targets.size > 0 &&
          targets.size <= 2 &&
          [...targets.values()].some((t) => t.unmitigated > 0.8 * t.maxHp)
        );
      })
      .map((it) => it[0].ability.name);

    const commands: AddBossAttackCommand[] = [];

    groups.forEach((attacks) => {
      const attack = attacks[0];
      const targets = summed.get(attacks);
      const date = Utils.getDateFromOffset(
        (attack.timestamp - this.context.parser.fight.start_time) / 1000
      );
      const tags: string[] = [];

      // the players hit, not the hits: an attack hitting one player three times is not an AoE.
      // Casts have no damage, so for them it is the casts
      const spread = targets.size > 0 ? targets.size : attacks.length;
      if (spread > 2) {
        tags.push(M.DefaultTags[1]); // aoe tag
      }
      if (tbs.indexOf(attack.ability.name) >= 0) {
        tags.push(M.DefaultTags[0]); // tb tag
      }

      const fflogsData = {} as BossAttackFFlogs;
      targets.forEach((t, targetId) => {
        const foundJob = this.context.parser.players.find((it1) => it1.id === targetId);
        if (foundJob) {
          fflogsData[foundJob.rid] = {
            amount: t.amount,
            unmitigated: t.unmitigated,
            mitigated: t.mitigated,
            absorbed: t.absorbed,
            multiplier: t.multiplier,
            ...(t.hits > 1 ? { hits: t.hits } : {}),
          };
        }
      });

      // what the hardest hit player took in all, so several quick hits count as much as they hurt
      const maxUnmitigated = [...targets.values()].reduce((max, t) => Math.max(max, t.unmitigated), 0);

      commands.push(
        new AddBossAttackCommand(
          this.context.idgen.getNextId(M.EntryType.BossAttack),
          {
            name: attack.ability.name,
            type: this.getAbilityType(attack),
            offset: Utils.formatTime(date),
            tags,
            source: attack.source?.name,
            rawDamage: maxUnmitigated,
            fflogsAttackSource: attack.type === "cast" ? "cast" : "damage",
            fflogsData,
          }
        )
      );
    });

    this.context.commands.push(new AddBatchAttacksCommand(commands));
  }

  private getAbilityType(event: FF.AbilityEvent): M.DamageType {
    switch (event.ability.type) {
      case FF.AbilityType.PHYSICAL_DIRECT:
        return M.DamageType.Physical;
      case FF.AbilityType.MAGICAL_DIRECT:
        return M.DamageType.Magical;
      default:
        return M.DamageType.None;
    }
  }
}

/** What the hits of one attack did to one target, added up. */
export interface TargetHits {
  hits: number;
  amount: number;
  unmitigated: number;
  mitigated?: number;
  absorbed?: number;
  /** The first hit's: the mitigation it had. */
  multiplier?: number;
  maxHp: number;
}

/**
 * The damage events of one attack (its hits within a second), added up for each target.
 * An attack that hits a player several times in that second counts all the hits, not the last.
 */
export function sumHits(events: FF.AbilityEvent[]): Map<number, TargetHits> {
  const result = new Map<number, TargetHits>();
  for (const e of events) {
    if (!FF.isDamageEvent(e)) continue;
    const t = result.get(e.targetID);
    if (!t) {
      result.set(e.targetID, {
        hits: 1,
        amount: e.amount || 0,
        unmitigated: e.unmitigatedAmount || 0,
        mitigated: e.mitigated,
        absorbed: e.absorbed,
        multiplier: e.multiplier,
        maxHp: e.targetResources?.maxHitPoints || 0,
      });
      continue;
    }
    t.hits++;
    t.amount += e.amount || 0;
    t.unmitigated += e.unmitigatedAmount || 0;
    t.mitigated = addOptional(t.mitigated, e.mitigated);
    t.absorbed = addOptional(t.absorbed, e.absorbed);
    t.maxHp = Math.max(t.maxHp, e.targetResources?.maxHitPoints || 0);
  }
  return result;
}

function addOptional(a: number | undefined, b: number | undefined): number | undefined {
  return a === undefined && b === undefined ? undefined : (a || 0) + (b || 0);
}
