import { formatSeconds, parseSeconds } from "../../core/AttackRepeat";
import {
  AttackSequence,
  LAST_SECOND,
  SequenceAttack,
  sequenceNamed,
  sequenceProblem,
  SequenceProblem,
  SEQUENCE_LIMITS,
} from "../../core/AttackSequences";

/** An attack as a sequence keeps it: without a time. */
export type SequenceDefinition = SequenceAttack["attack"];

/** What the dialog of a sequence is opened with. */
export interface AttackSequenceData {
  sequence: AttackSequence;
  /** The sequence is not kept yet: the dialog names it. */
  isNew: boolean;
  /** The other sequences of the plan, or of the catalog: a name one of them has replaces it. */
  others: readonly { name: string }[];
  /** Whether one more sequence can be kept there. Without room, a new one only replaces another. */
  room: boolean;
  /** The plan's players, to name who an attack hits; none for a sequence of a catalog. */
  players: readonly { id: string; name: string }[];
  /**
   * Opens the attack dialog on the attack, or on a new one without it. Resolves to the attack
   * as it is to be kept, or to nothing when the dialog was cancelled.
   */
  editAttack: (attack: SequenceDefinition | null) => Promise<SequenceDefinition | undefined>;
}

/** What it closes with: the sequence as it is to be kept. Nothing when it was dismissed. */
export type AttackSequenceResult = AttackSequence;

/** A row of the dialog: an attack, and its time after the first one as it is typed. */
export interface SequenceRow {
  /** Tells the rows apart while they are sorted and removed. */
  id: number;
  time: string;
  attack: SequenceDefinition;
}

export const MAX_NAME_LENGTH = SEQUENCE_LIMITS.name;
export const MAX_ATTACKS = SEQUENCE_LIMITS.attacks;
export const MAX_SEQUENCES = SEQUENCE_LIMITS.sequences;

export function rowsOf(sequence: AttackSequence): SequenceRow[] {
  return sequence.attacks.map((a, id) => ({ id, time: formatSeconds(a.at), attack: a.attack }));
}

/** The time typed in the row, in seconds after the first attack; null when it is not a time. */
export function timeOf(row: SequenceRow): number | null {
  const at = parseSeconds(row.time);
  return at === null || at > LAST_SECOND ? null : at;
}

/** The rows in the order of their time; a row whose time is not one stays after the others. */
export function sortRows(rows: readonly SequenceRow[]): SequenceRow[] {
  return rows
    .map((row, index) => ({ row, index, at: timeOf(row) }))
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.index - b.index)
    .map((r) => r.row);
}

/**
 * The attacks the rows are, in the order of their time and counted from the earliest one, and
 * the rows whose time is not one.
 */
export function readRows(rows: readonly SequenceRow[]): { attacks: SequenceAttack[]; bad: number[] } {
  const bad = rows.filter((r) => timeOf(r) === null).map((r) => r.id);
  const timed = sortRows(rows.filter((r) => timeOf(r) !== null)).map((r) => ({ at: timeOf(r), attack: r.attack }));
  const first = timed.length ? timed[0].at : 0;
  return { attacks: timed.map((a) => ({ at: a.at - first, attack: a.attack })), bad };
}

export type SequenceFormProblem = SequenceProblem | "badTime" | "full";

/** What stops the sequence from being kept as it is typed; null when it can be. */
export function formProblem(data: AttackSequenceData, name: string, rows: readonly SequenceRow[]): SequenceFormProblem | null {
  const read = readRows(rows);
  if (read.bad.length) {
    return "badTime";
  }
  const problem = sequenceProblem(name, read.attacks);
  if (problem) {
    return problem;
  }
  return data.isNew && !data.room && !replacedBy(data, name) ? "full" : null;
}

/** The name of the other sequence that this one replaces when it is kept under the name. */
export function replacedBy(data: AttackSequenceData, name: string): string | null {
  return sequenceNamed(data.others, name)?.name ?? null;
}

/** The sequence as it is typed. Call it when there is no problem. */
export function sequenceFrom(data: AttackSequenceData, name: string, rows: readonly SequenceRow[]): AttackSequence {
  return { id: data.sequence.id, name: name.trim(), attacks: readRows(rows).attacks };
}

/** Where an attack added to the rows starts: 5 seconds after the last one. */
export function nextTime(rows: readonly SequenceRow[]): string {
  const last = rows.reduce((max, r) => Math.max(max, timeOf(r) ?? 0), 0);
  return formatSeconds(rows.length ? Math.min(LAST_SECOND, last + 5) : 0);
}
