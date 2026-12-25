import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { GALLERY_LIMITS, PublishedPlan, PublishFailure, PublishForm, PublishRequest, PublishSource } from "../../core/Gallery";
import type { IFightSerializeData } from "../../core/SerializeController";
import type { DialogService } from "../../services/DialogService";
import { findEncounter, ZoneGroup } from "../bossTemplatesDialog/bossTemplates.model";

/** The server's calls for the published copy of the plan the dialog is open on. */
export interface PublishApi {
  /** What was published of the plan, or null. */
  source(): Promise<PublishedPlan | null>;
  /** The plan the published copy holds. */
  copy(id: string): Promise<IFightSerializeData>;
  publish(request: PublishRequest): Promise<PublishedPlan>;
  unpublish(id: string): Promise<void>;
}

export interface PublishDialogData {
  /** The plan's name, under the title, and the first title of its copy. */
  planName: string;
  /** The user signed in, if any. */
  user: string | null;
  /** None for a plan that is not saved to an account. */
  api: PublishApi | null;
  /** The encounter of the plan's boss template; 0 for a plan that does not know its fight. */
  reference: number;
  /** The plan as it is now. */
  plan(): PublishSource;
  /**
   * Asks before a plan made from a report not public on FFLogs is published or updated, each
   * time as boss templates do; true to go on.
   */
  mayPublish(): Promise<boolean>;
  /** Asks before the copy is unpublished; true to do it. */
  confirmUnpublish(): Promise<boolean>;
  /** The link of the copy. */
  link(id: string): string;
  /** Puts the text on the clipboard; false when the browser does not allow it. */
  copyText(text: string): Promise<boolean>;
}

/**
 * What the dialog shows: why the plan cannot be published, the form of a first Publish, the copy
 * there is, or a copy a moderator removed.
 */
export type PublishState = "signedOut" | "notSaved" | "notOwner" | "loading" | "loadFailed" | "new" | "published" | "removed";

/** The line of a state in which there is nothing to do here. */
export const PUBLISH_LINES: Partial<Record<PublishState, string>> = {
  signedOut: marker("dialog.publish.signedOut"),
  notSaved: marker("dialog.publish.notSaved"),
  notOwner: marker("dialog.publish.notOwner"),
};

const FAILURE_KEYS: Record<PublishFailure, string> = {
  title: marker("dialog.publish.error.title"),
  description: marker("dialog.publish.error.description"),
  fight: marker("dialog.publish.error.fight"),
  jobs: marker("dialog.publish.error.jobs"),
  data: marker("dialog.publish.error.data"),
  limit: marker("dialog.publish.error.limit"),
  removed: marker("dialog.publish.error.removed"),
  tooLarge: marker("dialog.publish.error.tooLarge"),
  notOwner: marker("dialog.publish.notOwner"),
  notSaved: marker("dialog.publish.notSaved"),
  signedOut: marker("dialog.publish.signedOut"),
  failed: marker("dialog.publish.error.failed"),
};

/** The sentence that says why it was refused; its numbers are GALLERY_LIMITS. */
export const publishFailureKey = (failure: PublishFailure): string => FAILURE_KEYS[failure];

/** What of the form is missing or too long, or null when it can be published. */
export function formProblem(form: PublishForm): "title" | "description" | "fight" | null {
  const title = form.title.trim();
  if (!title || title.length > GALLERY_LIMITS.title) {
    return "title";
  }
  if (form.description.trim().length > GALLERY_LIMITS.description) {
    return "description";
  }
  return form.reference > 0 && form.fightName ? null : "fight";
}

/** The form of the copy there is. */
export const formOf = (plan: PublishedPlan): PublishForm => ({
  title: plan.title,
  description: plan.description || "",
  reference: plan.reference,
  fightName: plan.fightName,
});

export const sameForm = (a: PublishForm, b: PublishForm): boolean =>
  a.title.trim() === b.title.trim() && a.description.trim() === b.description.trim() && a.reference === b.reference;

/** Whether the text typed finds the fight: by its name, or by the zone it is in. */
export function findsFight(zones: readonly ZoneGroup[], typed: string, reference: number, name: string): boolean {
  const query = typed.trim().toLowerCase();
  const zone = findEncounter([...zones], reference)?.zone.name || "";
  return name.toLowerCase().includes(query) || zone.toLowerCase().includes(query);
}

/** Before a published copy goes for good, with its likes and bookmarks. */
export function confirmUnpublish(dialogs: Pick<DialogService, "confirm">): Promise<boolean> {
  return dialogs.confirm(
    marker("dialog.publish.unpublishTitle"),
    marker("dialog.publish.unpublishContent"),
    marker("dialog.publish.unpublish")
  );
}
