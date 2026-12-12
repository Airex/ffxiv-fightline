import { NzModalRef } from "ng-zorro-antd/modal";
import { DamageType, IBossAbility } from "../../core/Models";
import { RepeatAttacksData } from "./repeatAttacks.model";
import { RepeatAttacksDialogComponent } from "./repeatAttacksDialog.component";

describe("RepeatAttacksDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };

  const attack = (name: string, offset: string): IBossAbility => ({ name, offset, type: DamageType.Magical }) as IBossAbility;

  const open = (data: Partial<RepeatAttacksData> = {}) =>
    new RepeatAttacksDialogComponent(dialogRef as unknown as NzModalRef, {
      attacks: [attack("Gigaflare", "01:10")],
      others: [attack("Gigaflare", "00:50")],
      ...data,
    });

  const enter = (composing = false) => {
    const event = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, isComposing: composing });
    return event;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
  });

  afterEach(() => jest.useRealTimers());

  it("starts with what the plan suggests, and says so", () => {
    const dialog = open();

    expect(dialog.form).toEqual({ kind: "every", interval: "0:20", count: 1, time: "01:30" });
    expect(dialog.fromPlan).toBe(true);
    expect(dialog.subject).toEqual(expect.objectContaining({ count: 1, name: "Gigaflare", from: "01:10" }));
    expect(dialog.problem).toBeNull();
    expect(dialog.preview).toEqual(expect.objectContaining({ attacks: 1, starts: ["01:30"] }));
  });

  it("stops saying the time is the plan's once another one is typed", () => {
    const dialog = open();

    dialog.onInterval("0:45");

    expect(dialog.form.interval).toBe("0:45");
    expect(dialog.fromPlan).toBe(false);
    expect(dialog.preview.starts).toEqual(["01:55"]);
  });

  it("closes with the rule that is typed", () => {
    const dialog = open();
    dialog.form.count = 3;

    dialog.repeat();

    expect(dialogRef.close).toHaveBeenCalledWith({ kind: "every", interval: 20, count: 3 });
  });

  it("closes with one run at a time when that is chosen", () => {
    const dialog = open();

    dialog.choose("at");
    dialog.form.time = "5:00";
    dialog.onEnter(enter());

    expect(dialogRef.close).toHaveBeenCalledWith({ kind: "at", time: 300 });
  });

  it("stays open on a problem, and shows it from then on", () => {
    const dialog = open();
    dialog.form.interval = "soon";

    expect(dialog.submitted).toBe(false);
    dialog.repeat();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(dialog.submitted).toBe(true);
    expect(dialog.problem).toBe("intervalRequired");
    expect(dialog.preview).toBeNull();
  });

  it("leaves Enter alone while a text is still being composed", () => {
    const dialog = open();

    dialog.onEnter(enter(true));

    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("closes with nothing when it is cancelled", () => {
    open().cancel();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
