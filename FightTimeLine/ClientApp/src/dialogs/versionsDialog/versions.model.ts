import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { IPlanVersion, VersionProblem, versionsOwner } from "../../core/PlanVersions";

/** Whether the user keeps versions of the plan, and why not (see versionsOwner). */
export type VersionsOwner = ReturnType<typeof versionsOwner>;

/** The server's calls for the versions of the plan the dialog is open on. */
export interface VersionsApi {
  list(): Promise<IPlanVersion[]>;
  /** Keeps the plan as it is now under the name. */
  create(name: string): Promise<IPlanVersion>;
  rename(id: string, name: string): Promise<IPlanVersion>;
  remove(id: string): Promise<void>;
}

export interface VersionsDialogData {
  /** The plan's name, under the title. */
  planName: string;
  owner: VersionsOwner;
  api: VersionsApi;
  /** Asks before a version is deleted; true to delete it. */
  confirmRemove(name: string): Promise<boolean>;
}

/** What the page is to do once the dialog closed: compare, or restore. Nothing when it was closed. */
export type VersionsDialogResult =
  | { action: "compare"; version: IPlanVersion }
  | { action: "compareTwo"; a: IPlanVersion; b: IPlanVersion }
  | { action: "restore"; version: IPlanVersion };

/** Why the user cannot make versions, as a line under the name; none for the owner. */
export function ownerHintKey(owner: VersionsOwner): string | null {
  switch (owner) {
    case "signedOut":
      return marker("versions.dialog.signedOut");
    case "notSaved":
      return marker("versions.dialog.notSaved");
    case "notOwner":
      return marker("versions.dialog.notOwner");
    default:
      return null;
  }
}

/** The line that says why the server refused a version. */
export function problemKey(problem: VersionProblem | null): string {
  switch (problem) {
    case "tooManyVersions":
      return marker("versions.dialog.error.tooManyVersions");
    case "nameRequired":
      return marker("versions.dialog.error.nameRequired");
    case "nameTooLong":
      return marker("versions.dialog.error.nameTooLong");
    case "notSaved":
      return marker("versions.dialog.notSaved");
    default:
      return marker("versions.dialog.error.failed");
  }
}

/** Two versions to compare: the older one first, as side A. */
export function olderFirst(x: IPlanVersion, y: IPlanVersion): { a: IPlanVersion; b: IPlanVersion } {
  return Date.parse(x.createDate) <= Date.parse(y.createDate) ? { a: x, b: y } : { a: y, b: x };
}

/** Newest first, as the server lists them. */
export function newestFirst(versions: readonly IPlanVersion[]): IPlanVersion[] {
  return [...versions].sort((x, y) => Date.parse(y.createDate) - Date.parse(x.createDate));
}
