import { createController, createHolders } from "../../tests/testFunctions";
import { IFight } from "../Models";
import { IFightSerializeData } from "../SerializeController";
import { Utils } from "../Utils";
import { Warnings } from "../Warnings";

// A plan keeps the uses it was saved with: a recast made longer since, or an ability renamed in
// another language since, does not take a use out of it.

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

interface Saved {
  fight: IFight;
  data: IFightSerializeData;
}

function save(plan: Plan): Saved {
  const fight = plan.controller.createSerializer().serializeFight();
  return { fight, data: JSON.parse(fight.data) as IFightSerializeData };
}

/** The save with one more use of the saved use's ability, as an older version could have saved it. */
function withUseAt(saved: Saved, at: string, id = "older"): Saved {
  const first = saved.data.abilities[0];
  saved.data.abilities.push({ ...first, id, start: at });
  return saved;
}

function open({ fight, data }: Saved): Plan {
  const plan = newPlan();
  plan.controller.loader.loadFight(fight, data);
  return plan;
}

const startsOf = (plan: Plan) =>
  plan.holders.itemUsages
    .getAll()
    .map((u) => u.offset)
    .sort();
const warningsOf = (plan: Plan, kind: string) =>
  Warnings.collectWarnings(plan.holders)
    .filter((w) => w.id.startsWith(kind))
    .map((w) => [plan.holders.itemUsages.get(w.source)?.offset, w.message]);

/** A Bard with a use of Nature's Minne (recast 120 s) at 0:10. */
function bard() {
  const plan = newPlan();
  plan.controller.party.addJob("brd", "BRD");
  use(plan, "brd", "Nature's Minne", "00:10");
  return plan;
}

describe("PlanLoader and a use inside the recast of another", () => {
  afterEach(() => localStorage.clear());

  it("opens a plan saved with two Nature's Minne 90 s apart with both uses, and a warning on the later one", () => {
    const plan = open(withUseAt(save(bard()), "01:40"));

    expect(startsOf(plan)).toEqual(["00:10", "01:40"]);
    expect(warningsOf(plan, "inside_recast")).toEqual([["01:40", "Before the recast of Nature's Minne is over @ 01:40"]]);
  });

  it("still refuses a use placed by hand inside the recast", () => {
    const plan = bard();
    use(plan, "brd", "Nature's Minne", "01:40");

    expect(startsOf(plan)).toEqual(["00:10"]);
  });

  it("gives no warning to uses a whole recast apart", () => {
    const plan = open(withUseAt(save(bard()), "02:10"));

    expect(startsOf(plan)).toEqual(["00:10", "02:10"]);
    expect(warningsOf(plan, "inside_recast")).toEqual([]);
  });

  it("warns about a use inside the recast of an ability it shares its recast with", () => {
    // Upheaval and Orogeny share their recast of 30 s
    const war = newPlan();
    war.controller.party.addJob("war", "WAR");
    use(war, "war", "Upheaval", "00:10");
    const saved = save(war);
    saved.data.abilities.push({ ...saved.data.abilities[0], id: "orogeny", name: "Orogeny", start: "00:20" });
    const plan = open(saved);

    expect(startsOf(plan)).toEqual(["00:10", "00:20"]);
    expect(warningsOf(plan, "inside_recast")).toEqual([["00:20", "Before the recast of Upheaval is over @ 00:20"]]);
  });

  it("lists a use of an ability with charges that has none left only as without a charge", () => {
    // Oblation: 2 charges of 60 s
    const drk = newPlan();
    drk.controller.party.addJob("drk", "DRK");
    use(drk, "drk", "Oblation", "00:10");
    const plan = open(withUseAt(withUseAt(save(drk), "00:12", "second"), "00:14", "third"));

    expect(startsOf(plan)).toEqual(["00:10", "00:12", "00:14"]);
    expect(warningsOf(plan, "no_charge")).toEqual([["00:14", "No charge left @ 00:14"]]);
    expect(warningsOf(plan, "inside_recast")).toEqual([]);
  });
});

describe("PlanLoader and an ability renamed in another language", () => {
  afterEach(() => localStorage.clear());

  it("opens a use saved with Guardian's former German name on Guardian", () => {
    const pld = newPlan();
    pld.controller.party.addJob("pld", "PLD");
    use(pld, "pld", "Guardian", "00:10");
    const saved = save(pld);
    saved.data.abilities[0].name = "Wächter";
    const plan = open(saved);

    expect(plan.holders.itemUsages.getAll().map((u) => [u.ability.ability.name, u.offset])).toEqual([["Guardian", "00:10"]]);
  });
});
