import { startOffsetConst } from "./Utils";
import { alignmentOf, alignPull, BossAnchor, closeSkipped, isSkipped, packBossCasts, pullAnchors, PullAlignment, shiftAt, toPlanTime } from "./PullAlignment";
import fixture from "./PullAlignment.fixture.json";
import kills from "./PullAlignment.kills.fixture.json";
import expected from "./PullAlignment.kills.expected.json";

const at = (seconds: number) => startOffsetConst + seconds * 1000;
const seconds = (time: number) => (time - startOffsetConst) / 1000;

/** The boss's casts of a kill of the fixture (kind 0), as anchors. */
const kill = (index: number): BossAnchor[] =>
  fixture.kills[index].attacks
    .filter(([, kind]) => kind === 0)
    .map(([name, , s]) => ({ name: fixture.names[name], at: at(s) }));

/** Anchors from "name" and seconds. */
const anchors = (...list: [string, number][]): BossAnchor[] => list.map(([name, s]) => ({ name, at: at(s) }));

/** A cast every 10 s, each of a name of its own, `from`..`to` (seconds), moved by `shift`. */
const casts = (from: number, to: number, shift = 0): BossAnchor[] => {
  const list: BossAnchor[] = [];
  for (let s = from; s <= to; s += 10) {
    list.push({ name: "cast" + s, at: at(s + shift) });
  }
  return list;
};

const found = (a: PullAlignment) => a.stretches.map((s) => [seconds(s.begins), s.shift / 1000, s.anchors]);

/** Each stretch as [begins, shift, anchors]: begins within 3 s, the shift within 1 s. */
const expectStretches = (a: PullAlignment, expected: [number, number, number?][]) => {
  expect(a.stretches).toHaveLength(expected.length);
  expected.forEach(([begins, shift, count], i) => {
    const s = a.stretches[i];
    expect(Math.abs(seconds(s.begins) - begins)).toBeLessThanOrEqual(3);
    expect(Math.abs(s.shift / 1000 - shift)).toBeLessThanOrEqual(1);
    if (count !== undefined) {
      expect(s.anchors).toBe(count);
    }
  });
};

describe("aligning two real kills of one ultimate", () => {
  it("finds the five stretches of the shorter kill against the longer", () => {
    const a = alignPull(kill(0), kill(1));

    expect(a.aligned).toBe(true);
    expect([a.planAnchors, kill(1).length]).toEqual([263, 272]);
    expectStretches(a, [
      [6, -1, 19],
      [89, -4, 15],
      [156, 8, 60],
      [318, -11, 91],
      [799, -39, 60],
    ]);
  });

  it("finds the mirror of them the other way round", () => {
    expectStretches(alignPull(kill(1), kill(0)), [
      [6, 1, 19],
      [93, 4, 15],
      [148, -8, 60],
      [329, 11, 91],
      [838, 39, 60],
    ]);
  });

  it("finds the stretches a wipe at 6:00 got to", () => {
    const wipe = kill(1).filter((c) => c.at < at(360));
    expectStretches(alignPull(kill(0), wipe), [
      [6, -1, 19],
      [89, -4, 15],
      [156, 8, 60],
      [318, -11, 8],
    ]);
  });

  it("finds a kill against itself in one stretch without a shift", () => {
    const a = alignPull(kill(0), kill(0));
    expect(found(a)).toEqual([[6, 0, 263]]);
    expect(a.skipped).toEqual([]);
  });
});

describe("aligning the slowest and the fastest kill of twenty bosses", () => {
  const anchorsOf = (list: number[][]): BossAnchor[] => list.map(([name, s]) => ({ name: kills.names[name], at: at(s) }));
  const bosses = kills.bosses.map((b) => ({ boss: b.boss, slow: anchorsOf(b.slow), fast: anchorsOf(b.fast) }));
  /** Each boss both ways round: one kill as the plan, the other as the pull. */
  const pairs = bosses.flatMap(({ boss, slow, fast }, i) => [
    { name: boss + ", slow plan", plan: slow, pull: fast, stretches: expected[i].slowPlanFastPull },
    { name: boss + ", fast plan", plan: fast, pull: slow, stretches: expected[i].fastPlanSlowPull },
  ]);

  it("has the same twenty bosses in the kills and in what is expected of them", () => {
    expect(bosses).toHaveLength(20);
    expect(expected.map((e) => e.boss)).toEqual(bosses.map((b) => b.boss));
  });

  it.each(pairs)("finds the stretches of a whole kill: $name", ({ plan, pull, stretches }) => {
    const a = alignPull(plan, pull);

    expect(a.aligned).toBe(true);
    expect(a.stretches).toHaveLength(stretches.length);
    a.stretches.forEach((s, i) => {
      expect(Math.abs(s.shift / 1000 - stretches[i].shift)).toBeLessThanOrEqual(1);
      expect(Math.abs(seconds(s.begins) - stretches[i].begins)).toBeLessThanOrEqual(5);
    });
  });

  it("gives a pull cut short only shifts the whole kill has", () => {
    const wrong: string[] = [];
    let cuts = 0;
    for (const { name, plan, pull } of pairs) {
      const whole = alignPull(plan, pull);
      const last = seconds(pull[pull.length - 1].at);
      for (const percent of [15, 25, 40, 50, 60, 75, 90]) {
        cuts++;
        const a = alignPull(plan, pull.filter((c) => seconds(c.at) <= (last * percent) / 100));
        const known = a.stretches.every((s) => whole.stretches.some((w) => Math.abs(w.shift - s.shift) <= 10000));
        if (!a.aligned || !known) {
          wrong.push(`${name}, cut at ${percent} %`);
        }
      }
    }
    expect(cuts).toBe(280);
    // a known limit: 7 casts of this pull are too few, and get a false stretch of -44 s
    expect(wrong).toEqual(["The Tyrant, slow plan, cut at 15 %"]);
  });

  it("does not align a pull of another boss", () => {
    const others = bosses.flatMap((plan) => bosses.filter((b) => b !== plan).map((pull) => ({ plan, pull })));
    expect(others).toHaveLength(380);

    const aligned = others.filter(({ plan, pull }) => alignPull(plan.slow, pull.fast).aligned);
    expect(aligned.map(({ plan, pull }) => `${plan.boss} with a pull of ${pull.boss}`)).toEqual([]);
  });

  it("aligns the largest of them in well under a quarter of a second", () => {
    const sameNames = (p: { plan: BossAnchor[]; pull: BossAnchor[] }) =>
      p.pull.reduce((sum, c) => sum + p.plan.filter((x) => x.name === c.name).length, 0);
    const largest = [...pairs].sort((a, b) => sameNames(b) - sameNames(a))[0];

    const start = performance.now();
    alignPull(largest.plan, largest.pull);
    expect(performance.now() - start).toBeLessThan(250);
  });
});

describe("the alignment of a pull as the plan changes", () => {
  it("is worked out again only when the plan's anchors change", () => {
    const pull = packBossCasts(casts(10, 100, -7).map((c) => ({ name: c.name, ms: c.at - startOffsetConst })));
    const first = alignmentOf(casts(10, 100), pull);
    expect(found(first)).toEqual([[3, -7, 10]]);

    // the same object: not worked out again for anchors of the same names and times
    expect(alignmentOf(casts(10, 100), pull)).toBe(first);
    expect(found(alignmentOf(casts(10, 100, 5), pull))).toEqual([[3, -12, 10]]);
    expect(alignmentOf(casts(10, 90), pull).planAnchors).toBe(9);
    const renamed = casts(10, 100).map((c, i) => (i === 4 ? { ...c, name: "other" } : c));
    expect(found(alignmentOf(renamed, pull))).toEqual([[3, -7, 9]]);
    // another pull has its own, though its casts are the same
    expect(alignmentOf(renamed, { ...pull })).not.toBe(alignmentOf(renamed, pull));
    expect(alignmentOf(renamed, undefined).reason).toBe("noPullCasts");
  });
});

describe("a pull that cannot be aligned", () => {
  const reason = (plan: BossAnchor[], pull: BossAnchor[]) => {
    const a = alignPull(plan, pull);
    expect([a.aligned, a.stretches, a.skipped]).toEqual([false, [], []]);
    // its times stay as they are
    expect([toPlanTime(a, at(50)), shiftAt(a, at(50)), isSkipped(a, at(50))]).toEqual([at(50), undefined, false]);
    return a.reason;
  };

  it("says why: a side without casts, no common names, or too few of them", () => {
    expect(reason([], casts(10, 100))).toBe("noPlanCasts");
    expect(reason(casts(10, 100), [])).toBe("noPullCasts");
    expect(reason(anchors(["A", 10], ["B", 20], ["C", 30]), anchors(["X", 10], ["Y", 20], ["Z", 30]))).toBe("noMatch");
    expect(reason(casts(10, 20), casts(10, 20))).toBe("noMatch");
  });

  it("is aligned from three anchors on", () => {
    expect(found(alignPull(casts(10, 30), casts(10, 30, 5)))).toEqual([[15, 5, 3]]);
  });
});

describe("the stretches of a pull", () => {
  it("drops an attack moved by hand in the plan, and keeps the stretch around it", () => {
    const plan = casts(10, 100);
    // still between its neighbours, but 5 s from where the boss has it
    plan[4] = { ...plan[4], at: plan[4].at + 5000 };

    expect(found(alignPull(plan, casts(10, 100, -7)))).toEqual([[3, -7, 9]]);
  });

  it("matches a name that repeats many times by its order", () => {
    const repeated = (shift: number): BossAnchor[] => [
      ...Array.from({ length: 20 }, (_, i) => ({ name: "Blow", at: at(10 + i * 10) })),
      { name: "Raidwide", at: at(215 + shift) },
      ...Array.from({ length: 20 }, (_, i) => ({ name: "Blow", at: at(220 + i * 10 + shift) })),
    ];
    expect(found(alignPull(repeated(0), repeated(-6)))).toEqual([
      [10, 0, 20],
      [209, -6, 21],
    ]);
  });

  it("takes a jump only where more anchors hold it than it costs, and a longer one needs more", () => {
    // 20 s on costs 3 anchors, 3 minutes on 9
    const jump = (shift: number, count: number) =>
      found(alignPull(casts(10, 400), [...casts(10, 100), ...casts(110, 100 + count * 10, shift)])).map(([, s, n]) => [s, n]);
    expect(jump(20, 3)).toEqual([[0, 10]]);
    expect(jump(20, 4)).toEqual([[0, 10], [20, 4]]);
    expect(jump(180, 9)).toEqual([[0, 10]]);
    expect(jump(180, 10)).toEqual([[0, 10], [180, 10]]);
  });

  it("does not align a pull whose stretches hold less than a quarter of the casts", () => {
    const others = (name: string, count: number) => Array.from({ length: count }, (_, i): BossAnchor => ({ name: name + i, at: at(200 + i * 10) }));
    expect(alignPull([...casts(10, 50), ...others("a", 15)], [...casts(10, 50), ...others("b", 15)]).aligned).toBe(true);
    const a = alignPull([...casts(10, 50), ...others("a", 16)], [...casts(10, 50), ...others("b", 16)]);
    expect([a.aligned, a.reason, a.stretches]).toEqual([false, "noMatch", []]);
  });

  it("takes neighbours of about one shift as one, with the median of all their anchors", () => {
    const pull = [...casts(10, 40), ...casts(50, 80, 30), ...casts(90, 140, 1)].sort((a, b) => a.at - b.at);
    // the four casts 30 s late come after others in the pull: matched in order, they are left out
    const a = alignPull(casts(10, 140), pull);
    expect(found(a)).toEqual([[10, 1, 10]]);
  });

  it("finds what the pull skipped, and nothing on either side of it", () => {
    // the boss was pushed: what the plan has at 1:00 to 1:50 never came
    const a = alignPull(casts(10, 200), [...casts(10, 50), ...casts(120, 200, -60)]);

    expect(found(a)).toEqual([
      [10, 0, 5],
      [60, -60, 9],
    ]);
    // the cut is half way between 0:50 and 1:00 of the pull
    expect(a.skipped).toEqual([{ from: at(55), to: at(115) }]);
    expect([50, 55, 56, 90, 114, 115, 120].map((s) => isSkipped(a, at(s)))).toEqual([false, false, true, true, true, false, false]);
  });

  it("closes up the skipped times: what is planned in one stands where it begins", () => {
    // 0:55 to 1:55 of the plan are skipped, then 2:55 to 3:25
    const a = alignPull(casts(10, 300), [...casts(10, 50), ...casts(120, 170, -60), ...casts(210, 300, -90)]);
    expect(a.skipped.map((g) => [seconds(g.from), seconds(g.to)])).toEqual([[55, 115], [175, 205]]);

    expect([50, 55, 80, 115, 120, 175, 190, 205, 250].map((s) => seconds(closeSkipped(a, at(s))))).toEqual([
      50, 55, 55, 55, 60, 115, 115, 115, 160,
    ]);
    expect(closeSkipped(alignPull([], []), at(80))).toBe(at(80));
    expect(closeSkipped(undefined, at(80))).toBe(at(80));
  });

  it("takes no time off twice where two skipped times overlap", () => {
    const a = { ...alignPull([], []), skipped: [{ from: at(10), to: at(20) }, { from: at(18), to: at(30) }] };
    expect([15, 19, 25, 40].map((s) => seconds(closeSkipped(a, at(s))))).toEqual([10, 10, 10, 20]);
  });

  it("skips nothing where the pull falls behind", () => {
    const a = alignPull(casts(10, 200), [...casts(10, 100), ...casts(110, 200, 20)]);

    expect(a.stretches.map((s) => s.shift)).toEqual([0, 20000]);
    expect(a.skipped).toEqual([]);
  });

  it("moves a time by the stretch it falls in, cut half way between the two", () => {
    const a = alignPull(casts(10, 200), [...casts(10, 100), ...casts(110, 200, 20)]);

    // 1:40 is the last anchor of the first, 2:10 the first of the next: the cut is at 1:55
    expect([0, 100, 114, 115, 130, 500].map((s) => seconds(toPlanTime(a, at(s))))).toEqual([0, 100, 114, 95, 110, 480]);
    expect([shiftAt(a, at(114)), shiftAt(a, at(115))]).toEqual([0, 20000]);
    // before the pull and after its last cast too
    expect(seconds(toPlanTime(a, at(-5)))).toBe(-5);
  });
});

describe("the boss's casts as they are kept", () => {
  it("name each attack once, and give the anchors back by time", () => {
    const packed = packBossCasts([
      { name: "Flare", ms: 1234 },
      { name: "Holy", ms: 5000 },
      { name: "Flare", ms: 9001 },
    ]);
    expect(packed).toEqual({ names: ["Flare", "Holy"], casts: [[0, 1234], [1, 5000], [0, 9001]] });
    expect(pullAnchors(packed)).toEqual([
      { name: "Flare", at: startOffsetConst + 1234 },
      { name: "Holy", at: startOffsetConst + 5000 },
      { name: "Flare", at: startOffsetConst + 9001 },
    ]);
    expect(pullAnchors(undefined)).toEqual([]);
  });
});

describe("a pull that begins at a checkpoint", () => {
  // the plan has casts from 0:10 to 11:40, and a checkpoint at 6:13
  const plan = casts(10, 700);
  const checkpoint = at(373);
  /** The pull's casts from the checkpoint on, `late` seconds later than the plan's. */
  const from = (late = 0) => casts(380, 700, late - 373);

  it("aligns without a jump, and has skipped the plan before it", () => {
    const a = alignPull(plan, from(), [checkpoint]);
    expect(found(a)).toEqual([[7, -373, 33]]);
    expect(a.startsAt).toBe(checkpoint);
    expect(a.skipped).toEqual([{ from: Number.NEGATIVE_INFINITY, to: checkpoint }]);
    expect([isSkipped(a, at(-5)), isSkipped(a, at(372)), isSkipped(a, checkpoint), isSkipped(a, at(500))]).toEqual([true, true, false, false]);
    expect(toPlanTime(a, at(20))).toBe(at(393));
    // nothing to close up: no use is compared across the checkpoint
    expect(closeSkipped(a, at(393))).toBe(at(393));
  });

  it("is found with a handful of casts, which are too few for a jump of that length", () => {
    const names = ["Akh Morn", "Flare", "Holy", "Heavensblaze", "Conviction"];
    // the first three come at the start of the fight as well
    const repeating = anchors(
      ...names.slice(0, 3).map((n, i): [string, number] => [n, 10 + i * 10]),
      ...names.map((n, i): [string, number] => [n, 380 + i * 10])
    );
    const pull = anchors(...names.map((n, i): [string, number] => [n, 7 + i * 10]));

    expect(found(alignPull(repeating, pull))).toEqual([[7, -3, 3]]);
    const a = alignPull(repeating, pull, [checkpoint]);
    expect(found(a)).toEqual([[7, -373, 5]]);
    expect(a.startsAt).toBe(checkpoint);
  });

  it("may begin up to 15 s from it, as from the plan's own 0:00", () => {
    expect(alignPull(plan, from(12), [checkpoint]).startsAt).toBe(checkpoint);
    expect(alignPull(plan, from(-6), [checkpoint]).startsAt).toBe(checkpoint);
    expect(alignPull(plan, from(20), [checkpoint])).toMatchObject({ aligned: true, skipped: [] });
  });

  it("is told from one that begins at the start of the fight, and from one at the next checkpoint", () => {
    expect(alignPull(plan, casts(10, 700), [checkpoint])).toMatchObject({ skipped: [] });
    expect(alignPull(plan, casts(10, 700), [checkpoint]).startsAt).toBeUndefined();
    expect(alignPull(plan, casts(560, 700, -550), [checkpoint, at(550)]).startsAt).toBe(at(550));
  });

  it("changes nothing for the real kills when the plan has none near", () => {
    expect(alignPull(kill(0), kill(1), [])).toEqual(alignPull(kill(0), kill(1)));
    // they begin at the start of the fight, whatever checkpoints the plan has
    expect(alignPull(kill(0), kill(1), [at(400)])).toEqual(alignPull(kill(0), kill(1)));
  });

  it("is worked out again when only the checkpoints change", () => {
    const packed = packBossCasts(from().map((c) => ({ name: c.name, ms: c.at - startOffsetConst })));
    const first = alignmentOf(plan, packed, [checkpoint]);
    expect(alignmentOf(plan, packed, [checkpoint])).toBe(first);
    expect(alignmentOf(plan, packed, []).startsAt).toBeUndefined();
  });
});
