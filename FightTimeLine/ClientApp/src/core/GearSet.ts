import { IJobStats, Role } from "./Models";
import type { JobDef, RotationStats } from "./Rotation/model";

/*
  Gear sets from xivgear.app.

  A player's stats can be taken from a gear set there. What is kept beside them is where they came
  from (`GearSource`), so the page can link to the set and take it again. The set itself comes
  through our own server (`XivGearService`): the browser never calls xivgear.
*/

/** The gear set some stats came from, kept with them. */
export interface GearSource {
  /** The sheet, as xivgear names it: "sl|uuid" (shared) or "bis|war|current" (the site's own). */
  page: string;
  /** The set's place in the sheet, its headings counted. */
  set: number;
  /** The set's name; a sheet can have several of one name, and some have none. */
  name: string;
  /** The stats were changed by hand since. */
  edited?: true;
}

/** A set of a sheet, as our server answers it. Food is counted in. */
export interface GearSet {
  index: number;
  name: string;
  /** The job's abbreviation. */
  job: string;
  level: number;
  stats: {
    weaponDamage: number;
    mainStat: number;
    determination: number;
    criticalHit: number;
    directHit: number;
    skillSpeed: number;
    spellSpeed: number;
    tenacity: number;
    hp: number;
  };
}

export interface GearSheet {
  page: string;
  name: string;
  sets: GearSet[];
}

/** The same pattern as the server's (`XivGearController`), which refuses any other page. */
const PAGE = /^(sl\|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|bis(\|[a-z0-9_-]{1,40}){2,4})$/;
const MAX_SET = 999;
const MAX_NAME = 100;
/** No link of xivgear is near this long. */
const MAX_LINK = 2000;

const HOSTS = ["xivgear.app", "www.xivgear.app", "share.xivgear.app"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A source from anything read from a link, a plan or the storage: those of strangers too. Undefined when it is not one. */
export function cleanGear(raw: unknown): GearSource | undefined {
  if (!isObject(raw) || typeof raw.page !== "string" || !PAGE.test(raw.page) || typeof raw.name !== "string") {
    return undefined;
  }
  if (typeof raw.set !== "number" || !Number.isInteger(raw.set) || raw.set < 0 || raw.set > MAX_SET) {
    return undefined;
  }
  return {
    page: raw.page,
    set: raw.set,
    name: raw.name.trim().slice(0, MAX_NAME).trim(),
    ...(raw.edited === true ? { edited: true as const } : {}),
  };
}

/** Whether two sources are the same; what is no source equals none. */
export function sameGear(a: unknown, b: unknown): boolean {
  return JSON.stringify(cleanGear(a)) === JSON.stringify(cleanGear(b));
}

/** The source once a stat was changed by hand; none stays none. A new object: the one given may be shared. */
export function editedGear(source: GearSource | undefined): GearSource | undefined {
  return source && { ...source, edited: true };
}

/** The set's page at xivgear, for a link to click; null for anything that is not a source. */
export function gearUrl(source: unknown): string | null {
  const gear = cleanGear(source);
  return gear ? `https://xivgear.app/?page=${encodeURIComponent(gear.page)}&onlySetIndex=${gear.set}` : null;
}

/** The sheet a link to xivgear is of, and the set when the link names one; null when the text is no such link. */
export function parseGearLink(text: string): { page: string; set?: number } | null {
  const trimmed = (text || "").trim();
  if (!trimmed || trimmed.length > MAX_LINK) {
    return null;
  }
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    // (host, not hostname: a port of its own is not xivgear)
    if (!["https:", "http:"].includes(url.protocol) || !HOSTS.includes(url.host)) {
      return null;
    }
    const page = pageOf(url)
      .toLowerCase()
      .replace(/^embed\|/, "");
    if (!PAGE.test(page)) {
      return null;
    }
    const set = url.searchParams.get("onlySetIndex") ?? url.searchParams.get("selectedIndex");
    return { page, ...(set !== null && /^\d{1,3}$/.test(set) ? { set: Number(set) } : {}) };
  } catch {
    // not an address, or one whose escapes cannot be read
    return null;
  }
}

/** The page an address names: "?page=", the old "#/sl/uuid", or "/share/uuid" of the share host. */
function pageOf(url: URL): string {
  const page = url.searchParams.get("page");
  if (page !== null) {
    return page;
  }
  const parts = (path: string) => path.split("/").filter((p) => p).map(decodeURIComponent);
  if (url.host === "share.xivgear.app") {
    const [share, id, ...rest] = parts(url.pathname);
    return share === "share" && id && !rest.length ? `sl|${id}` : "";
  }
  return parts(url.hash.replace(/^#/, "")).join("|");
}

/** The job's current best-in-slot sheet. Not every job has one. */
export function bisPage(job: string): string {
  return `bis|${job.toLowerCase()}|current`;
}

/** The sheet's sets for a job. */
export function setsFor(sheet: GearSheet, job: string): GearSet[] {
  return sheet.sets.filter((s) => s.job === job);
}

/**
 * The set a source names, in its sheet as it is now: at the same place when the name there is the
 * same, else the first of that name. Sheets are edited: sets move, and go.
 */
export function findSet(sets: readonly GearSet[], source: GearSource): GearSet | undefined {
  return sets.find((s) => s.index === source.set && s.name === source.name) ?? sets.find((s) => s.name === source.name);
}

/** The rotation planner's stats with those of a set. */
export function rotationStatsOf(set: GearSet, job: JobDef, now: RotationStats): RotationStats {
  const s = set.stats;
  return {
    ...now,
    weaponDamage: s.weaponDamage,
    mainStat: s.mainStat,
    determination: s.determination,
    criticalHit: s.criticalHit,
    directHit: s.directHit,
    speed: job.speed === "sks" ? s.skillSpeed : s.spellSpeed,
    tenacity: s.tenacity,
  };
}

/** A plan's stats with those of a set. Tenacity is a tank's: another job keeps what it had. */
export function planStatsOf(set: GearSet, role: Role, now: IJobStats): IJobStats {
  const s = set.stats;
  return {
    ...now,
    attackMagicPotency: s.mainStat,
    weaponDamage: s.weaponDamage,
    determination: s.determination,
    criticalHit: s.criticalHit,
    directHit: s.directHit,
    hp: s.hp,
    ...(role === Role.Tank ? { tenacity: s.tenacity } : {}),
  };
}
