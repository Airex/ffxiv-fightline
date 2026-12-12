import {
  catalogAttacksOf,
  IAttackCatalog,
  IAttackCatalogSummary,
  ICatalogAttack,
} from "../../core/AttackCatalogs";
import { AttackSequence, CatalogSequence, catalogSequenceOf } from "../../core/AttackSequences";
import { IBossAbility } from "../../core/Models";

/** What the catalogs dialog is opened with. */
export interface AttackCatalogsData {
  /** The plan's boss, the id of its encounter; 0 for a plan that has none yet. */
  bossRef: number;
  /** The plan's boss attacks: a catalog is made from them, and one takes those it lacks. */
  planAttacks: readonly IBossAbility[];
  /** The plan's sequences of attacks: a catalog made from the plan carries them, and one takes those it lacks. */
  planSequences: readonly AttackSequence[];
  /** The plan was made from a report that is not public on FFLogs: publishing its attacks asks first. */
  fromPrivateReport: boolean;
  /** Tells the plan its boss, for a plan that had none: catalogs are kept by boss. */
  setBoss(ref: number): void;
}

/** A catalog of the boss, as the dialog lists it. */
export interface CatalogRow {
  id: string;
  name: string;
  owner: string;
  /** Made by the user who is signed in: only they can change it. */
  mine: boolean;
  canRemove: boolean;
  isPrivate: boolean;
  attackCount: number;
  sequenceCount: number;
  /** Its attacks are offered where an attack is added. */
  picked: boolean;
}

/** The catalogs in the order they are listed: the user's own, then the others, each by name. */
export function toCatalogRows(
  summaries: readonly IAttackCatalogSummary[] | null | undefined,
  picked: readonly string[]
): CatalogRow[] {
  return (summaries || [])
    .filter((s) => s && s.id)
    .map((s) => ({
      id: s.id,
      name: s.name || "",
      owner: s.owner || "",
      mine: !!s.mine,
      canRemove: !!s.canRemove,
      isPrivate: !!s.isPrivate,
      attackCount: s.attackCount || 0,
      sequenceCount: s.sequenceCount || 0,
      picked: picked.includes(s.id),
    }))
    .sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

const normalize = (text: string) => (text || "").trim().toLowerCase();

/** The catalogs whose name or owner matches the search. */
export function filterCatalogs(rows: readonly CatalogRow[], query: string): CatalogRow[] {
  const q = normalize(query);
  return q ? rows.filter((r) => normalize(r.name).includes(q) || normalize(r.owner).includes(q)) : [...rows];
}

/** A name none of the others has: the name itself, or with the first number from 2 that is free. */
export function uniqueName(name: string, existing: readonly string[]): string {
  const taken = new Set(existing.map(normalize));
  const base = name.trim();
  if (!taken.has(normalize(base))) {
    return base;
  }
  for (let n = 2; ; n++) {
    const candidate = `${base} ${n}`;
    if (!taken.has(normalize(candidate))) {
      return candidate;
    }
  }
}

/** A catalog as the dialog shows and changes it. */
export interface CatalogDraft {
  /** None until it is saved the first time. */
  id?: string;
  name: string;
  isPrivate: boolean;
  owner: string;
  /** The user's own, or one they are about to save as theirs: it can be changed. */
  mine: boolean;
  attacks: ICatalogAttack[];
  sequences: CatalogSequence[];
}

export function draftOf(catalog: IAttackCatalog): CatalogDraft {
  return {
    id: catalog.id,
    name: catalog.name || "",
    isPrivate: !!catalog.isPrivate,
    owner: catalog.owner || "",
    mine: !!catalog.mine,
    attacks: [...(catalog.attacks || [])],
    sequences: [...(catalog.sequences || [])],
  };
}

/**
 * A catalog of the plan's attacks and sequences, not saved yet. It starts private: making it
 * public is a choice, as it shows the user's name to everyone.
 */
export function draftFromPlan(
  bossName: string,
  existing: readonly string[],
  attacks: readonly IBossAbility[],
  sequences: readonly AttackSequence[] = []
): CatalogDraft {
  return {
    name: uniqueName(bossName.trim(), existing),
    isPrivate: true,
    owner: "",
    mine: true,
    attacks: catalogAttacksOf(attacks),
    sequences: sequences.map(catalogSequenceOf),
  };
}

/** A copy of somebody's catalog for the user to keep and change: their own, private, not saved yet. */
export function copyOf(draft: CatalogDraft, existing: readonly string[]): CatalogDraft {
  return {
    name: uniqueName(draft.name, existing),
    isPrivate: true,
    owner: "",
    mine: true,
    attacks: [...draft.attacks],
    sequences: [...draft.sequences],
  };
}

/** Whether two drafts would be saved the same. */
export function sameDraft(a: CatalogDraft | null, b: CatalogDraft | null): boolean {
  if (!a || !b) {
    return a === b;
  }
  return (
    a.name.trim() === b.name.trim() &&
    a.isPrivate === b.isPrivate &&
    JSON.stringify(a.attacks) === JSON.stringify(b.attacks) &&
    JSON.stringify(a.sequences) === JSON.stringify(b.sequences)
  );
}

export function toCatalog(draft: CatalogDraft, game: string, ref: number): IAttackCatalog {
  return {
    ...(draft.id ? { id: draft.id } : {}),
    name: draft.name.trim(),
    isPrivate: draft.isPrivate,
    game,
    ref,
    attacks: draft.attacks,
    sequences: draft.sequences,
  };
}

/** The problems the server names when it refuses a catalog (AttackCatalogRules), which the dialog has a text for. */
export const SERVER_PROBLEMS: readonly string[] = [
  "nameRequired",
  "nameTooLong",
  "attacksRequired",
  "tooManyAttacks",
  "attackNameRequired",
  "attackTooLong",
  "tooManyTags",
  "tooManyCatalogs",
  "tooManySequences",
  "sequenceNameRequired",
  "sequenceNameTooLong",
  "sequenceAttacksRequired",
  "sequenceTooLong",
];

/** What to say when a save failed: the server's reason when it gave one the dialog knows. */
export function saveProblem(error: { status?: number; error?: { problem?: unknown } } | null | undefined): string {
  if (error?.status === 401) {
    return "signIn";
  }
  const problem = error?.error?.problem;
  return error?.status === 400 && typeof problem === "string" && SERVER_PROBLEMS.includes(problem) ? problem : "failed";
}
