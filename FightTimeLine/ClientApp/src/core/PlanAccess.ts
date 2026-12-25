import type { IFight } from "./Models";

/** What the user is to a saved plan: its owner, one of its editors, or neither. */
export type PlanRole = "owner" | "editor" | "none";

/**
 * Who can change a saved plan, as it is for the user who asks. The owner sets the plan to
 * Only editors; until then anyone with the link changes it. The server keeps to it: the page
 * only shows it.
 */
export interface IPlanAccess {
  /** The plan is set to Only editors. */
  editorsOnly: boolean;
  /** The owner's account name; null for a plan of nobody signed in. */
  owner: string | null;
  role: PlanRole;
  canEdit: boolean;
  /** False for a draft: it has no owner's switch, no editors and no invite links. */
  saved: boolean;
}

/** An account the owner lets change the plan. */
export interface IPlanEditor {
  userName: string;
  /** As the server sends it: an ISO date. */
  addedDate: string;
}

/** An invite link that has not ended, without its token: the server gives that only once. */
export interface IPlanInvite {
  id: string;
  createDate: string;
  expireDate: string;
}

/** An invite link as it is made: the only time its token is told. */
export interface INewPlanInvite extends IPlanInvite {
  token: string;
}

/** Why the server refused something about who can change a plan: its `problem`. */
export type AccessProblem =
  | "nameRequired"
  | "userNotFound"
  | "isOwner"
  | "tooManyEditors"
  | "tooManyInvites"
  | "notSaved"
  | "inviteInvalid";

/** Whether the plan is view-only for the user. A plan that is not saved never is. */
export function accessViewOnly(access: IPlanAccess | null | undefined): boolean {
  return !!access && access.saved !== false && access.canEdit === false;
}

type FightAccess = Pick<IFight, "id" | "userName"> & Partial<Pick<IFight, "isDraft" | "editorsOnly" | "canEdit" | "role" | "owner">>;

/**
 * What a loaded plan says of who can change it. A new plan, an older server and the mock say
 * nothing: the user can change the plan then.
 */
export function accessOfFight(fight: FightAccess | null | undefined): IPlanAccess {
  return {
    editorsOnly: fight?.editorsOnly === true,
    owner: fight?.owner || fight?.userName || null,
    role: fight?.role || "none",
    canEdit: fight?.canEdit !== false,
    saved: !!fight?.id && fight.isDraft !== true,
  };
}

/** Whether a loaded plan is view-only for the user (see accessOfFight). */
export function fightViewOnly(fight: FightAccess | null | undefined): boolean {
  return accessViewOnly(accessOfFight(fight));
}

/** The `problem` of a refused request, when the server said one. */
export function accessProblemOf(error: unknown): AccessProblem | null {
  const problem = (error as { error?: { problem?: unknown } })?.error?.problem;
  return typeof problem === "string" ? (problem as AccessProblem) : null;
}

/** The link that makes whoever opens it signed in an editor of the plan. */
export function inviteLink(origin: string, fightId: string, token: string): string {
  // after the "#": a browser does not send it to a server, so the token stays out of logs
  return `${origin}/${encodeURIComponent(fightId.toLowerCase())}#invite=${encodeURIComponent(token)}`;
}

/** The token of an invite link, from the part of an address after its "#" (with it or without). */
export function inviteTokenOf(fragment: string | null | undefined): string | null {
  const match = /(?:^|[#&])invite=([^&\s]+)/.exec(fragment || "");
  if (!match) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    // cut in the middle of a letter: not a token
    return null;
  }
}

const HOUR_MS = 60 * 60 * 1000;

/** Whether the invite link no longer works. */
export function inviteEnded(invite: Pick<IPlanInvite, "expireDate">, now: number = Date.now()): boolean {
  return !(Date.parse(invite.expireDate) > now);
}

/** The hours the invite link still works, the last one begun counted whole; 0 once it has ended. */
export function inviteHoursLeft(invite: Pick<IPlanInvite, "expireDate">, now: number = Date.now()): number {
  return inviteEnded(invite, now) ? 0 : Math.ceil((Date.parse(invite.expireDate) - now) / HOUR_MS);
}
