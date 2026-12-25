import { defaultView } from "./Models";
import { canonical } from "./PlanVersionDiff";
import type { IPlanSummary } from "./PlanSummary";
import type { IBossSerializeData, IFightSerializeData, IJobSerializeData } from "./SerializeController";

/*
 * Published plans: the copies of plans their owners put on the page everyone can open (/gallery).
 * A published plan is a frozen copy under a link of its own: nobody changes it, and its owner
 * updates it from the plan or unpublishes it. The server keeps them; here is what a copy holds,
 * what is sent with it, and how the page's filters are written in its address.
 */

/** A published plan, as it is for the user who asks. */
export interface PublishedPlan {
  /** The copy's own id: it opens at /<id> like a plan. The id of the plan it was made from is not told. */
  id: string;
  title: string;
  description: string | null;
  /** The owner's account name. */
  owner: string;
  /** The FFLogs id of the encounter. */
  reference: number;
  fightName: string;
  /** Jobs and role slots by name, in the order of the plan. */
  jobs: string[];
  level: number;
  attacks: number;
  /** Seconds from the pull to the last boss attack. */
  length: number;
  likes: number;
  /** False for a visitor. */
  liked: boolean;
  /** False for a visitor. */
  bookmarked: boolean;
  /** Bookmarked, and updated after the user last opened it. */
  updatedSince: boolean;
  /** As the server sends it, an ISO date: when it was first published. */
  published: string;
  /** The last Publish or Update. */
  modified: string;
  /** The user is its owner. */
  mine: boolean;
  /** The user is its owner or an administrator. */
  canRemove: boolean;
  /** Set when a moderator removed it: only its owner and administrators still see it. */
  removed: { reason: string; date: string } | null;
}

export interface GalleryPage {
  items: PublishedPlan[];
  total: number;
  /** From 0. */
  page: number;
  pageSize: number;
}

/** A fight that has published plans, and how many. */
export interface GalleryFight {
  reference: number;
  name: string;
  count: number;
}

/** What Publish and Update send. */
export interface PublishRequest {
  /** The id of the plan the copy is made from. */
  fight: string;
  title: string;
  description: string | null;
  reference: number;
  fightName: string;
  jobs: string[];
  level: number;
  attacks: number;
  length: number;
  /** The copy: the plan's saved data without what `publishedCopy` leaves out. */
  data: string;
}

/** What the server takes: checked here first, to say it before publishing. */
export const GALLERY_LIMITS = {
  title: 100,
  description: 500,
  /** Why a moderator removes a plan. */
  reason: 500,
  /** Why a plan is reported. */
  complaint: 1000,
  /** Bytes of a copy. */
  data: 8 * 1024 * 1024,
  /** Published plans of one account. */
  plans: 50,
} as const;

/** The address of the page. */
export const GALLERY_PATH = "/gallery";

// ---------------------------------------------------------------- the copy

/** The job without who plays it: no name, and no link to their gear set. The numbers of the stats stay. */
function anonymousJob(job: IJobSerializeData): IJobSerializeData {
  if (!job || typeof job !== "object") {
    return job;
  }
  const { actorName: _name, ...kept } = job;
  if (kept.stats && typeof kept.stats === "object" && "gear" in kept.stats) {
    const { gear: _gear, ...stats } = kept.stats;
    kept.stats = stats;
  }
  return kept;
}

/**
 * What is published of a plan: its saved data, as Save writes it, without
 * - the players' names and the links to their gear sets,
 * - the link of the FFLogs report it was imported from,
 * - the account name of who made its boss template,
 * - its place in the command log, which a copy does not have.
 * Everything else stays as it is, also what the user wrote: the plan's notes, and the notes of uses.
 * The data given is not changed.
 */
export function publishedCopy(data: IFightSerializeData): IFightSerializeData {
  const { importedFrom: _report, seq: _seq, own: _own, sessions: _sessions, ...kept } = data;
  const copy = kept as IFightSerializeData;
  if (Array.isArray(copy.jobs)) {
    // the jobs this version does not know are in the list too, as they were read
    copy.jobs = copy.jobs.map(anonymousJob);
  }
  if (copy.boss?.userName) {
    copy.boss = { ...copy.boss, userName: "" };
  }
  return copy;
}

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || value === "" || value === false
  || (typeof value === "object" && !Object.keys(value).length);

/** Without what says nothing: a value a plan has empty and one it does not have are the same. */
function withoutEmpty(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutEmpty);
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const entries = Object.entries(value).map(([k, v]) => [k, withoutEmpty(v)] as const);
  return Object.fromEntries(entries.filter(([, v]) => !isEmpty(v)));
}

/** The items whatever order they are listed in: they are told apart by what they hold. */
const inAnyOrder = (value: unknown): unknown =>
  Array.isArray(value) ? value.map((it) => canonical(withoutEmpty(it))).sort() : value;

const parsed = (json: unknown): unknown => {
  try {
    return typeof json === "string" ? JSON.parse(json) : json;
  } catch {
    return json;
  }
};

/** The copy as a text that is the same for the same plan, however often it was opened and saved. */
function fingerprint(data: IFightSerializeData): string {
  const copy = publishedCopy(data);
  const jobs = Array.isArray(copy.jobs) ? [...copy.jobs] : [];
  const attacks = copy.filter?.attacks;
  const boss = parsed(copy.boss?.data) as Partial<IBossSerializeData> | undefined;
  return canonical(withoutEmpty({
    ...copy,
    // the orders of the rows are a counter of the page that saved them: only how they sort counts
    jobs: jobs.sort((a, b) => (a?.order || 0) - (b?.order || 0)).map((j, i) => ({ ...j, order: i + 1 })),
    abilities: inAnyOrder((copy.abilities || []).map((a) => ({ ...a, settings: parsed(a?.settings) }))),
    stances: inAnyOrder(copy.stances),
    abilityMaps: inAnyOrder(copy.abilityMaps),
    boss: copy.boss && {
      ...copy.boss,
      data: { attacks: inAnyOrder(boss?.attacks), downTimes: inAnyOrder(boss?.downTimes) },
    },
    // a plan saved before a View option existed opens with the option at its default
    view: { ...defaultView(), ...copy.view },
    filter: attacks
      ? { ...copy.filter, attacks: { ...attacks, tags: inAnyOrder(attacks.tags), sources: inAnyOrder(attacks.sources) } }
      : copy.filter,
  }));
}

/** Whether publishing the plan as it is now would change the published copy. */
export function changedSincePublished(plan: IFightSerializeData, copy: IFightSerializeData): boolean {
  return fingerprint(plan) !== fingerprint(copy);
}

/** What the user types in the Publish dialog. */
export interface PublishForm {
  title: string;
  description: string;
  reference: number;
  fightName: string;
}

/** The plan as it is published: its saved data and what it holds in a few words. */
export interface PublishSource {
  /** The plan's id. */
  fight: string;
  data: IFightSerializeData;
  summary: IPlanSummary;
}

export function publishRequest(form: PublishForm, plan: PublishSource): PublishRequest {
  const { data, summary } = plan;
  const known = new Set(summary.jobs || []);
  return {
    fight: plan.fight,
    title: form.title.trim(),
    description: form.description.trim() || null,
    reference: form.reference,
    fightName: form.fightName,
    // in the order of the rows, which the user can change; a job this version does not know has no icon to show
    jobs: [...(data.jobs || [])]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((j) => j.name)
      .filter((name) => known.has(name)),
    level: data.level || 100,
    attacks: summary.attacks || 0,
    length: summary.length || 0,
    data: JSON.stringify(publishedCopy(data)),
  };
}

/** Whether the copy is larger than the server takes. */
export function tooLargeToPublish(request: Pick<PublishRequest, "data">): boolean {
  const { data } = request;
  // a letter is up to 3 bytes: a short text is not counted
  return data.length > GALLERY_LIMITS.data
    || (data.length * 3 > GALLERY_LIMITS.data && new Blob([data]).size > GALLERY_LIMITS.data);
}

/** Why a plan was not published, updated or unpublished. */
export type PublishFailure =
  | "title" | "description" | "fight" | "jobs" | "data"
  | "limit" | "removed" | "tooLarge" | "notOwner" | "notSaved" | "signedOut" | "failed";

const REFUSED_FIELDS: readonly PublishFailure[] = ["title", "description", "fight", "jobs", "data"];

export function publishFailureOf(error: unknown): PublishFailure {
  const { status, error: body } = (error || {}) as { status?: number; error?: { error?: unknown } };
  const said = body?.error as PublishFailure;
  switch (status) {
    case 400:
      return REFUSED_FIELDS.includes(said) ? said : "failed";
    case 401:
      return "signedOut";
    case 403:
      return "notOwner";
    case 404:
      return "notSaved";
    case 409:
      return said === "limit" || said === "removed" ? said : "failed";
    case 413:
      return "tooLarge";
    default:
      return "failed";
  }
}

// ---------------------------------------------------------------- the page's filters

/** Every published plan, those the user bookmarked, or their own. */
export type GalleryList = "all" | "bookmarked" | "mine";
/** Most likes first, or last updated first. */
export type GallerySort = "top" | "new";

/** What the page lists. */
export interface GalleryQuery {
  list: GalleryList;
  /** The FFLogs id of the encounter; 0 for all fights. */
  fight: number;
  /** The plan has every one of these jobs. */
  with: readonly string[];
  /** The plan has none of these jobs. */
  without: readonly string[];
  /** Text of the title or the owner's name. */
  q: string;
  sort: GallerySort;
}

export const DEFAULT_GALLERY_QUERY: GalleryQuery = { list: "all", fight: 0, with: [], without: [], q: "", sort: "top" };

/** The longest text searched for: a title is no longer. */
const MAX_SEARCH = GALLERY_LIMITS.title;

/**
 * The filters in the query of the page's address, such as "?fight=101&with=WAR,DRK". What is no
 * filter counts as not set: a link can be anybody's.
 * @param jobs the names of the jobs that can be filtered by; without them any name can
 */
export function parseGalleryQuery(search: string, jobs?: readonly string[]): GalleryQuery {
  const params = new URLSearchParams(search);
  const names = (key: string): string[] =>
    [...new Set((params.get(key) || "").split(",").map((n) => n.trim()))].filter((n) => n && (!jobs || jobs.includes(n)));
  const list = params.get("list");
  const fight = Number(params.get("fight"));
  const wanted = names("with");
  return {
    list: list === "bookmarked" || list === "mine" ? list : "all",
    fight: Number.isSafeInteger(fight) && fight > 0 ? fight : 0,
    with: wanted,
    without: names("without").filter((n) => !wanted.includes(n)),
    q: (params.get("q") || "").trim().slice(0, MAX_SEARCH),
    sort: params.get("sort") === "new" ? "new" : "top",
  };
}

/** The filters as the query of the page's address, without its "?"; what is not set is left out. */
export function formatGalleryQuery(query: GalleryQuery): string {
  const names = (list: readonly string[]) => list.map(encodeURIComponent).join(",");
  const parts: [string, string][] = [
    ["list", query.list === "all" ? "" : query.list],
    ["fight", query.fight ? String(query.fight) : ""],
    ["with", names(query.with)],
    ["without", names(query.without)],
    ["q", encodeURIComponent(query.q)],
    ["sort", query.sort === "top" ? "" : query.sort],
  ];
  return parts.filter(([, value]) => value).map(([key, value]) => key + "=" + value).join("&");
}

/** How a job filters the list: the plan has it, has it not, or either. */
export type JobFilterState = "with" | "without" | "any";

export function jobFilterState(query: GalleryQuery, job: string): JobFilterState {
  return query.with.includes(job) ? "with" : query.without.includes(job) ? "without" : "any";
}

/** The filters after a click on the job: with it, then without it, then neither. */
export function cycleJobFilter(query: GalleryQuery, job: string): GalleryQuery {
  const others = (list: readonly string[]) => list.filter((n) => n !== job);
  switch (jobFilterState(query, job)) {
    case "any":
      return { ...query, with: [...query.with, job] };
    case "with":
      return { ...query, with: others(query.with), without: [...query.without, job] };
    default:
      return { ...query, without: others(query.without) };
  }
}

/** Whether the list is narrowed; which list it is and its order do not narrow it. */
export function hasGalleryFilters(query: GalleryQuery): boolean {
  return !!(query.fight || query.with.length || query.without.length || query.q);
}
