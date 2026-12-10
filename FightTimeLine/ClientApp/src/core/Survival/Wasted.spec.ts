import {
  aoe,
  boss,
  damage,
  hits,
  hp,
  job,
  jobs,
  play,
  shieldsCarryOver,
  target,
  tb,
} from "../../tests/testFunctions";
import { wastedUses } from "./Wasted";

afterEach(() => {
  localStorage.clear();
});

type Played = ReturnType<typeof play>;

/** The wasted uses of the plan as "ability: kind". */
function wasted(p: Played, closeCallShare = 0.1): string[] {
  return wastedUses(p.holders, closeCallShare).map(
    (w) => p.holders.itemUsages.get(w.usageId).ability.ability.name + ": " + w.kind
  );
}

describe("wasted uses", () => {
  const party = [job("WAR", hp(100000)), job("WHM", hp(60000))];

  it("a use while no attack lands is wasted", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(64000), aoe), jobs.WHM("0:10", "Temperance"));
    expect(wasted(p)).toEqual(["Temperance: noHit"]);
  });

  it("a use on a player no attack hits while it is on is wasted", () => {
    // Nascent Flash on the WHM, while only the WAR is hit
    const p = play(
      ...party,
      boss("1:00", "Buster", damage(50000), tb, hits("targeted", "WAR")),
      jobs.WAR("0:55", "Nascent Flash", target("WHM"))
    );
    expect(wasted(p)).toEqual(["Nascent Flash: noHit"]);
  });

  it("a use everyone it covers survives without, with margin to spare, may not be needed", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(20000), aoe), jobs.WAR("0:55", "Reprisal"));
    expect(wasted(p)).toEqual(["Reprisal: notNeeded"]);
  });

  it("a use someone would die, or nearly die, without is not wasted", () => {
    // the WHM dies by 4k without Reprisal
    const lethal = play(...party, boss("1:00", "Raidwide", damage(64000), aoe), jobs.WAR("0:55", "Reprisal"));
    expect(wasted(lethal)).toEqual([]);
    // the WHM keeps 5% without it: below the 10% close-call share
    const close = play(...party, boss("1:00", "Raidwide", damage(57000), aoe), jobs.WAR("0:55", "Reprisal"));
    expect(wasted(close)).toEqual([]);
    // with close calls off, the margin is still 10%
    expect(wasted(close, 0)).toEqual([]);
  });

  it("a shield that ends more than half full is wasted, with shields carrying over", () => {
    const plan = (...extra: Parameters<typeof play>) =>
      play(...party, boss("1:00", "Raidwide", damage(3000), aoe), jobs.WAR("0:55", "Shake It Off"), ...extra);
    const carried = plan(shieldsCarryOver);
    const found = wastedUses(carried.holders, 0.1);
    expect(found.map((w) => w.kind)).toEqual(["shieldLeft"]);
    expect(found[0].percentLeft).toBeGreaterThan(50);
    expect(found[0].percentLeft).toBeLessThan(100);
    // every shield counts in full at every hit: nothing drains, so it is only not needed
    expect(wasted(plan())).toEqual(["Shake It Off: notNeeded"]);
  });

  it("nothing is wasted in a plan without boss attacks", () => {
    expect(wasted(play(...party, jobs.WHM("0:10", "Temperance")))).toEqual([]);
  });
});

describe("wasted-use warnings", () => {
  const plan = () =>
    play(job("WAR", hp(100000)), job("WHM", hp(60000)), boss("1:00", "Raidwide", damage(64000), aoe), jobs.WHM("0:10", "Temperance"));

  it("are off unless the user turns them on", () => {
    expect(plan().warnings(0.1).some((w) => w.type === "wasted")).toBe(false);
  });

  it("are hints about the use, one for each", () => {
    const p = plan();
    const use = p.holders.itemUsages.getAll()[0];
    const ws = p.warnings(0.1, true).filter((w) => w.type === "wasted");
    expect(ws).toEqual([
      expect.objectContaining({
        id: `wasted_${use.id}`,
        message: "Wasted: no hit on anyone it protects @ 00:10",
        source: use.id,
        icon: use.ability.ability.icon,
      }),
    ]);
  });

  it("leave out a use the calculation already warns about", () => {
    // the second Reprisal on the same attack is a duplicate, not a wasted use
    const p = play(
      job("WAR", hp(100000)),
      job("PLD", hp(100000)),
      boss("1:00", "Raidwide", damage(20000), aoe),
      jobs.WAR("0:55", "Reprisal"),
      jobs.PLD("0:56", "Reprisal")
    );
    const ws = p.warnings(0.1, true);
    const pldUse = p.holders.itemUsages.getAll().find((u) => u.ability.job.id === "PLD");
    expect(ws.filter((w) => w.source === pldUse.id).map((w) => w.type)).toEqual(["warning"]);
  });
});

describe("wasted uses on a 10-minute plan with 8 players", () => {
  it("are worked out fast enough for the warnings pass", () => {
    const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` as never;
    const party = ["PLD", "WAR", "WHM", "SCH", "SAM", "DRG", "BRD", "BLM"];
    const fns: Parameters<typeof play> = party.map((j) => job(j, hp(j === "PLD" || j === "WAR" ? 100000 : 60000)));
    for (let s = 15; s <= 600; s += 15) {
      fns.push(boss(time(s), `Hit ${s}`, damage(s % 60 === 0 ? 70000 : 30000), aoe));
    }
    for (let s = 10; s <= 600; s += 10) {
      if (s % 60 === 10) fns.push(jobs.WAR(time(s), "Reprisal"));
      if (s % 90 === 10) fns.push(jobs.PLD(time(s), "Divine Veil"));
      if (s % 120 === 10) fns.push(jobs.WHM(time(s), "Temperance"));
      if (s % 30 === 10) fns.push(jobs.SCH(time(s), "Sacred Soil"));
      if (s % 90 === 20) fns.push(jobs.SAM(time(s), "Feint"));
      if (s % 90 === 40) fns.push(jobs.BLM(time(s), "Addle"));
      if (s % 120 === 40) fns.push(jobs.BRD(time(s), "Troubadour"));
    }
    const p = play(shieldsCarryOver, ...fns);
    const uses = p.holders.itemUsages.getAll().length;
    const started = performance.now();
    const found = wastedUses(p.holders, 0.1);
    const ms = performance.now() - started;
    // eslint-disable-next-line no-console
    console.log(`wasted uses: ${uses} uses, ${found.length} wasted, ${ms.toFixed(0)} ms`);
    expect(uses).toBeGreaterThan(50);
    expect(ms).toBeLessThan(5000);
  });
});
