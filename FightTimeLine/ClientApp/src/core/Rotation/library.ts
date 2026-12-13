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
    }));
  return { version: 1, items };
}

export function loadLibrary(store: RotationStore): RotationLibrary {
  return readLibrary(store.getObject<unknown>(ROTATIONS_KEY));
}

export function saveLibrary(store: RotationStore, library: RotationLibrary): void {
  store.setObject(ROTATIONS_KEY, library);
}

/** The list with `doc` saved under `id`: over the entry with that id, or as a new one. Newest first. */
export function withSaved(library: RotationLibrary, id: string, doc: RotationDoc, now = Date.now()): RotationLibrary {
  const item: SavedRotation = { id, name: doc.name, job: doc.job, modified: now, doc };
  return { version: 1, items: [item, ...library.items.filter((i) => i.id !== id)] };
}

export function withoutSaved(library: RotationLibrary, id: string): RotationLibrary {
  return { version: 1, items: library.items.filter((i) => i.id !== id) };
}
