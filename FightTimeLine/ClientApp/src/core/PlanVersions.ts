import type { IFight } from "./Models";
import type { IFightSerializeData } from "./SerializeController";

/**
 * A named version of a saved plan, kept on the server: a copy of the whole plan in the format
 * Save writes. Its owner makes, renames, deletes and restores versions; anyone who can open the
 * plan lists them and compares them. The server makes one by itself before a version is restored
 * over the plan (an automatic one).
 */
export interface IPlanVersion {
  id: string;
  name: string;
  /** Made before a version was restored, not by hand. */
  automatic: boolean;
  /** As the server sends it: an ISO date. */
  createDate: string;
  /** Who made it. */
  userName: string;
}

/** A version with the plan it keeps. */
export interface IPlanVersionData extends IPlanVersion {
  /** The plan as JSON, as Save writes it. */
  data: string;
}

/** Longer names are refused by the server. */
export const MAX_VERSION_NAME_LENGTH = 100;

/** A plan keeps this many named versions; a new one is refused until one is deleted. */
export const MAX_NAMED_VERSIONS = 50;

/** Why the server refused a version: its `problem`. */
export type VersionProblem = "nameRequired" | "nameTooLong" | "dataInvalid" | "notSaved" | "tooManyVersions";

/** Why a new name is no name for a version, or null when it is one. */
export function versionNameProblem(name: string | null | undefined): "nameRequired" | "nameTooLong" | null {
  const trimmed = (name || "").trim();
  if (!trimmed) {
    return "nameRequired";
  }
  return trimmed.length > MAX_VERSION_NAME_LENGTH ? "nameTooLong" : null;
}

/** The `problem` of a refused request, when the server said one. */
export function versionProblemOf(error: unknown): VersionProblem | null {
  const problem = (error as { error?: { problem?: unknown } })?.error?.problem;
  return typeof problem === "string" ? (problem as VersionProblem) : null;
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a || "").trim().toLocaleLowerCase() === (b || "").trim().toLocaleLowerCase();

/**
 * Whether the user keeps versions of this plan, and why not: only the owner of a plan that is
 * saved does, never someone who is not signed in. The server checks it again.
 */
export function versionsOwner(
  fight: Pick<IFight, "id" | "userName" | "isDraft"> | null | undefined,
  user: string | null | undefined
): "owner" | "signedOut" | "notSaved" | "notOwner" {
  if (!user) {
    return "signedOut";
  }
  if (!fight?.id || fight.isDraft !== false) {
    return "notSaved";
  }
  return fight.userName && same(fight.userName, user) && !same(fight.userName, "anonymous") ? "owner" : "notOwner";
}

/** The name of the version kept before another is restored, cut to the longest name a version has. */
export function beforeRestoreName(template: string): string {
  const name = template.trim();
  return name.length > MAX_VERSION_NAME_LENGTH ? name.slice(0, MAX_VERSION_NAME_LENGTH - 1).trimEnd() + "…" : name;
}

/** The plan a version keeps, or undefined when it is not one. */
export function versionPlan(data: string | null | undefined): IFightSerializeData | undefined {
  if (typeof data !== "string" || !data) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(data);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as IFightSerializeData) : undefined;
  } catch {
    return undefined;
  }
}

/** The link's `b` for the plan as it is now, on the page or in the table. */
export const CURRENT_VERSION = "current";

/** The query of the Version differences table: two versions, or a version and the plan as it is. */
export function versionDiffParams(a: string, b: string = CURRENT_VERSION): { a: string; b: string } {
  return { a, b };
}

/** The two sides of a Version differences link; undefined for a link without both. */
export function parseVersionDiffParams(
  a: string | null | undefined,
  b: string | null | undefined
): { a: string; b: string } | undefined {
  const valid = (id: string | null | undefined) => typeof id === "string" && /^[0-9a-zA-Z-]{1,64}$/.test(id);
  return valid(a) && valid(b) && a !== CURRENT_VERSION ? { a: a as string, b: b as string } : undefined;
}
