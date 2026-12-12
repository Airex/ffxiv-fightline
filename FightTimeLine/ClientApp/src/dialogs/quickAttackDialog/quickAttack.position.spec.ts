import { BOX_HEIGHT, BOX_WIDTH, boxPosition } from "./quickAttack.position";

describe("boxPosition", () => {
  const page = { width: 1280, height: 800 };

  it("opens at the point when the box fits there", () => {
    expect(boxPosition({ x: 300, y: 120 }, page)).toEqual({ left: 300, top: 120 });
  });

  it("moves left and up so the box stays on the page", () => {
    expect(boxPosition({ x: 1270, y: 790 }, page)).toEqual({
      left: page.width - BOX_WIDTH - 8,
      top: page.height - BOX_HEIGHT - 8,
    });
  });

  it("never leaves the top left corner, on a page smaller than the box too", () => {
    expect(boxPosition({ x: -20, y: -5 }, page)).toEqual({ left: 8, top: 8 });
    expect(boxPosition({ x: 100, y: 100 }, { width: 320, height: 300 })).toEqual({ left: 8, top: 8 });
  });

  it("rounds to whole pixels", () => {
    expect(boxPosition({ x: 10.6, y: 20.2 }, page)).toEqual({ left: 11, top: 20 });
  });
});
