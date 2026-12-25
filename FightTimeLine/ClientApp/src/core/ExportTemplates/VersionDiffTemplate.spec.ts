import { LocalStorageService } from "../../services/LocalStorageService";
import { createController, createHolders } from "../../tests/testFunctions";
import { IExportItemCommon, IExportResultSet } from "../ExportModels";
import { DamageType, IBossAbility } from "../Models";
import { VersionDiffInput } from "../PlanVersionDiff";
import { PresenterManager } from "../PresentationManager";
import { IFightSerializeData } from "../SerializeController";
import { Utils } from "../Utils";
import { VersionDiffTemplate } from "./VersionDiffTemplate";

const translate = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);

/** A plan as Save writes it: WAR played by Bob with Rampart, and a raidwide. */
function plan(change?: (c: ReturnType<typeof createController>, holders: ReturnType<typeof createHolders>) => void) {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const c = createController(holders);
  c.party.addJob("war", "WAR", "Bob");
  c.uses.addClassAbility("u1", holders.abilities.getByParentAndAbility("war", "Rampart"), Utils.getDateFromOffset("00:10"), false);
  c.attacks.addBossAttack("b1", { offset: "0:30", type: DamageType.Magical, name: "Raidwide" } as IBossAbility);
  change?.(c, holders);
  return { holders, c, data: JSON.parse(c.createSerializer().serializeFight().data) as IFightSerializeData };
}

describe("VersionDiffTemplate", () => {
  afterEach(() => localStorage.clear());

  const build = (versionDiff: VersionDiffInput | undefined): { set: IExportResultSet; template: VersionDiffTemplate; empty: string } => {
    const { holders, c } = plan();
    const template = new VersionDiffTemplate();
    const context = {
      holders,
      presenter: new PresenterManager(new LocalStorageService()),
      jobRegistry: (c as any).ctx.gameService.jobRegistry,
      translate,
      versionDiff,
    };
    return { set: template.buildTable(context), template, empty: template.getEmptyText(context) };
  };
  const column = (set: IExportResultSet, name: string) =>
    set.rows.map((r) => (r.cells[set.columns.findIndex((col) => col.name === name)].items[0] as IExportItemCommon)?.text);

  it("has a row for each difference, with what it is of, what changed and each side", () => {
    const a = plan().data;
    const b = plan((c, holders) => {
      c.uses.addClassAbility("u2", holders.abilities.getByParentAndAbility("war", "Vengeance"), Utils.getDateFromOffset("01:00"), false);
    }).data;
    // the use moved, as the plan would write it
    b.abilities.find((u) => u.id === "u1").start = "00:40";
    const boss = JSON.parse(b.boss.data);
    boss.attacks[0].ability = { ...boss.attacks[0].ability, name: "Big raidwide", rawDamage: 1000 };
    b.boss = { ...b.boss, data: JSON.stringify(boss) };

    const { set } = build({ a: { name: "Week 1", data: a }, b: { name: "The plan now", data: b } });

    expect(set.columns.map((col) => col.name)).toEqual(["what", "item", "change", "a", "b"]);
    expect(set.columns.slice(3).map((col) => col.text)).toEqual(["Week 1", "The plan now"]);
    expect(column(set, "item")).toEqual(["Rampart", "Big raidwide", "Vengeance"]);
    expect(column(set, "what")).toEqual(["Bob", "tableview.versionDiff.boss", "Bob"]);
    expect(column(set, "change")).toEqual([
      "versions.kind.moved",
      "versions.kind.changed: versions.field.name, versions.field.damage",
      "versions.kind.added",
    ]);
    expect(column(set, "a")).toEqual(["00:10", "00:30 · Raidwide", undefined]);
    expect(column(set, "b")).toEqual(["00:40", "00:30 · Big raidwide · 1000", "01:00"]);
  });

  it("says that the notes changed, without their text", () => {
    const a = plan().data;
    const b = plan((c) => c.setPlanNote("LB3 at 8:00")).data;

    const { set } = build({ a: { name: "A", data: a }, b: { name: "B", data: b } });

    expect(["what", "item", "change", "a", "b"].map((name) => column(set, name))).toEqual([
      ["tableview.versionDiff.plan"], ["versions.setting.notes"], ["versions.kind.added"], [undefined], [undefined],
    ]);
  });

  it("says the plan's settings in words", () => {
    const a = plan().data;
    const b = { ...plan().data, shieldsCarryOver: !a.shieldsCarryOver };

    const { set } = build({ a: { name: "A", data: a }, b: { name: "B", data: b } });

    expect(column(set, "what")).toEqual(["tableview.versionDiff.plan"]);
    expect(column(set, "item")).toEqual(["versions.setting.shieldsCarryOver"]);
    expect([column(set, "a")[0], column(set, "b")[0]]).toEqual(
      a.shieldsCarryOver ? ["versions.value.on", "versions.value.off"] : ["versions.value.off", "versions.value.on"]
    );
  });

  it("says why it is empty: still reading, a broken link, a version the plan does not have, or no difference", () => {
    expect(build(undefined).empty).toBe("tableview.versionDiff.loading");
    expect(build({ problem: "link" }).empty).toBe("tableview.versionDiff.badLink");
    expect(build({ problem: "notFound" }).empty).toBe("tableview.versionDiff.notFound");
    const same = plan().data;
    const { set, empty } = build({ a: { name: "A", data: same }, b: { name: "B", data: same } });
    expect(set.rows).toEqual([]);
    expect(empty).toBe("tableview.versionDiff.same");
  });

  it("is read only, and its picture is titled with both sides", () => {
    const template = new VersionDiffTemplate();
    const data = plan().data;
    expect(template.getActions()).toEqual([]);
    expect(
      template.imageTitle({ presenter: null, jobRegistry: null, translate, versionDiff: { a: { name: "A", data }, b: { name: "B", data } } })
    ).toBe('tableview.versionDiff.title {"a":"A","b":"B"}');
  });
});
