import { Holders } from "./Holders";
import { Parser } from "./Parser";
import { IJobRegistryService } from "../services/jobregistry.service-interface";
import { BossCastsCollector, ICollectorContext, PullCast, PullUsesCollector } from "./FflogsCollectors/FFLogsCollectors";
import { ISettings } from "../services/SettingsService";
import { IdGenerator } from "./Generators";
import { startOffsetConst, Utils } from "./Utils";
import { checkpointsOf, nextCheckpoint, partStart, PlanClock, runningClock } from "./Checkpoints";
import {
  alignmentOf,
  BossCasts,
  closeSkipped,
  isSkipped,
  packBossCasts,
  PullAlignment,
  shiftAt,
  TOLD_SHIFT_MS,
} from "./PullAlignment";
import { Translate } from "./ExportModels";
import { DataItem } from "vis-timeline";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/*
 * Comparing an FFLogs pull with the plan. The pull's casts are kept apart from the plan: they
 * are never uses of the plan, they are not saved, and closing the comparison drops them. The
 * pull is first aligned to the boss's timeline of the plan (core/PullAlignment), unless the user
 * switched that off.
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
  /** The boss's casts, which the pull is aligned to the plan by; without them it is not aligned. */
  bossCasts?: BossCasts;
  /** How long the pull lasted; without it no use counts as one the pull ended before. */
  durationMs?: number;
}

/** How a planned use went in the pull; "notReached" when it has no use for it because it never got there. */
export type UseStatus = "onTime" | "early" | "late" | "missed" | "notReached";

/** Where a use of an aligned pull is on the plan's timeline; neither is set for a pull not aligned. */
export interface AlignedTime {
  /** The time of the pull, moved onto the plan's timeline. */
  alignedAt?: number;
  /**
   * The shift it was moved by, in ms: below 0 the pull is ahead of the plan there, above 0 behind.
   * For a pull that begins at a checkpoint, against the plan from that checkpoint on.
   */
  shift?: number;
}

export interface PlannedUseResult extends AlignedTime {
  usageId: string;
  jobId: string;
  /** The ability's row (its AbilityMap id). */
  abilityId: string;
  planned: number;
  /** When the pull used it, as the log has it; undefined for a use missed or not reached. */
  pullAt?: number;
  status: UseStatus;
  /**
   * The pull's time minus the planned one, in ms: above 0 is late. In an aligned pull, both on the
   * plan's timeline with the times the pull skipped closed up. 0 for a use missed or not reached.
   */
  delta: number;
}

/** A use in the pull the plan does not have. */
export interface ExtraUse extends AlignedTime {
  jobId: string;
  abilityId: string;
  /** When, as the log has it. */
  at: number;
}

export interface PullComparison {
  planned: PlannedUseResult[];
  extra: ExtraUse[];
  /** The plan's jobs no player of the pull matches; not its role slots, which no player can. */
  unmatchedJobs: string[];
  /** The plan's role slots, by job id: they are not compared. */
  slots: string[];
  /** The players of the pull no job of the plan matches, by name. */
  unmatchedPlayers: string[];
  /** How the pull runs against the plan, or why that was not found; undefined with aligning off. */
  alignment?: PullAlignment;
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

/** Reads the casts of a pull, the party's and the boss's, from its events, as the import finds them. */
export function readPull(
  parser: Parser,
  jobRegistry: IJobRegistryService,
  settings: ISettings,
  code: string,
  fight: number
): PullData {
  const context: ICollectorContext = { parser, jobRegistry, commands: [], settings, idgen: new IdGenerator() };
  const collector = new PullUsesCollector(context);
  const boss = new BossCastsCollector(context);
  parser.processCollectors([collector, boss]);
  return {
    code,
    fight,
    name: parser.fight?.name ?? "",
    players: parser.players.map((p) => ({ name: p.actorName, job: p.job })),
    casts: collector.casts,
    ...(parser.fight
      ? {
          bossCasts: packBossCasts(boss.casts),
          durationMs: Math.max(0, parser.fight.end_time - parser.fight.start_time),
        }
      : {}),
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

/** The plan's casts of the boss a pull is aligned by, by time: also those the Filter hides. */
function planAnchors(holders: Holders): { name: string; at: number }[] {
  return holders.bossAttacks
    .getAll()
    .filter((a) => a.attack.fflogsAttackSource === "cast")
    .map((a) => ({ name: a.attack.name, at: a.startAsNumber }))
    .sort((a, b) => a.at - b.at);
}

/**
 * Whether the pull got far enough for a use planned at `planned` to count: it lasted at least
 * until then and the on-time window after. A wipe at 3:00 says nothing of a use at 6:00. For an
 * aligned pull, `endShift` is the shift of its last stretch: its end is moved as its uses are. A
 * use is judged in its part of the fight: the window after it ends at `partEnd`, the next checkpoint.
 */
export function reachedUse(
  pull: { durationMs: number },
  planned: number,
  onTimeMs: number,
  endShift = 0,
  partEnd = Infinity
): boolean {
  return Math.min(planned + onTimeMs, partEnd) <= startOffsetConst + pull.durationMs - endShift;
}

/**
 * Each planned use of the players the pull has, against the pull. With `align`, the pull's times
 * are moved onto the plan's timeline first, by the boss's casts they have in common. A planned use
 * the pull has a use for is on time, late or early wherever it is planned; one without is missed,
 * or not reached when the pull skipped its time or ended before it. A role slot stands for no
 * player yet, so its uses are not compared.
 *
 * A checkpoint cuts the plan and the pull into parts: a planned use is only ever the same as a use
 * of the pull in its part. A pull can begin at a checkpoint; the plan before it is then not reached.
 */
export function comparePull(holders: Holders, pull: PullData, onTimeMs: number, align = true): PullComparison {
  const checkpoints = checkpointsOf(holders);
  const alignment = align ? alignmentOf(planAnchors(holders), pull.bossCasts, checkpoints) : undefined;
  /** The part of the plan a use of the pull is in: never one before the pull began. */
  const pullPart = (planAt: number) => Math.max(partStart(checkpoints, planAt), alignment?.startsAt ?? -Infinity);
  const endShift = alignment?.stretches.length ? alignment.stretches[alignment.stretches.length - 1].shift : 0;
  const notReached = (planned: number) =>
    isSkipped(alignment, planned) ||
    (pull.durationMs !== undefined && !reachedUse({ durationMs: pull.durationMs }, planned, onTimeMs, endShift, nextCheckpoint(checkpoints, planned)));
  const all = holders.jobs.getAll();
  const jobs = all.filter((j) => !j.job.slot);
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
        .sort((x, y) => x.startAsNumber - y.startAsNumber || x.id.localeCompare(y.id))
        .map((u) => ({ id: u.id, at: u.startAsNumber, closed: closeSkipped(alignment, u.startAsNumber) }));
      const pullUses = casts
        .filter((c) => c.ability === a.name)
        .map((c) => alignedUse(alignment, c.at))
        .sort((x, y) => x.closed - y.closed || x.at - y.at);
      if (!uses.length && !pullUses.length) {
        continue;
      }
      const cooldown = a.charges?.cooldown ?? a.cooldown ?? 0;
      const { pairs, missed, extra: more } = pairByPart(
        uses.map((u) => ({ at: u.closed, part: partStart(checkpoints, u.at) })),
        pullUses.map((c) => ({ at: c.closed, part: pullPart(c.aligned.alignedAt ?? c.at) })),
        maxGapMs(cooldown, onTimeMs)
      );
      for (const [p, q] of pairs) {
        const delta = pullUses[q].closed - uses[p].closed;
        planned.push({
          usageId: uses[p].id,
          jobId: job.id,
          abilityId: ability.id,
          planned: uses[p].at,
          pullAt: pullUses[q].at,
          status: statusOf(delta, onTimeMs),
          delta,
          ...pullUses[q].aligned,
        });
      }
      for (const p of missed) {
        planned.push({
          usageId: uses[p].id,
          jobId: job.id,
          abilityId: ability.id,
          planned: uses[p].at,
          status: notReached(uses[p].at) ? "notReached" : "missed",
          delta: 0,
        });
      }
      for (const q of more) {
        extra.push({ jobId: job.id, abilityId: ability.id, at: pullUses[q].at, ...pullUses[q].aligned });
      }
    }
  }

  const matchedPlayers = new Set(matched.values());
  planned.sort((x, y) => x.planned - y.planned || x.usageId.localeCompare(y.usageId));
  extra.sort((x, y) => (x.alignedAt ?? x.at) - (y.alignedAt ?? y.at));
  return {
    planned,
    extra,
    unmatchedJobs: jobs.filter((j) => !matched.has(j.id)).map((j) => j.id),
    slots: all.filter((j) => !!j.job.slot).map((j) => j.id),
    unmatchedPlayers: pull.players.filter((p) => !matchedPlayers.has(p.name)).map((p) => p.name),
    ...(alignment ? { alignment } : {}),
  };
}

/** Pairs the uses as pairUses does, in each part of the fight for itself: none is paired across a checkpoint. */
function pairByPart(
  planned: readonly { at: number; part: number }[],
  pull: readonly { at: number; part: number }[],
  maxGap: number
): ReturnType<typeof pairUses> {
  const result: ReturnType<typeof pairUses> = { pairs: [], missed: [], extra: [] };
  const parts = Array.from(new Set([...planned, ...pull].map((u) => u.part))).sort((a, b) => a - b);
  for (const part of parts) {
    // the places of this part's uses in the lists given
    const ps = planned.map((_, i) => i).filter((i) => planned[i].part === part);
    const qs = pull.map((_, i) => i).filter((i) => pull[i].part === part);
    const { pairs, missed, extra } = pairUses(ps.map((i) => planned[i].at), qs.map((i) => pull[i].at), maxGap);
    result.pairs.push(...pairs.map(([p, q]): [number, number] => [ps[p], qs[q]]));
    result.missed.push(...missed.map((p) => ps[p]));
    result.extra.push(...extra.map((q) => qs[q]));
  }
  return result;
}

/** A use of the pull: its time in the log, the one it is compared by, and what an aligned pull adds to it. */
function alignedUse(alignment: PullAlignment | undefined, at: number): { at: number; closed: number; aligned: AlignedTime } {
  const shift = shiftAt(alignment, at);
  if (shift === undefined) {
    return { at, closed: at, aligned: {} };
  }
  const alignedAt = at - shift;
  return { at, closed: closeSkipped(alignment, alignedAt), aligned: { alignedAt, shift: toldShift(alignment, shift) } };
}

/**
 * A shift as the user is told it: of a pull that begins at a checkpoint, how far it is ahead or
 * behind there, not that it left out the plan before.
 */
export function toldShift(alignment: PullAlignment | undefined, shift: number): number {
  return alignment?.startsAt === undefined ? shift : shift + alignment.startsAt - startOffsetConst;
}

/** How many planned uses went each way, and the uses not in the plan. */
export function countStatuses(result: PullComparison): Record<UseStatus | "extra", number> {
  const counts = { onTime: 0, early: 0, late: 0, missed: 0, notReached: 0, extra: result.extra.length };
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
  notReached: marker("pullComparison.status.notReached"),
  extra: marker("pullComparison.status.extra"),
};

/** Whether a shift is told to the user: a smaller one is applied, but says nothing. */
export function isToldShift(shift: number | undefined): shift is number {
  return shift !== undefined && Math.abs(shift) >= TOLD_SHIFT_MS;
}

/** A shift as "11 s ahead" or "8 s behind": of the pull, against the plan. */
export function shiftText(shift: number, t: Translate): string {
  const seconds = Math.round(Math.abs(shift) / 1000);
  return shift < 0 ? t(marker("pullComparison.shift.ahead"), { seconds }) : t(marker("pullComparison.shift.behind"), { seconds });
}

/** The line of a mark's tooltip that says its part of the pull is shifted; none without a shift to tell. */
function shiftLines(shift: number | undefined, t: Translate): string[] {
  if (!isToldShift(shift)) {
    return [];
  }
  const seconds = Math.round(Math.abs(shift) / 1000);
  return [
    shift < 0
      ? t(marker("pullComparison.shift.tooltipAhead"), { seconds })
      : t(marker("pullComparison.shift.tooltipBehind"), { seconds }),
  ];
}

/**
 * The marks on the ability rows: each planned use as far from its planned time as the pull was late
 * or early (at its planned time when missed or not reached), and each use of the pull the plan does
 * not have, on the plan's timeline when the pull is aligned. The tooltip gives the log's time.
 * Background items, so
 * that a row is not made taller; the mark carries its tooltip and the planned use it is for.
 * @param clock the clock the planned times are told by; the pull's are the log's own
 */
export function pullMarkItems(
  holders: Holders,
  result: PullComparison,
  t: Translate,
  clock: PlanClock = runningClock
): DataItem[] {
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
        // by the clock this is the pull's time; aligned, the distance is the delta the tooltip tells
        p.planned + p.delta,
        p.status,
        [
          name(p.abilityId),
          t(marker("pullComparison.planned"), { time: clock.at(p.planned) }) +
            (p.pullAt !== undefined ? " · " + t(marker("pullComparison.pull"), { time: runningClock.at(p.pullAt) }) : ""),
          statusText(p.status, p.delta, t),
          ...shiftLines(p.shift, t),
        ],
        p.usageId
      )
    );
  const extras = result.extra
    .filter((e) => holders.abilities.get(e.abilityId))
    .map((e, i) =>
      item(`x${i}_${e.abilityId}`, e.abilityId, e.alignedAt ?? e.at, "extra", [
        name(e.abilityId),
        t(marker("pullComparison.pull"), { time: runningClock.at(e.at) }),
        statusText("extra", 0, t),
        ...shiftLines(e.shift, t),
      ])
    );
  return [...marks, ...extras];
}
