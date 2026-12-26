import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { firstValueFrom } from "rxjs";
import type { RotationDoc, RotationJob } from "../../core/Rotation/model";
import type { SimResult } from "../../core/Rotation/simulate";
import { PublishedRotation, PublishRotationFailure, ROTATION_GALLERY_LIMITS } from "../../core/RotationGallery";
import type { PublishRotationForm } from "../../pages/rotation/rotationPublish";
import type { DialogService } from "../../services/DialogService";
import type { IRotationGalleryService } from "../../services/rotationGallery/rotationGallery.service-interface";

/*
 * What the Publish dialog of a rotation goes by, and what is asked before a published rotation is
 * reported or unpublished. The page of published rotations uses the question before Unpublish too:
 * nothing of the planner is imported here but its types.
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

/** Report this rotation: the reason goes to the moderators. Whether it was sent. */
export async function reportRotation(
  dialogs: Pick<DialogService, "openReason">, service: Pick<IRotationGalleryService, "complain">, rotation: PublishedRotation
): Promise<boolean> {
  const sent = await dialogs.openReason({
    titleKey: marker("rotation.published.reportTitle"),
    subject: rotation.title,
    labelKey: marker("gallery.complaint.reason"),
    noteKey: marker("gallery.complaint.note"),
    okKey: marker("gallery.complaint.send"),
    maxLength: ROTATION_GALLERY_LIMITS.complaint,
    send: (reason) => firstValueFrom(service.complain(rotation.id, reason)),
    failureKey: (error) =>
      (error as { status?: number } | null)?.status === 429
        ? marker("gallery.complaint.rateLimited")
        : marker("gallery.complaint.failed"),
  });
  return !!sent;
}

/** A moderator removes the rotation, with the reason its owner will see. The reason, or nothing when it was not removed. */
export function moderateRotation(
  dialogs: Pick<DialogService, "openReason">, service: Pick<IRotationGalleryService, "unpublish">, rotation: PublishedRotation
): Promise<string | undefined> {
  return dialogs.openReason({
    titleKey: marker("rotation.published.moderateTitle"),
    subject: rotation.title,
    labelKey: marker("gallery.moderate.reason"),
    noteKey: marker("rotation.published.moderateNote"),
    okKey: marker("gallery.unpublish"),
    danger: true,
    maxLength: ROTATION_GALLERY_LIMITS.reason,
    send: (text) => firstValueFrom(service.unpublish(rotation.id, text)),
    failureKey: () => marker("gallery.failed"),
  });
}
