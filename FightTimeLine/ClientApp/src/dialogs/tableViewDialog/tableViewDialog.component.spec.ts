import { addPhase, boss, play } from "../../tests/testFunctions";
import { ChangeDetectorRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { IGameService } from "../../services/game.service-interface";
import { VisStorageService } from "../../services/VisStorageService";
import { TableViewDialogComponent } from "./tableViewDialog.component";

describe("TableViewDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let built: string[];

  const table = (name: string) => ({
    loadOptions: () => [{ name: `${name}-only`, defaultValue: 1 }],
    getLegend: () => (name === "mitWithAbilities" ? [{ state: "covered", labelKey: "covered" }] : []),
    buildTable: () => {
      built.push(name);
      const columns = name === "mitWithAbilities"
        ? [{ name: "time", width: "56px", sticky: true }, { name: "use", width: "40px" }]
        : [];
      return { rows: [{ cells: [], filterData: {} }], headers: [], columns, title: name, filterByFirstEntry: false };
    },
  });

  const open = () => {
    const dialog = new TableViewDialogComponent(
      dialogRef as unknown as NzModalRef,
      { holders: {}, presenter: {} } as unknown as VisStorageService,
      { jobRegistry: {} } as unknown as IGameService,
      cdr as unknown as ChangeDetectorRef
    );
    for (const key of Object.keys(dialog.templates)) {
      (dialog.templates as any)[key] = () => table(key);
    }
    return dialog;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    built = [];
  });

  afterEach(() => jest.useRealTimers());

  it("shows the first table at once, and draws it when it is built", () => {
    const dialog = open();

    dialog.ngOnInit();
    expect(dialog.selected).toBe("defence");
    expect(dialog.loading).toBe(true);

    jest.runAllTimers();

    expect(built).toEqual(["defence"]);
    expect(dialog.loading).toBe(false);
    expect(dialog.filtered.length).toBe(1);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it("offers the options of the table and those of every table", () => {
    const dialog = open();

    dialog.select("mitigations");

    expect(dialog.options.map((o) => o.name)).toEqual(["mitigations-only", "cellOptions", "iconSize"]);
    expect(dialog.currentOptions).toEqual({ "mitigations-only": 1, cellOptions: ["icon", "text", "target"], iconSize: 16 });
  });

  it("offers the phases first, for a table in time order", () => {
    const p = play(boss("0:30", "A"), boss("1:30", "B"));
    const id = addPhase(p, "1:00", "2:00", "P2");
    const dialog = new TableViewDialogComponent(
      dialogRef as unknown as NzModalRef,
      { holders: p.holders, presenter: {} } as unknown as VisStorageService,
      { jobRegistry: {} } as unknown as IGameService,
      cdr as unknown as ChangeDetectorRef
    );
    dialog.select("descriptive");
    expect(dialog.options[0]).toMatchObject({ name: "ph", visible: true });
    jest.runAllTimers();
    expect(dialog.filtered).toHaveLength(2);

    dialog.optionsChanged({ ...dialog.currentOptions, ph: id });
    jest.runAllTimers();
    expect(dialog.filtered.map((r) => r.filterData.attack.name)).toEqual(["B"]);

    dialog.select("cooldownUse");
    expect(dialog.options.map((o) => o.name)).not.toContain("ph");
  });

  it("shows what the cells mean and gives each column its width, for a table of states", () => {
    const dialog = open();

    dialog.select("mitWithAbilities");
    jest.runAllTimers();

    expect(dialog.legend.map((entry) => entry.state)).toEqual(["covered"]);
    expect(dialog.widthConfig).toEqual(["56px", "40px"]);
    expect(dialog.scrollX).toBe("96px");

    dialog.select("defence");
    jest.runAllTimers();

    expect(dialog.legend).toEqual([]);
    expect(dialog.widthConfig).toEqual([]);
    expect(dialog.scrollX).toBeNull();
  });

  it("starts with the table shown last", () => {
    open().select("descriptive");

    const dialog = open();
    dialog.ngOnInit();

    expect(dialog.selected).toBe("descriptive");
  });

  it("builds only the table chosen last when they are chosen quickly", () => {
    const dialog = open();

    dialog.select("defence");
    dialog.select("mitigations");
    jest.runAllTimers();

    expect(built).toEqual(["mitigations"]);
  });

  it("builds the table again with the options changed", () => {
    const dialog = open();
    dialog.select("defence");
    jest.runAllTimers();

    dialog.optionsChanged({ cellOptions: ["text"], iconSize: 32 });
    jest.runAllTimers();

    expect(built).toEqual(["defence", "defence"]);
    expect(dialog.flags).toEqual({ showIcon: false, showText: true, showOffset: false, showTarget: false, iconSize: 32 });
  });

  it("closes with the table to open in a new tab", () => {
    const dialog = open();
    dialog.select("mitWithAbilities");

    dialog.openInTab();

    expect(dialogRef.close).toHaveBeenCalledWith("mitWithAbilities");
  });
});
