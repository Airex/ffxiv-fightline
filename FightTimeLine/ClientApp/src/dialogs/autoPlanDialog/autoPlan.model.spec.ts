import { aoe, boss, damage, hp, job, play } from "../../tests/testFunctions";
import { autoPlan } from "../../core/Survival/AutoPlan";
import { builtInPresets, defaultAutoPlanSettings } from "../../core/Survival/AutoPlanSettings";
import {
  allowedCount,
  allPresets,
  autoPlanJobs,
  autoPlanPlayers,
  formatTime,
  lastAttackSecond,
  outcomeOf,
  parseTime,
  presetFor,
  startingPoint,
  withAbility,
} from "./autoPlan.model";

afterEach(() => {
  localStorage.clear();
});

describe("auto-plan dialog model", () => {
  const plan = () =>
    play(
      job("WAR", hp(100000)),
      job("SCH", hp(60000)),
      boss("1:00", "Raidwide", damage(64000), aoe),
      boss("2:05", "Unknown", aoe)
    );

  it("lists the players, and the defensives of each job without follow-ups", () => {
    const p = plan();
    expect(autoPlanPlayers(p.holders).map((x) => x.id)).toEqual(["WAR", "SCH"]);
    const jobs = autoPlanJobs(p.holders);
    expect(jobs.length).toBe(2);
    const war = jobs[0].abilities;
    expect(war.find((a) => a.key === "WAR/Holmgang").invuln).toBe(true);
    expect(war.find((a) => a.key === "WAR/Rampart").invuln).toBe(false);
    const sch = jobs[1].abilities;
    expect(sch.find((a) => a.key === "SCH/Adloquium").gcd).toBe(true);
    expect(sch.some((a) => a.key === "SCH/Consolation")).toBe(false);
  });

  it("knows where the fight ends", () => {
    expect(lastAttackSecond(plan().holders)).toBe(125);
    expect(lastAttackSecond(play(job("WAR")).holders)).toBe(0);
  });

  it("reads and writes times", () => {
    expect(parseTime("1:30")).toBe(90);
    expect(parseTime(" 0:05 ")).toBe(5);
    expect(parseTime("75")).toBe(75);
    expect(parseTime("1:75")).toBeNull();
    expect(parseTime("abc")).toBeNull();
    expect(parseTime("")).toBeNull();
    expect(formatTime(90)).toBe("1:30");
    expect(formatTime(5)).toBe("0:05");
  });

  it("finds the preset the settings are, the remembered one first", () => {
    const presets = allPresets([{ id: "u1", name: "Mine", settings: builtInPresets()[1].settings }]);
    expect(presets.map((p) => p.id)).toEqual(["safe", "average", "limitBreak", "u1"]);
    expect(presetFor(defaultAutoPlanSettings(), presets)).toBe("average");
    expect(presetFor(defaultAutoPlanSettings(), presets, "u1")).toBe("u1");
    expect(presetFor({ ...defaultAutoPlanSettings(), margin: 13 }, presets)).toBeUndefined();
  });

  it("starts from the plan's last run, without players no longer there, or from Average", () => {
    const players = [{ id: "WAR", name: "WAR", icon: "" }];
    expect(startingPoint({ planData: null, players })).toEqual({
      settings: defaultAutoPlanSettings(),
      excluded: [],
      preset: "average",
    });
    const settings = { ...defaultAutoPlanSettings(), margin: 9 };
    const start = startingPoint({ planData: { settings, excludedPlayers: ["WAR", "GONE"], preset: "x" }, players });
    expect(start).toEqual({ settings, excluded: ["WAR"], preset: "x" });
    start.settings.margin = 1;
    expect(settings.margin).toBe(9);
  });

  it("switches abilities, keeping a default choice out of the settings", () => {
    const rampart = { key: "WAR/Rampart", name: "Rampart", icon: "", invuln: false, gcd: false };
    const holmgang = { key: "WAR/Holmgang", name: "Holmgang", icon: "", invuln: true, gcd: false };
    let s = defaultAutoPlanSettings();
    s = withAbility(s, rampart, false);
    expect(s.abilities).toEqual({ "WAR/Rampart": false });
    s = withAbility(s, holmgang, true);
    expect(s.abilities).toEqual({ "WAR/Rampart": false, "WAR/Holmgang": true });
    s = withAbility(withAbility(s, rampart, true), holmgang, false);
    expect(s.abilities).toEqual({});
    const jobs = [{ jobName: "WAR", jobIcon: "", abilities: [rampart, holmgang] }];
    expect(allowedCount(defaultAutoPlanSettings(), jobs)).toEqual({ on: 1, all: 2 });
  });

  it("names the attacks a run could not cover", () => {
    const p = plan();
    const result = autoPlan(p.holders, { settings: defaultAutoPlanSettings(), scope: { kind: "all" }, excludedPlayers: [] });
    const outcome = outcomeOf(p.holders, result, result.add.length);
    expect(outcome.attacks).toBe(2);
    expect(outcome.added).toBe(result.add.length);
    expect(outcome.uncovered).toEqual([
      { attackId: p.attackId("Unknown"), time: "02:05", name: "Unknown", reason: "noDamage", lowestPercent: undefined },
    ]);
  });
});
