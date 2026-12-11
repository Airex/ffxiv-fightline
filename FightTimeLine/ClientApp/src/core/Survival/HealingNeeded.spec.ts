import { aoe, boss, damage, hits, hp, job, notHealed, play } from "../../tests/testFunctions";
import { calculateMitigationForAllAttacks } from "../Defensives/functions";
import { healingNeeded } from "./HealingNeeded";

afterEach(() => {
  localStorage.clear();
});

const party = [job("WAR", hp(100000)), job("WHM", hp(60000))];

/** The healing needed before each attack, by attack name. */
function needed(p: ReturnType<typeof play>) {
  const result = healingNeeded(p.holders, calculateMitigationForAllAttacks(p.holders));
  const byName = new Map<string, ReturnType<typeof result.get>>();
  result.forEach((v, id) => byName.set(p.holders.bossAttacks.get(id).attack.name, v));
  return byName;
}

describe("healingNeeded", () => {
  it("is what a chain took, before the next hit that starts from full HP", () => {
    const p = play(
      ...party,
      boss("0:10", "First", damage(40000), aoe),
      boss("0:13", "Second", damage(15000), aoe, notHealed("WAR", "WHM")),
      boss("0:25", "Third", damage(1000), aoe)
    );
    const n = needed(p);

    expect([...n.keys()]).toEqual(["Third"]);
    const third = n.get("Third");
    // WAR: 100k - 40k - 15k = 45k left; WHM: 60k - 55k = 5k left
    expect(third.players.map((x) => [x.jobId, Math.round(x.amount), x.seconds])).toEqual([
      ["WAR", 55000, 12],
      ["WHM", 55000, 12],
    ]);
    expect(third.total).toBeCloseTo(110000);
    expect(third.perSecond).toBeCloseTo(110000 / 12);
    expect(third.players[0].afterAttackId).toBe(p.attackId("Second"));
  });

  it("is nothing for hits that each start from full HP", () => {
    const p = play(...party, boss("0:10", "First", damage(40000), aoe), boss("0:25", "Second", damage(40000), aoe));
    expect(needed(p).size).toBe(0);
  });

  it("waits for the end of a chain", () => {
    const p = play(
      ...party,
      boss("0:10", "First", damage(10000), aoe),
      boss("0:13", "Second", damage(10000), aoe, notHealed("WAR", "WHM")),
      boss("0:16", "Third", damage(10000), aoe, notHealed("WAR", "WHM")),
      boss("0:30", "Fourth", damage(1000), aoe)
    );
    const n = needed(p);
    expect([...n.keys()]).toEqual(["Fourth"]);
    expect(Math.round(n.get("Fourth").players[0].amount)).toBe(30000);
    expect(n.get("Fourth").players[0].seconds).toBe(14);
  });

  it("counts max HP, as a raise, when the chain kills", () => {
    const p = play(
      ...party,
      boss("0:10", "First", damage(40000), aoe),
      boss("0:13", "Second", damage(30000), aoe, notHealed("WHM")),
      boss("0:25", "Third", damage(1000), aoe)
    );
    const whm = needed(p).get("Third").players.find((x) => x.jobId === "WHM");
    expect(whm.amount).toBe(60000);
    expect(whm.dies).toBe(true);
  });

  it("counts a player at their next hit, from the chain's last", () => {
    const p = play(
      ...party,
      boss("0:10", "First", damage(40000), aoe),
      boss("0:13", "Second", damage(10000), aoe, notHealed("WHM")),
      boss("0:20", "Buster", damage(1000), hits("targeted", "WAR")),
      boss("0:33", "Third", damage(1000), aoe)
    );
    const n = needed(p);
    expect([...n.keys()]).toEqual(["Third"]);
    expect(n.get("Third").players.map((x) => [x.jobId, x.seconds])).toEqual([["WHM", 20]]);
  });

  it("goes on through a hit in the same second as the chain's last", () => {
    const p = play(
      ...party,
      boss("0:10", "First", damage(10000), aoe),
      boss("0:13", "Second", damage(10000), aoe, notHealed("WAR", "WHM")),
      boss("0:13.5", "Second B", damage(5000), aoe),
      boss("0:25", "Third", damage(1000), aoe)
    );
    const n = needed(p);
    expect([...n.keys()]).toEqual(["Third"]);
    const war = n.get("Third").players.find((x) => x.jobId === "WAR");
    expect(Math.round(war.amount)).toBe(25000);
    expect(n.get("Third").players[0].afterAttackId).toBe(p.attackId("Second B"));
  });
});
