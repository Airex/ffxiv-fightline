import { aoe, boss, damage, hp, job, jobs, magical, physical, play } from "../../tests/testFunctions";
import { noTranslation } from "../ExportModels";
import { DamageType } from "../Models";
import { startOffsetConst } from "../Utils";
import {
  CURVE_GROUP,
  CURVE_ITEM,
  curveScale,
  CurveStep,
  mitigationCurve,
  mitigationCurveItem,
  mitigationCurveLabel,
  partyMitigationAt,
  shieldArea,
  stepPath,
  strongRanges,
} from "./MitigationCurve";

afterEach(() => {
  localStorage.clear();
});

const at = (seconds: number) => new Date(startOffsetConst + seconds * 1000);
const party = [job("WAR", hp(100000)), job("WHM", hp(60000)), job("MNK", hp(70000))];

/** The step of the curve the time falls in. */
const stepAt = (steps: CurveStep[], seconds: number) =>
  steps.find((s) => s.start <= at(seconds).valueOf() && at(seconds).valueOf() < s.end);

describe("partyMitigationAt", () => {
  it("counts a party-wide effect for every player while it is on", () => {
    const p = play(...party, jobs.WAR("0:10", "Reprisal"));
    expect(partyMitigationAt(p.holders, at(12), DamageType.Physical).mitigation).toBeCloseTo(0.1);
    expect(partyMitigationAt(p.holders, at(12), DamageType.Magical).mitigation).toBeCloseTo(0.1);
    expect(partyMitigationAt(p.holders, at(5), DamageType.Physical).mitigation).toBe(0);
  });

  it("takes the lowest player: a tank's own cooldown does not lift the curve", () => {
    const p = play(...party, jobs.WAR("0:10", "Rampart"), jobs.WAR("0:10", "Reprisal"));
    expect(partyMitigationAt(p.holders, at(12), DamageType.Physical).mitigation).toBeCloseTo(0.1);
  });

  it("tells the damage types apart", () => {
    const p = play(...party, jobs.MNK("0:10", "Feint"));
    expect(partyMitigationAt(p.holders, at(12), DamageType.Physical).mitigation).toBeCloseTo(0.1);
    expect(partyMitigationAt(p.holders, at(12), DamageType.Magical).mitigation).toBeCloseTo(0.05);
  });

  it("is nothing without players", () => {
    const p = play(boss("0:10", "Hit", damage(1000)));
    expect(partyMitigationAt(p.holders, at(10), DamageType.Physical)).toEqual({ mitigation: 0, shield: 0 });
  });
});

describe("mitigationCurve", () => {
  it("has a step for each stretch, and runs past the last attack", () => {
    const p = play(...party, jobs.WAR("0:10", "Reprisal"), boss("1:00", "Raidwide", damage(80000), aoe));
    const { steps } = mitigationCurve(p.holders);

    expect(stepAt(steps, 5).physical).toBe(0);
    expect(stepAt(steps, 12).physical).toBeCloseTo(0.1);
    expect(stepAt(steps, 40).physical).toBe(0);
    expect(steps[0].start).toBe(startOffsetConst);
    expect(steps[steps.length - 1].end).toBe(at(70).valueOf());
  });

  it("joins stretches that do not change", () => {
    // Rampart starts and ends inside Reprisal, and is the WAR's only: the curve does not move
    const p = play(...party, jobs.WAR("0:10", "Reprisal"), jobs.WAR("0:12", "Rampart"));
    const { steps } = mitigationCurve(p.holders);
    const withReprisal = steps.filter((s) => s.physical > 0);
    expect(withReprisal.length).toBe(1);
  });

  it("draws each attack with damage as a spike of what the party's mitigation leaves", () => {
    const p = play(
      ...party,
      jobs.MNK("0:10", "Feint"),
      boss("0:12", "Slash", damage(100000), physical, aoe),
      boss("0:14", "Blast", damage(100000), magical, aoe),
      boss("0:30", "Nothing", aoe)
    );
    const { spikes } = mitigationCurve(p.holders);

    expect(spikes.map((s) => s.name)).toEqual(["Slash", "Blast"]);
    expect(spikes[0].damage).toBeCloseTo(90000);
    expect(spikes[1].damage).toBeCloseTo(95000);
  });
});

describe("curveScale", () => {
  it("is a half at least, and the top value rounded up to a tenth above it", () => {
    const step = (v: number): CurveStep => ({ start: 0, end: 1, physical: v, magical: 0, shield: 0 });
    expect(curveScale([step(0.1)])).toBe(0.5);
    expect(curveScale([step(0.62)])).toBe(0.7);
    expect(curveScale([step(1.3)])).toBe(1);
  });
});

describe("strongRanges", () => {
  it("draws a type strongly from the attack before up to an attack of that type", () => {
    const spike = (s: number, type: DamageType) =>
      ({ id: "", name: "", at: at(s).valueOf(), type, raw: 1, mitigation: 0, damage: 1 });
    const spikes = [spike(30, DamageType.Physical), spike(60, DamageType.Magical), spike(90, DamageType.All)];

    expect(strongRanges(spikes, DamageType.Physical)).toEqual([
      [startOffsetConst, at(30).valueOf()],
      [at(60).valueOf(), at(90).valueOf()],
    ]);
    expect(strongRanges(spikes, DamageType.Magical)).toEqual([
      [at(30).valueOf(), at(60).valueOf()],
      [at(60).valueOf(), at(90).valueOf()],
    ]);
  });
});

describe("paths", () => {
  const steps: CurveStep[] = [
    { start: at(0).valueOf(), end: at(10).valueOf(), physical: 0, magical: 0, shield: 0 },
    { start: at(10).valueOf(), end: at(20).valueOf(), physical: 0.25, magical: 0.5, shield: 0.25 },
    { start: at(20).valueOf(), end: at(30).valueOf(), physical: 0, magical: 0, shield: 0 },
  ];

  it("draws a step line in tenths of a second, kept to a range", () => {
    expect(stepPath(steps, "physical", 0.5)).toBe("M0.0 100.0 L100.0 100.0 L100.0 52.0 L200.0 52.0 L200.0 100.0 L300.0 100.0");
    expect(stepPath(steps, "magical", 0.5, at(15).valueOf(), at(25).valueOf())).toBe("M150.0 4.0 L200.0 4.0 L200.0 100.0 L250.0 100.0");
  });

  it("closes a shape under each stretch with shields", () => {
    expect(shieldArea(steps, 0.5)).toBe("M100.0 100 L100.0 52.0 L200.0 52.0 L200.0 100 Z");
    expect(shieldArea(steps.map((s) => ({ ...s, shield: 0 })), 0.5)).toBe("");
  });
});

describe("mitigationCurveItem", () => {
  it("is one background item in the curve's row, over the whole curve", () => {
    const p = play(...party, jobs.WAR("0:10", "Reprisal"), boss("1:00", "<b>Raid</b>", damage(80000), aoe));
    const item = mitigationCurveItem(mitigationCurve(p.holders), noTranslation);

    expect(item.id).toBe(CURVE_ITEM);
    expect(item.group).toBe(CURVE_GROUP);
    expect(item.type).toBe("background");
    expect(item.start).toEqual(at(0));
    expect(item.end).toEqual(at(70));
    const content = String(item.content);
    expect(content).toContain('preserveAspectRatio="none"');
    expect(content).toContain('class="mc-spike other"');
    // the tooltip texts are escaped: the timeline does not
    expect(content).not.toContain("<b>");
  });

  it("is nothing without a step", () => {
    expect(mitigationCurveItem({ steps: [], spikes: [] }, noTranslation)).toBeUndefined();
  });

  it("labels the row with what each line is and the top of the scale", () => {
    const t = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${params.top}` : key);
    const label = mitigationCurveLabel(0.5, t);
    expect(label).toContain("mitigationCurve.top 50%");
    expect(label).toContain("mitigationCurve.physical");
  });
});

describe("View → Mitigation Curve", () => {
  it("adds the row under the boss attacks when on, and takes it away when off", () => {
    const p = play(...party, jobs.WAR("0:10", "Reprisal"), boss("1:00", "Raidwide", damage(80000), aoe));
    const presenter = (p.controller as any).presenterManager;
    const setView = (on: boolean) => {
      presenter.view = { ...presenter.view, mitigationCurve: on };
      p.controller.view.applyView(presenter.view);
    };

    expect(p.holders.mitigationCurve.drawn).toBe(false);
    setView(true);
    expect(p.holders.mitigationCurve.drawn).toBe(true);
    setView(false);
    expect(p.holders.mitigationCurve.drawn).toBe(false);
  });
});
