import { createController, createHolders } from "../../tests/testFunctions";
import { LocalStorageService } from "../../services/LocalStorageService";
import { AddAbilityCommand } from "../commands/AddAbilityCommand";
import { RemoveAbilityCommand } from "../commands/RemoveAbilityCommand";
import {
  IExportCell,
  IExportItemCheckbox,
  IExportItemCommon,
  IExportResultSet,
  ITableOptions,
  tableWidth,
} from "../ExportModels";
import { FightTimeLineController } from "../FightTimeLineController";
import { Holders } from "../Holders";
import { IBossAbility, TimeOffset } from "../Models";
import { PresenterManager } from "../PresentationManager";
import { Command } from "../UndoRedo";
import { Utils } from "../Utils";
import { BossAttackAndMitigationAbilities } from "./BossAttackAndMitigationAbilities";
import { formatDamage } from "./Columns/AttackNameColumn";
import { roleClass, shortTime } from "./Columns/CheckBoxColumn";
import { percent, summarize } from "./Columns/MitigationSummaryColumn";
import { Role } from "../Models";

/** Every message as its key and parameters, to see which one a cell gives. */
const translate = (key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

describe("BossAttackAndMitigationAbilities", () => {
  let holders: Holders;
  let c: FightTimeLineController;
  let tpl: BossAttackAndMitigationAbilities;
  let executed: Command[];

  const addAttack = (offset: string, name: string, rawDamage = 50000) =>
    c.attacks.addBossAttack(null, { offset: offset as TimeOffset, name, rawDamage } as IBossAbility);
  const use = (job: string, ability: string, offset: string) =>
    c.uses.addClassAbility(
      null,
      holders.abilities.getByParentAndAbility(job, ability),
      Utils.getDateFromOffset(offset),
      false
    );
  const defaults = (): ITableOptions =>
    Object.fromEntries(tpl.loadOptions(holders).map((o) => [o.name, o.defaultValue]));
  const build = (options: ITableOptions = defaults()): IExportResultSet =>
    tpl.buildTable({
      holders,
      options,
      presenter: new PresenterManager(new LocalStorageService()),
      jobRegistry: null,
      translate,
    });
  const column = (set: IExportResultSet, name: string) =>
    set.columns.findIndex((col) => col.name === name);
  const cellAt = (set: IExportResultSet, attack: string, name: string): IExportCell => {
    const nameAt = column(set, "boss");
    const row = set.rows.find(
      (r) => (r.cells[nameAt].items[0] as IExportItemCommon).text === attack
    );
    return row.cells[column(set, name)];
  };
  const useAt = (set: IExportResultSet, attack: string, ability = "Temperance") =>
    cellAt(set, attack, ability).items[0] as IExportItemCheckbox;

  beforeEach(() => {
    localStorage.clear();
    holders = createHolders();
    c = createController(holders);
    tpl = new BossAttackAndMitigationAbilities();
    executed = [];
    tpl.onExecuted.subscribe((command) => executed.push(command));
    c.party.addJob("WHM", "WHM");
    addAttack("00:10", "First");
    addAttack("00:20", "Second");
    addAttack("01:00", "Third");
    addAttack("03:00", "Fourth");
  });

  it("shows the time, the attack, its damage and the mitigation by default", () => {
    const set = build();
    expect(set.columns.slice(0, 4).map((col) => col.name)).toEqual([
      "time",
      "boss",
      "bossDamage",
      "mitSummary",
    ]);
    // pinned, so they stay in sight while the abilities scroll
    expect(set.columns.slice(0, 4).every((col) => col.sticky)).toBe(true);
    expect(column(set, "Temperance")).toBeGreaterThan(3);
  });

  it("names the job of a job's header, for the table to remove it", () => {
    const job = build().headers[0].find((h) => h.jobId);
    expect(job.jobId).toBe(holders.jobs.getAll()[0].id);
  });

  it("tells what the states of its cells mean", () => {
    expect(tpl.getLegend().map((entry) => entry.state)).toEqual([
      "covered",
      "continued",
      "available",
      "cooldown",
      "death",
    ]);
  });

  describe("the cell of an ability at an attack", () => {
    beforeEach(() => use("WHM", "Temperance", "00:08"));

    it("is covered, with the time of the use, for the first attack the use covers", () => {
      const cell = useAt(build(), "First");
      expect(cell.state).toBe("covered");
      expect(cell.checked).toBe(true);
      expect(cell.label).toBe("0:08");
      expect(cell.tooltip).toContain("tableview.use.covered");
      expect(cell.tooltip).toContain('"time":"0:08"');
      expect(cell.tooltip).toContain('"ready":"2:08"');
    });

    it("continues the use for a later attack it still covers", () => {
      const cell = useAt(build(), "Second");
      expect(cell.state).toBe("continued");
      expect(cell.checked).toBe(true);
      expect(cell.label).toBeUndefined();
    });

    it("is on recast while the ability is not back, and cannot be clicked", () => {
      const cell = useAt(build(), "Third");
      expect(cell.state).toBe("cooldown");
      expect(cell.disabled).toBe(true);
      expect(cell.tooltip).toContain("tableview.use.cooldown");
    });

    it("is available once the ability is back", () => {
      const cell = useAt(build(), "Fourth");
      expect(cell.state).toBe("available");
      expect(cell.disabled).toBe(false);
      expect(cell.tooltip).toContain("tableview.use.available");
    });

    it("removes the use that covers the attack when clicked", () => {
      const cell = useAt(build(), "Second");
      cell.onChanged(cell.id, false);
      expect(executed.length).toBe(1);
      expect(executed[0]).toBeInstanceOf(RemoveAbilityCommand);
    });

    it("uses the ability before the attack when clicked", () => {
      const cell = useAt(build(), "Fourth");
      cell.onChanged(cell.id, true);
      expect(executed.length).toBe(1);
      expect(executed[0]).toBeInstanceOf(AddAbilityCommand);
    });

    it("draws the line before the first column of a job and colours it by role", () => {
      const set = build();
      const first = set.columns[column(set, "Temperance")];
      expect(first.className).toContain(roleClass(Role.Healer));
      expect(cellAt(set, "First", "Temperance").cellClass).toContain("tv-use-cell");
    });
  });

  describe("the mitigation of an attack", () => {
    it("shows the lowest mitigation of the players it hits", () => {
      use("WHM", "Temperance", "00:08");
      const items = cellAt(build(), "First", "mitSummary").items as IExportItemCommon[];
      expect(items[0].tone).toBe("mit");
      expect(items[0].text).toBe("10%");
      expect(items[0].tooltip).toContain("tableview.mit.target");
    });

    it("shows a muted 0% for an attack nothing mitigates", () => {
      const items = cellAt(build(), "Fourth", "mitSummary").items as IExportItemCommon[];
      expect(items[0].tone).toBe("muted");
      expect(items[0].text).toBe("0%");
    });

    it("counts the players the attack kills", () => {
      addAttack("04:00", "Wipe", 10000000);
      const items = cellAt(build(), "Wipe", "mitSummary").items as IExportItemCommon[];
      const death = items.find((i) => i.tone === "death");
      expect(death?.text).toBe("1");
      expect(death.tooltip).toContain("tableview.mit.targetDies");
    });

    it("says that deaths are not counted for an attack without damage", () => {
      addAttack("04:00", "Unknown", 0);
      const items = cellAt(build(), "Unknown", "mitSummary").items as IExportItemCommon[];
      expect(items.some((i) => i.tone === "death")).toBe(false);
      expect(items[0].tooltip).toContain("tableview.mit.noDamage");
    });
  });

  it("gives every column a width, for a table as wide as they are", () => {
    expect(tableWidth(build().columns)).toMatch(/^\d+px$/);
  });
});

describe("summarize", () => {
  it("takes the player the attack hits worst and the players who die", () => {
    const summary = summarize(
      {
        mitigations: [
          { id: "a", mitigation: 0.2, shield: 0.1 },
          { id: "b", mitigation: 0.1, shield: 0.3 },
        ],
        warnings: [{ id: "death_x_b", type: "death", source: "x", jobId: "b" }, { id: "other", type: "warning", source: "a" }],
      } as any,
      true
    );
    expect(summary.mitigation).toBe(0.1);
    expect(summary.shield).toBe(0.1);
    expect(summary.targets.map((t) => t.dies)).toEqual([false, true]);
  });

  it("is nothing for an attack that hits nobody", () => {
    const summary = summarize({ mitigations: [], warnings: [] } as any, true);
    expect(summary.targets).toEqual([]);
    expect(summary.mitigation).toBe(0);
  });
});

describe("table helpers", () => {
  it("writes a share as a whole percent", () => {
    expect(percent(0.243)).toBe("24%");
    expect(percent(0)).toBe("0%");
  });

  it("writes a time without the leading zero of the minutes", () => {
    expect(shortTime(Utils.getDateFromOffset("00:08"))).toBe("0:08");
    expect(shortTime(Utils.getDateFromOffset("12:30"))).toBe("12:30");
  });

  it("groups the digits of damage", () => {
    expect(formatDamage(123456)).toBe(new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(123456));
    expect(formatDamage(0)).toBe("0");
  });

  it("sums the widths of the columns, or leaves the table to its content", () => {
    expect(tableWidth([{ width: "40px" }, { width: "56px" }] as any)).toBe("96px");
    expect(tableWidth([{ width: "40px" }, {}] as any)).toBe("max-content");
  });
});
