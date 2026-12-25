import type { IFight } from "../../core/Models";
import { isPlaceholderName } from "../../core/PlanSummary";

export interface IFightSaveDialogData {
  /** The fight as it was when the dialog was opened: its id, name and owner are shown. */
  fight: IFight;
  /**
   * The fight as it is now. Others who follow the fight can change it while the dialog
   * is open: what is saved has to be the fight of the moment of saving.
   * Null when it cannot be saved now: changes made on the page have not reached the server.
   */
  current: () => Promise<IFight | null>;
  /** The user signed in: a fight of another user can only be saved as a copy. */
  user?: string;
  /** The fight is a published copy: it can only be saved as a plan of its own, by its owner too. */
  published?: boolean;
}

/**
 * The fight as it is at the moment of saving.
 * @param dataFn the fight as it is when it is called
 * @param beforeSave what to wait for before the fight is taken. When it resolves with false
 * the fight is not taken: a save would not tell which commands are in it.
 */
export function fightForSave(
  dataFn: () => IFight,
  beforeSave?: () => Promise<boolean>
): () => Promise<IFight | null> {
  return async () => {
    if (beforeSave && !(await beforeSave())) {
      return null;
    }
    return dataFn();
  };
}

/**
 * new: never saved, Save makes it. own: the user's, Save updates it and a copy can be made.
 * other: saved by another user, only a copy can be saved.
 */
export type SaveMode = "new" | "own" | "other";

const same = (a: string, b: string) => (a || "").trim().toLocaleLowerCase() === (b || "").trim().toLocaleLowerCase();

/** Without the user signed in the server decides: a refused save says so. */
export const saveMode = (fight: Pick<IFight, "id" | "userName">, user?: string): SaveMode => {
  if (!fight.id) {
    return "new";
  }
  return !user || !fight.userName || same(fight.userName, user) ? "own" : "other";
};

/** Longer names do not fit the list of plans. The server sets no limit of its own. */
export const MAX_NAME_LENGTH = 100;

export type NameProblem = "required" | "tooLong";

export const nameProblem = (name: string): NameProblem | null => {
  const n = (name || "").trim();
  if (!n) {
    return "required";
  }
  return n.length > MAX_NAME_LENGTH ? "tooLong" : null;
};

/** What a saved plan holds, to show what is about to be saved. */
export interface PlanContents {
  boss: string | null;
  jobs: number;
  attacks: number;
  abilities: number;
}

const parse = (data: unknown): any => {
  if (typeof data !== "string") {
    return data && typeof data === "object" ? data : null;
  }
  try {
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

/**
 * Reads the data of a fight; data that cannot be read counts as empty. The boss attacks are in
 * the data of the boss, a JSON text of its own.
 */
export const contentsOfPlan = (data: string | null | undefined): PlanContents => {
  const parsed = parse(data);
  const count = (list: unknown) => (Array.isArray(list) ? list.filter(Boolean).length : 0);
  const boss = typeof parsed?.boss?.name === "string" && parsed.boss.name.trim() ? parsed.boss.name.trim() : null;
  return {
    boss,
    jobs: count(parsed?.jobs),
    attacks: count(parse(parsed?.boss?.data)?.attacks),
    abilities: count(parsed?.abilities),
  };
};

/**
 * The name the field starts with: the plan's own, else the boss's. The "new" the server
 * names a new fight is not a name.
 */
export const suggestPlanName = (fight: Pick<IFight, "name">, contents: PlanContents): string =>
  (isPlaceholderName(fight.name) ? "" : fight.name.trim()) || contents.boss || "";

/** Why a save did not happen, as the key of the text that says so. */
export type SaveFailure = "notStored" | "notYours" | "failed";

/** A refused save (403) is a plan of another user; anything else is told as one failure. */
export const failureOf = (error: unknown): SaveFailure =>
  (error as { status?: number } | null)?.status === 403 ? "notYours" : "failed";
