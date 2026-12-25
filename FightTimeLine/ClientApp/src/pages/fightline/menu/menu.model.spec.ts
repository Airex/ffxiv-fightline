import { exportFileName, MENU_GROUPS, menuGroups, TABLE_CHOICES, TABLE_MENU_GROUPS, tableTemplateOf, unavailableCommands } from "./menu.model";

const ids = (groups: { items: readonly { id: string }[] }[]) => groups.flatMap(g => g.items.map(i => i.id));

describe("the menu of a plan", () => {
  it("has every command once", () => {
    expect(ids(menuGroups({ showImport: true, signedIn: true }))).toEqual([
      "new", "load", "save", "versions", "copyLink", "share", "publish", "gallery", "export", "bossTemplates", "attackCatalogs", "clearUses",
      "tableView", "openTable",
      "fflogsImport", "fflogsBossAttacks", "comparePull", "reportStats",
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

  it("offers the seven tables under Open as Table", () => {
    const openTable = MENU_GROUPS.flatMap(g => g.items).find(i => i.id === "openTable")!;

    expect(openTable.choices).toBe(TABLE_CHOICES);
    expect(TABLE_CHOICES.map(c => c.template)).toEqual([
      "defence", "descriptive", "mitigations", "mitWithAbilities", "damageTaken", "cooldownUse", "cheatSheet",
    ]);
  });
});

describe("the menu of a table", () => {
  const table = (options: { showImport?: boolean; signedIn?: boolean } = {}) =>
    menuGroups({ showImport: true, signedIn: true, table: "mitWithAbilities", ...options });

  it("has the commands of the timeline, with Open on timeline, the tables to switch to and Image", () => {
    expect(ids(table())).toEqual([
      "new", "load", "save", "versions", "copyLink", "share", "publish", "gallery", "export", "bossTemplates", "attackCatalogs", "clearUses",
      "openTimeline", "openTable", "image",
      "fflogsImport", "fflogsBossAttacks",
    ]);
  });

  it("gives every command a name and a line of its own", () => {
    const items = TABLE_MENU_GROUPS.flatMap(g => g.items);

    expect(new Set(items.map(i => i.labelKey)).size).toBe(items.length);
    expect(new Set(items.map(i => i.hintKey)).size).toBe(items.length);
    expect(items.every(i => !!i.icon)).toBe(true);
  });

  // New and the import make the plan in the table, not on the timeline
  it("says that a new plan opens in the table", () => {
    const hint = (id: string) => table().flatMap(g => g.items).find(i => i.id === id)!.hintKey;

    expect(hint("new")).toBe("fightline.toolbar.menu.hint.newTable");
    expect(hint("fflogsImport")).toBe("fightline.toolbar.menu.hint.fflogsImportTable");
    expect(hint("fflogsBossAttacks")).toBe("fightline.toolbar.menu.hint.fflogsBossAttacks");
  });

  it("offers the other tables, not the one it is on", () => {
    const switchTable = table().flatMap(g => g.items).find(i => i.id === "openTable")!;

    expect(switchTable.choices!.map(c => c.template)).toEqual(["defence", "descriptive", "mitigations", "damageTaken", "cooldownUse", "cheatSheet"]);
    expect(TABLE_CHOICES).toHaveLength(7);
  });

  it("leaves the FFLogs commands out for a game without reports, and says to sign in", () => {
    const groups = table({ showImport: false, signedIn: false });

    expect(groups.map(g => g.id)).toEqual(["plan", "tables"]);
    expect(groups[0].items.find(i => i.id === "save")!.hintKey).toBe("fightline.toolbar.menu.hint.saveSignedOut");
  });

  // there is no picture of a table without rows: Image says so instead of making an empty one
  it("greys out a command that cannot be used now, and says why", () => {
    const image = (disabled: ("image" | "export")[]) =>
      menuGroups({ showImport: true, signedIn: true, table: "defence", disabled }).flatMap(g => g.items).find(i => i.id === "image")!;

    expect(image([]).disabled).toBeUndefined();
    expect(image([]).hintKey).toBe("fightline.toolbar.menu.hint.image");
    expect(image(["image"]).disabled).toBe(true);
    expect(image(["image"]).hintKey).toBe("fightline.toolbar.menu.hint.imageEmpty");
    expect(image(["export"]).disabled).toBeUndefined();
  });

  it("is not the menu of the timeline", () => {
    expect(ids(menuGroups({ showImport: true, signedIn: true }))).toContain("tableView");
    expect(ids(table())).not.toContain("tableView");
    expect(ids(menuGroups({ showImport: true, signedIn: true }))).not.toContain("image");
  });
});

describe("the table of a link", () => {
  it("is found whatever the case", () => {
    expect(tableTemplateOf("mitWithAbilities")).toBe("mitWithAbilities");
    expect(tableTemplateOf("mitwithabilities")).toBe("mitWithAbilities");
    expect(tableTemplateOf("DEFENCE")).toBe("defence");
    expect(tableTemplateOf("cheatsheet")).toBe("cheatSheet");
  });

  it("is none for a name that is not a table", () => {
    expect(tableTemplateOf("chart")).toBeUndefined();
    expect(tableTemplateOf(undefined)).toBeUndefined();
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

describe("the commands greyed out", () => {
  it("are none when the plan has its link and the table has rows", () => {
    expect(unavailableCommands({ linkReady: true })).toEqual([]);
    expect(unavailableCommands({ linkReady: true, imageReady: true })).toEqual([]);
  });

  it("are Copy link until the plan has its link, and Image for a table without rows", () => {
    expect(unavailableCommands({ linkReady: false })).toEqual(["copyLink"]);
    expect(unavailableCommands({ linkReady: true, imageReady: false })).toEqual(["image"]);
    expect(unavailableCommands({ linkReady: false, imageReady: false })).toEqual(["copyLink", "image"]);
  });

  it("are also the commands that change the plan, while it is view-only for the user", () => {
    expect(unavailableCommands({ linkReady: true, viewOnly: true })).toEqual(["bossTemplates", "clearUses", "fflogsBossAttacks"]);
    expect(unavailableCommands({ linkReady: true, viewOnly: false })).toEqual([]);
    expect(unavailableCommands({ linkReady: false, viewOnly: true })).toEqual(["copyLink", "bossTemplates", "clearUses", "fflogsBossAttacks"]);
  });

  it.each(["defence", undefined] as const)("say to save a copy on a view-only plan (table: %s), and stay as they were on any other", (table) => {
    const items = (viewOnly: boolean) =>
      menuGroups({ showImport: true, signedIn: true, table, disabled: unavailableCommands({ linkReady: true, viewOnly }) })
        .flatMap(g => g.items);
    const greyed = items(true).filter(i => i.disabled);

    expect(greyed.map(i => i.id)).toEqual(["bossTemplates", "clearUses", "fflogsBossAttacks"]);
    expect(new Set(greyed.map(i => i.hintKey))).toEqual(new Set(["fightline.toolbar.menu.hint.viewOnly"]));
    expect(items(false)).toEqual(menuGroups({ showImport: true, signedIn: true, table }).flatMap(g => g.items));
  });

  // the page hands them to the menu on every check of its template
  it("are the same list for the same state", () => {
    expect(unavailableCommands({ linkReady: false })).toBe(unavailableCommands({ linkReady: false }));
    expect(unavailableCommands({ linkReady: true, imageReady: true })).toBe(unavailableCommands({ linkReady: true }));
  });

  it.each(["defence", undefined] as const)("leave Copy link to say that a plan set to Only editors is view-only by its link (table: %s)", (table) => {
    const copyLink = (editorsOnly?: boolean, linkReady = true) =>
      menuGroups({ showImport: true, signedIn: true, table, editorsOnly, disabled: unavailableCommands({ linkReady }) })
        .flatMap(g => g.items).find(i => i.id === "copyLink")!.hintKey;
    expect(copyLink(true)).toBe("fightline.toolbar.menu.hint.copyLinkEditorsOnly");
    expect(copyLink(false)).toBe("fightline.toolbar.menu.hint.copyLink");
    expect(copyLink()).toBe("fightline.toolbar.menu.hint.copyLink");
    expect(copyLink(true, false)).toBe("fightline.toolbar.menu.hint.copyLinkUnsaved");
  });

  it("make Copy link say to save the plan first", () => {
    const copyLink = menuGroups({ showImport: true, signedIn: true, disabled: unavailableCommands({ linkReady: false }) })
      .flatMap(g => g.items).find(i => i.id === "copyLink")!;
    expect(copyLink.disabled).toBe(true);
    expect(copyLink.hintKey).toBe("fightline.toolbar.menu.hint.copyLinkUnsaved");
  });
});

describe("the menu of a published copy", () => {
  it.each(["defence", undefined] as const)("leaves out what only a plan has, and keeps the rest (table: %s)", (table) => {
    const plan = ids(menuGroups({ showImport: true, signedIn: true, table }));
    const published = ids(menuGroups({ showImport: true, signedIn: true, table, published: true, editorsOnly: true }));

    expect(plan.filter(id => !published.includes(id))).toEqual(["versions", "share", "publish", "gallery"]);
    expect(published).toEqual(plan.filter(id => published.includes(id)));
  });

  it("says that everyone can open its link", () => {
    const copyLink = menuGroups({ showImport: true, signedIn: true, published: true, editorsOnly: true })
      .flatMap(g => g.items).find(i => i.id === "copyLink")!;

    expect(copyLink.hintKey).toBe("fightline.toolbar.menu.hint.copyLinkPublished");
  });

  it("offers Publish and Published plans after Share, also to someone who is not signed in", () => {
    for (const signedIn of [true, false]) {
      const items = menuGroups({ showImport: true, signedIn, disabled: unavailableCommands({ linkReady: false, viewOnly: true }) })[0].items;
      const share = items.findIndex(i => i.id === "share");
      expect(items.slice(share, share + 3).map(i => [i.id, !!i.disabled])).toEqual([["share", false], ["publish", false], ["gallery", false]]);
    }
  });
});
