import type { DataItem } from "vis-timeline";
import { Utils } from "../Utils";

/** The id of a checkpoint's line on the timeline starts so. */
export const CHECKPOINT_MARK_PREFIX = "checkpointMark_";

/**
 * The lines of the checkpoints: a background item without a row is drawn through all of them. The
 * ends of the phases move them, not they themselves.
 */
export function checkpointItems(checkpoints: readonly number[], label = ""): DataItem[] {
  return checkpoints.map(
    (at, i) =>
      ({
        id: CHECKPOINT_MARK_PREFIX + i,
        start: new Date(at),
        // a moment: the line has a width of its own in CSS
        end: new Date(at + 1),
        type: "background",
        className: "checkpointMark",
        content: label ? `<span class="cp-label">${Utils.escapeHtml(label)}</span>` : "",
        editable: false,
        selectable: false,
      }) as DataItem
  );
}
