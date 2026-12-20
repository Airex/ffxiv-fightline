/*
 * A page of the official job guide (https://na.finalfantasyxiv.com/jobguide/<job>/ and the de,
 * fr and jp sites), read into its rows: one per action or trait, with what the tooltip says.
 * Plain string work on the page's markup, as it was on 2026-12-20; when the markup changes,
 * MarkupChangedError says so instead of a list of abilities that seem to be missing.
 */

/** What a row of the guide is: an action (job or role), a trait (job or role), or PvP. */
export type RowKind = "action" | "trait" | "pvp";

export interface GuideRow {
  /**
   * The row's id, the same on every language's page. A page can use an id twice (the role
   * action Rampart and the role trait Enhanced Rampart are both tank_action__01): the second
   * one gets "~2", and so on, in the order of the page.
   */
  key: string;
  id: string;
  kind: RowKind;
  name?: string;
  /** "Lv. 92" → 92. */
  level?: number;
  /** The recast column as written ("120s", "2.5s", "-"); undefined when the row has none. */
  recastText?: string;
  /** The recast column in seconds; undefined for "-", an empty cell or no cell. */
  recast?: number;
  /** The tooltip, one line per <br>, as text; undefined when the row has no content cell. */
  lines?: string[];
  /** "Maximum Charges: 2" → 2. */
  charges?: number;
  /** When the guide marks the row as changed (data-updated), in Unix seconds; 0 when not. */
  updated: number;
  /** When the guide marks the row as new (data-new), in Unix seconds; 0 when not. */
  added: number;
}

export class MarkupChangedError extends Error {
  constructor(public readonly url: string, public readonly detail: string) {
    super(`the guide's markup changed: ${url} (${detail})`);
    this.name = "MarkupChangedError";
  }
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  copy: "©",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

/** &#39; &amp; &rsquo; … as the characters they stand for. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });
}

/** The text of some markup: Japanese readings (<rt>) left out, tags taken away, entities decoded. */
function textOf(html: string): string {
  const text = html
    .replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, "")
    .replace(/<rp\b[^>]*>[\s\S]*?<\/rp>/gi, "")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(text).replace(/\s+/g, " ").trim();
}

/** The inside of the first <td class="..."> of a row with this class, or undefined. */
function cell(row: string, cls: string): string | undefined {
  const found = new RegExp(`<td\\b[^>]*class="${cls}"[^>]*>([\\s\\S]*?)</td>`, "i").exec(row);
  return found ? found[1] : undefined;
}

function attribute(tag: string, name: string): string | undefined {
  const found = new RegExp(`\\b${name}="([^"]*)"`, "i").exec(tag);
  return found ? found[1] : undefined;
}

/** A number of the guide: "4,000" → 4000, "2.5" → 2.5. */
export function guideNumber(text: string): number {
  return Number(text.replace(/,/g, ""));
}

/** The rows of a page in its order. A row is from its <tr id="..."> to the next <tr. */
export function parseGuide(html: string): GuideRow[] {
  const rows: GuideRow[] = [];
  const seen = new Map<string, number>();
  let updated = 0;
  let added = 0;
  let pvpSection = false;

  // the page's section headings, by where they start: PvP sections hold rows with ids of their own
  const headings = [...html.matchAll(/<h3\b[^>]*\bid="(anchor__[^"]*)"/gi)].map((m) => ({ at: m.index ?? 0, id: m[1] }));
  let nextHeading = 0;

  const starts = [...html.matchAll(/<tr\b/gi)].map((m) => m.index ?? 0);
  starts.forEach((start, i) => {
    while (nextHeading < headings.length && headings[nextHeading].at < start) {
      pvpSection = /pvp/i.test(headings[nextHeading].id);
      nextHeading++;
    }
    const part = html.slice(start, i + 1 < starts.length ? starts[i + 1] : html.length);
    const tagEnd = part.indexOf(">");
    const tag = tagEnd < 0 ? part : part.slice(0, tagEnd + 1);
    const id = attribute(tag, "id");
    if (!id) {
      // the marks the guide shows before a new or changed row: they are for the next row with an id
      if (/js__jobguide_(update|new)_one/.test(attribute(tag, "class") || "")) {
        updated = Math.max(updated, Number(attribute(tag, "data-updated")) || 0);
        added = Math.max(added, Number(attribute(tag, "data-new")) || 0);
      }
      return;
    }
    const count = (seen.get(id) || 0) + 1;
    seen.set(id, count);
    rows.push(parseRow(part, id, count === 1 ? id : `${id}~${count}`, pvpSection, updated, added));
    updated = 0;
    added = 0;
  });
  return rows;
}

function parseRow(part: string, id: string, key: string, pvpSection: boolean, updated: number, added: number): GuideRow {
  const skill = cell(part, "skill");
  const strong = skill === undefined ? undefined : /<strong\b[^>]*>([\s\S]*?)<\/strong>/i.exec(skill);
  const name = strong ? textOf(strong[1]) || undefined : undefined;

  const jobclass = cell(part, "jobclass");
  const level = jobclass === undefined ? undefined : /Lv\.\s*(\d+)/i.exec(textOf(jobclass));

  const recastCell = cell(part, "recast");
  const recastText = recastCell === undefined ? undefined : textOf(recastCell);
  const seconds = recastText === undefined ? undefined : /^(\d+(?:\.\d+)?)\s*s$/i.exec(recastText);

  const content = cell(part, "content");
  const lines =
    content === undefined
      ? undefined
      : content
          .split(/<br\s*\/?>/i)
          .map(textOf)
          .filter((l) => !!l);
  const charges = lines?.map((l) => /Maximum Charges:\s*(\d+)/i.exec(l)).find((m) => !!m);

  const kind: RowKind =
    pvpSection || /pvp/i.test(id)
      ? "pvp"
      : /^trait_/i.test(id) || (recastCell === undefined && cell(part, "classification") === undefined)
      ? "trait"
      : "action";

  return {
    key,
    id,
    kind,
    name,
    level: level ? Number(level[1]) : undefined,
    recastText,
    recast: seconds ? Number(seconds[1]) : undefined,
    lines,
    charges: charges ? Number(charges[1]) : undefined,
    updated,
    added,
  };
}

/**
 * The rows of a page that is read for the job's abilities (the English one): it must have
 * actions, each with a name. Otherwise the markup has changed and nothing it gives can be trusted.
 */
export function checkedRows(html: string, url: string): GuideRow[] {
  const rows = parseGuide(html);
  const pve = rows.filter((r) => r.kind !== "pvp");
  if (!pve.some((r) => r.kind === "action")) {
    throw new MarkupChangedError(url, "no rows of actions");
  }
  const nameless = pve.find((r) => !r.name);
  if (nameless) {
    throw new MarkupChangedError(url, `row ${nameless.key} has no name`);
  }
  return rows;
}
