import { Encounter, Zone } from "../../core/FFLogs";
import { DamageType, IBossAbility, IBossSearchEntry } from "../../core/Models";
import { Utils } from "../../core/Utils";

/** A zone of FFLogs with the encounters a template can be made for. */
export interface ZoneGroup {
  id: number;
  name: string;
  encounters: Encounter[];
}

/**
 * The zones templates are made for: content for a party of four or more, without dungeons and
 * the story versions of fights. The newest zone comes first: FFLogs numbers its zones as they are added.
 */
export function raidZones(zones: Zone[] | null | undefined): ZoneGroup[] {
  return (zones || [])
    .filter(z =>
      z && z.name && z.brackets && z.brackets.min >= 4 &&
      z.name.indexOf("Dungeons") !== 0 && z.name.indexOf("(Story)") < 0 &&
      z.encounters && z.encounters.length > 0)
    .map(z => ({ id: z.id, name: z.name, encounters: z.encounters }))
    .sort((a, b) => b.id - a.id);
}

const normalize = (text: string) => (text || "").trim().toLowerCase();

/**
 * The zones that match the search, each with the encounters that match. A zone whose own name
 * matches keeps all its encounters, so "savage" lists every savage tier.
 */
export function filterZones(zones: ZoneGroup[], query: string): ZoneGroup[] {
  const q = normalize(query);
  if (!q) {
    return zones;
  }
  const result: ZoneGroup[] = [];
  for (const zone of zones) {
    if (normalize(zone.name).includes(q)) {
      result.push(zone);
      continue;
    }
    const encounters = zone.encounters.filter(e => normalize(e.name).includes(q));
    if (encounters.length) {
      result.push({ ...zone, encounters });
    }
  }
  return result;
}

export function findEncounter(zones: ZoneGroup[], id: number): { zone: ZoneGroup; encounter: Encounter } | null {
  for (const zone of zones) {
    const encounter = zone.encounters.find(e => e.id === id);
    if (encounter) {
      return { zone, encounter };
    }
  }
  return null;
}

/** A template of an encounter, as the dialog lists it. */
export interface TemplateRow {
  id: string;
  name: string;
  owner: string;
  /** Made by the user who is signed in: only they can save over it. */
  mine: boolean;
  canRemove: boolean;
  /** The template the plan was loaded from or last saved to. */
  inPlan: boolean;
  /** Null when the server does not know when the template was last saved. */
  modified: Date | null;
}

/** The server sends the year 1 for a template saved before dates were kept. */
function knownDate(value: Date | string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return isNaN(date.valueOf()) || date.getFullYear() < 2000 ? null : date;
}

export const sameId = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * The templates in the order they are listed: the plan's own, then the user's, then the most
 * recently saved.
 */
export function toTemplateRows(
  entries: IBossSearchEntry[] | null | undefined,
  username: string | null | undefined,
  planTemplateId: string | null | undefined
): TemplateRow[] {
  const rank = (row: TemplateRow) => (row.inPlan ? 0 : row.mine ? 1 : 2);
  return (entries || [])
    .filter(e => e && e.id)
    .map(e => ({
      id: e.id,
      name: e.name || "",
      owner: e.owner || "",
      mine: !!username && e.owner === username,
      canRemove: !!e.canRemove,
      inPlan: sameId(e.id, planTemplateId),
      modified: knownDate(e.modifiedDate) || knownDate(e.createDate),
    }))
    .sort((a, b) =>
      rank(a) - rank(b) ||
      (b.modified ? b.modified.valueOf() : 0) - (a.modified ? a.modified.valueOf() : 0) ||
      a.name.localeCompare(b.name));
}

/** The templates whose name or owner matches the search. */
export function filterTemplates(rows: TemplateRow[], query: string): TemplateRow[] {
  const q = normalize(query);
  return q ? rows.filter(r => normalize(r.name).includes(q) || normalize(r.owner).includes(q)) : rows;
}

/** An item of the preview timeline: the fields of a vis-timeline item that the preview uses. */
export interface PreviewItem {
  id: string;
  content: string;
  start: Date;
  end?: Date;
  type: "box" | "background";
  className: string;
  style?: string;
}

export interface TemplatePreview {
  items: PreviewItem[];
  attacks: number;
  phases: number;
  /** The time of the last attack as "mm:ss", or null for a template without attacks. */
  lastAttack: string | null;
}

/**
 * A colour as a template may store it: a name, a hex value or an rgb()/hsl() function.
 * Templates are written by other users and the colour ends up in a style attribute, so anything
 * else, such as a second declaration or a url(), is refused.
 */
export function safeColor(color: unknown): string | null {
  if (typeof color !== "string") {
    return null;
  }
  const value = color.trim();
  return /^(#[0-9a-f]{3,8}|[a-z]{1,30}|(rgb|hsl)a?\([\d\s.,%\/]{1,60}\))$/i.test(value) ? value : null;
}

/** The class of a damage type: only a type the plan knows names one. */
function damageClass(type: unknown): string {
  return typeof type === "number" && typeof DamageType[type] === "string" ? DamageType[type] : "";
}

/** The colour of an attack is a class name: letters only. */
function safeClass(name: unknown): string {
  return typeof name === "string" && /^[a-z]{1,30}$/i.test(name) ? name : "";
}

interface StoredTemplate {
  attacks?: { ability?: IBossAbility }[];
  downTimes?: { start?: string; end?: string; color?: string }[];
}

/**
 * What the preview shows of a template: its attacks and phases as timeline items, and their
 * numbers. Throws when the data is not a template.
 *
 * The items get ids of their own: two attacks stored under one id would make the timeline refuse both.
 */
export function toPreview(data: string): TemplatePreview {
  const stored = JSON.parse(data) as StoredTemplate | null;
  if (!stored || typeof stored !== "object") {
    throw new Error("Not a boss template");
  }

  const items: PreviewItem[] = [];
  let last: Date | null = null;

  for (const entry of Array.isArray(stored.attacks) ? stored.attacks : []) {
    const attack = entry && entry.ability;
    if (!attack || typeof attack.offset !== "string") {
      continue;
    }
    const start = Utils.getDateFromOffset(attack.offset);
    if (isNaN(start.valueOf())) {
      continue;
    }
    if (!last || start > last) {
      last = start;
    }
    items.push({
      id: "attack" + items.length,
      content: `<div><div class='marker'></div><div class='name'>${Utils.escapeHtml(attack.name || "")}</div></div>`,
      start,
      type: "box",
      className: ["bossAttack", damageClass(attack.type), safeClass(attack.color)].filter(c => c).join(" "),
    });
  }
  const attacks = items.length;

  for (const phase of Array.isArray(stored.downTimes) ? stored.downTimes : []) {
    if (!phase || typeof phase.start !== "string" || typeof phase.end !== "string") {
      continue;
    }
    const start = Utils.getDateFromOffset(phase.start);
    const end = Utils.getDateFromOffset(phase.end);
    if (isNaN(start.valueOf()) || isNaN(end.valueOf())) {
      continue;
    }
    const color = safeColor(phase.color);
    items.push({
      id: "phase" + (items.length - attacks),
      content: "",
      start,
      end,
      type: "background",
      className: "downtime",
      ...(color ? { style: "background-color:" + color } : {}),
    });
  }

  return {
    items,
    attacks,
    phases: items.length - attacks,
    lastAttack: last ? Utils.formatTime(last) : null,
  };
}
