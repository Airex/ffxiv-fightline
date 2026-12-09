import type { IBossSerializeData } from "../../core/SerializeController";

/** What the dialog that names a new boss template is opened with. */
export interface BossSaveDialogData {
  /** The boss the template is for. */
  boss: string;
  zone?: string;
  /** The picture of the boss; none when there is no picture. */
  icon?: string;
  /** The name the field starts with. */
  name: string;
  /** The names of the user's templates of this boss. */
  existing: string[];
  /** What the plan saves into the template. */
  contents: TemplateContents;
  /** Saves the template with this name; rejects when it was not saved. */
  save: (name: string) => Promise<void>;
}

export interface TemplateContents {
  attacks: number;
  phases: number;
  /** The time of the last attack, as mm:ss; null without attacks. */
  last: string | null;
}

/** Longer names do not fit the list of templates. The server sets no limit of its own. */
export const MAX_NAME_LENGTH = 100;

export type NameProblem = "required" | "tooLong";

export const nameProblem = (name: string): NameProblem | null => {
  const n = (name || "").trim();
  if (!n) {
    return "required";
  }
  return n.length > MAX_NAME_LENGTH ? "tooLong" : null;
};

const key = (name: string) => (name || "").trim().toLocaleLowerCase();

/** The user's template that already has this name, ignoring case and spaces around it. */
export const sameNameAs = (name: string, existing: string[]): string | null =>
  (key(name) && existing.find((e) => key(e) === key(name))) || null;

/** The boss's name, or the boss's name with the first number no template of the user has. */
export const suggestName = (boss: string, existing: string[]): string => {
  const base = (boss || "").trim() || "Template";
  if (!sameNameAs(base, existing)) {
    return base;
  }
  let n = 2;
  while (sameNameAs(`${base} ${n}`, existing)) {
    n++;
  }
  return `${base} ${n}`;
};

const seconds = (offset: string): number => {
  const m = /^(-?)(\d+):(\d+)$/.exec((offset || "").trim());
  return m ? (m[1] ? -1 : 1) * (+m[2] * 60 + +m[3]) : NaN;
};

/** What a boss saved by the plan holds: its attacks, phases and the time of its last attack. */
export const contentsOf = (data: string | IBossSerializeData | null | undefined): TemplateContents => {
  let parsed: Partial<IBossSerializeData> | null = null;
  try {
    parsed = typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    parsed = null;
  }
  const attacks = parsed?.attacks || [];
  const times = attacks.map((a) => a?.ability?.offset).filter((o) => !isNaN(seconds(o)));
  const last = times.length ? times.reduce((a, b) => (seconds(b) > seconds(a) ? b : a)) : null;
  return { attacks: attacks.length, phases: (parsed?.downTimes || []).length, last };
};
