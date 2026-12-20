import { aoe, boss, createController, createHolders, damage, job, jobs, play } from "../../tests/testFunctions";
import { TimeOffset } from "../Models";
import { IFightSerializeData } from "../SerializeController";
import { cooldownUse } from "../Survival/CooldownUse";
import { Utils } from "../Utils";
import { Warnings } from "../Warnings";
import { chargePool, getAvailableRangesForAbility, usagesWithoutCharge } from "./functions";

// Afflatus Solace and Afflatus Rapture take a Lily each: one comes back every 20 s, three at
// most, and both draw on the same Lilies (the White Mage job guide).

afterEach(() => localStorage.clear());

type Use = [time: TimeOffset, ability: "Afflatus Solace" | "Afflatus Rapture"];

function whm(...uses: Use[]) {
  return play(job("WHM"), ...uses.map(([at, name]) => jobs.WHM(at, name)), boss("05:00", "end", damage(1), aoe));
}

const withoutCharge = (p: ReturnType<typeof whm>) =>
  usagesWithoutCharge(p.holders)
    .map((u) => [u.offset, u.ability.ability.name])
    .sort();

describe("Lilies shared by Afflatus Solace and Afflatus Rapture", () => {
  it("are three charges a 20 s that each names the other's", () => {
    const p = whm();
    const solace = p.holders.abilities.getByParentAndAbility("WHM", "Afflatus Solace");
    const rapture = p.holders.abilities.getByParentAndAbility("WHM", "Afflatus Rapture");

    expect(solace.ability.charges).toEqual({ count: 3, cooldown: 20, sharesWith: ["Afflatus Rapture"] });
    expect(rapture.ability.charges).toEqual({ count: 3, cooldown: 20, sharesWith: ["Afflatus Solace"] });
    expect(solace.ability.gcd && rapture.ability.gcd).toBe(true);
    expect(chargePool(p.holders, solace)).toEqual([solace, rapture]);
    expect(chargePool(p.holders, rapture)).toEqual([rapture, solace]);
  });

  it("leave Afflatus Rapture without a Lily after three Afflatus Solace", () => {
    const p = whm(["00:10", "Afflatus Solace"], ["00:11", "Afflatus Solace"], ["00:12", "Afflatus Solace"], ["00:13", "Afflatus Rapture"]);

    expect(withoutCharge(p)).toEqual([["00:13", "Afflatus Rapture"]]);
  });

  it("leave Afflatus Solace without a Lily after three Afflatus Rapture", () => {
    const p = whm(["00:10", "Afflatus Rapture"], ["00:11", "Afflatus Rapture"], ["00:12", "Afflatus Rapture"], ["00:13", "Afflatus Solace"]);

    expect(withoutCharge(p)).toEqual([["00:13", "Afflatus Solace"]]);
  });

  it("count a mix of both as three", () => {
    const p = whm(["00:10", "Afflatus Solace"], ["00:11", "Afflatus Rapture"], ["00:12", "Afflatus Solace"], ["00:13", "Afflatus Rapture"]);

    expect(withoutCharge(p)).toEqual([["00:13", "Afflatus Rapture"]]);
  });

  it("come back one every 20 s after the first is spent", () => {
    const three: Use[] = [["00:10", "Afflatus Solace"], ["00:11", "Afflatus Solace"], ["00:12", "Afflatus Rapture"]];

    expect(withoutCharge(whm(...three, ["00:29", "Afflatus Rapture"]))).toEqual([["00:29", "Afflatus Rapture"]]);
    expect(withoutCharge(whm(...three, ["00:30", "Afflatus Rapture"]))).toEqual([]);
    // the second is back 20 s after the first
    expect(withoutCharge(whm(...three, ["00:30", "Afflatus Rapture"], ["00:49", "Afflatus Solace"]))).toEqual([
      ["00:49", "Afflatus Solace"],
    ]);
    expect(withoutCharge(whm(...three, ["00:30", "Afflatus Rapture"], ["00:50", "Afflatus Solace"]))).toEqual([]);
  });

  it("offer neither ability while no Lily is left, nor where a use would take a later use's Lily", () => {
    const p = whm(["00:10", "Afflatus Solace"], ["00:11", "Afflatus Solace"], ["00:12", "Afflatus Solace"]);
    const rapture = p.holders.abilities.getByParentAndAbility("WHM", "Afflatus Rapture");
    const ranges = getAvailableRangesForAbility(p.holders)(rapture);
    const offered = (at: string) => {
      const t = Utils.getDateFromOffset(at);
      return ranges.some((r) => r.data.start <= t && r.data.end >= t);
    };

    expect(offered("00:20")).toBe(false);
    expect(offered("00:29")).toBe(false);
    expect(offered("00:30")).toBe(true);
    // a Lily used before the three would leave the third without one
    expect(offered("00:05")).toBe(false);
  });

  it("keep a use placed by hand with no Lily left, with a warning, as any ability with charges", () => {
    const p = whm(["00:10", "Afflatus Solace"], ["00:11", "Afflatus Solace"], ["00:12", "Afflatus Solace"], ["00:13", "Afflatus Rapture"]);

    expect(p.holders.itemUsages.getAll().length).toBe(4);
    expect(p.warnings().filter((w) => w.id.startsWith("no_charge")).map((w) => w.message)).toEqual(["No charge left @ 00:13"]);
  });

  it("count the uses of both abilities in the recast use of each", () => {
    const p = whm(["00:10", "Afflatus Solace"], ["00:11", "Afflatus Rapture"]);
    const solace = cooldownUse(p.holders, p.holders.abilities.getByParentAndAbility("WHM", "Afflatus Solace"));
    const rapture = cooldownUse(p.holders, p.holders.abilities.getByParentAndAbility("WHM", "Afflatus Rapture"));

    expect([solace.used, rapture.used]).toEqual([2, 2]);
    expect(solace.possible).toBe(rapture.possible);
  });
});

describe("a saved plan with more Lilies used than there are", () => {
  it("opens with every use, and a warning on the one without a Lily only", () => {
    localStorage.setItem("lang", "en");
    const beforeHolders = createHolders();
    const before = createController(beforeHolders);
    before.party.addJob("whm", "WHM");
    const solace = beforeHolders.abilities.getByParentAndAbility("whm", "Afflatus Solace");
    before.uses.addClassAbility("", solace, Utils.getDateFromOffset("00:10"), false);
    const fight = before.createSerializer().serializeFight();
    const data = JSON.parse(fight.data) as IFightSerializeData;
    const first = data.abilities[0];
    data.abilities.push(
      { ...first, id: "b", start: "00:11" },
      { ...first, id: "c", start: "00:12", name: "Afflatus Rapture" },
      { ...first, id: "d", start: "00:13", name: "Afflatus Rapture" }
    );

    const holders = createHolders();
    createController(holders).loader.loadFight(fight, data);
    const warnings = Warnings.collectWarnings(holders).filter((w) => w.source && holders.itemUsages.get(w.source));

    expect(holders.itemUsages.getAll().length).toBe(4);
    // one warning, not one more for the recast
    expect(warnings.map((w) => [w.id, w.message])).toEqual([["no_charge_d", "No charge left @ 00:13"]]);
  });
});
