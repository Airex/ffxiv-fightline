import { createController, createHolders } from "../../tests/testFunctions";
import { Subject } from "rxjs";
import { CatalogSource } from "../../core/AttackCatalogs";
import { DamageType, IBossAbility } from "../../core/Models";
import { AttackCatalogService } from "../../services/AttackCatalogService";
import { AttackPaletteService } from "../../services/AttackPaletteService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { VisStorageService } from "../../services/VisStorageService";
import { AttackPaletteComponent } from "./attackPalette.component";

describe("AttackPaletteComponent", () => {
  let holders: ReturnType<typeof createHolders>;
  let dispatcher: DispatcherService<DispatcherPayloads>;
  let refresh: Subject<void>;
  let palette: AttackPaletteService;
  let sources: CatalogSource[];
  let seen: Record<string, unknown[]>;
  let controller: ReturnType<typeof createController>;

  /** Adds an attack to the plan, as the page does, and gives its id. */
  const add = (name: string, offset: string, more: Partial<IBossAbility> = {}) => {
    const before = new Set(holders.bossAttacks.getAll().map((a) => a.id));
    controller.attacks.addBossAttack("", { name, offset, type: DamageType.Magical, ...more } as IBossAbility);
    return holders.bossAttacks.getAll().find((a) => !before.has(a.id)).id;
  };

  const open = () =>
    new AttackPaletteComponent(dispatcher, { items: [], mode: "default", refresh }, { holders } as unknown as VisStorageService, palette);

  const names = (entries: { known: { name: string } }[]) => entries.map((e) => e.known.name);

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    holders = createHolders();
    controller = createController(holders);
    dispatcher = new DispatcherService<DispatcherPayloads>();
    refresh = new Subject<void>();
    sources = [];
    palette = new AttackPaletteService({ ready: () => sources, sources: () => Promise.resolve(sources) } as unknown as AttackCatalogService);
    palette.boss = () => 93;
    seen = {
      paletteArm: [], paletteMark: [], similarAllClick: [], attacksEditAll: [], attacksSetColor: [], attackCatalogsOpen: [],
      sequenceEdit: [], sequenceRemove: [], sequenceKeep: [],
    };
    (Object.keys(seen) as (keyof DispatcherPayloads)[]).forEach((name) => dispatcher.on(name).subscribe((payload) => seen[name].push(payload)));
  });

  afterEach(() => localStorage.clear());

  it("lists the plan's attacks, each once, by name, with their copies", () => {
    const g = add("Gigaflare", "00:50");
    const m1 = add("Akh Morn", "01:00");
    const m2 = add("Akh Morn", "02:00");

    const view = open();

    expect(view.shown.plan.map((e) => [e.known.name, e.ids])).toEqual([["Akh Morn", [m1, m2]], ["Gigaflare", [g]]]);
    expect(view.shown.catalog).toEqual([]);
    expect(view.searchable).toBe(false);
  });

  it("follows the plan when the side panel says it changed", () => {
    add("Akh Morn", "01:00");
    const view = open();

    add("Gigaflare", "02:00");
    refresh.next();

    expect(names(view.shown.plan)).toEqual(["Akh Morn", "Gigaflare"]);
  });

  it("lists the attacks of the catalogs picked for the boss once they are read", async () => {
    add("Akh Morn", "01:00");
    sources = [{ id: "c1", name: "Alice's", attacks: [{ name: "Twin Fury" }, { name: "Akh Morn", type: DamageType.Magical }] }];

    const view = open();
    await Promise.resolve();
    await Promise.resolve();

    expect(view.shown.catalog.map((e) => [e.known.name, e.known.catalog])).toEqual([["Twin Fury", "Alice's"]]);
  });

  it("arms the attack that is clicked, and lets go of it at a second click", () => {
    add("Akh Morn", "01:00");
    const view = open();
    const entry = view.shown.plan[0];

    view.toggle(entry);
    expect(seen.paletteArm).toEqual([entry.known]);

    // the page arms it: the palette shows which one
    palette.arm(entry.known);
    expect(view.armedKey).toBe(entry.known.key);
    expect(view.armedName).toBe("Akh Morn");
    view.toggle(entry);
    expect(seen.paletteArm).toEqual([entry.known, null]);
  });

  it("lets go of the armed attack on Escape, and leaves Escape alone with none armed", () => {
    add("Akh Morn", "01:00");
    const view = open();
    const escape = () => ({ preventDefault: jest.fn(), stopPropagation: jest.fn() });

    const idle = escape();
    view.onEscape(idle as unknown as Event);
    expect(idle.preventDefault).not.toHaveBeenCalled();
    expect(seen.paletteArm).toEqual([]);

    palette.arm(view.shown.plan[0].known);
    const armed = escape();
    view.onEscape(armed as unknown as Event);
    expect(armed.preventDefault).toHaveBeenCalled();
    expect(armed.stopPropagation).toHaveBeenCalled();
    expect(seen.paletteArm).toEqual([null]);
  });

  it("marks the copies of the attack pointed at, follows a new copy, and unmarks when it is left", () => {
    const m1 = add("Akh Morn", "01:00");
    add("Gigaflare", "00:50");
    const view = open();

    view.mark(view.shown.plan[0]);
    view.mark(view.shown.plan[0]);
    const m2 = add("Akh Morn", "02:00");
    refresh.next();
    view.mark(null);
    view.mark(null);

    expect(seen.paletteMark).toEqual([[m1], [m1, m2], []]);
  });

  it("unmarks when the palette goes", () => {
    const m1 = add("Akh Morn", "01:00");
    const view = open();
    view.mark(view.shown.plan[0]);

    view.ngOnDestroy();

    expect(seen.paletteMark).toEqual([[m1], []]);
  });

  it("asks the page for what the menu of an attack offers, and for the catalogs", () => {
    const view = open();

    view.selectAll(["a", "b"]);
    view.editAll(["a", "b"]);
    view.colorAll({ ids: ["a"], color: "red" });
    view.colorAll({ ids: ["a"], color: "" });
    view.openCatalogs();

    expect(seen.similarAllClick).toEqual([["a", "b"]]);
    expect(seen.attacksEditAll).toEqual([["a", "b"]]);
    expect(seen.attacksSetColor).toEqual([{ ids: ["a"], color: "red" }, { ids: ["a"], color: undefined }]);
    expect(seen.attackCatalogsOpen).toHaveLength(1);
  });

  it("offers a search once the list is long, by a part of the name", () => {
    ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta", "Iota"].forEach((name, i) => add(name, "00:" + (10 + i)));
    const view = open();
    expect(view.searchable).toBe(true);

    view.onQuery("eta");

    expect(names(view.shown.plan)).toEqual(["Beta", "Eta", "Theta", "Zeta"]);
    expect(view.total).toBe(9);
  });

  describe("sequences", () => {
    const opening = { id: "s1", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai" } }, { at: 10, attack: { name: "Akh Morn" } }, { at: 42, attack: { name: "Akh Rhai" } }] };

    it("lists the plan's sequences, and those of the catalogs once they are read", async () => {
      controller.attacks.putSequence(opening);
      sources = [{ id: "c1", name: "Alice's", attacks: [], sequences: [{ name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }] }] }];

      const view = open();
      await Promise.resolve();
      await Promise.resolve();

      expect(view.shown.sequences.map((s) => [s.name, s.catalog])).toEqual([["Opening", undefined], ["Adds", "Alice's"]]);
    });

    it("follows the plan when a sequence is kept or removed", () => {
      const view = open();

      controller.attacks.putSequence(opening);
      refresh.next();
      expect(view.shown.sequences.map((s) => s.name)).toEqual(["Opening"]);

      controller.attacks.removeSequence("s1");
      refresh.next();
      expect(view.shown.sequences).toEqual([]);
    });

    it("says how long a sequence is and which attacks it has, each once", () => {
      controller.attacks.putSequence(opening);
      const [sequence] = open().shown.sequences;

      expect(open().lengthOf(sequence)).toBe("0:42");
      expect(open().namesOf(sequence)).toBe("Akh Rhai, Akh Morn");
    });

    it("counts sequences for the search, and finds them by it", () => {
      for (let i = 0; i < 9; i++) {
        controller.attacks.putSequence({ ...opening, id: "s" + i, name: "Sequence " + i });
      }
      const view = open();

      expect(view.searchable).toBe(true);
      view.onQuery("sequence 4");
      expect(view.shown.sequences.map((s) => s.name)).toEqual(["Sequence 4"]);
    });

    it("arms a sequence for the Stamp tool, and lets go of it on a second click", () => {
      controller.attacks.putSequence(opening);
      const view = open();
      const [sequence] = view.shown.sequences;

      view.toggleSequence(sequence);
      palette.arm(sequence);
      view.toggleSequence(sequence);

      expect(view.armedKey).toBe("sequence:s1");
      expect(view.armedName).toBe("Opening");
      expect(seen.paletteArm).toEqual([sequence, null]);
    });

    it("asks the page to change, delete and keep a sequence", () => {
      controller.attacks.putSequence(opening);
      const view = open();
      const [sequence] = view.shown.sequences;

      view.editSequence(sequence);
      view.keepSequence(sequence);
      view.removeSequence(sequence);

      expect(seen.sequenceEdit).toEqual(["s1"]);
      expect(seen.sequenceKeep).toEqual([sequence.sequence]);
      expect(seen.sequenceRemove).toEqual(["s1"]);
      expect(seen.paletteArm).toEqual([]);
    });

    it("lets go of a sequence that is armed before it is deleted", () => {
      controller.attacks.putSequence(opening);
      const view = open();
      const [sequence] = view.shown.sequences;
      palette.arm(sequence);

      view.removeSequence(sequence);

      expect(seen.paletteArm).toEqual([null]);
      expect(seen.sequenceRemove).toEqual(["s1"]);
    });
  });
});
