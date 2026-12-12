import { createController, createHolders } from "../../tests/testFunctions";
import { TranslateService } from "@ngx-translate/core";
import { DamageType, IBossAbility } from "../../core/Models";
import { AttackCatalogService } from "../../services/AttackCatalogService";
import { AttackPaletteService } from "../../services/AttackPaletteService";
import { VisStorageService } from "../../services/VisStorageService";
import { AttackStripComponent } from "./attackStrip.component";

describe("AttackStripComponent", () => {
  let holders: ReturnType<typeof createHolders>;
  let palette: AttackPaletteService;
  let controller: ReturnType<typeof createController>;
  const translate = {
    instant: (key: string, params?: Record<string, unknown>) =>
      key === "knownAttack.hitWho" ? `${params.pattern}: ${params.who}` : key.split(".").pop(),
  } as unknown as TranslateService;

  /** Adds an attack to the plan, as the page does, and gives its id. */
  const add = (name: string, offset: string, more: Partial<IBossAbility> = {}) => {
    const before = new Set(holders.bossAttacks.getAll().map((a) => a.id));
    controller.attacks.addBossAttack("", { name, offset, type: DamageType.Magical, ...more } as IBossAbility);
    return holders.bossAttacks.getAll().find((a) => !before.has(a.id)).id;
  };

  const open = () => {
    const strip = new AttackStripComponent({ holders } as unknown as VisStorageService, palette, translate);
    const marks: string[][] = [];
    strip.mark.subscribe((ids) => marks.push(ids));
    return { strip, marks };
  };

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    holders = createHolders();
    controller = createController(holders);
    palette = new AttackPaletteService({ ready: () => [], sources: () => Promise.resolve([]) } as unknown as AttackCatalogService);
  });

  afterEach(() => localStorage.clear());

  it("has a chip for each attack of the plan, and lists them again when the plan changes", () => {
    add("Gigaflare", "00:50");
    add("Akh Morn", "01:00");
    const { strip } = open();
    expect(strip.palette.plan.map((e) => [e.known.name, e.known.count])).toEqual([["Akh Morn", 1], ["Gigaflare", 1]]);
    expect(strip.empty).toBe(false);

    add("Akh Morn", "02:00");
    strip.version = 1;

    expect(strip.palette.plan.map((e) => [e.known.name, e.known.count])).toEqual([["Akh Morn", 2], ["Gigaflare", 1]]);
  });

  it("says so when the plan has no attacks", () => {
    expect(open().strip.empty).toBe(true);
  });

  it("has chips for the attacks of the picked catalogs, when they are read", () => {
    const { strip } = open();

    palette.catalogs = [{ id: "c1", name: "Alice's", attacks: [{ name: "Twin Fury" }] }];
    palette.changed.next();

    expect(strip.palette.catalog.map((e) => e.known.name)).toEqual(["Twin Fury"]);
  });

  it("tells chips with one name apart by who the attack hits, and its source", () => {
    add("Akh Morn", "01:00");
    add("Akh Morn", "02:00", { hitPattern: "stack", hitTargets: ["@tanks"], source: "Twintania" });
    add("Gigaflare", "03:00");
    const { strip } = open();

    expect(strip.palette.plan.map((e) => strip.detail(e))).toEqual(["raidwide", "stack: tanks, Twintania", ""]);
    expect(strip.type(strip.palette.plan[0])).toBe("magical");
  });

  it("speaks of adding over a table and of stamping over the boss row", () => {
    const { strip } = open();
    expect(strip.hints.chip).toBe("component.attackPalette.chipHint");

    strip.place = "timeline";
    expect(strip.hints).toEqual({ strip: "component.attackPalette.stripArmHint", chip: "component.attackPalette.chipArm" });
  });

  it("marks the copies of the chip pointed at, follows a new copy, and unmarks", () => {
    const m1 = add("Akh Morn", "01:00");
    const { strip, marks } = open();

    strip.point(strip.palette.plan[0]);
    strip.point(strip.palette.plan[0]);
    const m2 = add("Akh Morn", "02:00");
    strip.version = 1;
    strip.point(null);

    expect(marks).toEqual([[m1], [m1, m2], []]);
  });

  it("unmarks when it goes", () => {
    const m1 = add("Akh Morn", "01:00");
    const { strip, marks } = open();
    strip.point(strip.palette.plan[0]);

    strip.ngOnDestroy();

    expect(marks).toEqual([[m1], []]);
  });

  describe("sequences", () => {
    const opening = { id: "s1", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai" } }, { at: 10, attack: { name: "Akh Morn" } }, { at: 42, attack: { name: "Akh Rhai" } }] };

    it("has a chip for each sequence of the plan, and lists them again when the plan changes", () => {
      const { strip } = open();
      expect(strip.palette.sequences).toEqual([]);

      controller.attacks.putSequence(opening);
      strip.version = 1;

      expect(strip.palette.sequences.map((s) => [s.key, s.name])).toEqual([["sequence:s1", "Opening"]]);
      expect(strip.empty).toBe(false);
      expect(strip.namesOf(strip.palette.sequences[0])).toBe("Akh Rhai, Akh Morn, Akh Rhai");
    });

    it("has chips for the sequences of the picked catalogs, when they are read", () => {
      const { strip } = open();

      palette.catalogs = [{ id: "c1", name: "Alice's", attacks: [], sequences: [{ name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }] }] }];
      palette.changed.next();

      expect(strip.palette.sequences.map((s) => [s.name, s.catalog])).toEqual([["Adds", "Alice's"]]);
    });

    it("says which sequence was clicked", () => {
      controller.attacks.putSequence(opening);
      const { strip } = open();
      const added: unknown[] = [];
      strip.add.subscribe((stampable) => added.push(stampable));

      strip.add.emit(strip.palette.sequences[0]);

      expect(added).toEqual([strip.palette.sequences[0]]);
    });
  });
});
