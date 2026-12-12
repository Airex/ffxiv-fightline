import { catalogAttackOf, catalogKey, ICatalogAttack } from "./AttackCatalogs";
import { attackKey, definitionOf, KnownAttack } from "./AttackLibrary";
import { IBossAbility } from "./Models";
import { startOffsetConst, Utils } from "./Utils";

/**
 * Sequences of boss attacks: a named run of attacks with the time between them, placed as one
 * unit wherever it comes in the fight ("Limit Cut", an adds phase). A plan keeps its own
 * sequences, and a catalog carries them to the other plans of the boss.
 */

/** An attack of a sequence: what it is, and how long after the first attack it comes. */
export interface SequenceAttack {
  /** Whole seconds after the first attack of the sequence; 0 for the first. */
  at: number;
  /** The attack without a time, as another one of it starts (see definitionOf). */
  attack: Omit<IBossAbility, "offset">;
}

/** A sequence of a plan. */
export interface AttackSequence {
  id: string;
  name: string;
  /** In the order of their time. */
  attacks: SequenceAttack[];
}

/** A sequence of a catalog: without the plan's players, and told apart by its name. */
export interface CatalogSequence {
  name: string;
  attacks: { at: number; attack: ICatalogAttack }[];
}

/** What a plan and the server accept: checked here first, to say it before saving. */
export const SEQUENCE_LIMITS = { name: 100, attacks: 100, sequences: 50 } as const;

/** The last second of the timeline: nothing is placed after it. */
export const LAST_SECOND = 59 * 60 + 59;

/** Seconds from the pull of a time of the plan. */
export const secondsOf = (offset: string): number =>
  Math.round((Utils.getDateFromOffset(offset || "00:00").valueOf() - startOffsetConst) / 1000);

/** The time of the plan that is the seconds from the pull. */
export const offsetOf = (seconds: number): IBossAbility["offset"] =>
  Utils.formatTime(new Date(startOffsetConst + seconds * 1000));

const byTime = (a: SequenceAttack, b: SequenceAttack) => a.at - b.at;

/**
 * The attacks as a sequence: in the order of their time, each as long after the first as it is
 * in the plan. Attacks without a name are left out.
 */
export function sequenceOf(id: string, name: string, attacks: readonly IBossAbility[]): AttackSequence {
  const named = attacks
    .filter((a) => (a.name || "").trim())
    .map((a) => ({ at: secondsOf(a.offset), attack: definitionOf(a) }))
    .sort(byTime);
  const first = named.length ? named[0].at : 0;
  return {
    id,
    name: (name || "").trim(),
    attacks: named.map((a) => ({ at: a.at - first, attack: a.attack })),
  };
}

/** How long the sequence takes, in seconds: from its first attack to its last. */
export function sequenceLength(sequence: { attacks: readonly { at: number }[] }): number {
  return sequence.attacks.reduce((max, a) => Math.max(max, a.at), 0);
}

/**
 * The attacks of the sequence with its first at the second of the plan. Those that would come
 * after the end of the timeline are left out and counted.
 */
export function placeSequence(
  sequence: { attacks: readonly SequenceAttack[] },
  start: number
): { attacks: IBossAbility[]; dropped: number } {
  const attacks: IBossAbility[] = [];
  let dropped = 0;
  sequence.attacks.forEach((a) => {
    const at = start + a.at;
    if (at < 0 || at > LAST_SECOND) {
      dropped++;
      return;
    }
    attacks.push({ ...Utils.clone(a.attack), offset: offsetOf(at) } as IBossAbility);
  });
  return { attacks, dropped };
}

export type SequenceProblem = "nameRequired" | "nameTooLong" | "attacksRequired" | "tooManyAttacks";

export function sequenceProblem(name: string, attacks: readonly unknown[]): SequenceProblem | null {
  const trimmed = (name || "").trim();
  if (!trimmed) {
    return "nameRequired";
  }
  if (trimmed.length > SEQUENCE_LIMITS.name) {
    return "nameTooLong";
  }
  if (!attacks.length) {
    return "attacksRequired";
  }
  return attacks.length > SEQUENCE_LIMITS.attacks ? "tooManyAttacks" : null;
}

/** The sequence of that name among those given, whatever its case; names tell sequences apart. */
export function sequenceNamed<T extends { name: string }>(sequences: readonly T[], name: string): T | undefined {
  const wanted = (name || "").trim().toLowerCase();
  return wanted ? sequences.find((s) => (s.name || "").trim().toLowerCase() === wanted) : undefined;
}

/**
 * The sequences with this one put in: in place of the one it has the id of, else in place of
 * the one that has its name, else at the end. A plan has each name once.
 */
export function withSequence(sequences: readonly AttackSequence[], sequence: AttackSequence): AttackSequence[] {
  const same = sequenceNamed(sequences, sequence.name);
  const own = sequences.find((s) => s.id === sequence.id);
  // whose place it takes; the other one of the two, if there is one, goes
  const anchor = own || same;
  if (!anchor) {
    return [...sequences, sequence];
  }
  return sequences.filter((s) => s === anchor || (s !== own && s !== same)).map((s) => (s === anchor ? sequence : s));
}

/**
 * What was saved as the sequences of a plan, read with care: a plan is written by whoever
 * edits it, and an older or a broken one must still open. What is not a sequence is dropped.
 */
export function normalizeSequences(value: unknown): AttackSequence[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: AttackSequence[] = [];
  const ids = new Set<string>();
  value.forEach((raw) => {
    const sequence = normalizeSequence(raw);
    if (sequence && !ids.has(sequence.id) && result.length < SEQUENCE_LIMITS.sequences) {
      ids.add(sequence.id);
      result.push(sequence);
    }
  });
  return result;
}

/** One sequence read with care; null when it is none. */
export function normalizeSequence(raw: unknown): AttackSequence | null {
  const value = raw as Partial<AttackSequence> | null;
  if (!value || typeof value !== "object" || typeof value.id !== "string" || !value.id) {
    return null;
  }
  const name = typeof value.name === "string" ? value.name.trim().slice(0, SEQUENCE_LIMITS.name) : "";
  const attacks = (Array.isArray(value.attacks) ? value.attacks : [])
    .filter(
      (a): a is SequenceAttack =>
        !!a && typeof a === "object" && !!a.attack && typeof a.attack === "object" &&
        typeof a.attack.name === "string" && !!a.attack.name.trim()
    )
    .map((a) => ({
      at: Number.isFinite(+a.at) ? Math.min(LAST_SECOND, Math.max(0, Math.round(+a.at))) : 0,
      attack: definitionOf({ ...a.attack, offset: "00:00" } as IBossAbility),
    }))
    .sort(byTime)
    .slice(0, SEQUENCE_LIMITS.attacks);
  if (!name || !attacks.length) {
    return null;
  }
  const first = attacks[0].at;
  return { id: value.id, name, attacks: attacks.map((a) => ({ at: a.at - first, attack: a.attack })) };
}

// ---------------------------------------------------------------- sequences and catalogs

/**
 * The sequence as a catalog keeps it: its name and its attacks, each without the plan's
 * players (see catalogAttackOf).
 */
export function catalogSequenceOf(sequence: { name: string; attacks: readonly SequenceAttack[] }): CatalogSequence {
  return {
    name: (sequence.name || "").trim(),
    attacks: sequence.attacks
      .map((a) => ({ at: a.at, attack: catalogAttackOf({ ...a.attack, offset: "00:00" } as IBossAbility) }))
      .sort(byTime),
  };
}

/** What a sequence is, whatever it is called: its attacks and the time between them. */
export function sequenceKey(sequence: { attacks: readonly { at: number; attack: ICatalogAttack }[] }): string {
  return JSON.stringify(sequence.attacks.map((a) => [a.at, catalogKey(a.attack)]));
}

/**
 * The catalog's sequences with this one put in, in place of the one that has its name or at
 * the end: a catalog has each name once.
 */
export function withCatalogSequence(sequences: readonly CatalogSequence[], sequence: CatalogSequence): CatalogSequence[] {
  const same = sequenceNamed(sequences, sequence.name);
  return same ? sequences.map((s) => (s === same ? sequence : s)) : [...sequences, sequence];
}

/** The sequences the catalog does not have yet, of those given: by name and by what they are. */
export function missingSequences(catalog: readonly CatalogSequence[], sequences: readonly CatalogSequence[]): CatalogSequence[] {
  const has = new Set(catalog.map(sequenceKey));
  return sequences.filter((s) => !has.has(sequenceKey(s)) && !sequenceNamed(catalog, s.name));
}

/** A catalog whose sequences are offered where one is placed. */
export interface SequenceSource {
  id: string;
  name: string;
  sequences?: readonly CatalogSequence[];
}

/** A sequence as the palette offers it: one of the plan, or one of a catalog. */
export interface KnownSequence {
  /** Tells the entries apart, and from the attacks of the palette. */
  key: string;
  name: string;
  sequence: AttackSequence;
  /** The catalog the sequence is offered from, for one the plan does not have. */
  catalog?: string;
}

/** What the Stamp tool adds: one known attack, or a sequence. Both are told apart by their key. */
export type Stampable = KnownAttack | KnownSequence;

export const isKnownSequence = (stampable: Stampable | null | undefined): stampable is KnownSequence =>
  !!stampable && "sequence" in stampable;

const planKey = (id: string): string => "sequence:" + id;

/**
 * The plan's sequences by name, then those of the catalogs that the plan does not have: one
 * that is the same run of attacks as a sequence of the plan, or as one already offered, is
 * left out.
 */
export function knownSequences(plan: readonly AttackSequence[], sources: readonly SequenceSource[]): KnownSequence[] {
  const own = plan
    .map((sequence) => ({ key: planKey(sequence.id), name: sequence.name, sequence }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const taken = new Set(plan.map((s) => sequenceKey(catalogSequenceOf(s))));
  const added: KnownSequence[] = [];
  sources.forEach((source) =>
    (source.sequences || []).forEach((sequence, index) => {
      const key = sequenceKey(sequence);
      if (!sequence.attacks.length || taken.has(key)) {
        return;
      }
      taken.add(key);
      const id = `${source.id}:${index}`;
      added.push({
        key: planKey(id),
        name: sequence.name,
        sequence: { id, name: sequence.name, attacks: sequence.attacks.map((a) => ({ at: a.at, attack: a.attack })) },
        catalog: source.name,
      });
    })
  );
  added.sort((a, b) => a.name.localeCompare(b.name));
  return [...own, ...added];
}

/**
 * The sequences whose name fits what is typed, the best fit first: the name starts with it,
 * then a word of the name does, then the name has it somewhere. Nothing typed offers the
 * first ones as they are listed.
 */
export function suggestSequences(known: readonly KnownSequence[], text: string, limit = 3): KnownSequence[] {
  const t = (text || "").trim().toLowerCase();
  if (!t) {
    return known.slice(0, limit);
  }
  const rank = (k: KnownSequence): number => {
    const name = k.name.toLowerCase();
    if (name.startsWith(t)) {
      return 0;
    }
    if (name.split(/[\s\-_/:.,()]+/).some((word) => word.startsWith(t))) {
      return 1;
    }
    return name.includes(t) ? 2 : -1;
  };
  return known
    .map((k, i) => ({ k, i, r: rank(k) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.k);
}

/** The damage types of the sequence's attacks in their order: what a list shows of it at a glance. */
export function sequenceTypes(sequence: { attacks: readonly SequenceAttack[] }): (number | undefined)[] {
  return sequence.attacks.map((a) => a.attack.type);
}

/** Whether both are the same: the same name, and the same attacks with all their values at the same times. */
export function sameSequence(a: AttackSequence, b: AttackSequence): boolean {
  const body = (s: AttackSequence) =>
    JSON.stringify([
      s.name,
      s.attacks.map((x) => [x.at, attackKey({ ...x.attack, offset: "00:00" } as IBossAbility), definitionOf({ ...x.attack, offset: "00:00" } as IBossAbility)]),
    ]);
  return body(a) === body(b);
}
