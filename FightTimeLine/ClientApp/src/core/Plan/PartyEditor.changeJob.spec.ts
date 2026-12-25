import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { createController, createHolders } from "../../tests/testFunctions";
import { captureSyncState } from "../Collab/SyncState";
import { jobOrder } from "../commands/SetJobOrderCommand";
import { counterpartsOf } from "../JobChange";
import { DamageType, IBossAbility, ISettingData, TimeOffset } from "../Models";
import { PresenterManager } from "../PresentationManager";
import { SerializeController } from "../SerializeController";
import { ICommandData, ILocalOp } from "../UndoRedo";
import { LocalStorageService } from "../../services/LocalStorageService";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";

const registry = new FFXIVJobRegistryService();

function newPlan() {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const controller = createController(holders, { presenter });
  const sent: ICommandData[] = [];
  controller.history.commandExecuted.subscribe((op: ILocalOp) => sent.push(JSON.parse(JSON.stringify(op.data))));
  const use = (job: string, ability: string, at: TimeOffset, settings?: ISettingData[]) =>
    controller.uses.addClassAbility(null, holders.abilities.getByParentAndAbility(job, ability), at, false, settings ? JSON.stringify(settings) : null);
  const uses = (job: string) =>
    holders.itemUsages
      .filter((u) => u.ability.job.id === job)
      .sort((a, b) => a.startAsNumber - b.startAsNumber)
      .map((u) => `${u.offset} ${u.ability.ability.name}`);
  /** The counterparts of the rules. */
  const change = (id: string, to: string, stats?: any) => {
    const from = holders.jobs.get(id).job;
    const choices = Object.fromEntries([...counterpartsOf(from, registry.getJob(to), 100)].map(([n, c]) => [n, c.ability?.name ?? null]));
    return controller.party.changeJob(id, to, choices, stats);
  };
  /** The plan as everyone who follows it has it. */
  const state = () => {
    const s = captureSyncState(holders);
    const sorted = (m: Map<string, unknown>) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    return { jobs: sorted(s.jobs), usages: sorted(s.usages), attacks: sorted(s.attacks), target: s.target, order: jobOrder(holders) };
  };
  return { holders, presenter, controller, sent, use, uses, change, state };
}

/** A warrior between two others: with uses that are carried, one that does not fit and one without a counterpart. */
function warriorPlan() {
  const plan = newPlan();
  plan.controller.party.addJob("whm", "WHM", "Ann");
  plan.controller.party.addJob("war", "WAR", "Bob", undefined, false, true, { hp: 123456 });
  plan.controller.party.addJob("drg", "DRG", "Cid");
  plan.use("war", "Rampart", "0:10");
  plan.use("war", "Holmgang", "0:30", [{ name: "note", value: "tank swap" }]);
  plan.use("war", "Holmgang", "5:00");
  plan.use("war", "Inner Release", "0:05");
  plan.use("war", "Nascent Flash", "1:00", [{ name: "target", value: "drg" }]);
  plan.use("whm", "Aquaveil", "0:12", [{ name: "target", value: "war" }]);
  plan.controller.attacks.addBossAttack("b1", {
    name: "Buster", offset: "0:15", type: DamageType.Physical, hitPattern: "targeted", hitTargets: ["war"], notHealed: ["war"],
  } as IBossAbility);
  return plan;
}

describe("PartyEditor.changeJob", () => {
  afterEach(() => localStorage.clear());

  it("gives the player the other job under the same id, with the uses that fit", () => {
    const plan = warriorPlan();
    const before = plan.holders.itemUsages.getIds();
    plan.presenter.setJobCollapsed("war", true);

    expect(plan.change("war", "PLD")).toEqual({ carried: 3, leftOut: 2 });

    const job = plan.holders.jobs.get("war");
    expect([job.job.name, job.actorName, job.collapsed]).toEqual(["PLD", "Bob", true]);
    expect(new Set(plan.holders.abilities.getByParentId("war").map((a) => a.ability.name))).toEqual(new Set(Object.keys(registry.getJob("PLD").abilities)));
    expect(plan.uses("war")).toEqual(["00:10 Rampart", "00:30 Hallowed Ground", "01:00 Intervention"]);
    // new uses, with their notes and targets, and not marked as from a log
    const carried = plan.holders.itemUsages.filter((u) => u.ability.job.id === "war");
    expect(carried.filter((u) => before.includes(u.id) || u.loaded)).toEqual([]);
    expect(carried.find((u) => u.ability.ability.name === "Hallowed Ground").getSettingData("note").value).toBe("tank swap");
    expect(carried.find((u) => u.ability.ability.name === "Intervention").target).toBe("drg");
  });

  it("keeps who an attack hits and the uses of other players on the player", () => {
    const plan = warriorPlan();
    plan.change("war", "GNB");

    const attack = plan.holders.bossAttacks.get("b1").attack;
    expect([attack.hitTargets, attack.notHealed]).toEqual([["war"], ["war"]]);
    const aquaveil = plan.holders.itemUsages.filter((u) => u.ability.ability.name === "Aquaveil")[0];
    expect(plan.holders.jobs.get(aquaveil.target).job.name).toBe("GNB");
  });

  it("keeps the player's place among the rows, and gives it back on undo", () => {
    const plan = warriorPlan();
    expect(jobOrder(plan.holders)).toEqual(["whm", "war", "drg"]);
    plan.change("war", "PLD");
    expect(jobOrder(plan.holders)).toEqual(["whm", "war", "drg"]);
    plan.controller.history.undo();
    expect(jobOrder(plan.holders)).toEqual(["whm", "war", "drg"]);
  });

  it("leaves the order alone for the last row: the others may have another one", () => {
    const plan = warriorPlan();
    plan.sent.length = 0;
    plan.change("drg", "SAM");
    expect(plan.sent).toHaveLength(1);
    expect(plan.sent[0].params.commands.map((c: ICommandData) => c.name)).toEqual(["removeJob", "addJob", "changeJobStats"]);
  });

  it("is one step: undo brings back the job, every use, the stats and the target, and redo changes it again", () => {
    const plan = warriorPlan();
    const before = plan.state();
    expect(before.target).toBe("war");

    plan.change("war", "DRK");
    const after = plan.state();
    expect(after).not.toEqual(before);

    plan.controller.history.undo();
    expect(plan.state()).toEqual(before);
    expect(plan.uses("war")).toEqual(["00:05 Inner Release", "00:10 Rampart", "00:30 Holmgang", "01:00 Nascent Flash", "05:00 Holmgang"]);
    expect(plan.holders.jobs.get("war").stats.hp).toBe(123456);

    plan.controller.history.redo();
    expect(plan.state()).toEqual(after);
  });

  describe("the boss's target at the pull", () => {
    const twoTanks = () => {
      const plan = newPlan();
      plan.controller.party.addJob("war", "WAR");
      plan.controller.party.addJob("pld", "PLD");
      return plan;
    };

    it.each([
      ["this player", "war"],
      ["another tank", "pld"],
      ["nobody", "boss"],
    ])("stays when it is %s, also after undo", (_, target) => {
      const plan = twoTanks();
      plan.holders.bossTargets.initialBossTarget = target;

      plan.change("war", "GNB");
      expect(plan.holders.bossTargets.initialBossTarget).toBe(target);
      plan.controller.history.undo();
      expect(plan.holders.bossTargets.initialBossTarget).toBe(target);
      plan.controller.history.redo();
      expect(plan.holders.bossTargets.initialBossTarget).toBe(target);
    });
  });

  it("takes the new job's defaults, with the stats given over them", () => {
    const plan = warriorPlan();
    plan.change("war", "PLD");
    expect(plan.holders.jobs.get("war").storedStats).toEqual(defaultStats(registry.getJob("PLD"), 100));

    plan.change("war", "GNB", { hp: 111111 });
    expect(plan.holders.jobs.get("war").storedStats).toEqual({ ...defaultStats(registry.getJob("GNB"), 100), hp: 111111 });
  });

  it("leaves this device's view of the rows as it is", () => {
    const plan = warriorPlan();
    plan.presenter.setHiddenAbility("war", "Holmgang", true);
    plan.presenter.setHiddenAbility("war", "Rampart", true);
    plan.presenter.setHiddenAbility("whm", "Assize", true);

    plan.change("war", "PLD");

    expect(plan.presenter.jobFilter("war").abilityHidden).toEqual(["Holmgang", "Rampart"]);
    expect(plan.holders.abilities.getByParentId("war").filter((a) => a.hidden).map((a) => a.ability.name)).toEqual(["Rampart"]);
    expect(plan.presenter.jobFilter("whm").abilityHidden).toEqual(["Assize"]);
    plan.controller.history.undo();
    expect(plan.holders.abilities.getByParentAndAbility("war", "Holmgang").hidden).toBe(true);
  });

  it("draws when the new job's abilities are available, not the old job's, and the old ones again after undo", () => {
    const plan = warriorPlan();
    plan.presenter.view.showAbilityAvailablity = true;
    plan.controller.derived.showAvailability(true);
    const rows = () => new Set(plan.holders.abilityAvailability.getAll().filter((a) => a.ability.job.id === "war").map((a) => a.ability.ability.name));
    const before = rows();
    expect(before.has("Holmgang")).toBe(true);

    plan.change("war", "PLD");
    expect(rows().has("Hallowed Ground")).toBe(true);
    expect(rows().has("Holmgang")).toBe(false);
    // each on the row that is there now
    expect(plan.holders.abilityAvailability.getAll().every((a) => plan.holders.abilities.get(a.ability.id) === a.ability)).toBe(true);

    plan.controller.history.undo();
    expect(rows()).toEqual(before);
  });

  it("gives a page that follows the plan the same plan, and the undo of it", () => {
    const plan = warriorPlan();
    const other = newPlan();
    const follow = () => plan.sent.splice(0).forEach((c) => other.controller.history.applyRemote(c));
    follow();
    expect(other.state()).toEqual(plan.state());

    plan.change("war", "PLD");
    // only commands an older page knows
    expect(new Set(plan.sent[0].params.commands.map((c: ICommandData) => c.name))).toEqual(new Set(["removeJob", "addJob", "changeJobStats", "useAbility", "setJobOrder"]));
    follow();
    expect(other.state()).toEqual(plan.state());
    expect(other.uses("war")).toEqual(plan.uses("war"));

    plan.controller.history.undo();
    follow();
    expect(other.state()).toEqual(plan.state());
    expect(other.holders.jobs.get("war").job.name).toBe("WAR");
  });

  it("changes nothing on a view-only plan", () => {
    const plan = warriorPlan();
    const before = plan.state();
    const refused = jest.fn();
    plan.controller.history.refused.subscribe(refused);
    plan.controller.history.viewOnly = true;

    expect(plan.change("war", "PLD")).toBeUndefined();
    expect(plan.state()).toEqual(before);
    expect(refused).toHaveBeenCalled();
  });

  it("changes nothing for a job of another role, the same job, an unknown one or a player who is gone", () => {
    const plan = warriorPlan();
    const before = plan.state();
    expect(plan.controller.party.changeJob("war", "WHM", {})).toBeUndefined();
    expect(plan.controller.party.changeJob("war", "WAR", {})).toBeUndefined();
    expect(plan.controller.party.changeJob("war", "XYZ", {})).toBeUndefined();
    expect(plan.controller.party.changeJob("gone", "PLD", {})).toBeUndefined();
    expect(plan.state()).toEqual(before);
  });

  it("places as many uses as were counted, for each kind of use that does not fit", () => {
    const cases: [string, string, [string, TimeOffset][], Record<string, string>?][] = [
      ["WAR", "PLD", [["Holmgang", "0:10"], ["Holmgang", "4:40"]]],
      ["WAR", "DRK", [["Nascent Flash", "0:10"], ["Nascent Flash", "0:35"], ["Nascent Flash", "1:00"], ["Nascent Flash", "1:25"]]],
      ["PLD", "WAR", [["Holy Sheltron", "0:10"], ["Intervention", "0:20"], ["Intervention", "0:40"]]],
      ["WHM", "AST", [["Temperance", "0:10"], ["Divine Caress", "0:20"], ["Divine Caress", "0:30"]]],
      ["WHM", "AST", [["Divine Caress", "0:20"]]],
      ["WAR", "GNB", [["Bloodwhetting", "0:45"], ["Nascent Flash", "0:10"], ["Nascent Flash", "1:15"]], { Bloodwhetting: "Rampart", "Nascent Flash": "Rampart" }],
    ];
    for (const [from, to, uses, choices] of cases) {
      const plan = newPlan();
      plan.controller.party.addJob("p", from);
      uses.forEach(([ability, time]) => plan.use("p", ability, time));
      const used = choices || Object.fromEntries([...counterpartsOf(registry.getJob(from), registry.getJob(to), 100)].map(([n, c]) => [n, c.ability?.name ?? null]));
      const counted = plan.controller.party.carriedUses("p", to, used);

      const done = plan.controller.party.changeJob("p", to, used);

      expect(done).toEqual({ carried: counted.carried.length, leftOut: counted.leftOut.length });
      expect(plan.uses("p")).toEqual(counted.carried.map((c) => `${c.use.offset} ${c.ability}`));
      expect(done.carried + done.leftOut).toBe(uses.length);
    }
  });

  describe("a role slot", () => {
    const slotPlan = () => {
      const plan = newPlan();
      plan.controller.party.addJob("t", "Tank", "Bob");
      plan.controller.party.addJob("whm", "WHM", "Ann");
      plan.use("t", "Rampart", "0:10");
      plan.use("t", "Major cooldown", "0:30", [{ name: "note", value: "buster" }]);
      plan.use("t", "Ally mitigation", "1:00", [{ name: "target", value: "whm" }]);
      return plan;
    };

    it("becomes a job with each stand-in's uses on the job's ability, as one step to undo", () => {
      const plan = slotPlan();
      const before = plan.state();
      expect(before.target).toBe("t");

      expect(plan.change("t", "DRK")).toEqual({ carried: 3, leftOut: 0 });
      expect(plan.holders.jobs.get("t").job.name).toBe("DRK");
      expect(plan.uses("t")).toEqual(["00:10 Rampart", "00:30 Shadowed Vigil", "01:00 Oblation"]);
      const uses = plan.holders.itemUsages.filter((u) => u.ability.job.id === "t");
      expect(uses.find((u) => u.ability.ability.name === "Shadowed Vigil").getSettingData("note").value).toBe("buster");
      expect(uses.find((u) => u.ability.ability.name === "Oblation").target).toBe("whm");
      expect(plan.holders.bossTargets.initialBossTarget).toBe("t");

      plan.controller.history.undo();
      expect(plan.state()).toEqual(before);
      expect(plan.uses("t")).toEqual(["00:10 Rampart", "00:30 Major cooldown", "01:00 Ally mitigation"]);
    });

    it("can take the place of a job, which a page that follows the plan gets too", () => {
      const plan = warriorPlan();
      const other = newPlan();
      const follow = () => plan.sent.splice(0).forEach((c) => other.controller.history.applyRemote(c));
      follow();

      expect(plan.change("war", "Tank")).toEqual({ carried: 3, leftOut: 2 });
      expect(plan.uses("war")).toEqual(["00:10 Rampart", "00:30 Invulnerability", "01:00 Ally mitigation"]);
      follow();
      expect(other.state()).toEqual(plan.state());
      expect(other.holders.jobs.get("war").job.slot).toBeDefined();

      plan.controller.history.undo();
      follow();
      expect(other.state()).toEqual(plan.state());
    });
  });

  it("saves the player under the id they had", () => {
    const plan = warriorPlan();
    plan.change("war", "PLD");
    const data = JSON.parse(new SerializeController(plan.holders, "ffxiv", undefined, {}, plan.presenter).serializeFight(undefined).data);
    data.jobs.sort((a: any, b: any) => a.order - b.order);
    expect(data.jobs.map((j: any) => [j.id, j.name])).toEqual([["whm", "WHM"], ["war", "PLD"], ["drg", "DRG"]]);
    expect(data.initialTarget).toBe("war");
  });
});
