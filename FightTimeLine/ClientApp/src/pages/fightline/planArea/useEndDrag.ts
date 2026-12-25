/** A press on the handle that moves less than this, in px, is no drag. */
export const DRAG_THRESHOLD_PX = 3;

/**
 * The seconds the effect of a use lasts after the end of it was dragged: whole seconds, one at
 * least. Undefined at the full duration or past it: the use runs its full time.
 * @param from the seconds it lasted when the drag began
 * @param movedPx how far the pointer is from where it was pressed, to the right
 */
export function draggedSeconds(from: number, movedPx: number, secondsPerPx: number, full: number): number | undefined {
  const seconds = Math.max(1, Math.round(from + movedPx * secondsPerPx));
  return seconds >= full ? undefined : seconds;
}
