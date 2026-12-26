import { canonical } from "./PlanVersionDiff";
import { isObject, isPublishedId } from "./Rotation/library";
import type { RotationDoc } from "./Rotation/model";

/*
 * Published rotations: the copies of rotations their owners put on the page everyone can open
 * (/rotations). A published rotation is a frozen copy with a page of its own, /rotations/<id>,
 * which shows how it works; the planner opens it at /rotation#p=<id>. Nobody changes it, and its
 * owner updates it from the rotation planner or unpublishes it. The server keeps them; here is
 * what a copy holds, how the row of icons it is shown with is written, and how the page's
 * filters are written in its address.
 *
 * The page that lists them loads this, so nothing of the planner (its model, simulation and jobs)
 * is imported here but its types.
 */

/** A published rotation, as it is for the user who asks. */
export interface PublishedRotation {
  /** 32 hex digits: its page is /rotations/<id>, and the planner opens it at /rotation#p=<id>. */
  id: string;
  title: string;
  description: string | null;
  /** The owner's account name. */
  owner: string;
  /** The job's abbreviation, such as "DRK". */
  job: string;
  level: number;
  /** The first of its abilities as text, for the row of icons: `parsePreview`. */
  preview: string;
  /** Potency a second, as its owner set the rotation. The server cannot check it: nothing is ordered by it. */
  pps: number;
  /** The recast of a GCD in hundredths of a second: 250. */
  gcd: number;
  /** Seconds of the opener; of the whole rotation when it has no loop. */
  opener: number;
  /** Seconds of one pass of the loop; 0 without a loop. */
  loop: number;
  /** Party buffs are counted in its potency. */
  buffs: boolean;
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

export interface RotationGalleryPage {
  items: PublishedRotation[];
  total: number;
  /** From 0. */
  page: number;
  pageSize: number;
}

/** A job that has published rotations, and how many. */
export interface RotationJobCount {
  job: string;
  count: number;
}

/** A published rotation with the rotation itself, as JSON. */
export interface PublishedRotationData {
  rotation: PublishedRotation;
  data: string;
}

/** What Publish and Update send. */
export interface PublishRotationRequest {
  /** The published rotation to put this one in place of; null for a new one. */
  id: string | null;
  title: string;
  description: string | null;
  job: string;
  level: number;
  /** The copy: `publishedRotationCopy` as JSON. */
  data: string;
  preview: string;
  pps: number;
  gcd: number;
  opener: number;
  loop: number;
  buffs: boolean;
}

/** What the server takes: checked here first, to say it before publishing. */
export const ROTATION_GALLERY_LIMITS = {
  title: 80,
  description: 500,
  /** Why a moderator removes a rotation. */
  reason: 500,
  /** Why a rotation is reported. */
  complaint: 1000,
  /** Bytes of a copy. */
  data: 512 * 1024,
  /** Published rotations of one account. */
  rotations: 50,
} as const;

/** The address of the page. */
export const ROTATION_GALLERY_PATH = "/rotations";

/** The link of a published rotation: its page. */
export const publishedRotationLink = (id: string, origin: string): string => `${origin}${ROTATION_GALLERY_PATH}/${id}`;

/** The id of the published rotation an address of the planner names after "#", or null. */
export function publishedIdOf(hash: string): string | null {
  const id = /[#&]p=([^&]*)/.exec(hash || "")?.[1];
  return isPublishedId(id) ? id : null;
}

// ---------------------------------------------------------------- the preview

/** What a rotation starts with, in the order it is used: the icons its row or card shows. */
export interface RotationPreview {
  /** What is used before the pull, `at` in seconds before it (0 or less). */
  before: { icon: string; at: number; gcd: boolean }[];
  steps: { icon: string; gcd: boolean }[];
}

export const PREVIEW_LIMITS = { before: 20, steps: 90, text: 16000, icon: 160, earliest: -30 } as const;

/** Where the icons of the preview are: their paths are written without it. */
export const PREVIEW_ICONS = "/assets/images/ffhqicons/";

export const previewIconUrl = (icon: string): string => PREVIEW_ICONS + icon;

const ICON = /^[A-Za-z0-9%_.!~*'()-]+(?:\/[A-Za-z0-9%_.!~*'()-]+)*\.png$/;
/** A way up and out of the folder of icons, written plainly or encoded. */
const CLIMBS = /\.\.|%2e|%2f|%5c/i;

/** Whether a text is the path of an icon under PREVIEW_ICONS, and leads nowhere else. */
export const isPreviewIcon = (icon: unknown): icon is string =>
  typeof icon === "string" && icon.length <= PREVIEW_LIMITS.icon && ICON.test(icon) && !CLIMBS.test(icon);

const isKind = (kind: unknown): kind is 0 | 1 => kind === 0 || kind === 1;

/** The preview as the text that is published with a rotation. */
export function formatPreview(preview: RotationPreview): string {
  return JSON.stringify({
    v: 1,
    before: preview.before.map((s) => [s.icon, s.at, s.gcd ? 1 : 0]),
    steps: preview.steps.map((s) => [s.icon, s.gcd ? 1 : 0]),
  });
}

/**
 * The preview of a published rotation, or null when the text is not one. It is someone else's
 * data, whatever the server checked: anything the grammar does not name is refused as a whole.
 */
export function parsePreview(text: string): RotationPreview | null {
  if (typeof text !== "string" || text.length > PREVIEW_LIMITS.text) {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.v !== 1 || Object.keys(raw).length !== 3 || !Array.isArray(raw.before) || !Array.isArray(raw.steps)) {
    return null;
  }
  const before = raw.before as unknown[];
  const steps = raw.steps as unknown[];
  const fits = before.length <= PREVIEW_LIMITS.before && steps.length >= 1 && steps.length <= PREVIEW_LIMITS.steps
    && before.every((s) =>
      Array.isArray(s) && s.length === 3 && isPreviewIcon(s[0])
      && typeof s[1] === "number" && s[1] >= PREVIEW_LIMITS.earliest && s[1] <= 0 && isKind(s[2]))
    && steps.every((s) => Array.isArray(s) && s.length === 2 && isPreviewIcon(s[0]) && isKind(s[1]));
  return fits
    ? {
        before: (before as [string, number, number][]).map(([icon, at, kind]) => ({ icon, at, gcd: kind === 1 })),
        steps: (steps as [string, number][]).map(([icon, kind]) => ({ icon, gcd: kind === 1 })),
      }
    : null;
}

// ---------------------------------------------------------------- the copy

/**
 * What is published of a rotation: all of it under its title, without the link of the gear set
 * its stats came from and without the mark that it came from a private report. The numbers of the
 * stats stay. The rotation given is not changed.
 */
export function publishedRotationCopy(doc: RotationDoc, title: string): RotationDoc {
  const { fromPrivateReport: _private, ...kept } = doc;
  const { gear: _gear, ...settings } = doc.settings;
  return { ...kept, name: title.trim(), settings };
}

/**
 * Whether publishing the rotation now, under this title, would change the published copy.
 * A copy that cannot be read counts as changed.
 */
export function changedSincePublished(doc: RotationDoc, title: string, copyData: string): boolean {
  let copy: unknown;
  try {
    copy = JSON.parse(copyData);
  } catch {
    return true;
  }
  if (!isObject(copy) || !isObject(copy.settings) || typeof copy.name !== "string") {
    return true;
  }
  const published = copy as unknown as RotationDoc;
  return canonical(publishedRotationCopy(doc, title)) !== canonical(publishedRotationCopy(published, published.name));
}

/** Whether the copy is larger than the server takes. */
export function rotationTooLarge(request: Pick<PublishRotationRequest, "data">): boolean {
  return new Blob([request.data]).size > ROTATION_GALLERY_LIMITS.data;
}

/** Why a rotation was not published, updated or unpublished. */
export type PublishRotationFailure =
  | "title" | "description" | "job" | "data" | "preview"
  | "limit" | "removed" | "tooLarge" | "notOwner" | "gone" | "signedOut" | "failed";

const REFUSED_FIELDS: readonly PublishRotationFailure[] = ["title", "description", "job", "data", "preview"];

export function publishRotationFailureOf(error: unknown): PublishRotationFailure {
  const { status, error: body } = (error || {}) as { status?: number; error?: { error?: unknown } };
  const said = body?.error as PublishRotationFailure;
  switch (status) {
    case 400:
      return REFUSED_FIELDS.includes(said) ? said : "failed";
    case 401:
      return "signedOut";
    case 403:
      return "notOwner";
    case 404:
      return "gone";
    case 409:
      return said === "limit" || said === "removed" ? said : "failed";
    case 413:
      return "tooLarge";
    default:
      return "failed";
  }
}

// ---------------------------------------------------------------- the page's filters

/** Every published rotation, those the user bookmarked, or their own. */
export type RotationGalleryList = "all" | "bookmarked" | "mine";
/** Most likes first, or last updated first. */
export type RotationGallerySort = "top" | "new";

/** What the page lists. */
export interface RotationGalleryQuery {
  list: RotationGalleryList;
  /** A job's abbreviation; empty for all jobs. */
  job: string;
  /** Text of the title or the owner's name. */
  q: string;
  sort: RotationGallerySort;
}

export const DEFAULT_ROTATION_QUERY: RotationGalleryQuery = { list: "all", job: "", q: "", sort: "top" };

/**
 * The filters in the query of the page's address, such as "?job=DRK&sort=new". What is no filter
 * counts as not set: a link can be anybody's.
 */
export function parseRotationQuery(search: string): RotationGalleryQuery {
  const params = new URLSearchParams(search);
  const list = params.get("list");
  const job = params.get("job") || "";
  return {
    list: list === "bookmarked" || list === "mine" ? list : "all",
    job: /^[A-Z]{3}$/.test(job) ? job : "",
    // a title is no longer than this
    q: (params.get("q") || "").trim().slice(0, ROTATION_GALLERY_LIMITS.title),
    sort: params.get("sort") === "new" ? "new" : "top",
  };
}

/** The filters as the query of the page's address, without its "?"; what is not set is left out. */
export function formatRotationQuery(query: RotationGalleryQuery): string {
  const parts: [string, string][] = [
    ["job", query.job],
    ["list", query.list === "all" ? "" : query.list],
    ["q", encodeURIComponent(query.q)],
    ["sort", query.sort === "top" ? "" : query.sort],
  ];
  return parts.filter(([, value]) => value).map(([key, value]) => key + "=" + value).join("&");
}

/** Whether the list is narrowed; which list it is and its order do not narrow it. */
export function hasRotationFilters(query: RotationGalleryQuery): boolean {
  return !!(query.job || query.q);
}
