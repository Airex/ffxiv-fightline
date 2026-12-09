import { startOffsetConst } from "./Utils";

/**
 * What a plan holds, told in a few words: kept with its recent entry so the home page can
 * name a plan nobody named and say what is in it without loading it.
 */
export interface IPlanSummary {
  /** The name of the boss template the plan uses. */
  boss?: string;
  /** The FFLogs encounter of that template, for its icon. */
  encounter?: number;
  /** The jobs of the party, in the order of the plan. */
  jobs?: string[];
  /** How many boss attacks the plan has. */
  attacks?: number;
  /** Seconds from the pull to the last boss attack. */
  length?: number;
}

export interface IPlanSummarySource {
  boss?: { name?: string; ref?: number | string } | null;
  jobs: readonly { job: { name: string } }[];
  attacks: readonly { start: Date | number | string }[];
}

export function summarizePlan(source: IPlanSummarySource): IPlanSummary {
  const summary: IPlanSummary = {
    jobs: source.jobs.map((j) => j.job.name),
    attacks: source.attacks.length,
  };
  const boss = source.boss;
  if (boss?.name) {
    summary.boss = boss.name;
  }
  const encounter = Number(boss?.ref);
  if (encounter > 0) {
    summary.encounter = encounter;
  }
  const last = Math.max(...source.attacks.map((a) => new Date(a.start).getTime()).filter((t) => !isNaN(t)));
  if (isFinite(last) && last > startOffsetConst) {
    summary.length = Math.round((last - startOffsetConst) / 1000);
  }
  return summary;
}

/**
 * A name that is no name: empty, or the "new" (any case) a fight gets from the server and
 * an unnamed plan was listed under.
 */
export function isPlaceholderName(name: string | undefined | null): boolean {
  const value = (name || "").trim();
  return !value || value.toLowerCase() === "new";
}

/** 754 → "12:34". */
export function formatPlanLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
