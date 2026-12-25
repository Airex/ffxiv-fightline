import {
  TableAction,
  TableActionHost,
  TableActionTarget,
} from "../../core/TableActions";
import {
  actionForKey,
  buildMenu,
  hasActions,
  isInOverlay,
  isTypingTarget,
  keyOf,
  mergeJobsFilter,
  REDO_KEYS,
  fflogsTableLink,
  acceptsValue,
  cheatSheetUrl,
  parseOptions,
  tableLink,
  tableQuery,
  UNDO_KEYS,
} from "./tableview.model";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { ChoiceOptionsSetting, TableOptionSettingType } from "../../core/ExportModels";

describe("tableview.model", () => {
  const host = {} as TableActionHost;
  const action = (
    id: string,
    place: TableAction["place"],
    extra: Partial<TableAction> = {}
  ): TableAction => ({
    id,
    place,
    label: "label." + id,
    appliesTo: (t: TableActionTarget) => !!t.attack,
    run: () => undefined,
    ...extra,
  });

  const attack = { id: "b1" } as any;
  const edit = action("edit", "row", { keys: ["Enter"] });
  const remove = action("delete", "row", { keys: ["Delete"], danger: true });
  const paste = action("paste", "row", { keys: ["Ctrl+V"], enabled: () => false });
  const removeItem = action("removeItem", "item", {
    keys: ["Delete"],
    appliesTo: (t) => !!t.itemId && t.itemId.startsWith("u"),
  });
  const add = action("add", "cell", {
    appliesTo: (t) => !!t.column?.refId,
    choices: () => [{ id: "a1", text: "Rampart" }],
  });
  const actions = [edit, remove, paste, removeItem, add, action("new", "table", { appliesTo: () => true })];

  describe("buildMenu", () => {
    it("groups the actions that apply by place, in the order asked", () => {
      const groups = buildMenu(actions, { attack, itemId: "u1", column: { text: "", refId: "j1" } }, host, ["item", "cell", "row"]);
      expect(groups.map((g) => g.map((e) => e.action.id))).toEqual([
        ["removeItem"],
        ["add"],
        ["edit", "delete", "paste"],
      ]);
      expect(groups[1][0].choices).toEqual([{ id: "a1", text: "Rampart" }]);
      expect(groups[2].map((e) => e.enabled)).toEqual([true, true, false]);
    });

    it("leaves out places with nothing in them", () => {
      expect(buildMenu(actions, { attack }, host, ["item", "cell", "row"]).length).toBe(1);
      expect(buildMenu(actions, {}, host, ["row"])).toEqual([]);
    });

    it("tells whether a cell has a +", () => {
      expect(hasActions(actions, { attack, column: { text: "", refId: "j1" } }, host, "cell")).toBe(true);
      expect(hasActions(actions, { attack, column: { text: "" } }, host, "cell")).toBe(false);
    });
  });

  describe("keys", () => {
    const key = (k: string, mods: Partial<KeyboardEvent> = {}) => keyOf({ key: k, ...mods } as KeyboardEvent);

    it("names the keys actions take", () => {
      expect(key("Delete")).toBe("Delete");
      expect(key("Backspace")).toBe("Delete");
      expect(key("Enter")).toBe("Enter");
      expect(key("c", { ctrlKey: true })).toBe("Ctrl+C");
      expect(key("v", { metaKey: true })).toBe("Ctrl+V");
      expect(key("z", { ctrlKey: true, shiftKey: true })).toBe("Ctrl+Shift+Z");
      expect(UNDO_KEYS).toContain(key("z", { ctrlKey: true }));
      expect(REDO_KEYS).toContain(key("y", { ctrlKey: true }));
      expect(REDO_KEYS).toContain(key("Z", { metaKey: true, shiftKey: true }));
    });

    it("leaves out other keys", () => {
      expect(key("a")).toBeNull();
      expect(key("ArrowUp")).toBeNull();
      expect(key("c", { ctrlKey: true, altKey: true })).toBeNull();
      expect(key("Delete", { altKey: true })).toBeNull();
      expect(key("F5", { ctrlKey: true })).toBeNull();
    });

    it("runs the action of the selected item before the one of its row", () => {
      expect(actionForKey(actions, "Delete", { attack, itemId: "u1" }, host)).toBe(removeItem);
      expect(actionForKey(actions, "Delete", { attack, itemId: "b1" }, host)).toBe(remove);
      expect(actionForKey(actions, "Enter", { attack }, host)).toBe(edit);
    });

    it("runs nothing that does not apply or is greyed out", () => {
      expect(actionForKey(actions, "Delete", {}, host)).toBeUndefined();
      expect(actionForKey(actions, "Ctrl+V", { attack }, host)).toBeUndefined();
      expect(actionForKey(actions, "Ctrl+X", { attack }, host)).toBeUndefined();
    });
  });

  describe("where keys come from", () => {
    afterEach(() => (document.body.innerHTML = ""));

    it("knows text boxes", () => {
      const input = document.createElement("input");
      const div = document.createElement("div");
      const editable = document.createElement("div");
      editable.contentEditable = "true";
      Object.defineProperty(editable, "isContentEditable", { value: true });
      expect(isTypingTarget(input)).toBe(true);
      expect(isTypingTarget(document.createElement("textarea"))).toBe(true);
      expect(isTypingTarget(editable)).toBe(true);
      expect(isTypingTarget(div)).toBe(false);
      expect(isTypingTarget(null)).toBe(false);
    });

    it("knows dialogs and menus", () => {
      document.body.innerHTML =
        '<div class="cdk-overlay-container"><ul><li id="in"></li></ul></div><div id="out"></div>';
      expect(isInOverlay(document.getElementById("in"))).toBe(true);
      expect(isInOverlay(document.getElementById("out"))).toBe(false);
      expect(isInOverlay(null)).toBe(false);
    });
  });

  describe("mergeJobsFilter", () => {
    it("keeps the jobs chosen and shows the ones that joined", () => {
      expect(mergeJobsFilter(["0", "2"], ["0", "1", "2"], ["0", "1", "2", "3"])).toEqual(["0", "2", "3"]);
    });

    it("drops the jobs that left", () => {
      expect(mergeJobsFilter(["0", "2"], ["0", "1", "2"], ["0", "1"])).toEqual(["0"]);
    });

    it("shows every job when nothing was chosen", () => {
      expect(mergeJobsFilter(undefined, [], ["0", "1"])).toEqual(["0", "1"]);
    });
  });
});

describe("the links of a table", () => {
  it("open a plan in a table", () => {
    expect(tableLink("abc", "mitWithAbilities")).toBe("/table/abc/mitWithAbilities");
    expect(tableLink("new", "defence")).toBe("/table/new/defence");
  });

  it("make a new plan from a fight of a report, in a table", () => {
    expect(fflogsTableLink("aBc123", 7, "mitWithAbilities")).toBe("/table/fflogs/aBc123/7/mitWithAbilities");
    expect(fflogsTableLink("aBc123", "12", "defence")).toBe("/table/fflogs/aBc123/12/defence");
  });

  // a code typed in the import dialog is not trusted to be a single part of the link
  it("keep each part to itself", () => {
    expect(fflogsTableLink("a/b?c", 1, "defence")).toBe("/table/fflogs/a%2Fb%3Fc/1/defence");
  });
});

describe("the link of a cheat sheet", () => {
  const url = (fightId: string | undefined, jobId: string) => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    return router.serializeUrl(cheatSheetUrl(router, fightId, jobId));
  };

  it("opens the plan in the Cheat sheet table, with the player chosen", () => {
    expect(url("abc", "WAR")).toBe("/table/abc/cheatSheet?p=WAR");
  });

  it("opens a plan not saved yet on dummy, as Open as Table does", () => {
    expect(url(undefined, "WHM")).toBe("/table/dummy/cheatSheet?p=WHM");
  });
});

describe("the options of a table's link", () => {
  it("are read as each kind of option keeps them", () => {
    expect(parseOptions(TableOptionSettingType.Boolean, "true")).toBe(true);
    expect(parseOptions(TableOptionSettingType.NumberRange, "90")).toBe(90);
    expect(parseOptions(TableOptionSettingType.Tags, "icon,text")).toEqual(["icon", "text"]);
    expect(parseOptions(TableOptionSettingType.LimitedNumberRange, "-5,5")).toEqual([-5, 5]);
  });

  // ?p=<job id> picks the player of a cheat sheet
  it("read a choice as the id chosen", () => {
    expect(parseOptions(TableOptionSettingType.Choice, "WAR")).toBe("WAR");
  });

  // a link to a player who left the party, or a party that changed, gives the first player again
  it("take a choice only from its list", () => {
    const player: ChoiceOptionsSetting = {
      name: "p",
      kind: TableOptionSettingType.Choice,
      displayName: "Player",
      visible: true,
      defaultValue: "WAR",
      options: { items: [{ id: "WAR", text: "Warrior" }, { id: "WHM", text: "White Mage" }] },
    };
    expect(acceptsValue(player, "WHM")).toBe(true);
    expect(acceptsValue(player, "SCH")).toBe(false);
    expect(acceptsValue({ name: "l", kind: TableOptionSettingType.NumberRange, displayName: "", visible: true }, 90)).toBe(true);
  });

  // links and saved options keep the numbers of the kinds: a new kind comes after them
  it("keep the numbers of the kinds there were", () => {
    expect([
      TableOptionSettingType.Boolean,
      TableOptionSettingType.NumberRange,
      TableOptionSettingType.Tags,
      TableOptionSettingType.LimitedNumberRange,
      TableOptionSettingType.Choice,
    ]).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("the query of a table's link", () => {
  it("keeps what is not an option, and has the options as they are now", () => {
    expect(tableQuery("pull=abc:3&ph=b1&l=90", "ph=b2", ["ph", "l"])).toBe("pull=abc%3A3&ph=b2");
    expect(new URLSearchParams(tableQuery("a=v1&b=current", "l=80", ["l"])).get("a")).toBe("v1");
    expect(tableQuery("report=abc&pulls=1,2", "", ["show"])).toBe("report=abc&pulls=1%2C2");
  });

  it("is empty when there is nothing to say", () => {
    expect(tableQuery(undefined, "", ["ph"])).toBe("");
    expect(tableQuery("ph=gone", "", ["ph"])).toBe("");
    expect(tableQuery("", "ph=b1", ["ph"])).toBe("ph=b1");
  });
});
