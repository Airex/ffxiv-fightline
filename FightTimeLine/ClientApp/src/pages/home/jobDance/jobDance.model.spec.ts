import { FORMATIONS, PARTY_SIZE, nextFormation, pick, pickParty, pickSwaps, ring } from "./jobDance.model";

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
