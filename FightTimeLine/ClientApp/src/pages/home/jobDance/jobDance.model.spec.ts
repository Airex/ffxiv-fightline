import {
  FORMATIONS, PARTY_SIZE, Rect, hideSpots, nextFormation, peekSpot, pick, pickParty, pickSwaps, queueSpots, ring, toPixels, toStagePoint,
} from "./jobDance.model";

/** A repeatable stand-in for Math.random. */
function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe("jobDance.model", () => {

  describe("FORMATIONS", () => {
    it.each(FORMATIONS.map(f => [f.name, f] as const))("%s has a point and a phase for every slot", (_, formation) => {
      expect(formation.points).toHaveLength(PARTY_SIZE);
      expect(formation.phases).toHaveLength(PARTY_SIZE);
    });

    it.each(FORMATIONS.map(f => [f.name, f] as const))("%s keeps every dancer on the stage", (_, formation) => {
      for (const p of formation.points) {
        expect(p.x).toBeGreaterThanOrEqual(5);
        expect(p.x).toBeLessThanOrEqual(95);
        expect(p.y).toBeGreaterThanOrEqual(5);
        expect(p.y).toBeLessThanOrEqual(95);
      }
    });

    it.each(FORMATIONS.map(f => [f.name, f] as const))("%s does not put two dancers on one spot", (_, formation) => {
      const spots = new Set(formation.points.map(p => `${p.x}:${p.y}`));
      expect(spots.size).toBe(PARTY_SIZE);
    });

    // the stage at full size is 400x230 with 44px icons, inset by half an icon: 356x186 to move in
    it.each(FORMATIONS.filter(f => f.name !== "stack").map(f => [f.name, f] as const))(
      "%s keeps the icons apart on a full-size stage", (_, formation) => {
        let worst = 0;
        formation.points.forEach((a, i) => formation.points.slice(i + 1).forEach(b => {
          const overlapX = 44 - Math.abs(a.x - b.x) * 3.56;
          const overlapY = 44 - Math.abs(a.y - b.y) * 1.86;
          worst = Math.max(worst, Math.min(overlapX, overlapY));
        }));
        // a sliver of overlap is fine: the icons have rounded corners and keep moving
        expect(worst).toBeLessThanOrEqual(4);
      });

    it("dances each move it knows at least once", () => {
      const moves = new Set(FORMATIONS.map(f => f.move));
      expect(moves.size).toBe(11);
    });

    it("has unique names", () => {
      expect(new Set(FORMATIONS.map(f => f.name)).size).toBe(FORMATIONS.length);
    });

    it("splits light parties into a left and a right group of four", () => {
      const lp = FORMATIONS.find(f => f.name === "lightParties");
      const left = lp.points.filter(p => p.x < 50).length;
      expect(left).toBe(4);
      // the two tanks lead different groups
      expect(Math.sign(lp.points[0].x - 50)).not.toBe(Math.sign(lp.points[1].x - 50));
    });
  });

  describe("ring", () => {
    it("starts at the top and goes clockwise", () => {
      const points = ring(50, 50, 10, 10, 4);
      expect(points).toEqual([{ x: 50, y: 40 }, { x: 60, y: 50 }, { x: 50, y: 60 }, { x: 40, y: 50 }]);
    });
  });

  describe("nextFormation", () => {
    it("never repeats the current formation", () => {
      const random = seeded(7);
      for (let current = 0; current < 6; current++) {
        for (let i = 0; i < 50; i++) {
          const next = nextFormation(current, 6, random);
          expect(next).not.toBe(current);
          expect(next).toBeGreaterThanOrEqual(0);
          expect(next).toBeLessThan(6);
        }
      }
    });

    it("stays on the only formation there is", () => {
      expect(nextFormation(0, 1)).toBe(0);
    });

    it("can reach every other formation", () => {
      expect(nextFormation(2, 4, () => 0)).toBe(3);
      expect(nextFormation(2, 4, () => 0.99)).toBe(1);
    });
  });

  describe("pick", () => {
    it("returns distinct items", () => {
      const out = pick([1, 2, 3, 4, 5], 3, seeded(3));
      expect(out).toHaveLength(3);
      expect(new Set(out).size).toBe(3);
    });

    it("returns what there is when the pool is short", () => {
      expect(pick([1], 2)).toEqual([1]);
      expect(pick([], 2)).toEqual([]);
    });

    it("does not change the pool", () => {
      const pool = [1, 2, 3];
      pick(pool, 2);
      expect(pool).toEqual([1, 2, 3]);
    });
  });

  describe("pickSwaps", () => {
    const roles: Record<string, string[]> = {
      tank: ["PLD", "WAR", "DRK", "GNB"],
      healer: ["WHM", "SCH", "AST", "SGE"],
      melee: ["MNK", "DRG", "NIN"],
    };
    const sameRole = (job: string) => Object.values(roles).find(r => r.includes(job)) || [];
    const party = ["PLD", "WAR", "WHM", "SCH", "MNK", "DRG", "NIN"];

    it("replaces a dancer with a job of the same role that is not in the party", () => {
      for (let seed = 1; seed < 30; seed++) {
        const [swap] = pickSwaps(party, sameRole, 1, seeded(seed));
        expect(sameRole(party[swap.slot])).toContain(swap.job);
        expect(party).not.toContain(swap.job);
      }
    });

    it("never brings in the same job twice in one go", () => {
      // the tanks and healers have two jobs to spare each; melee none
      const swaps = pickSwaps(party, sameRole, 4, seeded(9));
      expect(swaps).toHaveLength(4);
      expect(new Set(swaps.map(s => s.job)).size).toBe(4);
      expect(new Set(swaps.map(s => s.slot)).size).toBe(4);
      expect(swaps.every(s => s.slot < 4)).toBe(true);
    });

    it("swaps fewer when no role has a job to spare", () => {
      expect(pickSwaps(["MNK", "DRG", "NIN"], sameRole, 2)).toEqual([]);
      expect(pickSwaps(["MNK", "DRG", "NIN", "PLD"], sameRole, 2).map(s => s.slot)).toEqual([3]);
    });

    it("does not change the party", () => {
      const copy = [...party];
      pickSwaps(copy, sameRole, 2);
      expect(copy).toEqual(party);
    });
  });

  describe("hiding behind the command bar", () => {
    const ICON = 44;
    // the stage as on a wide screen: 400x230 in the top-right corner of the hero
    const STAGE: Rect = { left: 900, top: 120, width: 400, height: 230 };
    const CASES: [string, Rect, Rect][] = [
      ["a bar left of the stage", { left: 100, top: 300, width: 700, height: 52 }, STAGE],
      ["a bar below the stage", { left: 100, top: 420, width: 700, height: 52 }, STAGE],
      ["a short bar", { left: 300, top: 200, width: 180, height: 52 }, STAGE],
      ["a bar on a small stage", { left: 0, top: 80, width: 640, height: 52 }, { left: 700, top: 20, width: 230, height: 230 }],
    ];
    const inside = (bar: Rect) => (p: { x: number; y: number }) =>
      p.x - ICON / 2 >= bar.left - 1e-9 && p.x + ICON / 2 <= bar.left + bar.width + 1e-9
      && p.y - ICON / 2 >= bar.top - 1e-9 && p.y + ICON / 2 <= bar.top + bar.height + 1e-9;

    it.each(CASES)("keeps every hidden icon wholly behind %s", (_, bar, stage) => {
      const spots = hideSpots(bar, stage, ICON, PARTY_SIZE);
      expect(spots).toHaveLength(PARTY_SIZE);
      for (const spot of spots) {
        expect(inside(bar)(toPixels(spot, stage, ICON))).toBe(true);
      }
    });

    it("gives percents off the stage for a bar left of it", () => {
      const [first] = hideSpots(CASES[0][1], STAGE, ICON, PARTY_SIZE);
      expect(first.x).toBeLessThan(0);
      expect(first.y).toBeGreaterThan(0);
    });

    it("spreads the spots along the bar, left to right, without overlap", () => {
      const bar = CASES[0][1];
      const xs = hideSpots(bar, STAGE, ICON, PARTY_SIZE).map(s => toPixels(s, STAGE, ICON).x);
      expect(xs[0]).toBeCloseTo(bar.left + bar.width * 0.12);
      expect(xs[PARTY_SIZE - 1]).toBeCloseTo(bar.left + bar.width * 0.88);
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(ICON);
      }
    });

    it("peeks over the top edge, or out of the right end", () => {
      const bar = CASES[0][1];
      const spots = hideSpots(bar, STAGE, ICON, PARTY_SIZE);
      const spot = toPixels(spots[3], STAGE, ICON);
      const top = toPixels(peekSpot(spots[3], "top", bar, STAGE, ICON), STAGE, ICON);
      expect(top.x).toBeCloseTo(spot.x);
      expect(top.y).toBeCloseTo(bar.top);
      const last = toPixels(spots[PARTY_SIZE - 1], STAGE, ICON);
      const end = toPixels(peekSpot(spots[PARTY_SIZE - 1], "end", bar, STAGE, ICON), STAGE, ICON);
      expect(end.x).toBeCloseTo(bar.left + bar.width);
      expect(end.y).toBeCloseTo(last.y);
    });

    it.each(CASES)("lines the party up right of %s, at its height", (_, bar, stage) => {
      const queue = queueSpots(bar, stage, ICON, PARTY_SIZE).map(q => toPixels(q, stage, ICON));
      expect(queue).toHaveLength(PARTY_SIZE);
      queue.forEach((p, i) => {
        expect(p.x - ICON / 2).toBeGreaterThan(bar.left + bar.width);
        expect(p.y).toBeCloseTo(bar.top + bar.height / 2);
        if (i) {
          expect(p.x).toBeGreaterThan(queue[i - 1].x);
        }
      });
    });

    it("turns px into percent and back", () => {
      for (const at of [{ x: 0, y: 0 }, { x: 922, y: 142 }, { x: 1278, y: 328 }, { x: 456.5, y: 326 }]) {
        const back = toPixels(toStagePoint(at, STAGE, ICON), STAGE, ICON);
        expect(back.x).toBeCloseTo(at.x);
        expect(back.y).toBeCloseTo(at.y);
      }
      // the stage's corners, inset by half an icon, are 0% and 100%
      expect(toStagePoint({ x: 922, y: 142 }, STAGE, ICON)).toEqual({ x: 0, y: 0 });
      expect(toStagePoint({ x: 1278, y: 328 }, STAGE, ICON)).toEqual({ x: 100, y: 100 });
    });
  });

  describe("pickParty", () => {
    const pools = {
      tanks: ["PLD", "WAR", "DRK", "GNB"],
      healers: ["WHM", "SCH", "AST", "SGE"],
      melee: ["MNK", "DRG", "NIN", "SAM", "RPR", "VPR"],
      ranged: ["BRD", "MCH", "DNC"],
      casters: ["BLM", "SMN", "RDM", "PCT"],
    };

    it("builds a standard party in slot order", () => {
      const party = pickParty(pools, seeded(11));
      expect(party).toHaveLength(PARTY_SIZE);
      expect(new Set(party).size).toBe(PARTY_SIZE);
      expect(pools.tanks).toEqual(expect.arrayContaining(party.slice(0, 2)));
      expect(pools.healers).toEqual(expect.arrayContaining(party.slice(2, 4)));
      expect(pools.melee).toEqual(expect.arrayContaining(party.slice(4, 6)));
      expect(pools.ranged).toContain(party[6]);
      expect(pools.casters).toContain(party[7]);
    });

    it("fills a missing DPS role from the other DPS", () => {
      const party = pickParty({ ...pools, casters: [] }, seeded(5));
      expect(party).toHaveLength(PARTY_SIZE);
      expect(new Set(party).size).toBe(PARTY_SIZE);
    });

    it("returns a smaller party when there are not enough jobs", () => {
      const party = pickParty({ tanks: ["PLD"], healers: [], melee: ["MNK"], ranged: [], casters: [] });
      expect(party).toEqual(["PLD", "MNK"]);
    });
  });
});
