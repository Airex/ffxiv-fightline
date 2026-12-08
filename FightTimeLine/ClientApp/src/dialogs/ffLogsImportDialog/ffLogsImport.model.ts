import { Fight, Parse, Phase } from "../../core/FFLogs";
import { IJob } from "../../core/Models";

/** One pull of a boss, as the import dialog lists it. */
export interface FightRow {
  id: number;
  boss: number;
  name: string;
  zone: string;
  kill: boolean;
  /** Boss HP left at a wipe, in percent; null for a kill or when FFLogs does not say. */
  bossHpLeft: number | null;
  /** The phase a wipe ended in, only for bosses that FFLogs splits into phases. */
  phase: number | null;
  /** 1 for the first pull of this boss in the report, 2 for the second, and so on. */
  pull: number;
  durationMs: number;
}

export interface FightGroup {
  zone: string;
  fights: FightRow[];
}

/**
 * The boss pulls of a report, in the order they were fought. Trash pulls
 * (boss 0) are left out: a plan is made for a boss.
 */
export function toFightRows(fights: Fight[] | null | undefined, phases: Phase[] = []): FightRow[] {
  const phased = new Set((phases || []).map(p => p.boss));
  const pulls = new Map<number, number>();

  return (fights || [])
    .filter(f => f.boss)
    .slice()
    .sort((a, b) => a.start_time - b.start_time)
    .map(f => {
      const pull = (pulls.get(f.boss) || 0) + 1;
      pulls.set(f.boss, pull);
      const kill = !!f.kill;
      return {
        id: f.id,
        boss: f.boss,
        name: f.name,
        zone: f.zoneName,
        kill,
        bossHpLeft: !kill && typeof f.bossPercentage === "number" ? f.bossPercentage / 100 : null,
        phase: !kill && phased.has(f.boss) && f.lastPhaseForPercentageDisplay > 0
          ? f.lastPhaseForPercentageDisplay : null,
        pull,
        durationMs: Math.max(0, f.end_time - f.start_time),
      };
    });
}

/** Groups the rows by zone, keeping the order in which each zone first appears. */
export function groupByZone(rows: FightRow[], killsOnly: boolean): FightGroup[] {
  const groups: FightGroup[] = [];
  for (const row of rows) {
    if (killsOnly && !row.kill) {
      continue;
    }
    let group = groups.find(g => g.zone === row.zone);
    if (!group) {
      group = { zone: row.zone, fights: [] };
      groups.push(group);
    }
    group.fights.push(row);
  }
  return groups;
}

/** The fight a "fight=last" link means: the last boss pull, or null if there is none. */
export function lastBossFight(rows: FightRow[]): number | null {
  return rows.length ? rows[rows.length - 1].id : null;
}

/** "4:07" for minutes and seconds, "1:02:07" from an hour on. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round((ms || 0) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${ss}`
    : `${minutes}:${ss}`;
}

/** "23.4" for 23.45: one decimal at most, as FFLogs shows it. */
export function formatPercent(value: number): string {
  return String(Math.floor(value * 10) / 10);
}

export type PercentileTier = "grey" | "green" | "blue" | "purple" | "orange" | "pink" | "gold";

/** The colour FFLogs gives a parse percentile. */
export function percentileTier(percentile: number): PercentileTier {
  const p = Math.floor(percentile || 0);
  if (p >= 100) { return "gold"; }
  if (p >= 99) { return "pink"; }
  if (p >= 95) { return "orange"; }
  if (p >= 75) { return "purple"; }
  if (p >= 50) { return "blue"; }
  if (p >= 25) { return "green"; }
  return "grey";
}

/** A parse of the user's character, as the import dialog lists it. */
export interface ParseRow {
  reportID: string;
  fightID: number;
  encounterID: number;
  encounterName: string;
  jobName: string;
  jobIcon: string | null;
  percentile: number;
  tier: PercentileTier;
  startTime: number;
  durationMs: number;
}

/** The user's parses, newest first. */
export function toParseRows(parses: Parse[] | null | undefined, jobs: IJob[]): ParseRow[] {
  return (parses || [])
    .slice()
    .sort((a, b) => b.startTime - a.startTime)
    .map(p => {
      const job = findJob(jobs, p.spec);
      return {
        reportID: p.reportID,
        fightID: p.fightID,
        encounterID: p.encounterID,
        encounterName: p.encounterName,
        jobName: job ? job.fullName : p.spec,
        jobIcon: job ? job.icon : null,
        percentile: Math.floor(p.percentile || 0),
        tier: percentileTier(p.percentile),
        startTime: p.startTime,
        durationMs: p.duration,
      };
    });
}

const normalize = (name: string) => (name || "").replace(/[\s_-]/g, "").toLowerCase();

/**
 * The job of a parse. FFLogs may write the job as "White Mage" or "WhiteMage",
 * so spaces and case are ignored; an unknown job gives undefined, not an error.
 */
export function findJob(jobs: IJob[], spec: string): IJob | undefined {
  const name = normalize(spec);
  return name ? (jobs || []).find(j => normalize(j.fullName) === name) : undefined;
}

export function bossIconUrl(boss: number): string {
  return "https://assets.rpglogs.com/img/ff/bosses/" + boss + "-icon.jpg";
}

export function reportUrl(code: string): string {
  return "https://www.fflogs.com/reports/" + encodeURIComponent(code);
}
