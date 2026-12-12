/** Where on the page the box opens: the pointer, or the corner of what was clicked. */
export interface BoxPoint {
  x: number;
  y: number;
}

/** The width of the box and the room it needs under its top, in pixels. */
export const BOX_WIDTH = 360;
export const BOX_HEIGHT = 420;

/**
 * Where the box goes so that it opens at the point and stays on the page: moved left or up
 * when it would leave the page, and never past the top left corner.
 */
export function boxPosition(
  point: BoxPoint,
  page: { width: number; height: number },
  box: { width: number; height: number } = { width: BOX_WIDTH, height: BOX_HEIGHT },
  margin = 8
): { left: number; top: number } {
  const fit = (at: number, size: number, room: number) => Math.max(margin, Math.min(at, room - size - margin));
  return {
    left: Math.round(fit(point.x, box.width, page.width)),
    top: Math.round(fit(point.y, box.height, page.height)),
  };
}
