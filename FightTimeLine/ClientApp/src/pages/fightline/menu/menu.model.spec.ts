import { exportFileName, MENU_GROUPS, menuGroups, TABLE_CHOICES } from "./menu.model";

const ids = (groups: { items: readonly { id: string }[] }[]) => groups.flatMap(g => g.items.map(i => i.id));

describe("the menu of a plan", () => {
  it("has every command once", () => {
    expect(ids(menuGroups({ showImport: true, signedIn: true }))).toEqual([
      "new", "load", "save", "export", "bossTemplates",
      "tableView", "openTable",
      "fflogsImport", "fflogsBossAttacks",
    ]);
  });

  it("gives every command a name and a line of its own", () => {
    const items = MENU_GROUPS.flatMap(g => g.items);

    expect(new Set(items.map(i => i.labelKey)).size).toBe(items.length);
    expect(new Set(items.map(i => i.hintKey)).size).toBe(items.length);
    expect(items.every(i => !!i.icon)).toBe(true);
  });

  it("leaves the FFLogs commands out for a game without reports", () => {
    const groups = menuGroups({ showImport: false, signedIn: true });

    expect(groups.map(g => g.id)).toEqual(["plan", "tables"]);
    expect(ids(groups)).not.toContain("fflogsImport");
  });

  // Load and Save only said to sign in once they were clicked
  it("says to sign in on the commands that need an account, to someone who is not signed in", () => {
    const hint = (signedIn: boolean, id: string) =>
      menuGroups({ showImport: true, signedIn }).flatMap(g => g.items).find(i => i.id === id)!.hintKey;

    expect(hint(false, "load")).toBe("fightline.toolbar.menu.hint.loadSignedOut");
    expect(hint(false, "save")).toBe("fightline.toolbar.menu.hint.saveSignedOut");
    expect(hint(true, "load")).toBe("fightline.toolbar.menu.hint.load");
    expect(hint(true, "save")).toBe("fightline.toolbar.menu.hint.save");
    expect(hint(false, "new")).toBe(hint(true, "new"));
  });

  it("does not change the list of commands it is made from", () => {
    menuGroups({ showImport: true, signedIn: false });

    expect(MENU_GROUPS[0].items[1].hintKey).toBe("fightline.toolbar.menu.hint.load");
  });

  it("offers the four tables under Open as Table", () => {
    const openTable = MENU_GROUPS.flatMap(g => g.items).find(i => i.id === "openTable")!;

    expect(openTable.choices).toBe(TABLE_CHOICES);
    expect(TABLE_CHOICES.map(c => c.template)).toEqual(["defence", "descriptive", "mitigations", "mitWithAbilities"]);
  });
});

describe("the name of an exported plan", () => {
  it("is the name of the plan", () => {
    expect(exportFileName("M4S week 2")).toBe("M4S week 2.json");
  });

  // every export used to be data.json
  it("is plan.json for a plan without a name", () => {
    expect(exportFileName("")).toBe("plan.json");
    expect(exportFileName(null)).toBe("plan.json");
    expect(exportFileName(undefined)).toBe("plan.json");
    expect(exportFileName("   ")).toBe("plan.json");
  });

  it("leaves out what a file name cannot have", () => {
    expect(exportFileName("P1/P2: \"adds\" <final>?")).toBe("P1 P2 adds final.json");
    expect(exportFileName("a\\b|c*d")).toBe("a b c d.json");
    expect(exportFileName("line\nbreak\ttab")).toBe("line break tab.json");
  });

  it("does not make a hidden or a nameless file", () => {
    expect(exportFileName("..")).toBe("plan.json");
    expect(exportFileName(".hidden")).toBe("hidden.json");
    expect(exportFileName("///")).toBe("plan.json");
  });

  it("keeps names of other languages, and cuts very long ones", () => {
    expect(exportFileName("絶エデン 最終")).toBe("絶エデン 最終.json");
    expect(exportFileName("x".repeat(200))).toBe("x".repeat(80) + ".json");
  });
});
