import _ from "lodash";
import { LocalStorageService } from "../../services/LocalStorageService";
import { createController, createHolders } from "../../tests/testFunctions";
import { AttackSequence } from "../AttackSequences";
import { DamageType, DefaultTags, IBossAbility, IFight, IJobStats } from "../Models";
import { PresenterManager } from "../PresentationManager";
import { IBossSerializeData, IFightSerializeData } from "../SerializeController";
import { ICommandData, ILocalOp } from "../UndoRedo";
import { Utils } from "../Utils";

// A version of a plan put in place of the plan: afterwards the plan is the version, for every part
// the version keeps, and one undo brings back the plan as it was.

const warStats: IJobStats = { hp: 123456, determination: 2000, tenacity: 1 };
const schStats: IJobStats = { hp: 65432, criticalHit: 3000 };

function newPlan() {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const controller = createController(holders, { presenter });
  return { holders, controller, presenter };
}

type Plan = ReturnType<typeof newPlan>;

interface Saved {
  fight: IFight;
  data: IFightSerializeData;
}

function use(plan: Plan, job: string, ability: string, at: string, settings?: object) {
  const map = plan.holders.abilities.getByParentAndAbility(job, ability);
  plan.controller.uses.addClassAbility("", map, Utils.getDateFromOffset(at), false, settings ? JSON.stringify(settings) : null);
}

function save(plan: Plan): Saved {
  const fight = plan.controller.createSerializer().serializeFight();
  return { fight, data: JSON.parse(fight.data) as IFightSerializeData };
}

function open(saved: Saved, into: Plan = newPlan()): Plan {
  into.controller.loader.loadFight(_.cloneDeep(saved.fight), _.cloneDeep(saved.data));
  return into;
}

const bossData = (data: IFightSerializeData): IBossSerializeData => JSON.parse(data.boss.data);
function changeBoss(data: IFightSerializeData, change: (boss: IBossSerializeData) => void) {
  const boss = bossData(data);
  change(boss);
  data.boss = { ...data.boss, data: JSON.stringify(boss) };
}

const sequence = (id: string, name: string, attack: string): AttackSequence => ({
  id,
  name,
  attacks: [{ at: 0, attack: { name: attack, type: DamageType.Magical } as IBossAbility }],
});

/**
 * A version with every part a plan keeps: three jobs with players, stats and a pet, uses with
 * settings, attacks, phases, a boss template, the boss's first target, sequences, the auto-plan
 * settings and both plan settings. It is the plan as Save writes it after it was opened.
 */
function version(): Saved {
  const plan = newPlan();
  const { party, attacks } = plan.controller;
  party.addJob("war", "WAR", "Bob");
  party.setJobStats("war", warStats);
  party.addJob("sch", "SCH", "Ann");
  party.setJobStats("sch", schStats);
  party.addJob("pld", "PLD");
  use(plan, "war", "Rampart", "00:10");
  use(plan, "sch", "Sacred Soil", "00:20", [{ name: "note", value: "Soil the stack" }]);
  use(plan, "pld", "Sentinel", "01:05");
  attacks.addBossAttack("", { offset: "0:30", type: DamageType.Magical, name: "Raidwide", tags: [DefaultTags[1]] } as IBossAbility);
  attacks.addBossAttack("", { offset: "1:10", type: DamageType.Physical, name: "Tankbuster", rawDamage: 90000 } as IBossAbility);
  const saved = save(plan);

  const data = saved.data;
  data.jobs.find((j) => j.id === "sch").pet = "Selene";
  changeBoss(data, (boss) => {
    boss.downTimes = [
      { id: "d1", start: "01:30", end: "02:00", color: "#336699", comment: "Adds" },
      { id: "d2", start: "03:00", end: "03:20", color: "#993366", comment: "" },
    ];
  });
  data.boss = { ...data.boss, id: "boss-1", name: "Boss One", ref: 1 };
  data.initialTarget = "pld";
  data.shieldsCarryOver = true;
  data.fromPrivateReport = true;
  data.autoPlan = { settings: {} as any, excludedPlayers: ["sch"] };
  data.sequences = [sequence("q1", "Opener", "Raidwide"), sequence("q2", "Adds", "Tankbuster")];
  saved.fight.data = JSON.stringify(data);

  // as Save writes it, with what the loader makes of each part
  return save(open(saved));
}

/** The version, then changed in every part. */
function changedPlan(v: Saved): Saved {
  const data = _.cloneDeep(v.data);
  // a job gone, a job added, a job with other stats, another player and another pet, the order turned around
  const war = data.jobs.find((j) => j.id === "war");
  const sch = data.jobs.find((j) => j.id === "sch");
  data.jobs = data.jobs.filter((j) => j.id !== "pld");
  war.stats = { ...warStats, hp: 1 };
  war.actorName = "Cid";
  sch.pet = "Eos";
  [war.order, sch.order] = [sch.order, war.order];
  data.jobs.push({ id: "drg", name: "DRG", order: 99, pet: undefined, actorName: "Dan", stats: {}, filter: undefined, compact: false, collapsed: false });
  // a use moved, one with other settings, one added; the PLD's went with its job
  data.abilities = data.abilities.filter((a) => a.job !== "pld");
  data.abilities.find((a) => a.name === "Rampart").start = "00:40";
  data.abilities.find((a) => a.name === "Sacred Soil").settings = JSON.stringify([{ name: "note", value: "Later" }]);
  data.abilities.push({ id: "unew", job: "drg", name: "Feint", start: "00:50", settings: "null" });
  // an attack moved and renamed, one gone, one added; a phase gone, one changed, one added
  changeBoss(data, (boss) => {
    const [first, second] = boss.attacks;
    boss.attacks = [
      { id: first.id, ability: { ...first.ability, name: "Big raidwide", offset: "00:35" } },
      { id: "bnew", ability: { ...second.ability, name: "Enrage", offset: "05:00" } },
    ];
    boss.downTimes = [
      { id: "d2", start: "03:10", end: "03:20", color: "#000000", comment: "Moved" },
      { id: "d3", start: "04:00", end: "04:10", color: "#ffffff", comment: "New" },
    ];
  });
  data.boss = { ...data.boss, id: "boss-2", name: "Boss Two", ref: 2 };
  data.initialTarget = "war";
  data.shieldsCarryOver = false;
  data.fromPrivateReport = undefined;
  data.autoPlan = undefined;
  // a sequence gone, one changed, one added, in another order
  data.sequences = [sequence("q3", "New", "Enrage"), { ...sequence("q1", "Opener", "Raidwide"), name: "Opener 2" }];
  return { fight: { ...v.fight, data: JSON.stringify(data) }, data };
}

/**
 * What a version keeps of the plan, to compare: everything but how a page shows it (View, Filter,
 * folded and compact rows, ability rows) and where it was saved. Jobs by their rows, the rest by id.
 */
function planOf(data: IFightSerializeData) {
  const boss = bossData(data);
  const byId = <T extends { id: string }>(items: T[]) => _.sortBy(items || [], (it) => it.id);
  return {
    jobs: _.sortBy(data.jobs, (j) => j.order).map((j) => _.omit(j, "order", "collapsed", "compact", "filter")),
    abilities: byId(data.abilities).map((a) => ({ ...a, settings: JSON.parse(a.settings ?? "null") })),
    stances: byId(data.stances),
    boss: { ..._.omit(data.boss, "data"), attacks: byId(boss.attacks), downTimes: byId(boss.downTimes) },
    initialTarget: data.initialTarget,
    shieldsCarryOver: !!data.shieldsCarryOver,
    fromPrivateReport: !!data.fromPrivateReport,
    autoPlan: data.autoPlan ?? null,
    sequences: data.sequences ?? [],
  };
}

function restore(plan: Plan, v: Saved) {
  return plan.controller.restorer.restore(_.cloneDeep(v.data));
}

describe("PlanRestorer", () => {
  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it("the version keeps every part it is tested with", () => {
    // the test is only worth as much as the version: every part is there, and differs in the changed plan
    const v = version();
    const changed = planOf(changedPlan(v).data);
    const kept = planOf(v.data);
    expect(kept.jobs.map((j) => j.id)).toEqual(["war", "sch", "pld"]);
    expect(kept.abilities).toHaveLength(3);
    expect(kept.boss.attacks).toHaveLength(2);
    expect(kept.boss.downTimes).toHaveLength(2);
    expect(kept.sequences.map((s) => s.id)).toEqual(["q1", "q2"]);
    expect(kept.autoPlan).toBeTruthy();
    expect(kept).toMatchObject({ initialTarget: "pld", shieldsCarryOver: true, fromPrivateReport: true });
    expect(kept.boss).toMatchObject({ id: "boss-1", ref: 1 });
    for (const part of Object.keys(kept)) {
      if (part !== "stances") {
        expect([part, changed[part]]).not.toEqual([part, kept[part]]);
      }
    }
  });

  it("makes the plan the version in every part", () => {
    const v = version();
    const plan = open(changedPlan(v));

    const result = restore(plan, v);

    expect(result.changed).toBe(true);
    expect(planOf(save(plan).data)).toEqual(planOf(v.data));
  });

  it("brings back the plan as it was with one undo, and the version again with redo", () => {
    const v = version();
    const before = changedPlan(v);
    const plan = open(before);
    const was = planOf(save(plan).data);

    restore(plan, v);
    plan.controller.history.undo();

    expect(planOf(save(plan).data)).toEqual(was);
    expect(plan.controller.history.canUndo).toBe(false);

    plan.controller.history.redo();
    expect(planOf(save(plan).data)).toEqual(planOf(v.data));
  });

  it("restores a plan whose edits were made on the page, not opened", () => {
    const v = version();
    const plan = open(v);
    use(plan, "war", "Vengeance", "02:00");
    plan.controller.party.removeJob("sch");
    plan.controller.attacks.addBossAttack("", { offset: "2:30", type: DamageType.Magical, name: "Extra" } as IBossAbility);
    plan.controller.setPlanSetting("shieldsCarryOver", false);

    restore(plan, v);

    expect(planOf(save(plan).data)).toEqual(planOf(v.data));
  });

  it("sends the change to the others who follow the plan, who then have the version too", () => {
    const v = version();
    const before = changedPlan(v);
    const plan = open(before);
    const other = open(before);
    const sent: ICommandData[] = [];
    plan.controller.history.commandExecuted.subscribe((op: ILocalOp) => sent.push(op.data));

    restore(plan, v);

    expect(sent).toHaveLength(1);
    sent.forEach((data) => expect(other.controller.history.applyRemote(JSON.parse(JSON.stringify(data)))).toBe(true));
    expect(planOf(save(other).data)).toEqual(planOf(v.data));
  });

  it("does nothing when the plan already is the version", () => {
    const v = version();
    const plan = open(v);

    expect(restore(plan, v).changed).toBe(false);
    expect(plan.controller.history.canUndo).toBe(false);
  });

  it("gives the fight level the version was saved at", () => {
    const v = version();
    v.data.level = 90;
    const plan = open(changedPlan(v));

    expect(restore(plan, v).level).toBe(90);
  });

  it("keeps how the page shows the plan: View, Filter and folded rows", () => {
    const v = version();
    const plan = open(changedPlan(v));
    const { presenter } = plan;
    const view = _.cloneDeep(presenter.view);
    const filter = _.cloneDeep(presenter.filter);

    restore(plan, v);

    expect(presenter.view).toEqual(view);
    expect(presenter.filter).toEqual(filter);
  });

  it("puts the others' rows back too when the restore is undone", () => {
    const v = version();
    const before = changedPlan(v);
    const plan = open(before);
    const other = open(before);
    const rows = (p: typeof plan) => _.sortBy(save(p).data.jobs, (j) => j.order).map((j) => j.id);
    const rowsBefore = rows(plan);
    const sent: ICommandData[] = [];
    plan.controller.history.commandExecuted.subscribe((op: ILocalOp) => sent.push(op.data));

    restore(plan, v);
    plan.controller.history.undo();

    expect(rows(plan)).toEqual(rowsBefore);
    expect(rows(plan)).not.toEqual(["war", "sch", "pld"]);
    sent.forEach((data) => expect(other.controller.history.applyRemote(JSON.parse(JSON.stringify(data)))).toBe(true));
    expect(rows(other)).toEqual(rowsBefore);
  });

  it("an undo of what sets no order leaves the others' rows to them", () => {
    const plan = open(changedPlan(version()));
    const sent: ICommandData[] = [];
    plan.controller.history.commandExecuted.subscribe((op: ILocalOp) => sent.push(op.data));

    plan.controller.party.addJob(null, "WHM");
    plan.controller.history.undo();

    expect(sent).toHaveLength(2);
    expect(JSON.stringify(sent)).not.toContain("setJobOrder");
  });

  it("gives a player the job they had in the version, with its uses, after Change job", () => {
    const v = version();
    const plan = open(v);
    const other = open(v);
    plan.controller.history.commandExecuted.subscribe((op: ILocalOp) => other.controller.history.applyRemote(JSON.parse(JSON.stringify(op.data))));
    // Rampart is an ability of both jobs
    plan.controller.party.changeJob("war", "DRK", { Rampart: "Rampart" });
    expect(plan.holders.jobs.get("war").job.name).toBe("DRK");

    restore(plan, v);

    expect(planOf(save(plan).data)).toEqual(planOf(v.data));
    expect(planOf(save(other).data)).toEqual(planOf(v.data));
    plan.controller.history.undo();
    expect(plan.holders.jobs.get("war").job.name).toBe("DRK");
    expect(planOf(save(other).data)).toEqual(planOf(save(plan).data));
  });

  it("puts the jobs in the version's rows", () => {
    const v = version();
    const plan = open(changedPlan(v));

    restore(plan, v);

    const rows = _.sortBy(save(plan).data.jobs, (j) => j.order).map((j) => j.id);
    expect(rows).toEqual(["war", "sch", "pld"]);
  });

  it("keeps a job this page does not know as the version has it, and drops one the version does not have", () => {
    const v = version();
    // the version has a job this page does not know, with a use
    const withXyz = _.cloneDeep(v);
    withXyz.data.jobs.push({ id: "xyz", name: "XYZ", order: 50, pet: undefined, actorName: "Xi", stats: {}, filter: undefined, compact: false, collapsed: false });
    withXyz.data.abilities.push({ id: "uxyz", job: "xyz", name: "Some ability", start: "00:30", settings: "null" });
    withXyz.fight.data = JSON.stringify(withXyz.data);
    // and the plan now has another one
    const current = _.cloneDeep(v);
    current.data.jobs.push({ id: "abc", name: "ABC", order: 60, pet: undefined, stats: {}, filter: undefined, compact: false, collapsed: false });
    current.fight.data = JSON.stringify(current.data);
    const plan = open(current);

    restore(plan, withXyz);

    expect(plan.holders.unreadJobs.jobs.map((j) => j.id)).toEqual(["xyz"]);
    expect(plan.holders.unreadJobs.abilities.map((a) => a.id)).toEqual(["uxyz"]);
    const saved = save(plan).data;
    expect(saved.jobs.map((j) => j.id).sort()).toEqual(["pld", "sch", "war", "xyz"]);

    plan.controller.history.undo();
    expect(plan.holders.unreadJobs.jobs.map((j) => j.id)).toEqual(["abc"]);
  });

  it("leaves out the stances of a version as opening it does: no job of today has stances", () => {
    // stances come from plans saved by older versions only; the loader does not read them
    const v = version();
    v.data.stances = [{ id: "s1", job: "war", ability: "Defiance", start: "00:10", end: "00:40" }];
    const plan = open(changedPlan(v));

    restore(plan, v);

    const opened = save(open(v)).data;
    expect(save(plan).data.stances).toEqual([]);
    expect(planOf(save(plan).data)).toEqual(planOf(opened));
  });
});
