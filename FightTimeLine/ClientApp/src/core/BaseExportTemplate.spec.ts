import { createController, createHolders } from "../tests/testFunctions";
import { AttackRowExportTemplate, ExportTemplateContext } from "./BaseExportTemplate";
import { BossAttackDefensiveTemplateV2 } from "./ExportTemplates/BossAttackDefensiveTemplate";
import { BossAttackAndMitigationAbilities } from "./ExportTemplates/BossAttackAndMitigationAbilities";
import { DescriptiveTemplate } from "./ExportTemplates/DescriptiveTemplate";
import { MitigationsTemplate } from "./ExportTemplates/MitigationsTemplate";
import { IExportCell, IExportColumn } from "./ExportModels";
import { Holders } from "./Holders";
import { BossAttackMap } from "./Maps";
import { IBossAbility, TimeOffset } from "./Models";
import { IColumnTemplate, wholeSecond } from "./TableModels";
import { startOffsetConst } from "./Utils";

/** A column named `name` with the columns given under it, that counts how often it is asked for them. */
class FakeColumn implements IColumnTemplate<BossAttackMap> {
  asked = 0;
  constructor(public name: string, private children: FakeColumn[] = [], private noCell = false) {}
  buildHeader(): IExportColumn {
    return { text: this.name, name: this.name };
  }
  buildCell(_: Holders, attack: BossAttackMap): IExportCell {
    return this.noCell ? undefined : { items: [{ type: "common", text: `${this.name}@${attack.offset}` }] };
  }
  getColumns(): IColumnTemplate<BossAttackMap>[] {
    this.asked++;
    return this.children;
  }
}

class FakeTemplate extends AttackRowExportTemplate {
  constructor(private columns: FakeColumn[]) {
    super();
  }
  get name() {
    return "fake";
  }
  getColumns() {
    return this.columns;
  }
}

describe("AttackRowExportTemplate", () => {
  let holders: Holders;
  let context: ExportTemplateContext;

  beforeEach(() => {
    holders = createHolders();
    const c = createController(holders);
    for (const [offset, name] of [["00:30", "B"], ["00:10", "A"], ["01:00", "C"]]) {
      c.attacks.addBossAttack(null, { offset: offset as TimeOffset, name } as IBossAbility);
    }
    context = { holders, options: {}, presenter: null, jobRegistry: null };
  });

  it("lays out headers of nested columns: a group spans the columns under it", () => {
    // time | group(a | sub(b | c)) | d
    const sub = new FakeColumn("sub", [new FakeColumn("b"), new FakeColumn("c")]);
    const group = new FakeColumn("group", [new FakeColumn("a"), sub]);
    const set = new FakeTemplate([new FakeColumn("time"), group, new FakeColumn("d")]).buildTable(context);

    const layout = set.headers.map((row) => row.map((h) => `${h.name} ${h.colSpan}x${h.rowSpan}`));
    expect(layout).toEqual([
      ["time 1x3", "group 3x1", "d 1x3"],
      ["a 1x2", "sub 2x1"],
      ["b 1x1", "c 1x1"],
    ]);
    expect(set.columns.map((c) => c.name)).toEqual(["time", "a", "b", "c", "d"]);
    // the columns of cells carry no spans
    expect(set.columns.every((c) => c.colSpan === undefined && c.rowSpan === undefined)).toBe(true);
  });

  it("asks each column for the columns under it once", () => {
    const sub = new FakeColumn("sub", [new FakeColumn("b")]);
    const group = new FakeColumn("group", [new FakeColumn("a"), sub]);
    new FakeTemplate([group]).buildTable(context);
    expect(group.asked).toBe(1);
    expect(sub.asked).toBe(1);
  });

  it("has a row per attack, in time order, and a cell per column", () => {
    const set = new FakeTemplate([new FakeColumn("x"), new FakeColumn("y")]).buildTable(context);
    expect(set.rows.map((r) => r.filterData.attack.name)).toEqual(["A", "B", "C"]);
    expect(set.rows[1].cells.map((c) => (c.items[0] as any).text)).toEqual(["x@00:30", "y@00:30"]);
  });

  it("gives an empty cell for a column that has none, as a group left without columns", () => {
    const set = new FakeTemplate([new FakeColumn("empty group", [], true)]).buildTable(context);
    expect(set.rows[0].cells).toEqual([{ items: [] }]);
  });

  describe("actions", () => {
    it("lets attacks and cooldowns be changed in every table of attacks", () => {
      for (const tpl of [new DescriptiveTemplate(), new MitigationsTemplate(), new BossAttackAndMitigationAbilities()]) {
        const ids = tpl.getActions().map((a) => a.id);
        expect(ids).toContain("editAttack");
        expect(ids).toContain("removeCooldown");
        expect(ids).not.toContain("addCooldown");
        expect(tpl.getEditors().map((e) => e.column)).toEqual(["time", "boss"]);
      }
    });

    it("adds cooldowns from the job columns of the defence table", () => {
      expect(new BossAttackDefensiveTemplateV2().getActions().map((a) => a.id)).toContain("addCooldown");
    });
  });
});

describe("wholeSecond", () => {
  it("cuts a time to the second, towards the pull", () => {
    expect(wholeSecond(startOffsetConst + 12999) - startOffsetConst).toBe(12000);
    expect(wholeSecond(startOffsetConst - 12999) - startOffsetConst).toBe(-12000);
    expect(wholeSecond(new Date(startOffsetConst + 1)) - startOffsetConst).toBe(0);
  });
});
