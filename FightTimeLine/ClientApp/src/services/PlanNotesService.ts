import { Injectable } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { DialogService } from "./DialogService";
import { LocalStorageService } from "./LocalStorageService";

/** The plans this device remembers the notes of, at most. */
export const READ_NOTES_MAX = 200;
const KEY = "notes_read";

/** Which notes this device read: the plan's id and the hash of the text, the plan read last at the end. */
type ReadNotes = [planId: string, hash: string][];

/** The notes being written: the text as it is typed, and the notes it was started from. */
export interface NotesDraft {
  text: string;
  base: string;
}

/** A short hash of a text (FNV-1a) with its length: it only tells whether the text is another one. */
export function notesHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return text.length.toString(36) + "-" + (hash >>> 0).toString(36);
}

/**
 * What the page of a plan, its Notes button and the notes in the side panel share: whose notes
 * they are and whether they can be changed here (the page says both), the text being written,
 * and which notes this device has read.
 */
@Injectable({ providedIn: "root" })
export class PlanNotesService {
  /** The id of the plan that is open; "" for none. Set by its page. */
  planId: () => string = () => "";
  /** Whether the page lets the user change the plan: not a view-only one, and not on a phone. Set by it. */
  canChange: () => boolean = () => false;
  /** The notes being written; null while they are only read. */
  draft: NotesDraft | null = null;

  /** What the storage has, read once: the button asks with every drawing of the page. */
  private entries: ReadNotes | undefined;
  private hashed = { text: "", hash: notesHash("") };
  private asking: Promise<boolean> | undefined;

  constructor(private storage: LocalStorageService, private dialogs: DialogService) {}

  // ---- the text being written

  /** Something was typed that is not saved. */
  get unsaved(): boolean {
    return !!this.draft && this.draft.text !== this.draft.base;
  }

  /** Whether what is being written can go: asks when it is not saved, and forgets it on a yes. */
  leave(): Promise<boolean> {
    if (!this.unsaved) {
      this.draft = null;
      return Promise.resolve(true);
    }
    this.asking ??= this.dialogs
      .confirm(marker("notes.leave.title"), marker("notes.leave.content"), marker("notes.leave.ok"))
      .then((ok) => {
        if (ok) {
          this.draft = null;
        }
        return ok;
      })
      .finally(() => (this.asking = undefined));
    return this.asking;
  }

  /** The page of the plan is gone. */
  closed(): void {
    this.planId = () => "";
    this.canChange = () => false;
    this.draft = null;
  }

  // ---- what this device has read

  /** This device read notes of the plan, these or older ones. */
  get known(): boolean {
    return !!this.readHash(this.planId());
  }

  /** This device read this text as the notes of the plan. */
  isRead(text: string): boolean {
    return this.readHash(this.planId()) === this.hashOf(text);
  }

  /** The text was shown as the notes of the plan, or written here. */
  markRead(text: string): void {
    this.keep(this.planId(), this.hashOf(text));
  }

  /** The plan goes on under another id, saved the first time or as a copy: what was read of it counts there too. */
  carry(from: string, to: string): void {
    const hash = this.readHash(from);
    if (hash && !same(from, to)) {
      this.keep(to, hash);
    }
  }

  private keep(planId: string, hash: string): void {
    if (!planId || (this.entries && this.readHash(planId) === hash && same(this.entries[this.entries.length - 1][0], planId))) {
      return;
    }
    // read again: another tab may have added to it
    const others = this.read().filter(([id]) => !same(id, planId));
    this.entries = [...others, [planId.toLowerCase(), hash] as [string, string]].slice(-READ_NOTES_MAX);
    this.storage.setObject(KEY, this.entries);
  }

  private readHash(planId: string): string | undefined {
    if (!planId) {
      return undefined;
    }
    this.entries ??= this.read();
    return this.entries.find(([id]) => same(id, planId))?.[1];
  }

  private read(): ReadNotes {
    const stored = this.storage.getObject<unknown>(KEY);
    return Array.isArray(stored)
      ? stored.filter((it): it is [string, string] => Array.isArray(it) && typeof it[0] === "string" && typeof it[1] === "string")
      : [];
  }

  private hashOf(text: string): string {
    if (this.hashed.text !== text) {
      this.hashed = { text, hash: notesHash(text) };
    }
    return this.hashed.hash;
  }
}

/** The server writes an id in capitals or not. */
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
