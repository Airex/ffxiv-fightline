import {
  BATTLE, BOSS, FightEvent, FightRole, MECHANICS, Mechanic, Shape, distancePx, fightRoleOf, inside, layout, onStage,
  pickMechanics, planFight,
} from "./bossFight.model";

/** A random that gives the same numbers for the same seed (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PARTY: FightRole[] = ["tank", "tank", "healer", "healer", "melee", "melee", "ranged", "caster"];
const ALL_ALIVE = PARTY.map(() => true);
const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);

const of = <K extends FightEvent["kind"]>(events: FightEvent[], kind: K) =>
  events.filter((e): e is Extract<FightEvent, { kind: K }> => e.kind === kind);

describe("bossFight.model", () => {
  describe("inside", () => {
    it("tells points in and out of each shape", () => {
      const circle: Shape = { type: "circle", x: 50, y: 50, r: 30 };
      expect(inside(circle, { x: 50, y: 50 })).toBe(true);
      expect(inside(circle, { x: 90, y: 50 })).toBe(false);

      const donut: Shape = { type: "donut", ...BOSS, r: 74, outer: 420 };
      expect(inside(donut, BOSS)).toBe(false);
      expect(inside(donut, { x: 10, y: 90 })).toBe(true);

      const cone: Shape = { type: "cone", ...BOSS, angle: 90, spread: 100, length: 420 };
      expect(inside(cone, { x: 50, y: 90 })).toBe(true);
      expect(inside(cone, { x: 6, y: 16 })).toBe(false);

      const line: Shape = { type: "line", ...BOSS, width: 84 };
      expect(inside(line, { x: 50, y: 90 })).toBe(true);
      expect(inside(line, { x: 20, y: 90 })).toBe(false);
      expect(inside(line, { x: 50, y: 10 })).toBe(false);
    });
  });

  it("maps the job roles of the game to fight roles", () => {
    expect([0, 1, 2, 3, 4].map(fightRoleOf)).toEqual(["tank", "healer", "melee", "ranged", "caster"]);
  });

  it("opens with a raidwide and never casts a mechanic twice", () => {
    SEEDS.forEach(seed => {
      const list = pickMechanics(seeded(seed));
      expect(list[0]).toBe("raidwide");
      expect([4, 5]).toContain(list.length);
      expect(new Set(list).size).toBe(list.length);
    });
  });

  it("keeps the battle positions on the stage and apart", () => {
    BATTLE.forEach((p, i) => {
      expect(onStage(p)).toBe(true);
      BATTLE.forEach((q, j) => i !== j && expect(distancePx(p, q)).toBeGreaterThanOrEqual(44));
    });
  });

  describe("layout", () => {
    const safe = (mechanic: Mechanic, shapes: Shape[], spot: { x: number; y: number }) => {
      if (mechanic === "stack") {
        return shapes.every(s => inside(s, spot));
      }
      if (mechanic === "spread") {
        return shapes.filter(s => inside(s, spot)).length === 1;
      }
      return mechanic === "raidwide" || mechanic === "tankbuster" || shapes.every(s => !inside(s, spot));
    };

    it.each(MECHANICS)("gives every living member a safe spot for %s", (mechanic) => {
      SEEDS.forEach(seed => {
        const plan = layout(mechanic, BATTLE, ALL_ALIVE, 0, seeded(seed));
        plan.spots.forEach((spot, slot) => {
          expect({ slot, spot, safe: safe(mechanic, plan.shapes, spot) }).toEqual({ slot, spot, safe: true });
        });
      });
    });

    it.each(["puddles", "charge", "chariot", "cleave", "spread"] as Mechanic[])("keeps members apart for %s", (mechanic) => {
      SEEDS.forEach(seed => {
        const { spots } = layout(mechanic, BATTLE, ALL_ALIVE, 0, seeded(seed));
        spots.forEach((p, i) => spots.forEach((q, j) => {
          if (i < j) {
            expect(distancePx(p, q)).toBeGreaterThanOrEqual(36);
          }
        }));
      });
    });

    it("puts a telegraph under the other member of the buster and leaves dead members where they lie", () => {
      const buster = layout("tankbuster", BATTLE, ALL_ALIVE, 1);
      expect(buster.marks).toEqual([{ slot: 1, mark: "buster" }]);
      expect(inside(buster.shapes[0], BATTLE[1])).toBe(true);
      expect(inside(buster.shapes[0], BATTLE[0])).toBe(false);

      const alive = ALL_ALIVE.map((_, i) => i !== 6);
      const chariot = layout("chariot", BATTLE, alive, 0);
      expect(chariot.spots[6]).toEqual(BATTLE[6]);
      const spread = layout("spread", BATTLE, alive, 0);
      expect(spread.marks.map(m => m.slot)).not.toContain(6);
    });
  });

  describe("planFight", () => {
    const fights = SEEDS.map(seed => planFight(PARTY, seeded(seed)));

    it("starts with the spawn, ends with the end, and keeps time order", () => {
      fights.forEach(({ events, duration }) => {
        expect(events[0]).toEqual({ at: 0, kind: "spawn" });
        expect(events[events.length - 1].kind).toBe("end");
        expect(duration).toBe(events[events.length - 1].at);
        expect(duration).toBeGreaterThan(15000);
        expect(duration).toBeLessThan(45000);
        events.forEach((e, i) => i && expect(e.at).toBeGreaterThanOrEqual(events[i - 1].at));
      });
    });

    it("brings the boss down step by step, to its death on a kill and to a sliver on a wipe", () => {
      fights.forEach(({ outcome, events }) => {
        const hp = of(events, "attack").map(a => a.hp);
        hp.forEach((value, i) => i && expect(value).toBeLessThanOrEqual(hp[i - 1]));
        if (outcome === "kill") {
          expect(of(events, "limitBreak")).toHaveLength(1);
          expect(of(events, "defeat")).toHaveLength(1);
          expect(of(events, "victory")).toHaveLength(1);
          expect(of(events, "wipe")).toHaveLength(0);
        } else {
          expect(of(events, "wipe")).toHaveLength(1);
          expect(of(events, "defeat")).toHaveLength(0);
          expect(hp[hp.length - 1]).toBeGreaterThan(0.02);
        }
      });
    });

    it("kills the boss most of the time, but not always", () => {
      const kills = fights.filter(f => f.outcome === "kill").length;
      expect(kills).toBeGreaterThan(fights.length * 0.5);
      expect(kills).toBeLessThan(fights.length);
    });

    it("has members die and get raised in some fights", () => {
      expect(fights.some(f => of(f.events, "death").length && of(f.events, "raise").length)).toBe(true);
      expect(fights.some(f => of(f.events, "death").length === 0)).toBe(true);
    });

    it("lets only the living act, and gets everyone up by the end", () => {
      fights.forEach(({ events }) => {
        const alive = PARTY.map(() => true);
        events.forEach(e => {
          switch (e.kind) {
            case "attack":
            case "heal":
            case "aoeHeal":
            case "raise":
            case "provoke":
            case "mitigate":
              expect({ e, alive: alive[e.slot] }).toEqual({ e, alive: true });
              break;
            case "hurt":
              expect({ e, alive: alive[e.slot] }).toEqual({ e, alive: true });
              break;
            case "death":
              expect({ e, alive: alive[e.slot] }).toEqual({ e, alive: true });
              alive[e.slot] = false;
              break;
            case "revive":
              expect({ e, alive: alive[e.slot] }).toEqual({ e, alive: false });
              alive[e.slot] = true;
              break;
          }
        });
        expect(alive).toEqual(PARTY.map(() => true));
      });
    });

    it("resolves every telegraph it shows", () => {
      fights.forEach(({ events }) => {
        const shown = of(events, "telegraph").map(t => t.id);
        const resolved = of(events, "resolve").map(r => r.id);
        expect(resolved).toEqual(shown);
      });
    });

    it("keeps every move on the stage", () => {
      fights.forEach(({ events }) => {
        of(events, "move").forEach(m => {
          expect(m.to.x).toBeGreaterThanOrEqual(0);
          expect(m.to.x).toBeLessThanOrEqual(100);
          expect(m.to.y).toBeGreaterThanOrEqual(0);
          expect(m.to.y).toBeLessThanOrEqual(100);
        });
      });
    });

    it("plays the outcome it is asked for", () => {
      SEEDS.slice(0, 30).forEach(seed => {
        const wipe = planFight(PARTY, seeded(seed), { outcome: "wipe" });
        expect(wipe.outcome).toBe("wipe");
        const kill = planFight(PARTY, seeded(seed), { outcome: "kill", mechanics: ["raidwide"] });
        // a kill can still turn into a wipe if everyone dies first; with one raidwide nobody does
        expect(kill.outcome).toBe("kill");
      });
      const enraged = planFight(PARTY, seeded(7), { outcome: "wipe", mechanics: ["raidwide"] });
      expect(of(enraged.events, "cast").map(c => c.cast)).toEqual(["raidwide", "enrage"]);
    });

    it("copes with a party short of tanks and healers", () => {
      const roles: FightRole[] = ["melee", "melee", "ranged", "caster", "melee", "ranged", "caster", "melee"];
      SEEDS.slice(0, 40).forEach(seed => {
        const { events } = planFight(roles, seeded(seed));
        expect(events[events.length - 1].kind).toBe("end");
        // nobody raises without a healer
        expect(of(events, "raise")).toHaveLength(0);
      });
    });
  });
});
