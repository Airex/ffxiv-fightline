import { Flake, flakeAlpha, flakeAt, flakeCount, makeFlakes } from "./snow.model";

const flake = (item: Partial<Flake> = {}): Flake => ({ x: 0.5, y: 0.25, radius: 2, speed: 0.05, phase: 0, ...item });

describe("snow", () => {
  it("makes as many flakes as asked for, each somewhere in the picture", () => {
    const values = [0, 0.5, 0.999];
    let n = 0;
    const flakes = makeFlakes(30, () => values[n++ % values.length]);
    expect(flakes).toHaveLength(30);
    for (const { x, y, radius, speed } of flakes) {
      expect(x >= 0 && x < 1 && y >= 0 && y < 1).toBe(true);
      expect(radius >= 0.6 && radius <= 2.4).toBe(true);
      expect(speed).toBeGreaterThan(0);
    }
    expect(makeFlakes(0)).toEqual([]);
  });

  it("falls slowly", () => {
    const at = (ms: number) => flakeAt(flake(), ms, 1000, 996).y;
    expect(at(0)).toBeCloseTo(248);
    // 5% of the height in a second
    expect(at(1000)).toBeCloseTo(298);
  });

  it("sways a little to both sides of where it started", () => {
    const xs = Array.from({ length: 200 }, (_, i) => flakeAt(flake(), i * 100, 1000, 500).x);
    expect(Math.min(...xs)).toBeCloseTo(488, 0);
    expect(Math.max(...xs)).toBeCloseTo(512, 0);
  });

  it("comes in again at the top once it fell out, unseen both times", () => {
    const last = flakeAt(flake({ y: 0 }), 19_999, 1000, 500).y;
    expect(last).toBeGreaterThan(501);
    expect(flakeAt(flake({ y: 0 }), 20_000, 1000, 500).y).toBeCloseTo(-2);
  });

  it("draws the small ones fainter", () => {
    expect(flakeAlpha(flake({ radius: 0.6 }))).toBeLessThan(flakeAlpha(flake({ radius: 2.4 })));
    expect(flakeAlpha(flake({ radius: 9 }))).toBe(1);
  });

  it("has fewer flakes on a phone", () => {
    expect([flakeCount(390), flakeCount(760), flakeCount(761), flakeCount(1440)]).toEqual([40, 40, 70, 70]);
  });
});
