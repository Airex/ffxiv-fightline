import { Holders } from "./Holders";
import { Parser } from "./Parser";
import { IJobRegistryService } from "../services/jobregistry.service-interface";
import { ICollectorContext, PullCast, PullUsesCollector } from "./FflogsCollectors/FFLogsCollectors";
import { ISettings } from "../services/SettingsService";
import { IdGenerator } from "./Generators";
import { Utils } from "./Utils";
import { Translate } from "./ExportModels";
import { DataItem } from "vis-timeline";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/*
 * Comparing an FFLogs pull with the plan. The pull's casts are kept apart from the plan: they
 * are never uses of the plan, they are not saved, and closing the comparison drops them.
 */

export type { PullCast } from "./FflogsCollectors/FFLogsCollectors";

/** The on-time window when the user has not set one: within 3 s either way. */
export const DEFAULT_ON_TIME_SECONDS = 3;
/** The widest on-time window the bar takes. */
export const MAX_ON_TIME_SECONDS = 30;

/** The pull a plan is compared with. */
export interface PullData {
  /** The report's code and the fight's number in it. */
  code: string;
  fight: number;
  /** The fight's name, as FFLogs gives it. */
  name: string;
  /** The players of the pull, as "WAR" and the name in the report. */
  players: { name: string; job: string }[];
  casts: PullCast[];
}

/** How a planned use went in the pull. */
export type UseStatus = "onTime" | "early" | "late" | "missed";

export interface PlannedUseResult {
  usageId: string;
  jobId: string;
  /** The ability's row (its AbilityMap id). */
  abilityId: string;
  planned: number;
  /** When the pull used it; undefined for a missed use. */
  pullAt?: number;
  status: UseStatus;
  /** Pull time minus planned time, in ms: above 0 is late. 0 for a missed use. */
  delta: number;
}

/** A use in the pull the plan does not have. */
export interface ExtraUse {
  jobId: string;
  abilityId: string;
  at: number;
}

export interface PullComparison {
  planned: PlannedUseResult[];
  extra: ExtraUse[];
  /** The plan's jobs no player of the pull matches. */
  unmatchedJobs: string[];
  /** The players of the pull no job of the plan matches, by name. */
  unmatchedPlayers: string[];
}

/** The pull in a table's link: the report's code and the fight, as "aBcD1234:7". */
export function pullParam(pull: { code: string; fight: number }): string {
  return `${pull.code}:${pull.fight}`;
}

/** The pull of a table's link; undefined for a link without one, or a broken one. */
export function parsePullParam(value: string | null | undefined): { code: string; fight: number } | undefined {
  const m = /^([A-Za-z0-9]+):(\d+)$/.exec((value || "").trim());
  return m ? { code: m[1], fight: Number(m[2]) } : undefined;
}

/** The window as ms, from the user's setting in seconds: the default when unset, 0..30 s. */
export function onTimeWindowMs(seconds: number | null | undefined): number {
  const value = seconds ?? DEFAULT_ON_TIME_SECONDS;
  if (!Number.isFinite(value)) {
    return DEFAULT_ON_TIME_SECONDS * 1000;
  }
  return Math.min(Math.max(value, 0), MAX_ON_TIME_SECONDS) * 1000;
}

/** Reads the casts of a pull from its events, as the import finds them. */
export function readPull(
  parser: Parser,
  jobRegistry: IJobRegistryService,
  settings: ISettings,
  code: string,
  fight: number
): PullData {
  const context: ICollectorContext = { parser, jobRegistry, commands: [], settings, idgen: new IdGenerator() };
  const collector = new PullUsesCollector(context);
  parser.processCollectors([collector]);
  return {
    code,
    fight,
    name: parser.fight?.name ?? "",
    players: parser.players.map((p) => ({ name: p.actorName, job: p.job })),
    casts: collector.casts,
  };
}

const sameName = (a: string | undefined, b: string | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Which player of the pull each job of the plan is: the same job and name first; then, of a
 * job left once on both sides, that one. A job left twice or more is not guessed.
 */
export function matchPlayers(
  jobs: readonly { id: string; job: string; name?: string }[],
  players: readonly { name: string; job: string }[]
): Map<string, string> {
  const matched = new Map<string, string>();
  const taken = new Set<string>();
  for (const j of jobs) {
    const p = players.find((x) => x.job === j.job && !taken.has(x.name) && sameName(x.name, j.name));
    if (p) {
      matched.set(j.id, p.name);
      taken.add(p.name);
    }
  }
  const jobsLeft = jobs.filter((j) => !matched.has(j.id));
  const playersLeft = players.filter((p) => !taken.has(p.name));
  for (const j of jobsLeft) {
    const sameJobs = jobsLeft.filter((x) => x.job === j.job);
    const samePlayers = playersLeft.filter((p) => p.job === j.job);
    if (sameJobs.length === 1 && samePlayers.length === 1) {
      matched.set(j.id, samePlayers[0].name);
    }
  }
  return matched;
}

/**
 * Pairs the planned uses of an ability with its uses in the pull: the closest pairs first,
 * each no further apart than `maxGap` ms. What is left is missed (planned) or extra (pull).
 */
export function pairUses(
  planned: readonly number[],
  pull: readonly number[],
  maxGap: number
): { pairs: [number, number][]; missed: number[]; extra: number[] } {
  const candidates: { p: number; q: number; gap: number }[] = [];
  planned.forEach((a, p) =>
    pull.forEach((b, q) => {
      const gap = Math.abs(b - a);
      if (gap <= maxGap) {
        candidates.push({ p, q, gap });
      }
    })
  );
  candidates.sort((x, y) => x.gap - y.gap || x.p - y.p || x.q - y.q);
  const usedP = new Set<number>();
  const usedQ = new Set<number>();
  const pairs: [number, number][] = [];
  for (const c of candidates) {
    if (!usedP.has(c.p) && !usedQ.has(c.q)) {
      usedP.add(c.p);
      usedQ.add(c.q);
      pairs.push([c.p, c.q]);
    }
  }
  return {
    pairs,
    missed: planned.map((_, p) => p).filter((p) => !usedP.has(p)),
    extra: pull.map((_, q) => q).filter((q) => !usedQ.has(q)),
  };
}

/** A use is the same one up to half its cooldown away, and at least the on-time window. */
function maxGapMs(cooldownSeconds: number, onTimeMs: number): number {
  return Math.max(onTimeMs, (cooldownSeconds * 1000) / 2);
}

export function statusOf(delta: number, onTimeMs: number): UseStatus {
  return Math.abs(delta) <= onTimeMs ? "onTime" : delta > 0 ? "late" : "early";
}

/** Each planned use of the players the pull has, against the pull. */
export function comparePull(holders: Holders, pull: PullData, onTimeMs: number): PullComparison {
  const jobs = holders.jobs.getAll();
  const matched = matchPlayers(
    jobs.map((j) => ({ id: j.id, job: j.job.name, name: j.actorName })),
    pull.players
  );
  const planned: PlannedUseResult[] = [];
  const extra: ExtraUse[] = [];

  for (const job of jobs) {
    const player = matched.get(job.id);
    if (!player) {
      continue;
    }
    const casts = pull.casts.filter((c) => c.player === player);
    for (const ability of holders.abilities.getByParentId(job.id)) {
      const a = ability.ability;
      const uses = holders.itemUsages
        .getByAbility(ability.id)
        .sort((x, y) => x.startAsNumber - y.startAsNumber || x.id.localeCompare(y.id));
      const times = casts.filter((c) => c.ability === a.name).map((c) => c.at).sort((x, y) => x - y);
      if (!uses.length && !times.length) {
        continue;
      }
      const cooldown = a.charges?.cooldown ?? a.cooldown ?? 0;
      const { pairs, missed, extra: more } = pairUses(
        uses.map((u) => u.startAsNumber),
        times,
        maxGapMs(cooldown, onTimeMs)
      );
      for (const [p, q] of pairs) {
        const delta = times[q] - uses[p].startAsNumber;
        planned.push({
          usageId: uses[p].id,
          jobId: job.id,
          abilityId: ability.id,
          planned: uses[p].startAsNumber,
          pullAt: times[q],
          status: statusOf(delta, onTimeMs),
          delta,
        });
      }
      for (const p of missed) {
        planned.push({
          usageId: uses[p].id,
          jobId: job.id,
          abilityId: ability.id,
          planned: uses[p].startAsNumber,
          status: "missed",
          delta: 0,
        });
      }
      for (const q of more) {
        extra.push({ jobId: job.id, abilityId: ability.id, at: times[q] });
      }
    }
  }

  const matchedPlayers = new Set(matched.values());
  planned.sort((x, y) => x.planned - y.planned || x.usageId.localeCompare(y.usageId));
  extra.sort((x, y) => x.at - y.at);
  return {
    planned,
    extra,
    unmatchedJobs: jobs.filter((j) => !matched.has(j.id)).map((j) => j.id),
    unmatchedPlayers: pull.players.filter((p) => !matchedPlayers.has(p.name)).map((p) => p.name),
  };
}

/** How many planned uses went each way, and the uses not in the plan. */
export function countStatuses(result: PullComparison): Record<UseStatus | "extra", number> {
  const counts = { onTime: 0, early: 0, late: 0, missed: 0, extra: result.extra.length };
  for (const p of result.planned) {
    counts[p.status]++;
  }
  return counts;
}

/** The id of a pull mark starts so; a click on one selects its planned use. */
export const PULL_MARK_PREFIX = "pullmark_";

/** The text of a status, as "Late 6 s", for a mark's tooltip and the table. */
export function statusText(status: UseStatus | "extra", delta: number, t: Translate): string {
  const seconds = Math.round(Math.abs(delta) / 1000);
  return t(STATUS_KEYS[status], { seconds });
}

export const STATUS_KEYS: Record<UseStatus | "extra", string> = {
  onTime: marker("pullComparison.status.onTime"),
  early: marker("pullComparison.status.early"),
  late: marker("pullComparison.status.late"),
  missed: marker("pullComparison.status.missed"),
  extra: marker("pullComparison.status.extra"),
};

const time = (at: number) => Utils.formatTime(new Date(at));

/**
 * The marks on the ability rows: each planned use at its time in the pull (at its planned
 * time when missed), and each use of the pull the plan does not have. Background items, so
 * that a row is not made taller; the mark carries its tooltip and the planned use it is for.
 */
export function pullMarkItems(holders: Holders, result: PullComparison, t: Translate): DataItem[] {
  const name = (abilityId: string) => holders.abilities.get(abilityId)?.translated ?? "";
  const item = (id: string, abilityId: string, at: number, cls: string, lines: string[], usageId?: string): DataItem => {
    const title = Utils.escapeHtml(lines.join("\n"));
    const use = usageId ? ` data-pull-use="${Utils.escapeHtml(usageId)}"` : "";
    return {
      id: PULL_MARK_PREFIX + id,
      group: abilityId,
      start: new Date(at),
      // a moment: the mark has a width of its own in CSS
      end: new Date(at + 1),
      type: "background",
      className: "pullMark " + cls,
      content: `<div class="pm" title="${title}"${use}></div>`,
    } as DataItem;
  };
  const marks = result.planned
    .filter((p) => holders.abilities.get(p.abilityId))
    .map((p) =>
      item(
        p.usageId,
        p.abilityId,
        p.pullAt ?? p.planned,
        p.status,
        [
          name(p.abilityId),
          t(marker("pullComparison.planned"), { time: time(p.planned) }) +
            (p.pullAt !== undefined ? " · " + t(marker("pullComparison.pull"), { time: time(p.pullAt) }) : ""),
          statusText(p.status, p.delta, t),
        ],
        p.usageId
      )
    );
  const extras = result.extra
    .filter((e) => holders.abilities.get(e.abilityId))
    .map((e, i) =>
      item(`x${i}_${e.abilityId}`, e.abilityId, e.at, "extra", [
        name(e.abilityId),
        t(marker("pullComparison.pull"), { time: time(e.at) }),
        statusText("extra", 0, t),
      ])
    );
  return [...marks, ...extras];
}
