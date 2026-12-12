import { DamageType, IBossAbility } from "../../core/Models";
import { AttackSequence } from "../../core/AttackSequences";
import { emptyPalette, entryOf, filterPalette, paletteOf, sharedNames } from "./attackPalette.model";

const attack = (id: string, name: string, offset: string, more: Partial<IBossAbility> = {}) => ({
  id,
  attack: { name, offset, type: DamageType.Magical, ...more } as IBossAbility,
});

describe("attackPalette.model", () => {
  const plan = [
    attack("g1", "Gigaflare", "00:50"),
    attack("m1", "Akh Morn", "01:00", { color: "red" }),
    attack("m2", "Akh Morn", "03:00", { color: "red" }),
    attack("m3", "Akh Morn", "02:00", { color: "blue" }),
    attack("s1", "Akh Morn", "04:00", { hitPattern: "stack", hitTargets: ["@tanks"] }),
  ];
  const catalogs = [
    { id: "c1", name: "Alice's", attacks: [{ name: "Twin Fury", type: DamageType.Physical }, { name: "Gigaflare", type: DamageType.Magical }] },
  ];

  describe("paletteOf", () => {
    it("lists the plan's attacks by name with their copies, in the order of the fight, and their colours", () => {
      const palette = paletteOf(plan, []);

      expect(palette.plan.map((e) => [e.known.name, e.known.count, e.ids, e.colors])).toEqual([
        ["Akh Morn", 3, ["m1", "m3", "m2"], ["red", "blue", "red"]],
        ["Akh Morn", 1, ["s1"], [undefined]],
        ["Gigaflare", 1, ["g1"], [undefined]],
      ]);
      expect(palette.catalog).toEqual([]);
    });

    // by how many the plan has, an attack would jump up the list at each stamp
    it("keeps the order when an attack gets another copy", () => {
      const more = [...plan, attack("g2", "Gigaflare", "06:00"), attack("g3", "Gigaflare", "07:00"), attack("g4", "Gigaflare", "08:00")];

      expect(paletteOf(more, []).plan.map((e) => e.known.name)).toEqual(["Akh Morn", "Akh Morn", "Gigaflare"]);
    });

    it("adds the attacks of the picked catalogs that the plan lacks, without copies", () => {
      const palette = paletteOf(plan, catalogs);

      expect(palette.catalog.map((e) => [e.known.name, e.known.catalog, e.ids])).toEqual([["Twin Fury", "Alice's", []]]);
    });

    it("is empty for a plan without named attacks", () => {
      expect(paletteOf([attack("x", " ", "00:10")], [])).toEqual({ plan: [], catalog: [], sequences: [] });
      expect(emptyPalette()).toEqual({ plan: [], catalog: [], sequences: [] });
    });

    it("lists the plan's sequences, then those of the picked catalogs", () => {
      const own: AttackSequence = { id: "s1", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai" } }, { at: 10, attack: { name: "Akh Morn" } }] };
      const theirs = { id: "c2", name: "Bob's", attacks: [], sequences: [{ name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }] }] };

      const palette = paletteOf(plan, [...catalogs, theirs], [own]);

      expect(palette.sequences.map((s) => [s.key, s.name, s.catalog, s.sequence.attacks.length])).toEqual([
        ["sequence:s1", "Opening", undefined, 2],
        ["sequence:c2:0", "Adds", "Bob's", 1],
      ]);
    });
  });

  it("finds sequences by a part of their name, or of the name of one of their attacks", () => {
    const sequences: AttackSequence[] = [
      { id: "s1", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai" } }] },
      { id: "s2", name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }, { at: 5, attack: { name: "Twin Fury" } }] },
    ];
    const palette = paletteOf(plan, [], sequences);

    expect(filterPalette(palette, "open").sequences.map((s) => s.name)).toEqual(["Opening"]);
    expect(filterPalette(palette, "FURY").sequences.map((s) => s.name)).toEqual(["Adds"]);
    expect(filterPalette(palette, "giga").sequences).toEqual([]);
    expect(filterPalette(palette, " ").sequences).toHaveLength(2);
  });

  it("finds attacks by a part of their name", () => {
    const palette = paletteOf(plan, catalogs);

    const found = filterPalette(palette, " fur ");
    expect([found.plan.length, found.catalog.map((e) => e.known.name)]).toEqual([0, ["Twin Fury"]]);
    expect(filterPalette(palette, "GIGA").plan.map((e) => e.known.name)).toEqual(["Gigaflare"]);
    expect(filterPalette(palette, "  ")).toBe(palette);
  });

  it("finds the entry of an attack wherever it is listed", () => {
    const palette = paletteOf(plan, catalogs);
    const twin = palette.catalog[0];

    expect(entryOf(palette, twin.known.key)).toBe(twin);
    expect(entryOf(palette, palette.plan[1].known.key).ids).toEqual(["s1"]);
    expect(entryOf(palette, "nothing")).toBeUndefined();
    expect(entryOf(palette, null)).toBeUndefined();
  });

  it("knows which attacks share their name with another one", () => {
    const palette = paletteOf(plan, [{ id: "c1", name: "Alice's", attacks: [{ name: "gigaflare", type: DamageType.Physical }] }]);

    const shared = sharedNames(palette);

    expect(palette.plan.map((e) => shared.has(e.known.key))).toEqual([true, true, true]);
    expect(shared.has(palette.catalog[0].known.key)).toBe(true);
    expect(sharedNames(paletteOf([plan[0], plan[1]], [])).size).toBe(0);
  });
});
