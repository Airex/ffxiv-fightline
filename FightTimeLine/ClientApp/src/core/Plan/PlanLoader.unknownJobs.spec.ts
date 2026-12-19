import _ from "lodash";
import { createController, createHolders } from "../../tests/testFunctions";
import { DamageType, DefaultTags, IBossAbility, IFight, IJobStats } from "../Models";
import { IBossSerializeData, IFightSerializeData } from "../SerializeController";
import { Utils } from "../Utils";
import { unreadJobNames } from "./UnreadJobs";

// A saved plan with a job this version does not know, as when a job is added to the site later
// and the plan is opened by a page that is still the old version.

const warStats: IJobStats = { hp: 123456, determination: 2000, tenacity: 1 };
const schStats: IJobStats = { hp: 65432, criticalHit: 3000 };

function newPlan() {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const controller = createController(holders);
  return { holders, controller };
}

type Plan = ReturnType<typeof newPlan>;

function use(plan: Plan, job: string, ability: string, at: string) {
  const map = plan.holders.abilities.getByParentAndAbility(job, ability);
  plan.controller.uses.addClassAbility("", map, Utils.getDateFromOffset(at), false);
}

/** WAR and SCH, each with a player's name, typed stats and one use. */
function realPlan(withAttack = false) {
  const plan = newPlan();
  const { party } = plan.controller;
  party.addJob("war", "WAR", "Bob");
  party.setJobStats("war", warStats);
  party.addJob("sch", "SCH", "Ann");
  party.setJobStats("sch", schStats);
  use(plan, "war", "Rampart", "00:10");
  use(plan, "sch", "Sacred Soil", "00:20");
  if (withAttack) {
    plan.controller.attacks.addBossAttack("", {
      offset: "0:30",
      type: DamageType.All,
      name: "Raidwide",
      tags: [DefaultTags[1]],
      notHealed: ["sch"],
      hitPattern: "stack",
      hitTargets: ["sch", "@healers"],
    } as IBossAbility);
  }
  return plan;
}

interface Saved {
  fight: IFight;
  data: IFightSerializeData;
}

function save(plan: Plan): Saved {
  const fight = plan.controller.createSerializer().serializeFight();
  return { fight, data: JSON.parse(fight.data) as IFightSerializeData };
}

/** The plan's save with SCH renamed, as if this version did not know it. */
function savedWithXYZ(plan: Plan = realPlan(), change?: (data: IFightSerializeData) => void): Saved {
  const saved = save(plan);
  saved.data.jobs.find((j) => j.id === "sch").name = "XYZ";
  change?.(saved.data);
  return saved;
}

function open({ fight, data }: Saved, commands?: { name: string; params: any }[], into: Plan = newPlan()): Plan {
  into.controller.loader.loadFight(fight, data, commands);
  return into;
}

const xyzOf = (data: IFightSerializeData) => data.jobs.filter((j) => j.name === "XYZ");
/** A written job entry apart from its order, which Save gives again by row. */
const withoutOrder = (j: object) => _.omit(j, "order");
const usesOf = (data: IFightSerializeData, job: string) => data.abilities.filter((a) => a.job === job);
const jobNames = (plan: Plan) => plan.holders.jobs.getAll().map((j) => j.job.name);
const useNames = (plan: Plan) => plan.holders.itemUsages.getAll().map((u) => u.ability.ability.name);

describe("PlanLoader and a job this version does not know", () => {
  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it("opens the rest of the plan and keeps the job and its use aside", () => {
    const saved = savedWithXYZ();
    const xyz = saved.data.jobs.find((j) => j.name === "XYZ");
    const xyzUse = usesOf(saved.data, "sch")[0];

    let opened: Plan;
    expect(() => (opened = open(saved))).not.toThrow();

    expect(jobNames(opened)).toEqual(["WAR"]);
    expect(useNames(opened)).toEqual(["Rampart"]);
    expect(opened.holders.unreadJobs.jobs).toEqual([xyz]);
    expect(opened.holders.unreadJobs.abilities).toEqual([xyzUse]);
  });

  it.each<[string, (orders: number[]) => number]>([
    ["first", (orders) => Math.min(...orders) - 1],
    ["last", (orders) => Math.max(...orders) + 1],
  ])("opens the known jobs when the unknown one is %s", (_, orderOf) => {
    const plan = newPlan();
    ["WAR", "SCH", "DRG"].forEach((name) => plan.controller.party.addJob(name.toLowerCase(), name));
    const saved = savedWithXYZ(plan, (data) => {
      const orders = data.jobs.map((j) => j.order);
      data.jobs.find((j) => j.id === "sch").order = orderOf(orders);
    });

    const opened = open(saved);

    expect(jobNames(opened)).toEqual(["WAR", "DRG"]);
    expect(opened.holders.unreadJobs.jobs.map((j) => j.id)).toEqual(["sch"]);
  });

  it("writes the job and its use back on Save, and they open again in a version that knows them", () => {
    const saved = savedWithXYZ();
    const xyz = _.cloneDeep(saved.data.jobs.find((j) => j.name === "XYZ"));
    const xyzUse = _.cloneDeep(usesOf(saved.data, "sch")[0]);

    const again = save(open(saved));

    expect(xyzOf(again.data).map(withoutOrder)).toEqual([withoutOrder(xyz)]);
    expect(usesOf(again.data, "sch")).toEqual([xyzUse]);

    // the newer version that knows the job opens the plan saved here
    again.data.jobs.find((j) => j.id === "sch").name = "SCH";
    const reopened = open(again);

    expect(jobNames(reopened).sort()).toEqual(["SCH", "WAR"]);
    const sch = reopened.holders.jobs.get("sch");
    expect(sch.storedStats).toEqual(schStats);
    expect(sch.actorName).toBe("Ann");
    const schUses = reopened.holders.itemUsages.getAll().filter((u) => u.ability.job.id === "sch");
    expect(schUses.map((u) => u.ability.ability.name)).toEqual(["Sacred Soil"]);
    expect(Utils.formatTime(schUses[0].start)).toBe("00:20");
    expect(reopened.holders.jobs.get("war").storedStats).toEqual(warStats);
  });

  it("writes it back once, however often the plan is opened and saved", () => {
    const first = save(open(savedWithXYZ()));
    const second = save(open(first));

    expect(xyzOf(second.data)).toHaveLength(1);
    expect(usesOf(second.data, "sch")).toHaveLength(1);
  });

  it("leaves out entries of the jobs that are no job, and does not write them back", () => {
    const saved = savedWithXYZ(realPlan(), (data) => (data.jobs as unknown[]).push(null, 7, "WAR"));

    const opened = open(saved);
    const again = save(opened);

    expect(jobNames(opened)).toEqual(["WAR"]);
    expect(again.data.jobs.map((j) => j.name).sort()).toEqual(["WAR", "XYZ"]);
  });

  it("keeps a job without a name, and one whose name is a number, and writes them back", () => {
    const saved = savedWithXYZ(realPlan(), (data) => {
      data.jobs.push({ id: "noname", order: 5 } as any, { id: "number", name: 42, order: 6 } as any);
    });

    const opened = open(saved);
    const again = save(opened);

    expect(jobNames(opened)).toEqual(["WAR"]);
    expect(opened.holders.unreadJobs.jobs.map((j) => j.id).sort()).toEqual(["noname", "number", "sch"]);
    expect(again.data.jobs.map(withoutOrder)).toEqual(expect.arrayContaining([{ id: "noname" }, { id: "number", name: 42 }]));
  });

  it("puts the commands made after the save on top, also those of a job it does not know", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const saved = savedWithXYZ();

    let opened: Plan;
    expect(
      () =>
        (opened = open(saved, [
          { name: "changeJobStats", params: { id: "sch", newData: JSON.stringify({ hp: 2 }) } },
          { name: "addJob", params: { id: "qqq", jobName: "QQQ", prevBossTarget: "boss", doUpdates: true, actorName: "Cid", pet: null } },
          { name: "setJobActor", params: { id: "war", actorName: "Dan" } },
        ]))
    ).not.toThrow();

    expect(opened.holders.jobs.get("war").actorName).toBe("Dan");
    expect(jobNames(opened)).toEqual(["WAR"]);
  });

  it("forgets the job when a command made after the save removes it", () => {
    const saved = savedWithXYZ();

    const opened = open(saved, [{ name: "removeJob", params: { id: "sch" } }]);
    const again = save(opened);

    expect(xyzOf(again.data)).toEqual([]);
    expect(usesOf(again.data, "sch")).toEqual([]);
    expect(usesOf(again.data, "war")).toHaveLength(1);
  });

  it("opens a plan whose boss targets the job it does not know at the pull", () => {
    const saved = savedWithXYZ(realPlan(), (data) => (data.initialTarget = "sch"));

    const opened = open(saved);

    expect(opened.holders.bossTargets.initialBossTarget).toBe("war");
  });

  it("writes back the boss attacks that hit the job it does not know as they were", () => {
    const saved = savedWithXYZ(realPlan(true));

    const again = save(open(saved));

    const attack = (JSON.parse(again.data.boss.data) as IBossSerializeData).attacks[0].ability;
    expect(attack.notHealed).toEqual(["sch"]);
    expect(attack.hitTargets).toEqual(["sch", "@healers"]);
  });

  it("does not carry the job into a plan opened after it", () => {
    const plan = newPlan();
    open(savedWithXYZ(), undefined, plan);
    expect(plan.holders.unreadJobs.jobs).toHaveLength(1);

    open(save(realPlan()), undefined, plan);

    expect(plan.holders.unreadJobs.jobs).toEqual([]);
    expect(plan.holders.unreadJobs.abilities).toEqual([]);
    expect(xyzOf(save(plan).data)).toEqual([]);
    expect(jobNames(plan).sort()).toEqual(["SCH", "WAR"]);
  });

  it("adds no job the game does not know", () => {
    const plan = newPlan();

    let id: string | undefined = "not called";
    expect(() => (id = plan.controller.party.addJob(null, "XYZ"))).not.toThrow();

    expect(id).toBeUndefined();
    expect(plan.holders.jobs.getAll()).toEqual([]);
    expect(plan.controller.history.canUndo).toBe(false);
  });

  // the rows of a plan are read as SerializeController.spec reads them: by the jobs' order
  const byRow = (plan: Plan) =>
    plan.holders.jobs.getAll().slice().sort((a, b) => a.order - b.order).map((j) => j.job.name);

  it.each<[string, (orders: number[], own: number) => number, string[]]>([
    ["in the middle", (_orders, own) => own, ["WAR", "SCH", "DRG"]],
    ["first", (orders) => Math.min(...orders) - 1, ["SCH", "WAR", "DRG"]],
    ["last", (orders) => Math.max(...orders) + 1, ["WAR", "DRG", "SCH"]],
  ])("keeps the row of the job it does not know when it is %s, after Save and reopen", (_, orderOf, rows) => {
    const plan = newPlan();
    ["WAR", "SCH", "DRG"].forEach((name) => plan.controller.party.addJob(name.toLowerCase(), name));
    const saved = savedWithXYZ(plan, (data) => {
      const sch = data.jobs.find((j) => j.id === "sch");
      sch.order = orderOf(data.jobs.map((j) => j.order), sch.order);
    });

    const again = save(open(saved));
    // the newer version that knows the job opens the plan saved here
    again.data.jobs.find((j) => j.id === "sch").name = "SCH";
    const reopened = open(again);

    expect(byRow(reopened)).toEqual(rows);
  });

  it("keeps a job whose name every object has, and names it in the notice", () => {
    const saved = savedWithXYZ(realPlan(), (data) => {
      const last = Math.max(...data.jobs.map((j) => j.order));
      data.jobs.push(
        { id: "c1", name: "constructor", order: last + 1 } as any,
        { id: "p1", name: "__proto__", order: last + 2 } as any
      );
    });

    const opened = open(saved);
    const again = save(opened);

    expect(jobNames(opened)).toEqual(["WAR"]);
    expect(unreadJobNames(opened.holders.unreadJobs)).toEqual(["XYZ", "constructor", "__proto__"]);
    expect(again.data.jobs.map(withoutOrder)).toEqual(
      expect.arrayContaining([
        { id: "c1", name: "constructor" },
        { id: "p1", name: "__proto__" },
      ])
    );
  });

  it.each<[string, Partial<Record<"jobs" | "abilities", unknown>>]>([
    ["jobs that are an object", { jobs: {} }],
    ["jobs that are text", { jobs: "WAR" }],
    ["uses that are an object", { abilities: {} }],
    ["uses that are text", { abilities: "x" }],
  ])("opens a plan with %s, with its boss attacks", (_, change) => {
    const saved = save(realPlan(true));
    Object.assign(saved.data, change);

    let opened: Plan;
    expect(() => (opened = open(saved))).not.toThrow();

    expect(opened.holders.bossAttacks.getByName("Raidwide")).toHaveLength(1);
  });
});
