import type { RotationPreview } from "../../core/RotationGallery";
import { railLayout } from "./rotationRail.model";

const PREVIEW: RotationPreview = {
  before: [{ icon: "a.png", at: -3, gcd: false }, { icon: "b.png", at: -1, gcd: true }],
  steps: [{ icon: "c.png", gcd: true }, { icon: "d.png", gcd: false }, { icon: "e.png", gcd: true }],
};

describe("the rail's layout", () => {
  it("follows the icons one after another, the pull line after what is used before it", () => {
    const rail = railLayout(PREVIEW, 34, 24);
    // an oGCD and 3px, a GCD and 5px; the pull 3px on, and 11px from it to the next icon
    expect(rail.icons.map((i) => i.x)).toEqual([0, 27, 80, 119, 146]);
    expect(rail.pull).toBe(69);
    expect(rail.width).toBe(185);
    expect(rail.icons[0].src).toBe("/assets/images/ffhqicons/a.png");
  });

  it("stands the GCDs on the groove and raises the oGCDs over it", () => {
    const rail = railLayout(PREVIEW, 34, 24);
    expect(rail.icons.map((i) => [i.gcd, i.top, i.size])).toEqual([[false, 0, 24], [true, 12, 34], [true, 12, 34], [false, 0, 24], [true, 12, 34]]);
    expect([rail.height, rail.middle]).toEqual([46, 29]);
  });

  it("lights each icon when the lit line reaches it", () => {
    const { icons, width } = railLayout(PREVIEW, 34, 24);
    expect(icons.map((i) => i.delay)).toEqual(icons.map((i) => i.x / width));
    expect(icons.every((i) => i.delay >= 0 && i.delay < 1)).toBe(true);
  });

  it("writes the seconds before the pull over what is used then, once for the same time", () => {
    const at = (time: number) => ({ icon: "a.png", at: time, gcd: false });
    const rail = railLayout({ before: [at(-3), at(-0.7), at(-0.7), at(0)], steps: PREVIEW.steps }, 52, 38);
    expect(rail.times.map((t) => t.text)).toEqual(["-3", "-0.7", "0"]);
    // in the middle of the first icon, and of the two used together
    expect(rail.times.map((t) => t.x)).toEqual([19, (60 + 101) / 2, 142]);
  });

  it("starts with the pull line when nothing is used before it", () => {
    const rail = railLayout({ before: [], steps: PREVIEW.steps }, 34, 24);
    expect([rail.pull, rail.icons[0].x, rail.times]).toEqual([3, 14, []]);
  });
});
