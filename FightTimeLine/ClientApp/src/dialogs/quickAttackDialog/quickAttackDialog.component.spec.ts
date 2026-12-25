import { ChangeDetectorRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { clockWith } from "../../core/Checkpoints";
import { DamageType, IBossAbility } from "../../core/Models";
import { startOffsetConst } from "../../core/Utils";
import { QuickAttackData } from "./quickAttack.model";
import { QuickAttackDialogComponent } from "./quickAttackDialog.component";

describe("QuickAttackDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  const plan: IBossAbility[] = [
    { name: "Akh Rhai", offset: "01:00", type: DamageType.Physical },
    { name: "Akh Morn", offset: "01:10", type: DamageType.Magical, rawDamage: 100000 },
    { name: "Gigaflare", offset: "02:00", type: DamageType.Magical },
    { name: "Gigaflare", offset: "02:30", type: DamageType.Magical },
    { name: "Akh Rhai", offset: "03:00", type: DamageType.Physical },
  ];

  const open = (data: Partial<QuickAttackData> = {}) =>
    new QuickAttackDialogComponent(dialogRef as unknown as NzModalRef, {
      time: "03:10",
      attacks: plan,
      players: [{ id: "j1", name: "Paladin", icon: "", role: 0 }],
      ...data,
    }, cdr as unknown as ChangeDetectorRef);

  const names = (box: QuickAttackDialogComponent) =>
    box.rows.map((r) => (r.kind === "known" ? r.known.name : r.kind === "sequence" ? "~" + r.sequence.name : "+" + r.name));

  const key = (name: string, target: Partial<HTMLElement> = { id: "quick-attack-name" }, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key: name, cancelable: true, ...more });
    Object.defineProperty(event, "target", { value: { blur: jest.fn(), closest: () => null, ...target } });
    return event;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
  });

  afterEach(() => jest.useRealTimers());

  it("says the time since the checkpoint beside a time after one, and keeps the time typed", () => {
    const box = open({ sinceCheckpoint: clockWith([startOffsetConst + 150_000]).since });
    expect(box.sinceCheckpoint).toBe("00:40");
    box.time = "2:00";
    expect(box.sinceCheckpoint).toBeUndefined();
    box.time = "3:0";
    expect(box.sinceCheckpoint).toBe("00:30");
    box.time = "soon";
    expect(box.sinceCheckpoint).toBeUndefined();
    expect(open().sinceCheckpoint).toBeUndefined();

    box.time = "3:10";
    box.add();
    expect(dialogRef.close).toHaveBeenCalledWith(expect.objectContaining({ attack: expect.objectContaining({ offset: "03:10" }) }));
  });

  it("lists the plan's attacks, first what came after the attack before the time", () => {
    const box = open();

    // Morn came after Rhai before; the others as many times each, so by name
    expect(names(box)).toEqual(["Akh Morn", "Akh Rhai", "Gigaflare"]);
    expect(box.rows[0].kind === "known" && box.rows[0].known.after).toBe("Akh Rhai");
    expect(box.addName).toBe("Akh Morn");
    expect(box.isNew).toBe(false);
  });

  it("adds the first attack on Enter, at the time of the box", () => {
    const box = open();

    box.onKey(key("Enter"));
    jest.runAllTimers();

    expect(dialogRef.close).toHaveBeenCalledWith({
      attack: { name: "Akh Morn", type: DamageType.Magical, rawDamage: 100000, offset: "03:10" },
      more: false,
    });
  });

  it("narrows the list as the name is typed and offers a new attack with it", () => {
    const box = open();
    box.active = 2;
    box.name = "giga";

    box.nameChanged();

    expect(names(box)).toEqual(["Gigaflare", "+giga"]);
    expect(box.active).toBe(0);
  });

  it("chooses a row with the arrows from the name, round the ends", () => {
    const box = open();

    box.onKey(key("ArrowUp"));
    expect(box.active).toBe(2);
    box.onKey(key("ArrowDown"));
    expect(box.active).toBe(0);
    box.onKey(key("ArrowDown"));
    expect(box.active).toBe(1);
  });

  it("leaves the arrows to the other fields", () => {
    const box = open();
    const event = key("ArrowDown", { id: "quick-attack-damage" });

    box.onKey(event);

    expect(box.active).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });

  it("adds a new attack with its type, hit and raw damage", () => {
    const box = open();
    box.name = "Twin";
    box.nameChanged();
    expect(box.isNew).toBe(true);
    expect(box.addName).toBeNull();
    box.form.type = DamageType.Physical;
    box.setHit({ pattern: "targeted", targets: ["@target"] });
    box.form.rawDamage = 80000;

    box.add();

    expect(dialogRef.close).toHaveBeenCalledWith({
      attack: {
        name: "Twin",
        offset: "03:10",
        type: DamageType.Physical,
        tags: ["Tank Buster"],
        hitPattern: "targeted",
        hitTargets: ["@target"],
        rawDamage: 80000,
      },
      more: false,
    });
  });

  it("keeps what was set for the new attack while its name is typed on", () => {
    const box = open();
    box.name = "Twi";
    box.nameChanged();
    box.form.rawDamage = 80000;

    box.name = "Twin";
    box.nameChanged();

    expect(box.form.rawDamage).toBe(80000);
  });

  it("adds an attack of the plan at a click, and chooses the new attack at a click", () => {
    const box = open();
    box.name = "giga";
    box.nameChanged();

    box.pick(1);
    expect(box.isNew).toBe(true);
    expect(dialogRef.close).not.toHaveBeenCalled();

    box.pick(0);
    expect(dialogRef.close).toHaveBeenCalledWith({ attack: expect.objectContaining({ name: "Gigaflare", offset: "03:10" }), more: false });
  });

  it("asks for a name on an empty plan, and for a time that is one", () => {
    const box = open({ attacks: [] });

    box.add();
    expect(box.problem).toBe("nameRequired");

    box.name = "Twin";
    box.nameChanged();
    box.time = "soon";
    box.timeChanged();
    box.add();
    expect(box.problem).toBe("timeFormat");

    box.time = " ";
    expect(box.problem).toBe("timeRequired");
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("takes the values an attack has at the time typed", () => {
    const attacks: IBossAbility[] = [
      { name: "Akh Morn", offset: "01:00", type: DamageType.Magical, rawDamage: 100000 },
      { name: "Akh Morn", offset: "05:00", type: DamageType.Magical, rawDamage: 150000 },
    ];
    const box = open({ attacks, time: "02:00" });
    expect(box.rows[0].kind === "known" && box.rows[0].known.attack.rawDamage).toBe(100000);

    box.time = "6:00";
    box.timeChanged();

    expect(box.rows[0].kind === "known" && box.rows[0].known.attack.rawDamage).toBe(150000);
    box.tidyTime();
    expect(box.time).toBe("06:00");
  });

  it("hands the attack over to the attack dialog on More and on Ctrl+Enter, without adding it", () => {
    const box = open();
    box.more();
    expect(dialogRef.close).toHaveBeenCalledWith({ attack: expect.objectContaining({ name: "Akh Morn", offset: "03:10" }), more: true });

    const typed = open();
    typed.name = "Twin";
    typed.nameChanged();
    typed.onKey(key("Enter", undefined, { ctrlKey: true }));
    expect(dialogRef.close).toHaveBeenLastCalledWith({ attack: expect.objectContaining({ name: "Twin", hitPattern: "raidwide" }), more: true });
  });

  it("hands over only the time when there is no name yet", () => {
    const box = open({ attacks: [], time: "0:42" });

    box.more();

    expect(dialogRef.close).toHaveBeenCalledWith({ attack: { offset: "00:42" }, more: true });
  });

  it("leaves Enter to a button, and to a text that is still being composed", () => {
    const box = open();

    box.onKey(key("Enter", { closest: () => ({}) as Element }));
    box.onKey(key("Enter", undefined, { isComposing: true }));
    jest.runAllTimers();

    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("offers the attacks of the catalogs picked for the boss once they are read, after the plan's own", async () => {
    const catalogs = Promise.resolve([
      { id: "c1", name: "Alice's", attacks: [{ name: "Twin Fury", type: DamageType.Physical, rawDamage: 90000 }, { name: "Akh Morn", type: DamageType.Magical }] },
    ]);
    const box = open({ catalogs });
    expect(names(box)).toEqual(["Akh Morn", "Akh Rhai", "Gigaflare"]);
    expect(box.hasCatalogs).toBe(false);

    await catalogs;

    // Akh Morn is the plan's own: the catalog adds only what the plan lacks
    expect(names(box)).toEqual(["Akh Morn", "Akh Rhai", "Gigaflare", "Twin Fury"]);
    expect(box.hasCatalogs).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalled();

    box.name = "twin";
    box.nameChanged();
    box.add();
    expect(dialogRef.close).toHaveBeenCalledWith({
      attack: { name: "Twin Fury", type: DamageType.Physical, rawDamage: 90000, offset: "03:10" },
      more: false,
    });
  });

  it("keeps what was typed and chosen when the catalogs arrive", async () => {
    const catalogs = Promise.resolve([{ id: "c1", name: "Alice's", attacks: [{ name: "Gigaton" }] }]);
    const box = open({ catalogs });
    box.name = "giga";
    box.nameChanged();
    box.active = 1;

    await catalogs;

    expect(names(box)).toEqual(["Gigaflare", "Gigaton", "+giga"]);
    expect(box.active).toBe(1);
  });

  it("closes with nothing when it is cancelled", () => {
    open().cancel();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  describe("sequences", () => {
    const opening = { id: "s1", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai" } }, { at: 10, attack: { name: "Akh Morn" } }, { at: 42, attack: { name: "Akh Rhai" } }] };

    it("lists the plan's sequences after its attacks", () => {
      const box = open({ sequences: [opening] });

      expect(names(box)).toEqual(["Akh Morn", "Akh Rhai", "Gigaflare", "~Opening"]);
      const row = box.rows[3];
      expect(row.kind === "sequence" && box.lengthOf(row.sequence)).toBe("0:42");
      expect(row.kind === "sequence" && box.namesOf(row.sequence)).toBe("Akh Rhai, Akh Morn");
    });

    it("places the sequence that fits what is typed on Enter, at the time of the box", () => {
      const box = open({ sequences: [opening] });
      box.name = "open";
      box.nameChanged();

      expect(names(box)).toEqual(["~Opening", "+open"]);
      expect(box.addName).toBe("Opening");
      expect(box.isNew).toBe(false);
      box.onKey(key("Enter"));
      jest.runAllTimers();

      expect(dialogRef.close).toHaveBeenCalledWith({ sequence: opening, offset: "03:10" });
    });

    it("places a sequence at a click, at the time typed", () => {
      const box = open({ sequences: [opening] });
      box.time = "4:05";

      box.pick(3);

      expect(dialogRef.close).toHaveBeenCalledWith({ sequence: opening, offset: "04:05" });
    });

    it("does not place a sequence at a time that is none", () => {
      const box = open({ sequences: [opening] });
      box.time = "soon";

      box.pick(3);

      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(box.problem).toBe("timeFormat");
    });

    it("offers the sequences of the catalogs picked for the boss once they are read, after the plan's own", async () => {
      const catalogs = Promise.resolve([{ id: "c1", name: "Alice's", attacks: [], sequences: [{ name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }] }] }]);

      const box = open({ sequences: [opening], catalogs });
      expect(names(box)).toEqual(["Akh Morn", "Akh Rhai", "Gigaflare", "~Opening"]);
      await catalogs;

      expect(names(box)).toEqual(["Akh Morn", "Akh Rhai", "Gigaflare", "~Opening", "~Adds"]);
      const row = box.rows[4];
      expect(row.kind === "sequence" && row.sequence.catalog).toBe("Alice's");
      expect(cdr.markForCheck).toHaveBeenCalled();
    });

    it("hands a new attack with the sequence's name over to the attack dialog on More", () => {
      const box = open({ sequences: [opening] });
      box.active = 3;

      box.more();

      expect(dialogRef.close).toHaveBeenCalledWith({ attack: expect.objectContaining({ name: "Opening", offset: "03:10" }), more: true });
    });
  });
});
