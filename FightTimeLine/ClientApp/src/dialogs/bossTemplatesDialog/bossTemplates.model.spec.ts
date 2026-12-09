import { Zone } from "../../core/FFLogs";
import { IBossSearchEntry } from "../../core/Models";
import {
  filterTemplates, filterZones, findEncounter, raidZones, safeColor, toPreview, toTemplateRows,
} from "./bossTemplates.model";

describe("bossTemplates.model", () => {
  const zone = (z: Partial<Zone>): Zone => ({
    id: 1, name: "Zone", frozen: false, encounters: [{ id: 10, name: "Boss" }],
    brackets: { min: 6, max: 7, bucket: 0.1, type: "Patch" }, partitions: [], ...z,
  });

  describe("raidZones", () => {
    it("lists the newest zone first", () => {
      const zones = raidZones([zone({ id: 30, name: "Old" }), zone({ id: 62, name: "New" }), zone({ id: 45, name: "Mid" })]);

      expect(zones.map(z => z.name)).toEqual(["New", "Mid", "Old"]);
    });

    it("leaves out dungeons, story fights and content for less than four", () => {
      const zones = raidZones([
        zone({ id: 1, name: "Dungeons (Endgame)" }),
        zone({ id: 2, name: "Trials (Story)" }),
        zone({ id: 3, name: "Duo", brackets: { min: 2, max: 2, bucket: 1, type: "" } }),
        zone({ id: 4, name: "No brackets", brackets: undefined }),
        zone({ id: 5, name: "Savage" }),
      ]);

      expect(zones.map(z => z.name)).toEqual(["Savage"]);
    });

    // such a zone used to be listed as a group that opens to nothing
    it("leaves out a zone without encounters, and takes no zones at all", () => {
      expect(raidZones([zone({ encounters: [] }), zone({ encounters: undefined })])).toEqual([]);
      expect(raidZones(null)).toEqual([]);
    });
  });

  describe("filterZones", () => {
    const zones = raidZones([
      zone({ id: 2, name: "Arcadion (Savage)", encounters: [{ id: 21, name: "Black Cat" }, { id: 22, name: "Honey B. Lovely" }] }),
      zone({ id: 1, name: "Trials (Extreme)", encounters: [{ id: 11, name: "Valigarmanda" }] }),
    ]);

    it("keeps everything for an empty search", () => {
      expect(filterZones(zones, "  ")).toBe(zones);
    });

    it("finds an encounter by a part of its name, in any case", () => {
      const found = filterZones(zones, " honey ");

      expect(found.map(z => z.name)).toEqual(["Arcadion (Savage)"]);
      expect(found[0].encounters.map(e => e.name)).toEqual(["Honey B. Lovely"]);
    });

    // the search used to look at encounter names only
    it("finds a zone by its name and keeps all its encounters", () => {
      const found = filterZones(zones, "savage");

      expect(found.length).toBe(1);
      expect(found[0].encounters.length).toBe(2);
    });

    it("finds nothing for a name no zone or encounter has", () => {
      expect(filterZones(zones, "omega")).toEqual([]);
    });
  });

  it("findEncounter gives the encounter and its zone, or null", () => {
    const zones = raidZones([zone({ id: 7, encounters: [{ id: 70, name: "A" }, { id: 71, name: "B" }] })]);

    expect(findEncounter(zones, 71)).toEqual({ zone: zones[0], encounter: { id: 71, name: "B" } });
    expect(findEncounter(zones, 5)).toBeNull();
  });

  describe("toTemplateRows", () => {
    const entry = (e: Partial<IBossSearchEntry>): IBossSearchEntry => ({ id: "a", name: "Template", ...e });

    it("lists the plan's template first, then the user's own, then the most recently saved", () => {
      const rows = toTemplateRows([
        entry({ id: "old", owner: "Bob", modifiedDate: new Date("2026-01-01") }),
        entry({ id: "new", owner: "Bob", modifiedDate: new Date("2026-06-01") }),
        entry({ id: "mine", owner: "Alice", modifiedDate: new Date("2025-01-01") }),
        entry({ id: "PLAN", owner: "Bob", modifiedDate: new Date("2024-01-01") }),
      ], "Alice", "plan");

      expect(rows.map(r => r.id)).toEqual(["PLAN", "mine", "new", "old"]);
      expect(rows.map(r => r.inPlan)).toEqual([true, false, false, false]);
      expect(rows.map(r => r.mine)).toEqual([false, true, false, false]);
    });

    it("gives nobody's template to a visitor who is not signed in", () => {
      const rows = toTemplateRows([entry({ owner: undefined }), entry({ id: "b", owner: "" })], undefined, "");

      expect(rows.some(r => r.mine || r.inPlan)).toBe(false);
    });

    // the server lets an administrator delete any template, but only its author saves over it
    it("keeps what may be deleted apart from what is the user's own", () => {
      const [row] = toTemplateRows([entry({ owner: "Bob", canRemove: true })], "Admin", "");

      expect(row.canRemove).toBe(true);
      expect(row.mine).toBe(false);
    });

    it("has no date for a template saved before dates were kept", () => {
      const rows = toTemplateRows([
        entry({ id: "a", modifiedDate: "0001-01-01T00:00:00+00:00" as unknown as Date }),
        entry({ id: "b", modifiedDate: "0001-01-01T00:00:00+00:00" as unknown as Date, createDate: "2024-03-02T10:00:00+00:00" as unknown as Date }),
        entry({ id: "c" }),
      ], "Alice", "");

      expect(rows.find(r => r.id === "a")!.modified).toBeNull();
      expect(rows.find(r => r.id === "b")!.modified).toEqual(new Date("2024-03-02T10:00:00+00:00"));
      expect(rows.find(r => r.id === "c")!.modified).toBeNull();
    });

    it("takes no list at all and skips entries without an id", () => {
      expect(toTemplateRows(null, "Alice", "")).toEqual([]);
      expect(toTemplateRows([entry({ id: "" })], "Alice", "")).toEqual([]);
    });
  });

  it("filterTemplates finds a template by its name or its author", () => {
    const rows = toTemplateRows([
      { id: "1", name: "Clean kill", owner: "Bob" },
      { id: "2", name: "Week one", owner: "Carol" },
    ] as never, "Alice", "");

    expect(filterTemplates(rows, "")).toBe(rows);
    expect(filterTemplates(rows, " WEEK").map(r => r.id)).toEqual(["2"]);
    expect(filterTemplates(rows, "bob").map(r => r.id)).toEqual(["1"]);
    expect(filterTemplates(rows, "nothing")).toEqual([]);
  });

  describe("safeColor", () => {
    it("takes a colour name, a hex value and an rgb or hsl function", () => {
      for (const color of ["red", "#f00", "#FF000080", "rgb(255, 0, 0)", "rgba(255,0,0,0.4)", "hsl(120 50% 50% / 0.4)", " aqua "]) {
        expect(safeColor(color), color).toBe(color.trim());
      }
    });

    // a template is written by another user and its colour is put into a style attribute
    it("refuses anything that is more than a colour", () => {
      for (const color of [
        "red;position:fixed", "red; background-image: url(https://example.com/a.png)", "url(https://example.com/a.png)",
        "expression(alert(1))", "rgb(0,0,0);top:0", "#12", "", null, undefined, 5, {},
      ]) {
        expect(safeColor(color), String(color)).toBeNull();
      }
    });
  });

  describe("toPreview", () => {
    const template = (attacks: unknown, downTimes?: unknown) => JSON.stringify({ attacks, downTimes });
    const attack = (ability: object, id = "x") => ({ id, ability });

    it("makes a timeline item for every attack and phase and counts them", () => {
      const preview = toPreview(template(
        [attack({ name: "Raidwide", offset: "00:10", type: 2 }), attack({ name: "Buster", offset: "11:32", type: 1 })],
        [{ id: "d", start: "02:00", end: "02:30", color: "#ff0000", comment: "" }]));

      expect(preview.attacks).toBe(2);
      expect(preview.phases).toBe(1);
      expect(preview.lastAttack).toBe("11:32");
      expect(preview.items.map(i => i.type)).toEqual(["box", "box", "background"]);
      expect(preview.items[0].className).toBe("bossAttack Magical");
      expect(preview.items[1].className).toBe("bossAttack Physical");
      expect(preview.items[2].style).toBe("background-color:#ff0000");
      expect(preview.items[2].end!.valueOf() - preview.items[2].start.valueOf()).toBe(30_000);
    });

    it("takes the last attack by its time, not by its place in the list", () => {
      const preview = toPreview(template([attack({ offset: "09:00" }), attack({ offset: "03:00" })]));

      expect(preview.lastAttack).toBe("09:00");
    });

    // the timeline refuses two items with one id: such a template showed nothing
    it("gives every item an id of its own, whatever ids the template has", () => {
      const preview = toPreview(template(
        [attack({ offset: "00:10" }, "same"), attack({ offset: "00:20" }, "same"), attack({ offset: "00:30" }, null as never)],
        [{ id: "same", start: "00:00", end: "00:05" }]));

      expect(new Set(preview.items.map(i => i.id)).size).toBe(4);
    });

    it("shows a name as text, not as markup", () => {
      const preview = toPreview(template([attack({ name: "<img src=x onerror=alert(1)>", offset: "00:10" })]));

      expect(preview.items[0].content).not.toContain("<img");
      expect(preview.items[0].content).toContain("&lt;img");
    });

    it("names the damage type of an attack only from a known type", () => {
      const preview = toPreview(template([
        attack({ offset: "00:10", type: 2 }),
        attack({ offset: "00:20", type: "constructor" }),
        attack({ offset: "00:30", type: 7 }),
      ]));

      expect(preview.items.map(i => i.className)).toEqual(["bossAttack Magical", "bossAttack", "bossAttack"]);
    });

    it("takes only a colour for a colour", () => {
      const preview = toPreview(template(
        [attack({ offset: "00:10", color: "red" }), attack({ offset: "00:20", color: "red x\" onmouseover=\"alert(1)" })],
        [{ start: "00:00", end: "00:05", color: "red;position:fixed;inset:0" }]));

      expect(preview.items[0].className).toBe("bossAttack red");
      expect(preview.items[1].className).toBe("bossAttack");
      expect(preview.items[2].style).toBeUndefined();
    });

    // templates saved by old versions have no phases at all
    it("reads a template without phases, and one without attacks", () => {
      expect(toPreview(JSON.stringify({ attacks: [attack({ offset: "00:10" })] })).phases).toBe(0);

      const empty = toPreview(JSON.stringify({}));
      expect(empty.items).toEqual([]);
      expect(empty.lastAttack).toBeNull();
    });

    it("skips what is not an attack or a phase", () => {
      const preview = toPreview(template(
        [null, {}, attack({ name: "No time" }), attack({ offset: "soon" }), attack({ offset: "00:10" })],
        [null, { start: "00:10" }, { start: "x", end: "y" }]));

      expect(preview.attacks).toBe(1);
      expect(preview.phases).toBe(0);
    });

    it("throws for data that is not a template", () => {
      expect(() => toPreview("not json")).toThrow();
      expect(() => toPreview("null")).toThrow();
      expect(() => toPreview(undefined as never)).toThrow();
    });
  });
});
