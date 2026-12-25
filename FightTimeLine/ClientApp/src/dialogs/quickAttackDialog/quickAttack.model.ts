import { CatalogSource, withCatalogs } from "../../core/AttackCatalogs";
import { KnownAttack, knownAttacks, placeKnown, suggestAttacks } from "../../core/AttackLibrary";
import { AttackSequence, KnownSequence, suggestSequences } from "../../core/AttackSequences";
import type { PlanClock } from "../../core/Checkpoints";
import { AttackHit, tagsForHit } from "../../core/HitPattern";
import { DamageType, IBossAbility } from "../../core/Models";
import { HitPlayerOption, parseTime } from "../bossAttackDialog/bossAttack.model";

/** What the quick add box is opened with. */
export interface QuickAttackData {
  /** The time of the new attack, as mm:ss. */
  time: string;
  /** The plan's boss attacks: the box offers each of them once. */
  attacks: readonly IBossAbility[];
  /** The plan's players, to pick who a targeted or stack attack hits. */
  players: HitPlayerOption[];
  /**
   * The catalogs picked for the plan's boss, once they are read: their attacks are offered
   * after the plan's own, and their sequences after the plan's. The box opens without waiting
   * for them.
   */
  catalogs?: Promise<readonly CatalogSource[]>;
  /** The plan's sequences of attacks: the box offers them after the attacks. */
  sequences?: readonly AttackSequence[];
  /** The time since the checkpoint before the typed one, shown beside it; undefined without one. */
  sinceCheckpoint?: PlanClock["since"];
}

/**
 * What the box closes with; nothing when it was dismissed. An attack to add, or a sequence to
 * place with its first attack at the time.
 */
export type QuickAttackResult =
  | {
      attack: IBossAbility;
      /** The attack is not added yet: the attack dialog opens on it, for the fields the box has not. */
      more: boolean;
    }
  | { sequence: AttackSequence; offset: IBossAbility["offset"] };

/** A row of the list: an attack the plan has, a sequence, or the new attack with the name typed. */
export type QuickRow =
  | { kind: "known"; known: KnownAttack }
  | { kind: "sequence"; sequence: KnownSequence }
  | { kind: "new"; name: string };

/** How many attacks the box lists at once. */
export const QUICK_LIMIT = 8;
/** How many sequences it lists after them. */
export const SEQUENCE_LIMIT = 3;

/**
 * The rows for what is typed: the plan's attacks that fit, the sequences whose name fits, then
 * a new attack with that name. The new one is offered even when the plan has the name: an
 * attack can share its name with another and still differ from it. Nothing typed offers the
 * plan's attacks and the first sequences.
 */
export function quickRows(
  known: readonly KnownAttack[],
  text: string,
  limit = QUICK_LIMIT,
  sequences: readonly KnownSequence[] = []
): QuickRow[] {
  const name = (text || "").trim();
  const rows: QuickRow[] = suggestAttacks(known, name, limit).map((k) => ({ kind: "known", known: k }));
  suggestSequences(sequences, name, SEQUENCE_LIMIT).forEach((sequence) => rows.push({ kind: "sequence", sequence }));
  if (name) {
    rows.push({ kind: "new", name });
  }
  return rows;
}

/** What is asked for an attack the plan does not have yet. The attack dialog has the rest. */
export interface NewAttackForm {
  type: DamageType;
  hit: AttackHit;
  rawDamage: number | null;
}

export const emptyNewAttack = (): NewAttackForm => ({
  type: DamageType.Magical,
  hit: { pattern: "raidwide", targets: [] },
  rawDamage: null,
});

/** The attack a row stands for, at the time. A row of a sequence stands for no one attack: for a new one with its name. */
export function attackOf(row: QuickRow, time: string, form: NewAttackForm): IBossAbility {
  const offset = (parseTime(time) || time) as IBossAbility["offset"];
  if (row.kind === "known") {
    return placeKnown(row.known, offset);
  }
  const name = row.kind === "sequence" ? row.sequence.name : row.name;
  const targets = form.hit.pattern === "raidwide" ? [] : [...new Set(form.hit.targets)];
  const hit: AttackHit = { pattern: form.hit.pattern, targets };
  return {
    name,
    offset,
    type: form.type,
    tags: tagsForHit([], hit),
    hitPattern: hit.pattern,
    ...(targets.length ? { hitTargets: targets } : {}),
    ...(typeof form.rawDamage === "number" && form.rawDamage > 0 ? { rawDamage: Math.round(form.rawDamage) } : {}),
  };
}

/**
 * The attacks the box offers for the time: the plan's own, as they are then (for a time that
 * is not one, as at the end), then those of the catalogs that the plan does not have.
 */
export function knownAt(attacks: readonly IBossAbility[], time: string, catalogs: readonly CatalogSource[] = []): KnownAttack[] {
  return withCatalogs(knownAttacks(attacks, parseTime(time) || undefined), catalogs);
}
