import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { IJob, Role, SupportedLanguages } from "../../../core/Models";

/** The colour a role has across the site: tanks blue, healers green, damage dealers red. */
export type RoleColor = "tank" | "healer" | "dps";

export interface RoleGroup {
  role: Role;
  id: "tank" | "healer" | "melee" | "ranged" | "caster";
  labelKey: string;
  color: RoleColor;
}

/** The roles in the order the panel lists them. */
export const ROLE_GROUPS: readonly RoleGroup[] = [
  { role: Role.Tank, id: "tank", color: "tank", labelKey: marker("fightline.toolbar.addjob.role.tank") },
  { role: Role.Healer, id: "healer", color: "healer", labelKey: marker("fightline.toolbar.addjob.role.healer") },
  { role: Role.Melee, id: "melee", color: "dps", labelKey: marker("fightline.toolbar.addjob.role.melee") },
  { role: Role.Range, id: "ranged", color: "dps", labelKey: marker("fightline.toolbar.addjob.role.ranged") },
  { role: Role.Caster, id: "caster", color: "dps", labelKey: marker("fightline.toolbar.addjob.role.caster") },
];

/** A job as the panel shows it. */
export interface JobTile {
  /** The name the job is added by: its English abbreviation. */
  name: string;
  /** The abbreviation in the language of the site, as on the rows of the timeline. */
  abbr: string;
  /** The full name in the language of the site. */
  fullName: string;
  icon?: string;
  role: Role;
  /** Everything the job can be found by when its name is typed, in lower case. */
  terms: string[];
  /** A role slot: it stands for any job of its kind. */
  slot?: boolean;
}

export interface JobColumn extends RoleGroup {
  jobs: JobTile[];
}

const lower = (value: string | undefined): string => (value || "").trim().toLocaleLowerCase();

/** The job with its names in the given language. A name the language lacks is the English one. */
export function jobTile(job: IJob, language: SupportedLanguages | undefined): JobTile {
  const abbr = (language && job.translation?.[language]) || job.name;
  const fullName = (language && job.fullNameTranslation?.[language]) || job.fullName || job.name;
  // players of every language also use the English abbreviations and names
  const terms = [abbr, fullName, job.name, job.fullName].map(lower).filter((t, i, all) => !!t && all.indexOf(t) === i);
  return { name: job.name, abbr, fullName, icon: job.icon, role: job.role, terms, ...(job.slot ? { slot: true } : {}) };
}

/**
 * The jobs by role: the role's slots first, then its jobs in the order of the job list. A role
 * without either is left out.
 */
export function jobColumns(
  jobs: readonly IJob[] | undefined,
  language: SupportedLanguages | undefined,
  slots: readonly IJob[] = []
): JobColumn[] {
  const all = [...slots, ...(jobs || [])];
  return ROLE_GROUPS
    .map(group => ({ ...group, jobs: all.filter(j => j.role === group.role).map(j => jobTile(j, language)) }))
    .filter(column => column.jobs.length > 0);
}

/** How many times each job is in the plan, by the name it is added by. */
export function jobCounts(party: readonly string[]): Record<string, number> {
  return party.reduce((counts, name) => {
    counts[name] = (counts[name] || 0) + 1;
    return counts;
  }, {} as Record<string, number>);
}

/**
 * The job that typed text means: one whose abbreviation or name starts with it, else one with a
 * word of its name that starts with it ("knight" finds Dark Knight). Abbreviations go first, so
 * "sa" finds SAM before Sage. A role slot is found only by text no job has: "ba" is Bard, not
 * Barrier healer.
 */
export function findJob(columns: readonly JobColumn[], typed: string): JobTile | undefined {
  const query = lower(typed);
  if (!query) {
    return undefined;
  }
  const tiles = columns.flatMap(c => c.jobs);
  const find = (list: JobTile[]) =>
    list.find(t => lower(t.abbr).startsWith(query) || lower(t.name).startsWith(query))
    || list.find(t => t.terms.some(term => term.startsWith(query)))
    || list.find(t => t.terms.some(term => term.split(/[\s-]+/).some(word => word.startsWith(query))));
  return find(tiles.filter(t => !t.slot)) || find(tiles.filter(t => t.slot));
}

export interface TilePosition {
  column: number;
  row: number;
}

/** Where a job is in the columns, or null if it is not there. */
export function positionOf(columns: readonly JobColumn[], name: string): TilePosition | null {
  for (let column = 0; column < columns.length; column++) {
    const row = columns[column].jobs.findIndex(j => j.name === name);
    if (row >= 0) {
      return { column, row };
    }
  }
  return null;
}

/**
 * Where an arrow key leads from a job: up and down inside its role, left and right to the role
 * beside it, on the same line or on its last job when it has fewer. Null when the key leads
 * nowhere. From no job at all, any arrow leads to the first one.
 */
export function moveFocus(columns: readonly JobColumn[], from: TilePosition | null, key: string): TilePosition | null {
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key) || columns.length === 0) {
    return null;
  }
  if (!from) {
    return { column: 0, row: 0 };
  }
  const column = from.column + (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0);
  const row = from.row + (key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0);
  if (column < 0 || column >= columns.length || row < 0) {
    return null;
  }
  const last = columns[column].jobs.length - 1;
  if (column === from.column) {
    return row > last ? null : { column, row };
  }
  return { column, row: Math.min(row, last) };
}
