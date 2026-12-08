import { defaultFilter, defaultView, IFilter, IPresetStorage } from "../../../core/Models";
import {
  ABILITY_TYPE_GROUPS,
  ABILITY_TYPE_KEYS,
  allValues,
  chips,
  groupState,
  hiddenCount,
  newPresetNameError,
  OTHER,
  presetNames,
  selectedPreset,
  setTypes,
  showAll,
  sourcesMatter,
  toggleValue,
  withAttacks
} from "./filter.model";

const TAGS = ["Tank Buster", "AoE", "Share Damage"];

/** A filter that shows everything of a plan with the default tags and no named source. */
function wholeFilter(): IFilter {
  const filter = defaultFilter();
  ABILITY_TYPE_KEYS.forEach(k => filter.abilities[k] = true);
  return filter;
}

describe("the ability types of the filter", () => {
  it("lists each type once and leaves Show unused out", () => {
    expect(ABILITY_TYPE_KEYS).toHaveLength(11);
    expect(new Set(ABILITY_TYPE_KEYS).size).toBe(11);
    expect(ABILITY_TYPE_KEYS).not.toContain("unused");
    expect(ABILITY_TYPE_GROUPS.every(g => g.options.length > 0)).toBe(true);
  });

  // the filter of a plan saved by an older version has no value for the types added later
  it("counts a type without a value as hidden", () => {
    const healing = ABILITY_TYPE_GROUPS.find(g => g.options.some(o => o.key === "partyHealing"))!;
    const abilities = { healing: true, healingBuff: true };

    expect(groupState(abilities, healing)).toBe("some");
    expect(groupState(undefined, healing)).toBe("none");
  });

  it("gives every type a value when all are switched", () => {
    const abilities = setTypes({ healing: true, unused: false }, ABILITY_TYPE_KEYS, true);

    expect(ABILITY_TYPE_KEYS.every(k => abilities[k] === true)).toBe(true);
    expect(abilities.unused).toBe(false);
  });

  it("does not change the filter it is given", () => {
    const abilities = { healing: true };

    setTypes(abilities, ["healing"], false);

    expect(abilities).toEqual({ healing: true });
  });
});

describe("tags and sources of boss attacks", () => {
  it("adds Other after the known values, once", () => {
    expect(allValues(["Boss", "Add"])).toEqual(["Boss", "Add", OTHER]);
    expect(allValues(["Boss", OTHER, "Boss"])).toEqual(["Boss", OTHER]);
    expect(allValues(undefined)).toEqual([OTHER]);
  });

  it("marks the shown ones", () => {
    expect(chips(TAGS, ["AoE", OTHER])).toEqual([
      { value: "Tank Buster", on: false },
      { value: "AoE", on: true },
      { value: "Share Damage", on: false },
      { value: OTHER, on: true },
    ]);
  });

  it("shows all without a list of shown ones", () => {
    expect(chips(["Boss"], undefined).every(c => c.on)).toBe(true);
  });

  it("switches one and keeps the others", () => {
    expect(toggleValue(TAGS, ["AoE", OTHER], "AoE")).toEqual([OTHER]);
    expect(toggleValue(TAGS, ["AoE", OTHER], "Tank Buster")).toEqual(["Tank Buster", "AoE", OTHER]);
  });

  // a preset made in another plan can list tags this plan does not have
  it("drops shown values the plan does not know", () => {
    expect(toggleValue(["AoE"], ["AoE", "Gone"], OTHER)).toEqual(["AoE", OTHER]);
  });

  it("gives the sources a row only when there is something to choose or to bring back", () => {
    expect(sourcesMatter(chips([], [OTHER]))).toBe(false);
    expect(sourcesMatter(chips(["Boss"], ["Boss", OTHER]))).toBe(true);
    expect(sourcesMatter(chips([], []))).toBe(true);
  });
});

describe("what the filter hides", () => {
  it("is nothing for a filter that shows the plan whole", () => {
    expect(hiddenCount(wholeFilter(), TAGS, [])).toBe(0);
  });

  it("counts types, unused abilities, tags, sources and damage types", () => {
    const filter = wholeFilter();
    filter.abilities.enmity = false;
    filter.abilities.unused = false;
    filter.attacks!.tags = ["AoE", OTHER];
    filter.attacks!.sources = [OTHER];
    filter.attacks!.isPhysical = false;

    // enmity, unused, two tags, the source "Boss", physical
    expect(hiddenCount(filter, TAGS, ["Boss"])).toBe(6);
  });

  it("counts the types an older plan has no value for", () => {
    const filter = wholeFilter();
    delete filter.abilities.partyHealing;
    delete filter.abilities.partyHealingBuff;

    expect(hiddenCount(filter, TAGS, [])).toBe(2);
  });

  it("reads a plan saved without a boss attack filter as showing every attack", () => {
    const filter: IFilter = { abilities: wholeFilter().abilities };

    expect(hiddenCount(filter, TAGS, ["Boss"])).toBe(0);
    expect(withAttacks(filter, TAGS, ["Boss"]).attacks).toEqual({
      tags: [...TAGS, OTHER],
      sources: ["Boss", OTHER],
      isMagical: true,
      isPhysical: true,
      isUnaspected: true,
      fflogsSource: "damage",
      keywords: []
    });
  });

  it("times imported attacks from damage, as the panel shows, when a saved filter has no source", () => {
    const filter = wholeFilter();
    delete filter.attacks!.fflogsSource;

    expect(withAttacks(filter, TAGS, []).attacks!.fflogsSource).toBe("damage");
    expect(showAll({ abilities: {} }, TAGS, []).attacks!.fflogsSource).toBe("damage");
  });

  it("keeps the boss attack filter a plan has", () => {
    const filter = wholeFilter();
    filter.attacks!.tags = ["AoE"];

    expect(withAttacks(filter, TAGS, []).attacks!.tags).toEqual(["AoE"]);
  });

  it("shows everything again, and keeps where FFLogs attacks are timed from", () => {
    const filter: IFilter = {
      abilities: { healing: true, unused: false },
      attacks: {
        tags: [], sources: [], isMagical: false, isPhysical: false, isUnaspected: false,
        fflogsSource: "cast", keywords: []
      }
    };

    const shown = showAll(filter, TAGS, ["Boss"]);

    expect(hiddenCount(shown, TAGS, ["Boss"])).toBe(0);
    expect(shown.attacks!.fflogsSource).toBe("cast");
    expect(filter.abilities.unused).toBe(false);
    expect(filter.attacks!.tags).toEqual([]);
  });
});

describe("presets of the filter", () => {
  const preset = () => ({ filter: defaultFilter(), view: defaultView(), jobFilters: {} });
  const presets: IPresetStorage = { Tanks: preset(), Healers: preset() };

  it("lists the names in order", () => {
    expect(presetNames(presets)).toEqual(["Healers", "Tanks"]);
    expect(presetNames(null)).toEqual([]);
  });

  // older versions kept the id of the plan as the chosen preset
  it("has no chosen preset when none has the name", () => {
    expect(selectedPreset("Tanks", presets)).toBe("Tanks");
    expect(selectedPreset("0f8fad5b-d9cb-469f-a165-70867728950e", presets)).toBeUndefined();
    expect(selectedPreset(undefined, presets)).toBeUndefined();
    expect(selectedPreset("toString", presets)).toBeUndefined();
  });

  it("wants a name no other preset has", () => {
    expect(newPresetNameError("  ", presets)).toBe("required");
    expect(newPresetNameError(" Tanks ", presets)).toBe("taken");
    expect(newPresetNameError("Melee", presets)).toBeNull();
    expect(newPresetNameError("Melee", undefined)).toBeNull();
  });
});
