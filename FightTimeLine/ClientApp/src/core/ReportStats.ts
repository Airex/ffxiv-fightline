import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { DataItem } from "vis-timeline";
import { Holders } from "./Holders";
import { Parser } from "./Parser";
import { comparePull, PullData, readPull } from "./PullComparison";
import { PullAlignment, toPlanTime } from "./PullAlignment";
import { IJobRegistryService } from "../services/jobregistry.service-interface";
import { ISettings } from "../services/SettingsService";
import { Translate } from "./ExportModels";
import { Utils } from "./Utils";
import { bossGroup } from "./Plan/PlanContext";
import { PlanClock, runningClock } from "./Checkpoints";

/*
 * Report statistics: the plan against every pull of a boss in an FFLogs report. Which planned
 * uses are most often late or missed, and which attacks the players die to most. Like the pull
 * comparison, the pulls are kept apart from the plan: not saved, not shared, Close drops them.
 * Each pull is aligned to the boss's timeline of the plan as the comparison aligns one.
 */

/** A player's death in a pull. */
export interface PullDeath {
  /** The player's name in the report. */
  player: string;
  /** The job, as "WHM". */
  job: string;
  /** When in the log, as a time of the plan (as PullCast.at). */
  at: number;
  /** The name of the ability that killed, as the report gives it; none when FFLogs does not say. */
  ability?: string;
}

/** What the statistics keep of a pull: its casts and the boss's, as the comparison reads them, its length and its deaths. */
export interface PullSummary extends PullData {
  kill: boolean;
  /** How long the pull lasted. */
  durationMs: number;
  deaths: PullDeath[];
}

/** Deaths to the same attack this close to the one before are one group, across the pulls. */
export const DEATH_GROUP_GAP_MS = 5000;

/** Reads what the statistics need of a pull from its events: the casts as readPull does, and the deaths. */
export function readPullSummary(
  parser: Parser,
  jobRegistry: IJobRegistryService,
  settings: ISettings,
  code: string,
  fight: number
): PullSummary {
  const pull = readPull(parser, jobRegistry, settings, code, fight);
  const start = parser.fight?.start_time ?? 0;
  const players = new Map((parser.players || []).map((p) => [p.id, p]));
  const deaths: PullDeath[] = [];
  for (const event of parser.events || []) {
    const e = event as typeof event & {
      type?: string;
      targetID?: number;
      killingAbility?: { name: string };
      ability?: { guid: number; name: string };
    };
    const player = e.type === "death" ? players.get(e.targetID) : undefined;
    if (!player) {
      continue;
    }
    // FFLogs names the killer as killingAbilityGameID; an event that names it as its own ability is taken too
    const ability = e.killingAbility?.name || (e.ability?.guid ? e.ability.name : "") || undefined;
    deaths.push({
      player: player.actorName,
      job: player.job,
      at: Utils.getDateFromOffset((e.timestamp - start) / 1000).valueOf() as number,
      ...(ability ? { ability } : {}),
    });
  }
  deaths.sort((a, b) => a.at - b.at);
  return {
    ...pull,
    kill: !!parser.fight?.kill,
    durationMs: Math.max(0, (parser.fight?.end_time ?? start) - start),
    deaths,
  };
}

// the comparison finds by it which planned uses without one in the pull were not reached: those do not count for the pull
export { reachedUse } from "./PullComparison";

/** How a planned use went over the pulls that reached it. */
export interface UseStats {
  usageId: string;
  jobId: string;
  /** The ability's row (its AbilityMap id). */
  abilityId: string;
  planned: number;
  /** The pulls that made the use, or got to it and did not: all with a player of its job. */
  reached: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
  /** The average of the late ones, in ms (above 0); undefined without one. */
  avgLateMs?: number;
  /** The average of the early ones, in ms (below 0); undefined without one. */
  avgEarlyMs?: number;
  /** The average of the late and the early ones together, in ms, signed; undefined without one. */
  avgOffsetMs?: number;
}

/** Players who died to the same attack at about the same time, over the pulls. */
export interface DeathGroup {
  /** The attack that killed; undefined when FFLogs did not say. */
  ability?: string;
  /** The earliest death of the group, on the plan's timeline when its pull is aligned. */
  at: number;
  /** From the earliest death of the group to the latest, in ms. */
  spreadMs: number;
  deaths: number;
  /** In how many pulls they happened. */
  pulls: number;
  /** How many were the first death of their pull. */
  firstDeaths: number;
  /** Who died, most often first. */
  players: { name: string; job: string; count: number }[];
  /** The jobs that died, most often first. */
  jobs: { job: string; count: number }[];
}

export interface ReportStats {
  /** Every planned use of a job some pull had a player of, by time. */
  uses: UseStats[];
  /** Most deaths first, then by time. */
  deaths: DeathGroup[];
  pulls: number;
  kills: number;
  /** How many of the pulls were aligned to the boss's timeline of the plan; undefined with aligning off. */
  aligned?: number;
  /** The plan's role slots, by job id, whose uses are left out; undefined without one. */
  slots?: string[];
}

/**
 * The planned uses over the pulls, and the deaths grouped by the attack that killed. With
 * `align`, each pull is moved onto the plan's timeline first, its deaths too.
 */
export function reportStats(holders: Holders, pulls: readonly PullSummary[], onTimeMs: number, align = true): ReportStats {
  const byUse = new Map<string, UseStats & { lateSum: number; earlySum: number }>();
  const alignments: (PullAlignment | undefined)[] = [];
  const slots = holders.jobs.getAll().filter((j) => !!j.job.slot).map((j) => j.id);
  for (const pull of pulls) {
    // each pull matches the plan's jobs with its own players
    const { planned, alignment } = comparePull(holders, pull, onTimeMs, align);
    alignments.push(alignment);
    for (const p of planned) {
      let s = byUse.get(p.usageId);
      if (!s) {
        s = {
          usageId: p.usageId,
          jobId: p.jobId,
          abilityId: p.abilityId,
          planned: p.planned,
          reached: 0,
          onTime: 0,
          early: 0,
          late: 0,
          missed: 0,
          lateSum: 0,
          earlySum: 0,
        };
        byUse.set(p.usageId, s);
      }
      if (p.status === "notReached") {
        continue;
      }
      s.reached++;
      s[p.status]++;
      if (p.status === "late") {
        s.lateSum += p.delta;
      } else if (p.status === "early") {
        s.earlySum += p.delta;
      }
    }
  }
  const uses: UseStats[] = Array.from(byUse.values())
    .map(({ lateSum, earlySum, ...s }) => ({
      ...s,
      ...(s.late ? { avgLateMs: lateSum / s.late } : {}),
      ...(s.early ? { avgEarlyMs: earlySum / s.early } : {}),
      ...(s.late + s.early ? { avgOffsetMs: (lateSum + earlySum) / (s.late + s.early) } : {}),
    }))
    .sort((a, b) => a.planned - b.planned || a.usageId.localeCompare(b.usageId));
  return {
    uses,
    deaths: deathGroups(pulls, alignments),
    pulls: pulls.length,
    kills: pulls.filter((p) => p.kill).length,
    ...(align ? { aligned: alignments.filter((a) => a?.aligned).length } : {}),
    ...(slots.length ? { slots } : {}),
  };
}

/** The share of the pulls that reached a use where it was not on time: late, early or missed. */
export function notOnTimeShare(s: Pick<UseStats, "reached" | "late" | "early" | "missed">): number {
  return s.reached ? (s.late + s.early + s.missed) / s.reached : 0;
}

/** How a use's mark is coloured: on time in every pull, not in some, or not in most (more than half). */
export type UseStatsLevel = "none" | "some" | "most";

export function useStatsLevel(s: Pick<UseStats, "reached" | "late" | "early" | "missed">): UseStatsLevel {
  const share = notOnTimeShare(s);
  return share === 0 ? "none" : share > 0.5 ? "most" : "some";
}

/**
 * The deaths of the pulls grouped by the attack that killed: the same attack (or none named),
 * each death no more than DEATH_GROUP_GAP_MS after the one before it, whichever pull it is of.
 * The deaths at the earliest time of their pull are its first deaths. The deaths of an aligned
 * pull are grouped by their time on the plan's timeline, so that shifted pulls meet.
 */
export function deathGroups(
  pulls: readonly Pick<PullSummary, "deaths">[],
  alignments: readonly (PullAlignment | undefined)[] = []
): DeathGroup[] {
  const all = pulls.flatMap((pull, index) => {
    const first = Math.min(...pull.deaths.map((d) => d.at));
    return pull.deaths.map((d) => ({ ...d, at: toPlanTime(alignments[index], d.at), pull: index, first: d.at === first }));
  });
  const byAbility = new Map<string, typeof all>();
  for (const d of all) {
    const key = d.ability ?? "";
    byAbility.set(key, [...(byAbility.get(key) || []), d]);
  }
  const groups: (typeof all)[] = [];
  for (const deaths of byAbility.values()) {
    deaths.sort((a, b) => a.at - b.at);
    let current: typeof all | undefined;
    for (const d of deaths) {
      if (!current || d.at - current[current.length - 1].at > DEATH_GROUP_GAP_MS) {
        current = [];
        groups.push(current);
      }
      current.push(d);
    }
  }
  return groups
    .map((deaths) => {
      const players = new Map<string, { name: string; job: string; count: number }>();
      const jobs = new Map<string, number>();
      for (const d of deaths) {
        const key = d.player + "\u0000" + d.job;
        const p = players.get(key) || { name: d.player, job: d.job, count: 0 };
        p.count++;
        players.set(key, p);
        jobs.set(d.job, (jobs.get(d.job) || 0) + 1);
      }
      return {
        ...(deaths[0].ability !== undefined ? { ability: deaths[0].ability } : {}),
        at: deaths[0].at,
        spreadMs: deaths[deaths.length - 1].at - deaths[0].at,
        deaths: deaths.length,
        pulls: new Set(deaths.map((d) => d.pull)).size,
        firstDeaths: deaths.filter((d) => d.first).length,
        players: Array.from(players.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
        jobs: Array.from(jobs, ([job, count]) => ({ job, count })).sort(
          (a, b) => b.count - a.count || a.job.localeCompare(b.job)
        ),
      } as DeathGroup;
    })
    .sort((a, b) => b.deaths - a.deaths || a.at - b.at || (a.ability ?? "").localeCompare(b.ability ?? ""));
}

/** The pulls of the statistics in a table's link: the report as `report`, the pulls as "3,4,6". */
export function reportStatsParams(report: { code: string; fights: readonly number[] }): { report: string; pulls: string } {
  return { report: report.code, pulls: report.fights.join(",") };
}

/** The pulls of a table's link; undefined for a link without them, or a broken one. */
export function parseReportStatsParams(
  report: string | null | undefined,
  pulls: string | null | undefined
): { code: string; fights: number[] } | undefined {
  const code = (report || "").trim();
  const list = (pulls || "").trim();
  if (!/^[A-Za-z0-9]+$/.test(code) || !/^\d+(,\d+)*$/.test(list)) {
    return undefined;
  }
  const fights = Array.from(new Set(list.split(",").map(Number))).filter((n) => n > 0);
  return fights.length ? { code, fights } : undefined;
}

/** "+4" or "−3": whole seconds, with their sign. */
export function signedSeconds(ms: number): string {
  const s = Math.round(ms / 1000);
  return s > 0 ? `+${s}` : s < 0 ? `\u2212${-s}` : "0";
}

/** The id of a mark of the statistics on an ability row starts so; a click on one selects its planned use. */
export const REPORT_STATS_MARK_PREFIX = "statsmark_";
/** The id of a mark of a death group on the boss row starts so. */
export const DEATH_MARK_PREFIX = "deathmark_";

export const USE_STATS_KEYS = {
  onTime: marker("reportStats.mark.onTime"),
  late: marker("reportStats.mark.late"),
  early: marker("reportStats.mark.early"),
  missed: marker("reportStats.mark.missed"),
} as const;

/** "Late: 7 of 10 pulls (avg +4 s) · Missed: 1 of 10 pulls · On time: 2 of 10 pulls": the counts that are not 0. */
export function useStatsText(s: UseStats, t: Translate): string {
  const pulls = s.reached;
  const parts: string[] = [];
  if (s.late) {
    parts.push(t(USE_STATS_KEYS.late, { count: s.late, pulls, offset: signedSeconds(s.avgLateMs ?? 0) }));
  }
  if (s.early) {
    parts.push(t(USE_STATS_KEYS.early, { count: s.early, pulls, offset: signedSeconds(s.avgEarlyMs ?? 0) }));
  }
  if (s.missed) {
    parts.push(t(USE_STATS_KEYS.missed, { count: s.missed, pulls }));
  }
  if (s.onTime) {
    parts.push(t(USE_STATS_KEYS.onTime, { count: s.onTime, pulls }));
  }
  return parts.join(" · ");
}

/** The attack of a group, or the words for one FFLogs did not name. */
export function deathAttackName(group: Pick<DeathGroup, "ability">, t: Translate): string {
  return group.ability || t(marker("reportStats.unknownAttack"));
}

/** "WHM ×2, PLD, BLM": the jobs that died, with how often when more than once. */
export function deathJobsText(group: Pick<DeathGroup, "jobs">): string {
  return group.jobs.map((j) => (j.count > 1 ? `${j.job} \u00d7${j.count}` : j.job)).join(", ");
}

/**
 * The marks of the statistics: on each ability row, a mark at the time of each planned use some
 * pull reached, coloured by how often it was not on time; on the boss row, a mark at the time
 * of each death group. Background items, as the pull comparison's, so no row is made taller.
 */
export function reportStatsMarkItems(
  holders: Holders,
  stats: ReportStats,
  t: Translate,
  clock: PlanClock = runningClock
): { uses: DataItem[]; deaths: DataItem[] } {
  const uses = stats.uses
    .filter((s) => s.reached > 0 && holders.abilities.get(s.abilityId))
    .map((s) => {
      const ability = holders.abilities.get(s.abilityId);
      const lines = [
        ability.translated || ability.ability.name,
        t(marker("pullComparison.planned"), { time: clock.at(s.planned) }),
        useStatsText(s, t),
      ];
      return {
        id: REPORT_STATS_MARK_PREFIX + s.usageId,
        group: s.abilityId,
        start: new Date(s.planned),
        // a moment: the mark has a width of its own in CSS
        end: new Date(s.planned + 1),
        type: "background",
        className: "statsMark " + useStatsLevel(s),
        // data-pull-use: a click selects the planned use, as on a pull comparison's mark
        content: `<div class="pm" title="${Utils.escapeHtml(lines.join("\n"))}" data-pull-use="${Utils.escapeHtml(s.usageId)}"></div>`,
      } as DataItem;
    });
  const deaths = stats.deaths.map((g, i) => {
    const lines = [
      `${deathAttackName(g, t)} · ${clock.at(g.at)}`,
      t(marker("reportStats.mark.deaths"), { deaths: g.deaths, pulls: g.pulls, first: g.firstDeaths }),
      deathJobsText(g),
    ];
    return {
      id: DEATH_MARK_PREFIX + i,
      group: bossGroup,
      start: new Date(g.at),
      end: new Date(g.at + 1),
      type: "background",
      className: "deathMark",
      content: `<div class="dm" title="${Utils.escapeHtml(lines.join("\n"))}"></div>`,
    } as DataItem;
  });
  return { uses, deaths };
}
