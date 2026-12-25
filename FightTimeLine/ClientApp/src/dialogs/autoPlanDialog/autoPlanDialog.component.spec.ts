import { ChangeDetectorRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { clockWith } from "../../core/Checkpoints";
import { startOffsetConst } from "../../core/Utils";
import { AutoPlanRun, defaultAutoPlanSettings } from "../../core/Survival/AutoPlanSettings";
import { AutoPlanDialogData, AutoPlanOutcome } from "./autoPlan.model";
import { AutoPlanDialogComponent } from "./autoPlanDialog.component";

describe("AutoPlanDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let plan: jest.Mock<Promise<AutoPlanOutcome>, [AutoPlanRun, string | undefined]>;
  let undo: jest.Mock;
  let savePresets: jest.Mock;

  const outcome: AutoPlanOutcome = { added: 3, removed: 0, attacks: 2, uncovered: [] };
  const rampart = { key: "WAR/Rampart", name: "Rampart", icon: "", invuln: false, gcd: false };
  const holmgang = { key: "WAR/Holmgang", name: "Holmgang", icon: "", invuln: true, gcd: false };

  const open = (data: Partial<AutoPlanDialogData> = {}) =>
    new AutoPlanDialogComponent(
      dialogRef as unknown as NzModalRef,
      {
        players: [
          { id: "WAR", name: "Warrior", icon: "" },
          { id: "WHM", name: "White Mage", icon: "" },
        ],
        jobs: [{ jobName: "WAR", jobIcon: "", abilities: [rampart, holmgang] }],
        selectedAttackIds: [],
        lastSecond: 600,
        planData: null,
        userPresets: [],
        savePresets,
        plan,
        undo,
        showAttack: jest.fn(),
        ...data,
      },
      cdr as unknown as ChangeDetectorRef
    );

  beforeEach(() => {
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    plan = jest.fn((_run: AutoPlanRun, _preset: string | undefined) => Promise.resolve(outcome));
    undo = jest.fn();
    savePresets = jest.fn();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("says the time since the checkpoint for the ends of the range after one", () => {
    const dialog = open({ sinceCheckpoint: clockWith([startOffsetConst + 360_000]).since });
    dialog.rangeFrom = "6:20";
    expect(dialog.rangeSince).toEqual([{ typed: "6:20", time: "00:20" }, { typed: "10:00", time: "04:00" }]);
    dialog.rangeFrom = "1:00";
    dialog.rangeTo = "x";
    expect(dialog.rangeSince).toEqual([]);
    expect(open().rangeSince).toEqual([]);
  });

  it("opens on Average for a plan never auto-planned, the whole fight, and plans with it", async () => {
    const dialog = open();
    expect(dialog.preset).toBe("average");
    expect(dialog.scopeKind).toBe("all");
    expect(dialog.rangeTo).toBe("10:00");

    await dialog.plan();

    expect(plan).toHaveBeenCalledWith(
      { settings: defaultAutoPlanSettings(), scope: { kind: "all" }, excludedPlayers: [] },
      "average"
    );
    expect(dialog.outcome).toBe(outcome);
    expect(dialog.planning).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it("opens on the selected attacks when there are some, and on the plan's last settings", () => {
    const settings = { ...defaultAutoPlanSettings(), margin: 12 };
    const dialog = open({
      selectedAttackIds: ["a1"],
      planData: { settings, excludedPlayers: ["WHM"] },
    });
    expect(dialog.scopeKind).toBe("selected");
    expect(dialog.settings.margin).toBe(12);
    expect(dialog.preset).toBeUndefined();
    expect(dialog.isIncluded("WHM")).toBe(false);
  });

  it("loses the preset once a setting changes, and finds it again when it is put back", () => {
    const dialog = open();
    dialog.settings.raidwideFloor = 30;
    dialog.changed();
    expect(dialog.preset).toBeUndefined();
    dialog.settings.raidwideFloor = 25;
    dialog.changed();
    expect(dialog.preset).toBe("average");
    dialog.pickPreset("limitBreak");
    expect(dialog.settings.raidwideFloor).toBe(5);
  });

  it("switches abilities one by one or by job, invulnerabilities only by hand", () => {
    const dialog = open();
    expect(dialog.isAllowed(rampart)).toBe(true);
    expect(dialog.isAllowed(holmgang)).toBe(false);
    dialog.setAbility(holmgang, true);
    expect(dialog.isAllowed(holmgang)).toBe(true);
    dialog.setJob(dialog.data.jobs[0], false);
    expect(dialog.isAllowed(rampart)).toBe(false);
    dialog.setJob(dialog.data.jobs[0], true);
    expect(dialog.isAllowed(rampart)).toBe(true);
    expect(dialog.isAllowed(holmgang)).toBe(false);
    expect(dialog.abilitiesCount).toEqual({ on: 1, all: 2 });
  });

  it("plans in a time range, and not with a range that makes no sense", async () => {
    const dialog = open();
    dialog.scopeKind = "range";
    dialog.rangeFrom = "2:00";
    dialog.rangeTo = "1:00";
    expect(dialog.rangeInvalid).toBe(true);
    await dialog.plan();
    expect(plan).not.toHaveBeenCalled();

    dialog.rangeTo = "4:30";
    await dialog.plan();
    expect(plan.mock.calls[0][0].scope).toEqual({ kind: "range", from: 120, to: 270 });
  });

  it("leaves players out, but not all of them", async () => {
    const dialog = open();
    dialog.setIncluded("WHM", false);
    await dialog.plan();
    expect(plan.mock.calls[0][0].excludedPlayers).toEqual(["WHM"]);
    dialog.setIncluded("WAR", false);
    expect(dialog.canPlan).toBe(false);
  });

  it("saves a preset of the user's, picks it, and deletes it", () => {
    const dialog = open();
    dialog.settings.margin = 20;
    dialog.changed();
    dialog.presetName = " Prog ";
    dialog.savePreset();
    expect(savePresets).toHaveBeenCalledTimes(1);
    const saved = savePresets.mock.calls[0][0];
    expect(saved.map((p: { name: string }) => p.name)).toEqual(["Prog"]);
    expect(dialog.preset).toBe(saved[0].id);
    expect(dialog.userPreset.name).toBe("Prog");

    dialog.deletePreset();
    expect(savePresets.mock.calls[1][0]).toEqual([]);
    expect(dialog.preset).toBeUndefined();
  });

  it("undoes a run, and a run again replaces the one before", async () => {
    const dialog = open();
    await dialog.plan();
    await dialog.plan();
    expect(undo).toHaveBeenCalledTimes(1);
    dialog.undo();
    expect(undo).toHaveBeenCalledTimes(2);
    expect(dialog.undone).toBe(true);
    dialog.undo();
    expect(undo).toHaveBeenCalledTimes(2);
    await dialog.plan();
    expect(undo).toHaveBeenCalledTimes(2);
  });

  it("says when a run fails, and stays open", async () => {
    plan.mockImplementation((_run: AutoPlanRun, _preset: string | undefined) => Promise.reject(new Error("boom")));
    const dialog = open();
    await dialog.plan();
    expect(dialog.failed).toBe(true);
    expect(dialog.outcome).toBeNull();
    expect(dialogRef.destroy).not.toHaveBeenCalled();
    dialog.close();
    expect(dialogRef.destroy).toHaveBeenCalled();
  });
});
