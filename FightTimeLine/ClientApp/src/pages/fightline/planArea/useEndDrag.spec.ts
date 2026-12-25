import { draggedSeconds } from "./useEndDrag";

// Passage of Arms, 18 s, on a bar where a second is 4 px
const dragged = (from: number, px: number) => draggedSeconds(from, px, 0.25, 18);

describe("dragging the end of a use's effect", () => {
  it("gives whole seconds, the nearest", () => {
    expect(dragged(18, -52)).toBe(5);
    expect(dragged(5, 9)).toBe(7);
    expect(dragged(5, 10)).toBe(8);
    expect(dragged(5, 1)).toBe(5);
  });

  it("stops at one second", () => {
    expect(dragged(5, -16)).toBe(1);
    expect(dragged(5, -400)).toBe(1);
  });

  it("gives the use its full time back at its full duration and past it", () => {
    expect(dragged(5, 48)).toBe(17);
    expect(dragged(5, 52)).toBeUndefined();
    expect(dragged(5, 400)).toBeUndefined();
  });
});
