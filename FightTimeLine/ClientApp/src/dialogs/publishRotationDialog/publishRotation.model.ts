import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import type { RotationDoc, RotationJob } from "../../core/Rotation/model";
import type { SimResult } from "../../core/Rotation/simulate";
import { PublishRotationFailure, ROTATION_GALLERY_LIMITS } from "../../core/RotationGallery";
import type { PublishRotationForm } from "../../pages/rotation/rotationPublish";
import type { DialogService } from "../../services/DialogService";

/*
 * What the Publish dialog of a rotation goes by. The page of published rotations uses the
 * question before Unpublish too: nothing of the planner is imported here but its types.
 */

export interface PublishRotationData {
  job: RotationJob;
  /** The rotation as it is now, and as it is played. */
  doc: RotationDoc;
  result: SimResult;
  /** The abilities that cannot be used where they are placed, as the planner counts them. */
  errors: number;
  /** The published rotation this one is marked with in this browser. */
  published: string | null;
  /** The mark is to be this from now on: set by Publish, taken away by Unpublish, or when the published one is gone. */
  mark(published: string | null): void;
}

/**
 * What the dialog shows: that a sign-in is needed, the form of a first Publish, the copy there
 * is, or a copy a moderator removed.
 */
export type PublishRotationState = "signedOut" | "loading" | "loadFailed" | "new" | "published" | "removed";

const FAILURES: Record<PublishRotationFailure, { key: string; max?: number }> = {
  title: { key: marker("dialog.publishRotation.error.title"), max: ROTATION_GALLERY_LIMITS.title },
  description: { key: marker("dialog.publish.error.description"), max: ROTATION_GALLERY_LIMITS.description },
  job: { key: marker("dialog.publishRotation.error.data") },
  data: { key: marker("dialog.publishRotation.error.data") },
  preview: { key: marker("dialog.publishRotation.error.data") },
  limit: { key: marker("dialog.publishRotation.error.limit"), max: ROTATION_GALLERY_LIMITS.rotations },
  removed: { key: marker("dialog.publish.error.removed") },
  tooLarge: { key: marker("dialog.publishRotation.error.tooLarge") },
  notOwner: { key: marker("dialog.publishRotation.error.notOwner") },
  gone: { key: marker("dialog.publishRotation.error.gone") },
  signedOut: { key: marker("dialog.publishRotation.signedOut") },
  failed: { key: marker("dialog.publish.error.failed") },
};

/** The sentence that says why it was refused, with the number in it. */
export const rotationFailureText = (failure: PublishRotationFailure): { key: string; max?: number } => FAILURES[failure];

/** What of the form is missing or too long, or null when it can be published. */
export function rotationFormProblem(form: PublishRotationForm): "title" | "description" | null {
  const title = form.title.trim();
  if (!title || title.length > ROTATION_GALLERY_LIMITS.title) {
    return "title";
  }
  return form.description.trim().length > ROTATION_GALLERY_LIMITS.description ? "description" : null;
}

/** Before a published copy goes for good, with its likes and bookmarks. */
export function confirmUnpublishRotation(dialogs: Pick<DialogService, "confirm">): Promise<boolean> {
  return dialogs.confirm(
    marker("dialog.publishRotation.unpublishTitle"),
    marker("dialog.publishRotation.unpublishContent"),
    marker("dialog.publish.unpublish")
  );
}
