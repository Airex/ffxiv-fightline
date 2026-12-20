import { checkedRows, decodeEntities, MarkupChangedError, parseGuide } from "./guide";
import { actionRow, DAMNATION, guidePage, traitRow } from "./page.fixture";

describe("parseGuide", () => {
  it("reads an action's name, level, recast and tooltip lines", () => {
    const [row] = parseGuide(guidePage([{ anchor: "anchor__onlyaction", rows: [actionRow(DAMNATION)] }]));

    expect(row).toEqual({
      key: "pve_action__31",
      id: "pve_action__31",
      kind: "action",
      name: "Damnation",
      level: 92,
      recastText: "120s",
      recast: 120,
      lines: [
        "Reduces damage taken by 40% and delivers an attack with a potency of 55 every time you suffer physical damage.",
        "Duration: 15s",
        "Primeval Impulse Effect: Healing over time",
        "Cure Potency: 300",
        "Duration: 15s",
      ],
      charges: undefined,
      updated: 0,
      added: 0,
    });
  });

  it("reads a recast written after spaces and new lines, and none for -", () => {
    const rows = parseGuide(
      guidePage([
        {
          anchor: "anchor__onlyaction",
          rows: [
            actionRow({ id: "pve_action__01", name: "Heavy Swing", level: 1, recast: "\n\t\t2.5s", content: "x" }),
            actionRow({ id: "pve_action__02", name: "Defiance", level: 10, recast: "-", content: "x" }),
          ],
        },
      ])
    );

    expect(rows.map((r) => [r.recastText, r.recast])).toEqual([
      ["2.5s", 2.5],
      ["-", undefined],
    ]);
  });

  it("decodes entities, drops Japanese readings and reads Maximum Charges", () => {
    const rows = parseGuide(
      guidePage([
        {
          anchor: "anchor__onlyaction",
          rows: [
            actionRow({
              id: "pve_action__05",
              name: "Arm&#39;s Length",
              level: 32,
              recast: "120s",
              content: "Rushes target &amp; delivers an attack with a potency of 1,500.<br/>Maximum Charges: 3<br>Can&rsquo;t be used while bound.",
            }),
            actionRow({ id: "pve_action__06", name: "<ruby>原初<rt>げんしょ</rt></ruby>の<ruby>激震<rt>げきしん</rt></ruby>", level: 76, content: "x" }),
          ],
        },
      ])
    );

    expect(rows[0].name).toBe("Arm's Length");
    expect(rows[0].lines).toEqual([
      "Rushes target & delivers an attack with a potency of 1,500.",
      "Maximum Charges: 3",
      "Can’t be used while bound.",
    ]);
    expect(rows[0].charges).toBe(3);
    expect(rows[1].name).toBe("原初の激震");
    expect(decodeEntities("&#x41;&lt;&unknown;")).toBe("A<&unknown;");
  });

  it("ties the guide's mark of a new or changed row to the row after it", () => {
    const rows = parseGuide(
      guidePage([
        {
          anchor: "anchor__onlyaction",
          rows: [
            actionRow({ id: "pve_action__01", name: "Heavy Swing", level: 1, content: "x", updated: 1797408000 }),
            actionRow({ id: "pve_action__02", name: "Maim", level: 4, content: "x" }),
            actionRow({ id: "pve_action__03", name: "Primal Ruination", level: 100, content: "x", added: 1797408000 }),
          ],
        },
      ])
    );

    expect(rows.map((r) => [r.name, r.updated, r.added])).toEqual([
      ["Heavy Swing", 1797408000, 0],
      ["Maim", 0, 0],
      ["Primal Ruination", 0, 1797408000],
    ]);
  });

  it("tells role actions, job and role traits, and PvP rows apart, and keys an id used twice", () => {
    const rows = parseGuide(
      guidePage([
        { anchor: "anchor__onlyaction", rows: [actionRow(DAMNATION)] },
        { anchor: "anchor__rollcommonaction", rows: [actionRow({ id: "tank_action__01", name: "Rampart", level: 8, recast: "90s", content: "x" })] },
        { anchor: "anchor__onlytrait", rows: [traitRow({ id: "trait_action__01", name: "Tank Mastery", level: 1, content: "x" })] },
        {
          anchor: "anchor__rollcommontrait",
          rows: [traitRow({ id: "tank_action__01", name: "Enhanced Rampart", level: 94, content: "x" })],
        },
        {
          anchor: "anchor__pvp_onlyaction",
          rows: [
            actionRow({ id: "pvp_action__01", name: "Heavy Swing", level: 30, content: "x" }),
            actionRow({ id: "pvpcommmononlyaction_01", name: "Sprint", level: 30, content: "x" }),
          ],
        },
        { anchor: "anchor__pvp_roleaction", rows: [actionRow({ id: "tank_action__01", name: "Rampart", level: 30, content: "x" })] },
      ])
    );

    expect(rows.map((r) => [r.key, r.kind, r.name])).toEqual([
      ["pve_action__31", "action", "Damnation"],
      ["tank_action__01", "action", "Rampart"],
      ["trait_action__01", "trait", "Tank Mastery"],
      ["tank_action__01~2", "trait", "Enhanced Rampart"],
      ["pvp_action__01", "pvp", "Heavy Swing"],
      ["pvpcommmononlyaction_01", "pvp", "Sprint"],
      ["tank_action__01~3", "pvp", "Rampart"],
    ]);
  });

  it("knows a PvP row by its id where the page has no headings", () => {
    const rows = parseGuide(actionRow({ id: "pvp_action__02", name: "Onslaught", level: 30, content: "x" }));

    expect(rows[0].kind).toBe("pvp");
  });
});

describe("checkedRows", () => {
  const url = "https://na.finalfantasyxiv.com/jobguide/warrior/";

  it("gives the rows of a page as the guide writes it", () => {
    expect(checkedRows(guidePage([{ anchor: "anchor__onlyaction", rows: [actionRow(DAMNATION)] }]), url)).toHaveLength(1);
  });

  it("says the markup changed when a page has no actions, only PvP ones, or a row without a name", () => {
    const pvpOnly = guidePage([
      { anchor: "anchor__pvp_onlyaction", rows: [actionRow({ id: "pvp_action__01", name: "Heavy Swing", level: 30, content: "x" })] },
    ]);
    const nameless = guidePage([{ anchor: "anchor__onlyaction", rows: [actionRow(DAMNATION), actionRow({ id: "pve_action__32", level: 1 })] }]);

    expect(() => checkedRows("<html><body>Maintenance</body></html>", url)).toThrow(MarkupChangedError);
    expect(() => checkedRows(pvpOnly, url)).toThrow("the guide's markup changed: https://na.finalfantasyxiv.com/jobguide/warrior/");
    expect(() => checkedRows(nameless, url)).toThrow("row pve_action__32 has no name");
  });
});
