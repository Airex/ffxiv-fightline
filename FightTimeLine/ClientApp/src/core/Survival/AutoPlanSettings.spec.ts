import {
  abilityAllowed,
  abilityKey,
  builtInPresets,
  DEFAULT_PRESET,
  defaultAutoPlanSettings,
  normalizePlanData,
  normalizeSettings,
  normalizeUserPresets,
  runFor,
  sameSettings,
  savePreset,
} from "./AutoPlanSettings";

describe("auto-plan settings", () => {
  it("has three built-in presets, Average the default, floors going down from Safe", () => {
    const presets = builtInPresets();
    expect(presets.map((p) => p.id)).toEqual(["safe", "average", "limitBreak"]);
    expect(presets.map((p) => p.settings.raidwideFloor)).toEqual([50, 25, 5]);
    expect(DEFAULT_PRESET).toBe("average");
    expect(defaultAutoPlanSettings()).toEqual(presets[1].settings);
  });

  it("gives a new object each time", () => {
    const a = defaultAutoPlanSettings();
    a.abilities["WAR/Rampart"] = false;
    expect(defaultAutoPlanSettings().abilities).toEqual({});
  });

  it("starts invulnerabilities off and everything else on; a choice by hand wins", () => {
    const s = defaultAutoPlanSettings();
    expect(abilityAllowed(s, abilityKey("WAR", "Rampart"), false)).toBe(true);
    expect(abilityAllowed(s, abilityKey("WAR", "Holmgang"), true)).toBe(false);
    s.abilities = { "WAR/Holmgang": true, "WAR/Rampart": false };
    expect(abilityAllowed(s, "WAR/Holmgang", true)).toBe(true);
    expect(abilityAllowed(s, "WAR/Rampart", false)).toBe(false);
  });

  it("checks what it is given: out of range is clamped, rubbish takes the default", () => {
    const s = normalizeSettings({
      raidwideFloor: 400,
      targetedFloor: -3,
      margin: "7",
      cap: 2,
      abilities: { "b/x": true, "a/y": false, bad: "yes" },
      gcdShields: "no",
      preference: "magic",
      order: "time",
      existing: "empty",
    });
    expect(s).toEqual({
      raidwideFloor: 90,
      targetedFloor: 0,
      margin: 7,
      cap: 10,
      abilities: { "a/y": false, "b/x": true },
      gcdShields: true,
      preference: "shortCooldown",
      order: "time",
      existing: "empty",
    });
    expect(Object.keys(s.abilities)).toEqual(["a/y", "b/x"]);
    expect(normalizeSettings(null)).toEqual(defaultAutoPlanSettings());
    expect(normalizeSettings({ cap: "" }).cap).toBeNull();
  });

  it("compares settings by what they plan", () => {
    const a = defaultAutoPlanSettings();
    const b = { ...defaultAutoPlanSettings(), abilities: {} };
    expect(sameSettings(a, b)).toBe(true);
    expect(sameSettings(a, { ...b, margin: 6 })).toBe(false);
    expect(
      sameSettings({ ...a, abilities: { x: true, y: false } }, { ...a, abilities: { y: false, x: true } })
    ).toBe(true);
  });

  it("reads the plan's data and the user's presets, dropping what is broken", () => {
    expect(normalizePlanData(undefined)).toBeNull();
    expect(normalizePlanData({ excludedPlayers: ["WAR", 3], preset: "safe" })).toEqual({
      settings: defaultAutoPlanSettings(),
      excludedPlayers: ["WAR"],
      preset: "safe",
    });
    expect(normalizeUserPresets("x")).toEqual([]);
    expect(
      normalizeUserPresets([{ id: "1", name: "  Mine ", settings: { margin: 0 } }, { id: "2", name: " " }, null])
    ).toEqual([{ id: "1", name: "Mine", settings: { ...defaultAutoPlanSettings(), margin: 0 } }]);
  });

  it("saves a preset under a new name, or over the one of the same name", () => {
    let n = 0;
    const id = () => `p${++n}`;
    const first = savePreset([], "Prog", { ...defaultAutoPlanSettings(), margin: 10 }, id);
    expect(first.id).toBe("p1");
    expect(first.presets[0].settings.margin).toBe(10);
    const again = savePreset(first.presets, "prog ", { ...defaultAutoPlanSettings(), margin: 20 }, id);
    expect(again.id).toBe("p1");
    expect(again.presets.length).toBe(1);
    expect(again.presets[0].name).toBe("prog");
    expect(again.presets[0].settings.margin).toBe(20);
    expect(savePreset(again.presets, "Other", defaultAutoPlanSettings(), id).presets.length).toBe(2);
  });

  it("drops players no longer in the plan from a run", () => {
    const r = runFor(defaultAutoPlanSettings(), { kind: "all" }, ["WAR", "gone"], ["WAR", "WHM"]);
    expect(r.excludedPlayers).toEqual(["WAR"]);
  });
});
