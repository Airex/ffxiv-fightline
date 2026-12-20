import { aoe, boss, damage, hp, job, jobs, play, shieldsCarryOver } from "../../tests/testFunctions";
import { TimeOffset } from "../Models";
import { ShieldTracker } from "./functions";

// Haima and Panhaima (Patch 7.5 job guide): a barrier of a heal of 300 (200) potency and 5 stacks;
// "When the barrier is completely absorbed, a stack of Haimatinon is consumed and a new barrier is
// applied". Read as up to 5 new barriers after the first, for 15 s.

type Played = ReturnType<typeof play>;
type Result = ReturnType<Played["mitigate"]>;

const of = (result: Result, who: string) => result.mitigations.find((m) => m.id === who);
const sge = job("SGE", hp(100000));
const haima = jobs.SGE("0:00", "Haima");

/** How big one Haima barrier is on the Sage, as the plan works it out. */
const barrier = (): number => of(play(sge, haima, boss("0:01", "probe", damage(1), aoe)).mitigate("probe"), "SGE").absorb;

/** A plan with the Sage's Haima at 0:00 and a raidwide of `damages[i]` at 0:01, 0:02… */
const hitsOf = (carryOver: boolean, ...damages: number[]): Played =>
  play(
    ...(carryOver ? [shieldsCarryOver] : []),
    sge,
    haima,
    ...damages.map((d, i) => boss(`0:0${i + 1}` as TimeOffset, `hit ${i + 1}`, damage(d), aoe))
  );

describe("a renewing barrier (Haima)", () => {
  const b = barrier();

  it("is a heal of 300 potency", () => {
    expect(b).toBeGreaterThan(0);
  });

  it("puts a new barrier on after a hit drains it: the next hit meets a full one", () => {
    const plan = hitsOf(true, b * 1.5, 1);

    expect(of(plan.mitigate("hit 1"), "SGE").absorb).toBeCloseTo(b, 3);
    expect(of(plan.mitigate("hit 2"), "SGE").absorb).toBeCloseTo(b, 3);
  });

  it("is not renewed by a hit that leaves some of it", () => {
    const plan = hitsOf(true, b / 2, 1);

    expect(of(plan.mitigate("hit 2"), "SGE").absorb).toBeCloseTo(b / 2, 3);
  });

  it("takes only one barrier's worth of a hit bigger than the barrier: the rest goes through", () => {
    const first = of(hitsOf(true, b * 1.5).mitigate("hit 1"), "SGE");

    expect(first.hpLeft).toBeCloseTo(100000 - b * 0.5, 3);
  });

  it("is renewed 5 times: the 6th barrier drained, nothing is left", () => {
    const plan = hitsOf(true, ...Array(6).fill(b * 1.5), 1);

    for (let i = 1; i <= 6; i++) {
      expect([i, of(plan.mitigate(`hit ${i}`), "SGE").absorb]).toEqual([i, expect.closeTo(b, 3)]);
    }
    expect(of(plan.mitigate("hit 7"), "SGE").absorb).toBe(0);
  });

  it("is gone after its 15 s", () => {
    const plan = play(shieldsCarryOver, sge, haima, boss("0:16", "late", damage(1), aoe));

    expect(of(plan.mitigate("late"), "SGE").absorb).toBe(0);
  });

  it("counts in full at every hit while shields do not carry over, as every shield does", () => {
    const plan = hitsOf(false, b * 1.5, b * 1.5, b * 1.5);

    for (const name of ["hit 1", "hit 2", "hit 3"]) {
      const sage = of(plan.mitigate(name), "SGE");
      expect(sage.absorb).toBeCloseTo(b, 3);
      expect(sage.hpLeft).toBeCloseTo(100000 - b * 0.5, 3);
    }
  });
});

describe("Panhaima", () => {
  it("is a barrier of a 200 potency heal on every player, renewed as Haima's", () => {
    const b = barrier();
    const plan = play(
      shieldsCarryOver,
      sge,
      job("WAR", hp(100000)),
      jobs.SGE("0:00", "Panhaima"),
      boss("0:01", "hit 1", damage(b), aoe),
      boss("0:02", "hit 2", damage(1), aoe)
    );

    expect(of(plan.mitigate("hit 1"), "SGE").absorb).toBeCloseTo((b * 200) / 300, 3);
    expect(of(plan.mitigate("hit 1"), "WAR").absorb).toBeGreaterThan(0);
    // the first hit drained it on the Sage: a new one is there
    expect(of(plan.mitigate("hit 2"), "SGE").absorb).toBeCloseTo((b * 200) / 300, 3);
  });
});

describe("ShieldTracker with a renewing shield", () => {
  const part = { key: "u1|haima", start: 0, end: 15000, amount: 100, renewals: 2 };

  it("fills it again when a hit drains it, and counts each one put on in what is left", () => {
    const tracker = new ShieldTracker();
    tracker.drain("SGE", tracker.current("SGE", [part]), 150);

    expect(tracker.current("SGE", [part])[0].amount).toBe(100);
    expect(tracker.leftovers()).toEqual([{ jobId: "SGE", key: "u1|haima", amount: 200, left: 100 }]);
  });

  it("keeps the renewals it used in a copy", () => {
    const tracker = new ShieldTracker();
    tracker.drain("SGE", tracker.current("SGE", [part]), 100);
    tracker.drain("SGE", tracker.current("SGE", [part]), 100);
    const copy = tracker.clone();
    copy.drain("SGE", copy.current("SGE", [part]), 100);

    expect(copy.current("SGE", [part])).toEqual([]);
    expect(tracker.current("SGE", [part])[0].amount).toBe(100);
  });

  it("does not fill again a shield that does not renew", () => {
    const tracker = new ShieldTracker();
    const plain = { ...part, renewals: undefined };
    tracker.drain("SGE", tracker.current("SGE", [plain]), 150);

    expect(tracker.current("SGE", [plain])).toEqual([]);
  });
});
