import { AbilityType, IPresetTemplate, defaultView } from "../../core/Models";
import { defaultSettings } from "../../services/SettingsService";
import { ATTACK_COLOR_VARS } from "../../helpers/attackColors";
import {
  ABILITY_FILTER_GROUPS,
  applyPresetEdits,
  checkState,
  ATTACK_COLOR_TYPES,
  COLOR_TYPES,
  dataCenters,
  findServerOption,
  moveItem,
  normalizeRoleOrder,
  parseServerValue,
  presetEdits,
  presetNameError,
  presetsChanged,
  renamedPreset,
  ROLES,
  sameSettings,
  serverValue,
  VIEW_OPTIONS
} from "./settings.model";

// jest runs the specs in node; the project has no node typings, so its globals are declared here
declare const require: (id: string) => any;
declare const __dirname: string;
const fs = require("fs");
const path = require("path");

const preset = (jobs: string[] = []): IPresetTemplate => ({
  filter: { abilities: {} },
  view: defaultView(),
  jobFilters: Object.fromEntries(jobs.map(j => [j, {}]))
});

describe("settings sections", () => {
  it("offer every ability type of the default filter once", () => {
    const keys = ABILITY_FILTER_GROUPS.flatMap(g => g.options.map(o => o.key)).sort();

    expect(keys).toEqual(Object.keys(defaultSettings().main!.defaultFilter!.abilities).sort());
  });

  // attackColorBy is a choice, offered under the options that are on or off
  it("offer every option of the default view", () => {
    expect(VIEW_OPTIONS.map(v => v.key).concat("attackColorBy").sort()).toEqual(Object.keys(defaultView()).sort());
  });

  // the icons were missing from the source for years: the roles of the import order had broken images
  it("have the icon of every role among the files of the site", () => {
    const missing = ROLES.map(r => r.icon).filter(icon => !fs.existsSync(path.join(__dirname, "../..", icon)));

    expect(ROLES.map(r => r.name)).toEqual(["Tank", "Heal", "DD"]);
    expect(missing).toEqual([]);
  });

  it("offer a colour for every effect type but Pet, each with a default", () => {
    const types = Object.keys(AbilityType).filter(k => isNaN(Number(k)) && k !== "Pet").sort();

    expect(COLOR_TYPES.map(c => c.key).sort()).toEqual(types);
    expect(Object.keys(defaultSettings().colors!).filter(k => !k.startsWith("Attack")).sort()).toEqual(types);
  });

  it("offer a colour for the dot of a boss attack, each with a default", () => {
    const keys = ATTACK_COLOR_TYPES.map(c => c.key);
    const colors = defaultSettings().colors!;

    expect(keys.sort()).toEqual(Object.keys(colors).filter(k => k.startsWith("Attack")).sort());
    expect(keys.every(k => /^#[0-9a-f]{6}$/.test(colors[k]))).toBe(true);
    expect(keys.sort()).toEqual(Object.keys(ATTACK_COLOR_VARS).sort());
  });
});

describe("servers", () => {
  const dcs = dataCenters();

  it("round-trip through the select value", () => {
    expect(parseServerValue(serverValue("Odin", "EU"))).toEqual({ server: "Odin", region: "EU" });
  });

  it("parse an empty or broken value as no server", () => {
    expect(parseServerValue("")).toEqual({ server: "", region: "" });
    expect(parseServerValue("Odin")).toEqual({ server: "", region: "" });
    expect(serverValue("", "EU")).toBe("");
  });

  it("are listed once each", () => {
    const values = dcs.flatMap(dc => dc.servers.map(s => s.value));

    expect(new Set(values).size).toBe(values.length);
  });

  it("find the stored server without case", () => {
    expect(findServerOption("odin", "EU", dcs)?.value).toBe("Odin|EU");
  });

  it("find a server stored with the old spelling of the list", () => {
    expect(findServerOption("Tonbery", "JP", dcs)?.value).toBe("Tonberry|JP");
  });

  it("find nothing for an unknown or empty server", () => {
    expect(findServerOption("Nowhere", "EU", dcs)).toBeNull();
    expect(findServerOption("", "", dcs)).toBeNull();
  });
});

describe("normalizeRoleOrder", () => {
  it("keeps a full order", () => {
    expect(normalizeRoleOrder(["DD", "Tank", "Heal"])).toEqual(["DD", "Tank", "Heal"]);
  });

  it("adds the missing roles last and drops unknown and repeated ones", () => {
    expect(normalizeRoleOrder(["Heal", "Melee", "Heal"])).toEqual(["Heal", "Tank", "DD"]);
  });

  it("gives the default order for none", () => {
    expect(normalizeRoleOrder(undefined)).toEqual(["Tank", "Heal", "DD"]);
  });
});

describe("moveItem", () => {
  it("moves an item down and up", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
  });

  it("does not change the given list", () => {
    const list = ["a", "b"];
    moveItem(list, 0, 1);

    expect(list).toEqual(["a", "b"]);
  });

  it("ignores indexes out of range", () => {
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 2)).toEqual(["a", "b"]);
  });
});

describe("checkState", () => {
  it("tells all, none and some", () => {
    expect(checkState([true, true])).toBe("all");
    expect(checkState([false, undefined])).toBe("none");
    expect(checkState([true, false])).toBe("some");
  });
});

describe("sameSettings", () => {
  it("compares one part or the whole settings", () => {
    const a = defaultSettings();
    const b = defaultSettings();
    b.colors!.Utility = "#ffffff";

    expect(sameSettings(a, b, "main")).toBe(true);
    expect(sameSettings(a, b, "colors")).toBe(false);
    expect(sameSettings(a, b)).toBe(false);
  });
});

describe("presets", () => {
  const storage = { Tanks: preset(["PLD", "WAR"]), All: preset() };

  it("are listed by name with their number of job layouts", () => {
    expect(presetEdits(storage)).toEqual([
      { original: "All", name: "All", removed: false, jobs: 0 },
      { original: "Tanks", name: "Tanks", removed: false, jobs: 2 },
    ]);
    expect(presetEdits(null)).toEqual([]);
  });

  it("are unchanged until one is renamed or deleted", () => {
    const edits = presetEdits(storage);
    expect(presetsChanged(edits)).toBe(false);

    edits[0].removed = true;
    expect(presetsChanged(edits)).toBe(true);
  });

  it("need a name no other preset has", () => {
    const edits = presetEdits(storage);

    expect(presetNameError("  ", "All", edits)).toBe("required");
    expect(presetNameError("Tanks", "All", edits)).toBe("taken");
    expect(presetNameError("All", "All", edits)).toBeNull();
    expect(presetNameError("Healers", "All", edits)).toBeNull();
  });

  it("may take the name of a preset that is deleted", () => {
    const edits = presetEdits(storage);
    edits.find(e => e.original === "Tanks")!.removed = true;

    expect(presetNameError("Tanks", "All", edits)).toBeNull();
  });

  it("are stored renamed and without the deleted ones", () => {
    const edits = presetEdits(storage);
    edits.find(e => e.original === "All")!.name = " Everyone ";
    edits.find(e => e.original === "Tanks")!.removed = true;

    expect(applyPresetEdits(storage, edits)).toEqual({ Everyone: storage.All });
  });

  it("keep a preset saved meanwhile in another tab", () => {
    const edits = presetEdits(storage);

    expect(Object.keys(applyPresetEdits({ ...storage, New: preset() }, edits)).sort()).toEqual(["All", "New", "Tanks"]);
  });

  it("move the selection along with a rename, and clear it with a delete", () => {
    const edits = presetEdits(storage);
    edits.find(e => e.original === "All")!.name = "Everyone";
    edits.find(e => e.original === "Tanks")!.removed = true;

    expect(renamedPreset("All", edits)).toBe("Everyone");
    expect(renamedPreset("Tanks", edits)).toBeUndefined();
    expect(renamedPreset("Other", edits)).toBe("Other");
    expect(renamedPreset(undefined, edits)).toBeUndefined();
  });
});
