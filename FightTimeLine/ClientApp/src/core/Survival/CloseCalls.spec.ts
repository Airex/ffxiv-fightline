import { aoe, boss, damage, hp, job, play } from "../../tests/testFunctions";
import { closeCallShare, hpLeftPercent, isCloseCall } from "./CloseCalls";
import { HpBar, hpBarItem } from "./HpBars";

afterEach(() => {
  localStorage.clear();
});

describe("the close-call setting", () => {
  it("is 10% of max HP when the user has not set it", () => {
    expect(closeCallShare(undefined)).toBe(0.1);
    expect(closeCallShare(null)).toBe(0.1);
  });

  it("is the user's percent as a share", () => {
    expect(closeCallShare(15)).toBe(0.15);
  });

  it("turns close calls off at 0, and keeps to 0..50%", () => {
    expect(closeCallShare(0)).toBe(0);
    expect(closeCallShare(-5)).toBe(0);
    expect(closeCallShare(90)).toBe(0.5);
    expect(closeCallShare(Number.NaN)).toBe(0.1);
  });
});

describe("a close call", () => {
  it("is a hit survived with less than the share of max HP left", () => {
    expect(isCloseCall(4000, 100000, 0.1)).toBe(true);
    expect(isCloseCall(10000, 100000, 0.1)).toBe(false);
  });

  it("is not a death, nor a hit of a player without HP, nor anything with the setting off", () => {
    expect(isCloseCall(0, 100000, 0.1)).toBe(false);
    expect(isCloseCall(-500, 100000, 0.1)).toBe(false);
    expect(isCloseCall(4000, undefined, 0.1)).toBe(false);
    expect(isCloseCall(undefined, 100000, 0.1)).toBe(false);
    expect(isCloseCall(4000, 100000, 0)).toBe(false);
  });

  it("says the HP left as a whole percent, rounded down", () => {
    expect(hpLeftPercent(4900, 100000)).toBe("4");
    expect(hpLeftPercent(400, 100000)).toBe("<1");
  });
});

describe("close-call warnings", () => {
  const plan = () =>
    play(
      job("WAR", hp(100000)),
      job("WHM", hp(60000)),
      job("SCH", hp(160000)),
      // WAR keeps 4%, WHM dies, SCH keeps 40%
      boss("5:40", "Raidwide", damage(96000), aoe),
    );

  it("warn once for each attack and player that survives with little HP, about the attack", () => {
    const played = plan();
    const closeCalls = played.warnings(0.1).filter((w) => w.id.startsWith("close_call_"));

    expect(closeCalls).toHaveLength(1);
    expect(closeCalls[0].message).toBe("Close call: 4% HP left");
    expect(closeCalls[0].jobId).toBe("WAR");
    expect(closeCalls[0].source).toBe(played.attackId("Raidwide"));
    expect(closeCalls[0].type).toBe("closeCall");
  });

  it("are not made for a player who dies: that is a death warning", () => {
    const warnings = plan().warnings(0.1);

    expect(warnings.some((w) => w.type === "death" && w.jobId === "WHM")).toBe(true);
    expect(warnings.some((w) => w.id.startsWith("close_call_") && w.jobId === "WHM")).toBe(false);
  });

  it("follow the user's setting, and are none at 0", () => {
    expect(plan().warnings(0.5).filter((w) => w.id.startsWith("close_call_")).map((w) => w.jobId).sort()).toEqual(["SCH", "WAR"]);
    expect(plan().warnings(0).some((w) => w.id.startsWith("close_call_"))).toBe(false);
  });

  it("are not made for a player without HP", () => {
    const warnings = play(job("WAR", hp(0)), boss("0:10", "Raidwide", damage(1000), aoe)).warnings(0.5);

    expect(warnings.some((w) => w.id.startsWith("close_call_"))).toBe(false);
  });
});

describe("the HP bar of a close call", () => {
  const bar = (hpLeft: number, dies = false): HpBar => ({
    id: "b",
    jobId: "WAR",
    start: new Date(0),
    maxHp: 100000,
    startHp: 100000,
    notHealed: false,
    shield: 0,
    damage: 100000 - hpLeft,
    hpLeft,
    dies,
    attacks: ["Raidwide"],
    attackIds: ["a"],
  });

  it("is ringed in amber, with the HP left in its tooltip", () => {
    const item = hpBarItem(bar(4000), "WAR", false, "", 0.1);

    expect(item.content).toContain('class="hp-bar close"');
    expect(item.title).toContain("⚠ 4%");
  });

  it("is an amber dot on a phone", () => {
    expect(hpBarItem(bar(4000), "WAR", true, "", 0.1).content).toContain('class="hp-dot close"');
  });

  // View → Close calls off: the bar is the one drawn before the option existed
  it("is drawn as before with the option off", () => {
    expect(hpBarItem(bar(4000), "WAR", false, "", 0)).toEqual(hpBarItem(bar(4000), "WAR", false, ""));
    expect(hpBarItem(bar(4000), "WAR", false, "", 0).content).not.toContain("close");
  });

  it("is red, not amber, when the hit kills", () => {
    const item = hpBarItem(bar(-500, true), "WAR", false, "", 0.1);

    expect(item.content).toContain('class="hp-bar dead"');
    expect(item.content).not.toContain("close");
  });

  it("is not marked for a hit that leaves enough HP", () => {
    expect(hpBarItem(bar(50000), "WAR", false, "", 0.1).content).not.toContain("close");
  });
});
