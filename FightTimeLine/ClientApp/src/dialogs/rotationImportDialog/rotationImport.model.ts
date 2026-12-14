import { ProcessedReportFightsResponse } from "../../core/FFLogs";
import { jobOfFFLogsType } from "../../core/FFLogsJobs";
import { IJob } from "../../core/Models";
import { RotationImport } from "../../core/Rotation/fflogsImport";

/*
 * What the dialog that imports a rotation from FFLogs works out without Angular: the players of
 * a pull it lists, and the note the page shows once the rotation is in.
 */

/** A player of the pull, as the dialog lists it. The name is shown in the dialog only and never stored. */
export interface PlayerRow {
  /** The report's id of the player. */
  id: number;
  name: string;
  server: string;
  /** The app's code of the job, such as "WHM". */
  job: string;
  jobName: string;
  jobIcon: string | null;
  /** The rotation planner has the job: the player can be imported. */
  inPlanner: boolean;
  /** One of the user's own characters on FFLogs. */
  own: boolean;
}

/** A character of the user's, as FFLogs gives it. */
export interface OwnCharacter {
  name: string;
  server: string;
}

/** Names and servers are compared without case, spaces and dashes: FFLogs writes a server as "Twin Adder" or "TwinAdder". */
const normalize = (text: string | null | undefined) => (text || "").replace(/[\s_-]/g, "").toLowerCase();

/** Whether a player of the report is one of the user's characters. A report without servers matches by name. */
export function isOwn(player: { name: string; server?: string }, own: OwnCharacter[]): boolean {
  const name = normalize(player.name);
  const server = normalize(player.server);
  return !!name && own.some((c) => normalize(c.name) === name && (!server || !normalize(c.server) || normalize(c.server) === server));
}

/**
 * The players of a pull with a job the app knows: the user's own character first, then the jobs
 * the rotation planner has (tanks, healers, DPS, then by name), then the others, which the dialog
 * shows greyed out.
 */
export function playerRows(
  report: Pick<ProcessedReportFightsResponse, "friendlies">,
  fight: number,
  jobs: IJob[],
  plannerJobs: readonly string[],
  own: OwnCharacter[]
): PlayerRow[] {
  const rows = (report.friendlies || [])
    .filter((p) => (p.fights || []).some((f) => f.id === fight))
    .map((p) => ({ player: p, known: jobOfFFLogsType(p.type) }))
    .filter((p) => !!p.known)
    .map(({ player, known }) => {
      const job = (jobs || []).find((j) => j.name === known.jobName);
      const inPlanner = plannerJobs.includes(known.jobName);
      return {
        row: {
          id: player.id,
          name: player.name,
          server: player.server || "",
          job: known.jobName,
          jobName: job ? job.fullName : known.jobName,
          jobIcon: job ? job.icon : null,
          inPlanner,
          own: inPlanner && isOwn(player, own),
        } as PlayerRow,
        order: known.order,
      };
    });
  const rank = (r: { row: PlayerRow }) => (r.row.own ? 0 : r.row.inPlanner ? 1 : 2);
  return rows
    .sort((a, b) => rank(a) - rank(b) || a.order - b.order || a.row.name.localeCompare(b.row.name))
    .map((r) => r.row);
}

/** The player the dialog picks first: the user's own character, or the only one that can be imported. */
export function firstPick(rows: PlayerRow[]): number | null {
  const own = rows.find((r) => r.own);
  if (own) {
    return own.id;
  }
  const importable = rows.filter((r) => r.inPlanner);
  return importable.length === 1 ? importable[0].id : null;
}

/** How many skipped actions the note names; the rest are an ellipsis. */
export const NOTE_SKIPPED = 4;

/**
 * The note the page shows after an import, as its parts: "Imported 212 steps", "3 cannot be
 * used", "skipped: Sprint ×3, …", "party buffs: Divination, …", "stats from the log". Each part is
 * a key of the texts with its values; the page translates them and puts " · " between them.
 */
export function importNote(
  result: Pick<RotationImport, "steps" | "skipped" | "buffs" | "statsFromLog" | "speedEstimated" | "potionEstimated">,
  errors: number,
  buffName: (key: string) => string
): { key: string; params?: Record<string, unknown> }[] {
  const parts: { key: string; params?: Record<string, unknown> }[] = [{ key: "rotation.import.note.steps", params: { count: result.steps } }];
  if (errors > 0) {
    parts.push({ key: "rotation.import.note.errors", params: { count: errors } });
  }
  const skipped = result.skipped.reduce((sum, s) => sum + s.count, 0);
  if (skipped > 0) {
    const named = result.skipped.slice(0, NOTE_SKIPPED).map((s) => (s.count > 1 ? `${s.name} ×${s.count}` : s.name));
    const list = named.join(", ") + (result.skipped.length > NOTE_SKIPPED ? ", …" : "");
    parts.push({ key: "rotation.import.note.skipped", params: { count: skipped, list } });
  }
  const used = result.buffs.filter((b) => b.uses > 0);
  if (used.length) {
    parts.push({ key: "rotation.import.note.buffs", params: { list: used.map((b) => buffName(b.key)).join(", ") } });
  }
  if (result.statsFromLog) {
    parts.push({ key: "rotation.import.note.stats" });
  } else if (result.speedEstimated) {
    parts.push({ key: "rotation.import.note.speed" });
  }
  if (result.potionEstimated) {
    parts.push({ key: "rotation.import.note.potion" });
  }
  return parts;
}
