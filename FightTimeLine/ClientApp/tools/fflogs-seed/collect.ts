import { BossAttackEvents } from "../../src/core/BossAttackImport";
import { toEvents, toReportFights } from "../../src/core/FFLogsV2";
import * as FF from "../../src/core/FFLogs";
import { IBossAbility } from "../../src/core/Models";
import { bossEventsFilter } from "../../src/core/Parser";
import { raidZones } from "../../src/dialogs/bossTemplatesDialog/bossTemplates.model";
import { FFLogsAnswerError, FFLogsSource, SeedZone } from "./fflogs";
import { BossSeed, catalogOf, lengthOf, RankedKill, slowestKills, templateOf } from "./seed";

/*
 * Reading FFLogs for one boss: its slowest public kills, the boss attacks of each as the app's
 * import finds them, and from those a catalog and a boss template.
 */

/** A boss to read: an encounter of FFLogs, with the difficulties its kills are asked for. */
export interface SeedBossRef {
  id: number;
  name: string;
  zone: { id: number; name: string };
  /** The difficulty asked for first: the zone's highest, or the one named on the command line. */
  difficulty: number;
  /**
   * The difficulties to ask for in turn, the first being `difficulty`: FFLogs ranks the kills
   * of some zones at one of their difficulties only (Delubrum Reginae: Normal, not Savage).
   */
  difficulties: number[];
}

/** Which bosses to read. */
export interface BossSelection {
  /** Every boss the app lists, of every zone. */
  all?: boolean;
  /** The bosses of the zones FFLogs has not frozen: the current content. */
  current?: boolean;
  zones?: number[];
  encounters?: number[];
  /** FFLogs' difficulty to read instead of each zone's highest. */
  difficulty?: number;
}

/**
 * The bosses picked, of the zones the app offers bosses for (no dungeons, no story versions:
 * raidZones). A boss named by its id is taken from any zone. Kills are asked for at the zone's
 * highest difficulty (Savage where there is one), as that is what plans are made for, and at
 * its next ones only when FFLogs ranks no kill there. A difficulty named on the command line is
 * the only one asked for.
 */
export function selectBosses(zones: readonly SeedZone[], selection: BossSelection): SeedBossRef[] {
  const listed = new Set(
    raidZones(zones.map((z) => ({ ...z, partitions: [] })) as unknown as FF.Zone[]).map((z) => z.id)
  );
  const wantedZones = new Set(selection.zones || []);
  const wantedBosses = new Set(selection.encounters || []);
  const result: SeedBossRef[] = [];
  const taken = new Set<number>();
  zones.forEach((zone) => {
    const zonePicked =
      wantedZones.has(zone.id) || (listed.has(zone.id) && (selection.all || (selection.current && !zone.frozen)));
    const ofZone = [...new Set(zone.difficulties.map((d) => d.id))].sort((a, b) => b - a);
    const difficulties = selection.difficulty !== undefined ? [selection.difficulty] : ofZone.length ? ofZone : [0];
    zone.encounters.forEach((encounter) => {
      if ((zonePicked || wantedBosses.has(encounter.id)) && !taken.has(encounter.id)) {
        taken.add(encounter.id);
        result.push({
          id: encounter.id,
          name: encounter.name,
          zone: { id: zone.id, name: zone.name },
          difficulty: difficulties[0],
          difficulties,
        });
      }
    });
  });
  return result;
}

/** The most pages of events one kill is read in: a safeguard, a kill has one or two. */
const MAX_EVENT_PAGES = 50;

export type KillRead =
  | { attacks: IBossAbility[]; seconds: number; difficulty: number }
  /** Why the kill was left out. */
  | { skipped: string };

/**
 * The boss attacks of one kill, as the app's import of boss attacks finds them.
 * @param anyDifficulty for a kill named by hand: it is read at whatever difficulty it is of
 */
export async function readKill(
  source: FFLogsSource,
  boss: SeedBossRef,
  kill: RankedKill,
  anyDifficulty = false
): Promise<KillRead> {
  let report;
  try {
    report = await source.report(kill.code, kill.fightId);
  } catch (error) {
    if (error instanceof FFLogsAnswerError) {
      return { skipped: error.message };
    }
    throw error;
  }
  if (!report) {
    return { skipped: "the report is not found or not public" };
  }
  // the client's token reads public reports only; said again here, as the terms of the API ask (5c)
  if (report.visibility !== "public") {
    return { skipped: "the report is not public" };
  }
  if (report.archiveStatus?.isArchived && !report.archiveStatus?.isAccessible) {
    return { skipped: "the report is archived" };
  }
  const fight = (report.fights || []).find((f) => f.id === kill.fightId);
  if (!fight) {
    return { skipped: "the report has no such fight" };
  }
  if (!fight.kill) {
    return { skipped: "the fight is not a kill" };
  }
  if (fight.encounterID !== boss.id) {
    return { skipped: "the fight is of another boss" };
  }
  if (!anyDifficulty && boss.difficulty && fight.difficulty != null && fight.difficulty !== boss.difficulty) {
    return { skipped: "the fight is of another difficulty" };
  }

  const translated = toReportFights(report);
  const enemies = translated.enemies.map((e) => e.guid).filter((id) => Number.isInteger(id));
  if (!enemies.length) {
    return { skipped: "the report names no enemies" };
  }
  const filter = bossEventsFilter(enemies);

  const found = new BossAttackEvents();
  let start = fight.startTime;
  for (let pages = 0; pages < MAX_EVENT_PAGES; pages++) {
    const page = await source.events(kill.code, kill.fightId, start, fight.endTime, filter);
    toEvents(page.data || [], translated).forEach((event) => found.add(event as FF.AbilityEvent));
    // FFLogs: follow nextPageTimestamp until it is null, even when a page is empty
    const next = page.nextPageTimestamp;
    if (typeof next !== "number" || next <= start) {
      break;
    }
    start = next;
  }

  // no players: nothing of what FFLogs recorded of each one is kept
  const attacks = found.attacks(fight.startTime);
  if (!attacks.length) {
    return { skipped: "no boss attacks were found" };
  }
  return {
    attacks,
    seconds: Math.round((fight.endTime - fight.startTime) / 1000),
    difficulty: fight.difficulty ?? boss.difficulty,
  };
}

/**
 * The most kills of a boss that are tried: the slowest kills of older fights are often
 * archived on FFLogs, and each one tried costs a call.
 */
export const MAX_TRIES = 40;

export interface CollectOptions {
  game: string;
  /** How many kills to read. */
  kills: number;
  /** Kills named by hand: FFLogs' rankings are not read then. */
  reports?: RankedKill[];
  log?: (text: string) => void;
  now?: () => Date;
  nextId: () => string;
}

/**
 * What FFLogs has for the boss: a catalog of every attack of its kills and a boss template of
 * the longest. Null when no kill could be read.
 */
export async function collectBoss(
  source: FFLogsSource,
  boss: SeedBossRef,
  options: CollectOptions
): Promise<BossSeed | null> {
  const log = options.log || (() => undefined);
  const wanted = Math.max(1, options.kills);
  const byHand = !!options.reports?.length;
  let candidates: RankedKill[] = options.reports || [];
  if (!candidates.length) {
    // the first difficulty FFLogs ranks kills at; a lower one is other content, so it is not
    // tried for a boss whose kills are there and cannot be read
    for (const difficulty of boss.difficulties) {
      candidates = await slowestKills((page) => source.rankings(boss.id, difficulty, page), MAX_TRIES);
      if (candidates.length) {
        if (difficulty !== boss.difficulty) {
          log(`  no kills in FFLogs' rankings at difficulty ${boss.difficulty}: read at ${difficulty}`);
          boss = { ...boss, difficulty };
        }
        break;
      }
    }
  }
  if (!candidates.length) {
    log("  no kills in FFLogs' rankings");
    return null;
  }

  // some kills cannot be read (archived, of another boss): more are tried, not all of them
  const tries = Math.min(candidates.length, MAX_TRIES);
  const read: { kill: RankedKill; attacks: IBossAbility[]; seconds: number; difficulty: number }[] = [];
  for (let i = 0; i < tries && read.length < wanted; i++) {
    const kill = candidates[i];
    const result = await readKill(source, boss, kill, byHand);
    if ("skipped" in result) {
      log(`  left out ${kill.code}#${kill.fightId}: ${result.skipped}`);
      continue;
    }
    read.push({ kill, ...result });
  }
  if (!read.length) {
    log("  no kill could be read");
    return null;
  }

  read.sort((a, b) => b.seconds - a.seconds);
  const catalog = catalogOf(read.map((r) => r.attacks));
  if (catalog.dropped) {
    log(`  ${catalog.dropped} attacks past what a catalog holds were left out`);
  }
  const longest = read[0];
  return {
    version: 1,
    game: options.game,
    ref: boss.id,
    boss: boss.name,
    zone: boss.zone,
    difficulty: longest.difficulty,
    collectedAt: (options.now ? options.now() : new Date()).toISOString(),
    kills: read.map((r) => ({
      report: r.kill.code,
      fight: r.kill.fightId,
      seconds: r.seconds,
      attacks: r.attacks.length,
    })),
    catalog: { attacks: catalog.attacks },
    template: { length: lengthOf(longest.attacks), data: templateOf(longest.attacks, options.nextId) },
  };
}
