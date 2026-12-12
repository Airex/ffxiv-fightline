import { ChangeDetectorRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { AttackSequence } from "../../core/AttackSequences";
import { AttackSequenceData, SequenceDefinition } from "./attackSequence.model";
import { AttackSequenceDialogComponent } from "./attackSequenceDialog.component";

describe("AttackSequenceDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let editAttack: jest.Mock<Promise<SequenceDefinition | undefined>, [SequenceDefinition | null]>;

  const opening = (): AttackSequence => ({
    id: "s1",
    name: "Opening",
    attacks: [
      { at: 0, attack: { name: "Akh Rhai" } },
      { at: 10, attack: { name: "Akh Morn" } },
      { at: 42, attack: { name: "Gigaflare" } },
    ],
  });

  const open = (data: Partial<AttackSequenceData> = {}) =>
    new AttackSequenceDialogComponent(
      dialogRef as unknown as NzModalRef,
      { sequence: opening(), isNew: false, others: [{ name: "Adds" }], room: true, players: [{ id: "j1", name: "Paladin" }], editAttack, ...data },
      cdr as unknown as ChangeDetectorRef
    );

  const times = (dialog: AttackSequenceDialogComponent) => dialog.rows.map((r) => `${r.time} ${r.attack.name}`);

  beforeEach(() => {
    jest.useFakeTimers();
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    editAttack = jest.fn((_attack: SequenceDefinition | null) => Promise.resolve<SequenceDefinition | undefined>(undefined));
  });

  afterEach(() => jest.useRealTimers());

  it("shows the sequence: its name, its attacks with their times, and how long it is", () => {
    const dialog = open();

    expect(dialog.name).toBe("Opening");
    expect(times(dialog)).toEqual(["0:00 Akh Rhai", "0:10 Akh Morn", "0:42 Gigaflare"]);
    expect(dialog.length).toBe("0:42");
    expect(dialog.problem).toBeNull();
    expect(dialog.replaces).toBeNull();
    expect(dialog.known(dialog.rows[1])).toEqual(expect.objectContaining({ name: "Akh Morn", count: 0 }));
    expect(dialog.players).toEqual([{ id: "j1", name: "Paladin" }]);
  });

  it("closes with the sequence as it was changed: renamed, an attack later, one removed", () => {
    const dialog = open();
    dialog.name = " First minute ";
    dialog.rows[1].time = "0:50";
    dialog.sort();
    dialog.remove(dialog.rows[0]);

    expect(times(dialog)).toEqual(["0:42 Gigaflare", "0:50 Akh Morn"]);
    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith({
      id: "s1",
      name: "First minute",
      attacks: [{ at: 0, attack: { name: "Gigaflare" } }, { at: 8, attack: { name: "Akh Morn" } }],
    });
  });

  it("marks a time that is none, and does not close with it", () => {
    const dialog = open();
    dialog.rows[2].time = "later";

    expect(dialog.badTime(dialog.rows[2])).toBe(true);
    expect(dialog.badTime(dialog.rows[0])).toBe(false);
    dialog.save();

    expect(dialog.problem).toBe("badTime");
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("asks for a name, once Save was tried", () => {
    const dialog = open({ sequence: { ...opening(), name: "" }, isNew: true });

    expect(dialog.submitted).toBe(false);
    dialog.save();

    expect(dialog.submitted).toBe(true);
    expect(dialog.problem).toBe("nameRequired");
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("says which sequence the name replaces, and still saves", () => {
    const dialog = open({ isNew: true });
    dialog.name = "adds";

    expect(dialog.replaces).toBe("Adds");
    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith(expect.objectContaining({ name: "adds" }));
  });

  it("changes an attack in the attack dialog, and keeps it as it was when that is cancelled", async () => {
    const dialog = open();
    editAttack.mockResolvedValueOnce({ name: "Akh Morn", rawDamage: 320000 });

    await dialog.edit(dialog.rows[1]);
    await dialog.edit(dialog.rows[0]);

    expect(editAttack).toHaveBeenNthCalledWith(1, { name: "Akh Morn" });
    expect(dialog.rows[1].attack).toEqual({ name: "Akh Morn", rawDamage: 320000 });
    expect(dialog.rows[0].attack).toEqual({ name: "Akh Rhai" });
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("adds an attack made in the attack dialog, 5 seconds after the last one", async () => {
    const dialog = open();
    editAttack.mockResolvedValueOnce({ name: "Flare Breath" });

    await dialog.add();
    await dialog.add();

    expect(editAttack).toHaveBeenCalledWith(null);
    expect(times(dialog)).toEqual(["0:00 Akh Rhai", "0:10 Akh Morn", "0:42 Gigaflare", "0:47 Flare Breath"]);
    // rows are told apart by their id, also after one was removed
    dialog.remove(dialog.rows[0]);
    expect(new Set(dialog.rows.map((r) => r.id)).size).toBe(3);
  });

  it("adds no attack past what a sequence may hold", async () => {
    const full = { ...opening(), attacks: Array.from({ length: 100 }, (_, i) => ({ at: i, attack: { name: "Attack " + i } })) };
    const dialog = open({ sequence: full });

    await dialog.add();

    expect(dialog.canAdd).toBe(false);
    expect(editAttack).not.toHaveBeenCalled();
  });

  it("sorts the rows and saves on Enter, but not while a text is still being composed", () => {
    const dialog = open();
    dialog.rows[0].time = "1:00";

    dialog.onEnter(new KeyboardEvent("keydown", { key: "Enter", isComposing: true }));
    expect(dialogRef.close).not.toHaveBeenCalled();

    dialog.onEnter(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    expect(dialogRef.close).toHaveBeenCalledWith(expect.objectContaining({
      attacks: [{ at: 0, attack: { name: "Akh Morn" } }, { at: 32, attack: { name: "Gigaflare" } }, { at: 50, attack: { name: "Akh Rhai" } }],
    }));
  });

  it("closes with nothing when it is cancelled", () => {
    open().cancel();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
