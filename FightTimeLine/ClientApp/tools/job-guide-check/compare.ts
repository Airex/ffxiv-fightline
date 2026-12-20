import { REFERENCE_LEVEL } from "../../src/dialogs/helpDialog/mitigationReference";
import { GuideRow, guideNumber, MarkupChangedError } from "./guide";
import { AbilityFacts, PERCENT_KINDS } from "./ours";

/*
 * Our abilities against the rows of a job's guide pages: one finding for each value of ours the
 * guide does not show. A value agrees when the guide's column has it, or when the text of the
 * ability has it: its tooltip and the tooltips of the page's traits that name it (a trait such
 * as Enhanced Rampart changes Rampart's numbers in its own row).
 */

/**
 * Our name → the guide's name, for an ability the game renamed while our data kept the old
 * name. Only for a guide row that is plainly the same ability.
 */
export const ALIASES: Readonly<Record<string, string>> = {};

/** The languages whose names are compared; cn has no official job guide. */
export const NAME_LANGS = ["de", "fr", "ja"] as const;
export type NameLang = (typeof NAME_LANGS)[number];

export interface Finding {
  job: string;
  ability: string;
  /** level, recast, charges, duration, potency, mitigation, shield…, name (de)… */
  what: string;
  ours: string;
  guide: string;
  /** "our value from <source>" for an ability whose data has a better source than the guide. */
  note?: string;
}

export interface Missing {
  job: string;
  ability: string;
  level: number;
}

export interface JobInput {
  /** The job's short name, WAR. */
  job: string;
  /** The English page, for the markup error. */
  url: string;
  abilities: AbilityFacts[];
  /** The English page's rows. */
  rows: GuideRow[];
  /** The rows of the pages of the other languages read. */
  names: Partial<Record<NameLang, GuideRow[]>>;
}

export interface JobResult {
  job: string;
  findings: Finding[];
  missing: Missing[];
  /** Our abilities found in the guide, with their row. */
  matched: { ability: string; row: GuideRow }[];
  aliases: { ours: string; guide: string }[];
}

/** For matching names: case, spaces and the kind of apostrophe do not count. */
function matchable(name: string): string {
  return name.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
}

const spaces = (name: string): string => name.replace(/\s+/g, " ").trim();

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The numbers a text gives with a pattern; the number is the pattern's first group. */
function numbers(lines: readonly string[], pattern: RegExp): number[] {
  const found: number[] = [];
  lines.forEach((line) => {
    for (const m of line.matchAll(pattern)) {
      const n = guideNumber(m[1] ?? m[2]);
      if (Number.isFinite(n) && !found.includes(n)) {
        found.push(n);
      }
    }
  });
  return found;
}

/** What the text of an ability says: its durations, seconds, potencies and percents. */
export interface AbilityText {
  lines: string[];
  durations: number[];
  seconds: number[];
  potencies: number[];
  percents: number[];
  /**
   * The barrier is as big as a heal: "equivalent to a heal of 300 potency", "equaling the amount
   * of HP restored". A shield from a heal of 100% agrees with it.
   */
  wholeHeal: boolean;
  /** The mitigation of "suffer 85% of all damage": 15. */
  suffered: number[];
}

/** The tooltip of the row and those of the traits (level ≤ 100) on the page that name the ability. */
export function abilityText(row: GuideRow, rows: readonly GuideRow[]): AbilityText {
  const named = new RegExp(`(?<![\\p{L}\\p{N}])${escape(row.name || "")}(?![\\p{L}\\p{N}])`, "u");
  const traits = rows.filter(
    (r) => r.kind === "trait" && (r.level ?? 0) <= REFERENCE_LEVEL && (r.lines || []).some((l) => named.test(l))
  );
  const lines = [...(row.lines || []), ...traits.flatMap((t) => t.lines || [])];
  return {
    lines,
    durations: numbers(lines, /Duration:\s*(\d+(?:\.\d+)?)\s*s\b/gi),
    // only lines about a recast: "Duration: 30s" says nothing of a recast of 30 s
    seconds: numbers(lines.filter((l) => /recast/i.test(l)), /(?<![\d.,])(\d+(?:\.\d+)?)\s*s\b/g),
    // "Cure Potency: 300", "a potency of 55", "Potency: 300"; and "a heal of 4,000 potency"
    potencies: numbers(lines, /potency(?:\s+of)?\s*:?\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s+potency/gi),
    percents: numbers(lines, /(\d+(?:\.\d+)?)\s*%/g),
    wholeHeal: lines.some((l) => /equivalent to a heal of \d[\d,]* potency|equaling the amount of HP restored/i.test(l)),
    suffered: numbers(lines, /suffer (\d+(?:\.\d+)?)% of all damage/gi).map((n) => 100 - n),
  };
}

/** Whether the text shows a percent of ours, read as the effect it is. */
function percentAgrees(text: AbilityText, what: string, value: number): boolean {
  return (
    text.percents.includes(value) ||
    (what === PERCENT_KINDS.shieldFromHeal && value === 100 && text.wholeHeal) ||
    (what === PERCENT_KINDS.mitigation && text.suffered.includes(value))
  );
}

const list = (values: number[], unit: string): string => (values.length ? values.map((v) => v + unit).join(", ") : "none");

export function compareJob(input: JobInput, aliases: Readonly<Record<string, string>> = ALIASES): JobResult {
  const { job, rows } = input;
  const result: JobResult = { job, findings: [], missing: [], matched: [], aliases: [] };
  const actions = rows.filter((r) => r.kind === "action");

  for (const ours of input.abilities) {
    const alias = aliases[ours.name];
    const wanted = matchable(alias ?? ours.name);
    const row = actions.find((r) => r.name !== undefined && matchable(r.name) === wanted);
    if (!row) {
      result.missing.push({ job, ability: ours.name, level: ours.level });
      continue;
    }
    if (row.level === undefined || row.lines === undefined) {
      throw new MarkupChangedError(input.url, `row ${row.key} (${row.name}) has no ${row.level === undefined ? "level" : "tooltip"}`);
    }
    if (alias !== undefined) {
      result.aliases.push({ ours: ours.name, guide: row.name as string });
    }
    result.matched.push({ ability: ours.name, row });

    const said = new Set<string>();
    const differs = (what: string, oursText: string, guide: string) => {
      const key = `${what}|${oursText}`;
      if (said.has(key)) {
        return;
      }
      said.add(key);
      result.findings.push({
        job,
        ability: ours.name,
        what,
        ours: oursText,
        guide,
        note: ours.source ? `our value from ${ours.source}` : undefined,
      });
    };
    const text = abilityText(row, rows);

    if (ours.level !== row.level) {
      differs("level", String(ours.level), String(row.level));
    }

    // a GCD's cooldown in our data only keeps its uses apart: it is not the game's recast
    if (!ours.gcd) {
      const recast = ours.recast || 0;
      if (recast > 0) {
        if (row.recast !== recast && !text.seconds.includes(recast)) {
          differs("recast", `${recast}s`, row.recast === undefined ? `no recast (${row.recastText || "no column"})` : row.recastText as string);
        }
      } else if (row.recast !== undefined) {
        differs("recast", "none", row.recastText as string);
      }
    }

    const charges = row.charges ?? 1;
    if (ours.charges !== charges) {
      differs("charges", String(ours.charges), String(charges));
    }

    ours.statuses.forEach((s) => {
      if (s.duration && !text.durations.includes(s.duration)) {
        differs("duration", `${s.duration}s`, list(text.durations, "s"));
      }
    });

    [ours.potency, ...ours.statuses.map((s) => s.potency)].forEach((p) => {
      if (p && !text.potencies.includes(p)) {
        differs("potency", String(p), list(text.potencies, ""));
      }
    });

    ours.statuses.forEach((s) =>
      s.percents.forEach((p) => {
        // an invulnerability is counted as 100% mitigation: the guide gives no number for it
        if (ours.invuln && p.what === PERCENT_KINDS.mitigation && p.value === 100) {
          return;
        }
        if (!percentAgrees(text, p.what, p.value)) {
          differs(p.what, `${p.value}%`, list(text.percents, "%"));
        }
      })
    );

    NAME_LANGS.forEach((lang) => {
      const other = input.names[lang];
      if (!other) {
        return;
      }
      const theirs = other.find((r) => r.key === row.key);
      const mine = ours.translation[lang];
      if (!theirs?.name) {
        differs(`name (${lang})`, mine || "(none)", `no row ${row.key}`);
      } else if (!mine || spaces(mine) !== spaces(theirs.name)) {
        differs(`name (${lang})`, mine || "(none)", theirs.name);
      }
    });
  }
  return result;
}

/** The date of a row's mark, new or changed, in Unix seconds; 0 when it has none. */
export const markOf = (row: GuideRow): number => Math.max(row.updated, row.added);

/**
 * The newest mark of all rows read, PvP aside: PvP changes come on dates of their own (rows
 * marked 2027-01-18 on 2026-12-20, when the latest patch was 2026-12-16).
 */
export function newestMark(pages: readonly (readonly GuideRow[])[]): number {
  return pages.reduce(
    (newest, rows) => rows.reduce((n, r) => (r.kind === "pvp" ? n : Math.max(n, markOf(r))), newest),
    0
  );
}

export interface Updated {
  job: string;
  ability: string;
  /** Unix seconds. */
  date: number;
  /** Whether a finding was made for it. */
  differs: boolean;
}

/**
 * Our abilities the guide marks as new or changed: with the newest mark of all pages read, or
 * since a date (Unix seconds) when one is given.
 */
export function updatedList(results: readonly JobResult[], newest: number, since?: number): Updated[] {
  const listed = (date: number) => date > 0 && (since !== undefined ? date >= since : date === newest);
  return results.flatMap((r) =>
    r.matched
      .filter((m) => listed(markOf(m.row)))
      .map((m) => ({
        job: r.job,
        ability: m.ability,
        date: markOf(m.row),
        differs: r.findings.some((f) => f.ability === m.ability),
      }))
  );
}
