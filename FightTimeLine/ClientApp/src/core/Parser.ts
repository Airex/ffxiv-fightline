import * as _ from "lodash";

import * as FFLogs from "./FFLogs";
import * as Jobregistryserviceinterface from "../services/jobregistry.service-interface";
import * as FFLogsCollectors from "./FflogsCollectors/FFLogsCollectors";
import { IJobInfo } from "./Models";
import { jobOfFFLogsType } from "./FFLogsJobs";

/** The auto-attacks of bosses, by the id of the ability: nothing to plan for. */
export const BOSS_AUTO_ATTACKS =
  "1478,1479,1480,1481,6631,6882,6910,7319,7351,8535,8645,8938,9202,9375,9441,9442,9448,9654,9895,9908,9936,9989,10236,10237,10238,10239,10433,11070";

/**
 * FFLogs' filter for what the enemies cast and hit with, without their auto-attacks.
 * @param enemyIds the game ids of the report's enemies
 */
export function bossEventsFilter(enemyIds: readonly number[]): string {
  return `
    (
        type in ('cast', 'damage') and source.id in (${enemyIds.join()})
    ) and ability.id not in (${BOSS_AUTO_ATTACKS})`;
}

/**
 * What the party clause and the buffs clause of a filter are made of, for these players: the
 * abilities their jobs are found by, the statuses (abilities found by a status, and stances),
 * and the ids of the players and their pets.
 */
function partyFilterParts(
  jobRegistry: Jobregistryserviceinterface.IJobRegistryService,
  players: IJobInfo[]
): { abilityIds: string; buffs: string; partyIds: string } {
  const js = jobRegistry
    .getJobs()
    .filter((j) => players.some((j1) => j1.job === j.name));

  const abilityIds = _.uniq(
    _.flattenDeep(
      _.concat(
        [],
        js.map((j) =>
          Object.values(j.abilities).map(
            (a) => a.detectStrategy.deps.abilities
          )
        )
      )
    )
  )
    .filter((a) => !!a)
    .join();
  const abilityByBuffIds = _.concat(
    [],
    js.map((j) =>
      Object.values(j.abilities).map((a) => a.detectStrategy.deps.buffs)
    )
  );
  const stances = _.concat(
    [],
    js.map(
      (j) =>
        j.stances && j.stances.map((a) => a.ability.detectStrategy.deps.buffs)
    )
  );
  const buffs = _.uniq(_.flattenDeep(_.concat(stances, abilityByBuffIds)))
    .filter((a) => !!a)
    .join();
  const partyIds = _.concat(
    players.map((j) => j.guid),
    _.flattenDeep(players.map((p) => p.petguids))
  ).join();
  return { abilityIds, buffs, partyIds };
}

/**
 * FFLogs' filter for the report statistics, over several pulls at once: the party clause and
 * the buffs clause of `Parser.createFilter`, for the players of every pull, the casts of the
 * enemies of those pulls, which each pull is aligned to the plan by (core/PullAlignment), and the
 * deaths. Not the enemies' hits: nothing of the statistics is found by them, and they are many.
 * The deaths are asked for whoever died: those of the pull's players are picked out after (see
 * ReportStats.readPullSummary). A death is kept even when a boss's auto-attack killed.
 */
export function reportStatsFilter(
  jobRegistry: Jobregistryserviceinterface.IJobRegistryService,
  report: FFLogs.ReportFightsResponse,
  fightIds: readonly number[]
): string {
  const seen = new Set<number>();
  const players = fightIds
    .flatMap((fight) => new Parser(fight, report).players)
    .filter((p) => !seen.has(p.id) && !!seen.add(p.id));
  const { abilityIds, buffs, partyIds } = partyFilterParts(jobRegistry, players);
  const enemyIds = _.uniq(
    report.enemies.filter((e) => e.fights?.some((f) => fightIds.includes(f.id))).map((e) => e.guid)
  ).filter((id) => Number.isInteger(id));
  const enemyCasts = enemyIds.length
    ? `or(
          type in ('cast') and source.id in (${enemyIds.join()})
        )`
    : "";
  return `
    (
      (
        (
          type in ('cast', 'damage') and ability.id in (${abilityIds}) and source.id in (${partyIds})
        )or(
          type in ('applybuff','removebuff') and ability.id in (${buffs})
        )${enemyCasts}
      ) and ability.id not in (${BOSS_AUTO_ATTACKS})
    )or(
      type in ('death')
    )`;
}

export class Parser {
  public players: IJobInfo[];
  public fight: FFLogs.Fight;
  public events: FFLogs.BaseEventFields[];

  /** The report is not public on FFLogs: see FFLogsV2's TranslatedReport.private. */
  get privateReport(): boolean {
    return (this.rawFight as { private?: boolean })?.private === true;
  }

  constructor(
    private instance: number,
    private rawFight: FFLogs.ReportFightsResponse
  ) {
    this.fight = this.rawFight.fights.find((it) => it.id === instance);
    this.players = this.parseJobs(this.rawFight);
  }

  private parseJobs(fight) {
    return fight.friendlies
      .filter((it) =>
        it.fights.some(((it1) => it1.id === this.instance) as any)
      )
      .map((it) => {
        const ji = this.mapJob(it.type);
        return {
          id: it.id,
          petids: fight.friendlyPets
            .filter((it1) => it1.petOwner === it.id)
            .map((it1) => it1.id),
          job: ji?.jobName,
          actorName: it.name.substring(0, 16),
          role: ji?.order,
          guid: it.guid,
          petguids: fight.friendlyPets
            .filter((it1) => it1.petOwner === it.id)
            .map((it1) => it1.guid),
        } as IJobInfo;
      })
      .filter((it) => it.job != null);
  }

  private mapJob(input: string): { jobName: string; order: number } {
    return jobOfFFLogsType(input);
  }

  public createFilter(
    jobRegistry: Jobregistryserviceinterface.IJobRegistryService,
    bossOnly: boolean
  ): string {
    const enemyIds = this.rawFight.enemies.map((e) => e.guid).join();
    const { abilityIds, buffs, partyIds } = partyFilterParts(jobRegistry, this.players);

    const bossAutoAttacks = BOSS_AUTO_ATTACKS;

    if (bossOnly) {
      return bossEventsFilter(this.rawFight.enemies.map((e) => e.guid));
    }

    const filter = `
    (
      (
        type in ('cast', 'damage') and ability.id in (${abilityIds}) and source.id in (${partyIds})
      )or(
        type in ('cast', 'damage') and source.id in (${enemyIds})
	    )or(
		    type in ('applybuff','removebuff') and ability.id in (${buffs})
	    )
    ) and ability.id not in (${bossAutoAttacks})`;

    return filter;
  }

  processCollectors(collectors: FFLogsCollectors.IFFLogsCollector[]) {
    for (const event of this.events) {
      collectors.forEach((c) => {
        c.collect(event);
      });
    }
    collectors.forEach((c) => {
      c.process();
    });
  }

  *iterateEvents(): IterableIterator<FFLogs.BaseEventFields> {
    const iterator = this.events[Symbol.iterator]();

    let obj;
    // eslint-disable-next-line no-cond-assign
    while (!(obj = iterator.next()).done) {
      // Iterate over the actual event first
      yield obj.value;

      // Iterate over any fabrications arising from the event and clear the queue
    }
  }

  setEvents(events: FFLogs.BaseEventFields[]) {
    this.events = events;
  }

  /**
   * The max HP of each player in the fight, by the FFLogs id of the player. Events carry the HP
   * of their source and target. The value seen most often counts: buffs such as Thrill of
   * Battle raise the max HP for a while. A player no event has HP for is left out.
   */
  playerMaxHp(): Map<number, number> {
    const players = new Set((this.players || []).map((p) => p.id));
    const seen = new Map<number, number[]>();
    const note = (id: number | undefined, resources: FFLogs.ActorResources | undefined) => {
      const hp = resources?.maxHitPoints;
      if (id === undefined || !players.has(id) || !(typeof hp === "number" && hp > 0)) {
        return;
      }
      const values = seen.get(id) || [];
      values.push(hp);
      seen.set(id, values);
    };
    for (const event of this.events || []) {
      const e = event as FFLogs.BaseEventFields & {
        sourceResources?: FFLogs.ActorResources;
        targetResources?: FFLogs.ActorResources;
      };
      note(e.sourceID, e.sourceResources);
      note(e.targetID, e.targetResources);
    }
    const result = new Map<number, number>();
    seen.forEach((values, id) => result.set(id, mostCommon(values)));
    return result;
  }
}

/** The value seen most often; of two seen as often, the higher. */
export function mostCommon(values: number[]): number | undefined {
  const counts = new Map<number, number>();
  values.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  let best: number | undefined;
  let bestCount = 0;
  counts.forEach((count, value) => {
    if (count > bestCount || (count === bestCount && value > best)) {
      best = value;
      bestCount = count;
    }
  });
  return best;
}
