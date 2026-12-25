import { IExportCell, IExportColumn, IExportRow } from "../../core/ExportModels";
import { applyFilters, cellFlags, commonOptions, defaultsOf, startTemplate } from "./tableView.model";

describe("startTemplate", () => {
  it("starts with the table shown last", () => {
    expect(startTemplate("mitigations")).toBe("mitigations");
  });

  it("starts with the first table otherwise", () => {
    expect(startTemplate(null)).toBe("defence");
    expect(startTemplate("gone")).toBe("defence");
  });
});

describe("options", () => {
  it("start with icons, text and targets in the cells, and small icons", () => {
    const options = defaultsOf(commonOptions());

    expect(options).toEqual({ cellOptions: ["icon", "text", "target"], iconSize: 16 });
    expect(cellFlags(options)).toEqual({ showIcon: true, showText: true, showOffset: false, showTarget: true, iconSize: 16 });
  });

  it("are new for each table, so ticking one does not change the next", () => {
    const [first] = commonOptions();
    first.options.items[0].checked = false;

    expect(commonOptions()[0].options.items[0].checked).toBe(true);
  });

  it("show nothing in the cells before there are options", () => {
    expect(cellFlags(undefined)).toEqual({ showIcon: false, showText: false, showOffset: false, showTarget: false, iconSize: 16 });
  });
});

describe("applyFilters", () => {
  const item = (refId: string, filterFn?: (a: string[]) => boolean) => ({ refId, filterFn, visible: undefined }) as any;
  const cell = (items: any[], disableUnique = false) => ({ items, disableUnique }) as unknown as IExportCell;
  const row = (name: string, cells: IExportCell[]) => ({ cells, filterData: { name } }) as unknown as IExportRow;
  const columns = [
    { name: "attack", filterFn: (data: string[], r: IExportRow) => data.includes((r as any).filterData.name) },
    { name: "jobs" },
  ] as unknown as IExportColumn[];

  it("keeps every row without filters, and shows a repeated item once", () => {
    const a = item("a");
    const again = item("a");
    const rows = [row("Flare", [cell([]), cell([a])]), row("Burst", [cell([]), cell([again])])];

    expect(applyFilters(rows, columns, {})).toEqual(rows);
    expect(a.visible).toBe(true);
    expect(again.visible).toBe(false);
  });

  it("shows repeated items of a cell that says so", () => {
    const again = item("a");
    const rows = [row("Flare", [cell([]), cell([item("a")])]), row("Burst", [cell([]), cell([again], true)])];

    applyFilters(rows, columns, {});

    expect(again.visible).toBe(true);
  });

  it("keeps the rows that pass the filter of their column", () => {
    const rows = [row("Flare", [cell([]), cell([])]), row("Burst", [cell([]), cell([])])];

    expect(applyFilters(rows, columns, { attack: ["Burst"] })).toEqual([rows[1]]);
  });

  it("keeps a Checkpoint row while a row after it is shown", () => {
    const checkpoint = { cells: [] as never[], checkpoint: "Checkpoint" };
    const only = (name: string) => [{ ...columns[0], name: "boss", filterFn: (_: unknown, r: { cells: { items: { text?: string }[] }[] }) => r.cells[0].items[0].text === name }];
    const text = (name: string) => ({ cells: [{ items: [{ type: "common", text: name, visible: true }] }] }) as never;
    const rows = [text("Before"), checkpoint, text("After")];

    expect(applyFilters(rows, only("After") as never, { boss: ["x"] })).toEqual([checkpoint, rows[2]]);
    expect(applyFilters(rows, only("Before") as never, { boss: ["x"] })).toEqual([rows[0]]);
  });

  it("hides the items the filter of their column leaves out", () => {
    const pld = item("p", (data) => data.includes("PLD"));
    const war = item("w", (data) => data.includes("WAR"));

    applyFilters([row("Flare", [cell([]), cell([pld, war])])], columns, { jobs: ["WAR"] });

    expect(pld.visible).toBe(false);
    expect(war.visible).toBe(true);
  });
});
