import type { Observable } from "rxjs";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { AccessProblem, inviteEnded, INewPlanInvite, IPlanAccess, IPlanEditor, IPlanInvite } from "../../core/PlanAccess";

/** The server's calls for who can change the plan the dialog is open on. */
export interface ShareApi {
  access(): Promise<IPlanAccess>;
  setEditorsOnly(editorsOnly: boolean): Promise<IPlanAccess>;
  editors(): Promise<IPlanEditor[]>;
  addEditor(userName: string): Promise<IPlanEditor>;
  removeEditor(userName: string): Promise<void>;
  invites(): Promise<IPlanInvite[]>;
  createInvite(): Promise<INewPlanInvite>;
  removeInvite(id: string): Promise<void>;
}

export interface ShareDialogData {
  /** The plan's name, under the title. */
  planName: string;
  /** The plan's link; none for a plan that has not got the link it keeps. */
  link: string;
  /** The user signed in, if any. */
  user: string | null;
  /** None for a plan without its lasting link: the server has nothing to say of it. */
  api: ShareApi | null;
  /** Who can change the plan may have changed elsewhere, as when a player opened an invite link: it is read again. */
  changed: Observable<void>;
  /** Menu → Copy link, with its question for a plan from a private report. */
  copyLink(): void;
  /**
   * Asks before a plan with data of a report not public on FFLogs is shared, once per plan as Copy
   * link does; true to share it. Naming an editor and an invite link share the plan too.
   */
  mayShare(): Promise<boolean>;
  /** Puts the text on the clipboard; false when the browser does not allow it. */
  copyText(text: string): Promise<boolean>;
  /** The invite link with this token. */
  inviteLink(token: string): string;
  /** Asks before an editor leaves the plan; true to leave it. */
  confirmLeave(): Promise<boolean>;
}

/** "left" when the user, an editor, left the plan; nothing when the dialog was closed. */
export type ShareDialogResult = "left";

/** What the dialog shows under the link, by who the user is to the plan. */
export interface ShareSections {
  /** The two choices of who can change the plan: to switch, or only to see. */
  choice: "switch" | "shown" | null;
  /** The editors: to add and remove, or only to see. */
  editors: "manage" | "shown" | null;
  invites: boolean;
  /** An editor can leave the plan. */
  leave: boolean;
  /** One line in place of all these, for someone who has no say in it. */
  lineKey: string | null;
}

const line = (lineKey: string): ShareSections => ({ choice: null, editors: null, invites: false, leave: false, lineKey });

/**
 * @param access what the server answered; none for a plan without its lasting link
 * @param user the user signed in, if any
 */
export function shareSections(access: IPlanAccess | null, user: string | null): ShareSections {
  if (access?.saved) {
    if (access.role === "owner") {
      return { choice: "switch", editors: "manage", invites: true, leave: false, lineKey: null };
    }
    if (access.role === "editor") {
      return { choice: "shown", editors: "shown", invites: false, leave: true, lineKey: null };
    }
    if (access.editorsOnly) {
      return line(marker("dialog.share.viewer"));
    }
  }
  if (!user) {
    return line(marker("dialog.share.signedOut"));
  }
  // a plan nobody signed in has saved has no owner to choose
  return line(access?.saved && access.owner ? marker("dialog.share.open") : marker("dialog.share.notSaved"));
}

/** The line that says why the server refused a change. */
export function shareProblemKey(problem: AccessProblem | null): string {
  switch (problem) {
    case "userNotFound":
      return marker("dialog.share.error.userNotFound");
    case "isOwner":
      return marker("dialog.share.error.isOwner");
    case "tooManyEditors":
      return marker("dialog.share.error.tooManyEditors");
    case "tooManyInvites":
      return marker("dialog.share.error.tooManyInvites");
    case "notSaved":
      return marker("dialog.share.notSaved");
    default:
      return marker("dialog.share.error.failed");
  }
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/** The editors by name, each once. */
export function editorsByName(editors: readonly IPlanEditor[]): IPlanEditor[] {
  return editors
    .filter((e, i) => editors.findIndex((other) => sameName(other.userName, e.userName)) === i)
    .sort((a, b) => a.userName.localeCompare(b.userName));
}

/** The invite links that still work, the last made first. */
export function liveInvites(invites: readonly IPlanInvite[], now: number = Date.now()): IPlanInvite[] {
  return invites.filter((i) => !inviteEnded(i, now)).sort((a, b) => Date.parse(b.createDate) - Date.parse(a.createDate));
}
