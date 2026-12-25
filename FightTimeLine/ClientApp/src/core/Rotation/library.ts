import type { RotationDoc } from "./model";

/*
  The rotations kept in this browser: the list, as it is read and written.

  Apart from `storage.ts` so that a page which only lists them (the home page) does not load the
  planner's model, party buffs and jobs with it. `storage.ts` passes all of this on.
*/

/** Where the rotations of this browser are kept. */
export const ROTATIONS_KEY = "rotations";

export const MAX_NAME = 80;

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const numberOr = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export interface SavedRotation {
  id: string;
  name: string;
  job: string;
  /** When it was last saved, in milliseconds since 1970. */
  modified: number;
  doc: RotationDoc;
  /** The id of the published rotation made from it. Known to this browser only: never in a link, a file or the published copy. */
  published?: string;
}

export interface RotationLibrary {
  version: 1;
  items: SavedRotation[];
}

/** The part of the local storage the list needs. */
export interface RotationStore {
  getObject<T>(key: string): T;
  setObject(key: string, value: object): void;
}

/** Whether a text is the id of a published rotation: 32 hex digits, as the server gives, or a GUID. */
export const isPublishedId = (id: unknown): id is string =>
  typeof id === "string" && /^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(id);

export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return c?.randomUUID ? c.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The list as stored, whatever is stored: an entry that cannot be read is left out. */
export function readLibrary(raw: unknown): RotationLibrary {
  if (!isObject(raw) || !Array.isArray(raw.items)) {
    return { version: 1, items: [] };
  }
  const items = raw.items
    .filter(isObject)
    .filter((i) => typeof i.id === "string" && typeof i.job === "string" && isObject(i.doc))
    .map((i) => ({
      id: i.id as string,
      name: typeof i.name === "string" ? i.name.slice(0, MAX_NAME) : "",
      job: i.job as string,
      modified: numberOr(i.modified, 0, 0, Number.MAX_SAFE_INTEGER),
      // cleaned against its job when it is opened
      doc: i.doc as unknown as RotationDoc,
      ...(isPublishedId(i.published) ? { published: i.published } : {}),
    }));
  return { version: 1, items };
}

export function loadLibrary(store: RotationStore): RotationLibrary {
  return readLibrary(store.getObject<unknown>(ROTATIONS_KEY));
}

export function saveLibrary(store: RotationStore, library: RotationLibrary): void {
  store.setObject(ROTATIONS_KEY, library);
}

/**
 * The list with `doc` saved under `id`: over the entry with that id, which keeps its mark of being
 * published, or as a new one. Newest first.
 */
export function withSaved(library: RotationLibrary, id: string, doc: RotationDoc, now = Date.now()): RotationLibrary {
  const published = library.items.find((i) => i.id === id)?.published;
  const item: SavedRotation = { id, name: doc.name, job: doc.job, modified: now, doc, ...(published ? { published } : {}) };
  return { version: 1, items: [item, ...library.items.filter((i) => i.id !== id)] };
}

export function withoutSaved(library: RotationLibrary, id: string): RotationLibrary {
  return { version: 1, items: library.items.filter((i) => i.id !== id) };
}

/** The list with the entry marked as published under the id, or with its mark taken away. Its place and time stay. */
export function withPublished(library: RotationLibrary, id: string, published: string | null): RotationLibrary {
  const items = library.items.map((item) => {
    if (item.id !== id) {
      return item;
    }
    const { published: _mark, ...kept } = item;
    return isPublishedId(published) ? { ...kept, published } : kept;
  });
  return { version: 1, items };
}
