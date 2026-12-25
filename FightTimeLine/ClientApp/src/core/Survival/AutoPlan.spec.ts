import { aoe, boss, damage, det, hits, hp, job, jobs, main, play, tb, tenacity, wd } from "../../tests/testFunctions";
import { calculateMitigationForAllAttacks } from "../Defensives/functions";
import { Holders } from "../Holders";
import { AbilityUsageMap } from "../Maps";
import { IAbilityUsageMapData } from "../Maps/AbilityUsageMap";
import { attacksInScope, autoPlan, AutoPlanResult, autoUseSettings, isAutoUse, AUTO_PLAN_SETTING } from "./AutoPlan";
import { AutoPlanRun, AutoPlanScope, AutoPlanSettings, builtInPresets, defaultAutoPlanSettings } from "./AutoPlanSettings";
import { planWith } from "./WhatIf";
import { CommandFactory } from "../CommandFactory";
import { SetAutoPlanCommand } from "../commands/SetAutoPlanCommand";
import { captureSyncState, diffSyncState } from "../Collab/SyncState";

afterEach(() => {
  localStorage.clear();
});

type Played = ReturnType<typeof play>;

function run(p: Played, settings: Partial<AutoPlanSettings> = {}, scope: AutoPlanScope = { kind: "all" }, excludedPlayers: string[] = []): AutoPlanResult {
  const r: AutoPlanRun = { settings: { ...defaultAutoPlanSettings(), ...settings }, scope, excludedPlayers };
  return autoPlan(p.holders, r);
}

/** The plan with the result applied, as the page applies it. */
function applied(p: Played, result: AutoPlanResult): Holders {
  let h = p.holders;
  for (const id of result.remove) {
    const usages = Object.create(h.itemUsages);
    usages.items = { ...(h.itemUsages as unknown as { items: object }).items };
    delete usages.items[id];
    const copy = Object.create(h) as Holders;
    copy.itemUsages = usages;
    h = copy;
  }
  result.add.forEach((u, i) => {
    const ability = p.holders.abilities.get(u.abilityId);
    h = planWith(
      h,
      new AbilityUsageMap(ability.presenter, `applied-${i}`, ability, autoUseSettings(u.target), {
        start: u.at,
      } as IAbilityUsageMapData)
    );
  });
  return h;
}

/** The lowest HP each attack leaves, in percent of max HP, by attack name. */
function lowest(p: Played, h: Holders): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, r] of calculateMitigationForAllAttacks(h)) {
    const left = r.mitigations.filter((m) => m.hpLeft !== undefined && m.maxHp).map((m) => (m.hpLeft / m.maxHp) * 100);
    if (left.length) {
      out[p.holders.bossAttacks.get(id).attack.name] = Math.min(...left);
    }
  }
  return out;
}

function names(p: Played, result: AutoPlanResult, attack?: string): string[] {
  return result.add
    .filter((u) => !attack || u.attackId === p.attackId(attack))
    .map((u) => p.holders.abilities.get(u.abilityId).ability.name);
}

// heals and shields of the size that goes with this HP: the defaults of level 100 are for three times it
const war = job("WAR", hp(100000), main(2900), wd(126), det(1806), tenacity(615));
const healer = (name: string) => job(name, hp(60000), main(2945), wd(126), det(1620));
const party = [war, healer("WHM"), job("BLM", hp(60000))];

describe("auto-plan", () => {
  it("adds nothing when every hit already leaves the party above the floor", () => {
    const p = play(...party, boss("1:00", "Light", damage(20000), aoe));
    const result = run(p);
    expect(result.add).toEqual([]);
    expect(result.remove).toEqual([]);
    expect(result.uncovered).toEqual([]);
    expect(result.attacks).toBe(1);
  });

  it("gets every hit above the floor, the margin included, and leaves the plan as it was", () => {
    const p = play(
      ...party,
      boss("0:40", "Raidwide", damage(64000), aoe),
      boss("1:40", "Buster", damage(200000), tb, hits("targeted", "WAR")),
      boss("2:40", "Raidwide 2", damage(70000), aoe)
    );
    const before = p.holders.itemUsages.getAll().length;
    for (const preset of builtInPresets()) {
      const s = preset.settings;
      const result = autoPlan(p.holders, { settings: s, scope: { kind: "all" }, excludedPlayers: [] });
      expect(result.uncovered).toEqual([]);
      const left = lowest(p, applied(p, result));
      // the margin plans for harder hits, so the plan's own numbers are above the floor
      expect(left["Raidwide"]).toBeGreaterThanOrEqual(s.raidwideFloor);
      expect(left["Raidwide 2"]).toBeGreaterThanOrEqual(s.raidwideFloor);
      expect(left["Buster"]).toBeGreaterThanOrEqual(s.targetedFloor);
    }
    expect(p.holders.itemUsages.getAll().length).toBe(before);
  });

  it("uses less for a lower floor: Limit break adds fewer uses than Safe", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(64000), aoe), boss("2:00", "Raidwide 2", damage(70000), aoe));
    const [safe, , lb] = builtInPresets();
    const many = autoPlan(p.holders, { settings: safe.settings, scope: { kind: "all" }, excludedPlayers: [] });
    const few = autoPlan(p.holders, { settings: lb.settings, scope: { kind: "all" }, excludedPlayers: [] });
    expect(few.add.length).toBeLessThan(many.add.length);
  });

  it("plans as if hits were harder with a margin", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(55000), aoe));
    expect(run(p, { margin: 0 }).add.length).toBeLessThanOrEqual(run(p, { margin: 30 }).add.length);
    expect(run(p, { margin: 30 }).add.length).toBeGreaterThan(0);
  });

  it("puts party mitigation on a raidwide and personal cooldowns on a tankbuster first", () => {
    const p = play(
      ...party,
      boss("1:00", "Raidwide", damage(64000), aoe),
      boss("2:00", "Buster", damage(150000), tb, hits("targeted", "WAR"))
    );
    const result = run(p);
    const of = (attack: string) =>
      result.add.filter((u) => u.attackId === p.attackId(attack)).map((u) => p.holders.abilities.get(u.abilityId));
    expect(of("Raidwide").every((a) => a.isPartyDef)).toBe(true);
    expect(of("Buster").length).toBeGreaterThan(0);
    expect(of("Buster").some((a) => !a.isPartyDef)).toBe(true);
  });

  it("with Party first, starts a tankbuster with party mitigation", () => {
    const p = play(...party, boss("2:00", "Buster", damage(150000), tb, hits("targeted", "WAR")));
    const first = (pref: AutoPlanSettings["preference"]) =>
      run(p, { preference: pref }).add.map((u) => p.holders.abilities.get(u.abilityId));
    expect(first("party").some((a) => a.isPartyDef)).toBe(true);
    expect(first("personal").every((a) => !a.isPartyDef || a.job.id !== "WAR")).toBe(true);
  });

  it("leaves invulnerabilities out unless they are switched on", () => {
    const p = play(war, boss("2:00", "Buster", damage(400000), tb, hits("targeted", "WAR")));
    const off = run(p);
    expect(names(p, off)).not.toContain("Holmgang");
    expect(off.uncovered.map((u) => u.reason)).toEqual(["notEnough"]);

    const on = run(p, { abilities: { "WAR/Holmgang": true } });
    expect(names(p, on)).toEqual(["Holmgang"]);
    expect(on.uncovered).toEqual([]);
  });

  it("does not add an ability switched off", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(64000), aoe));
    const used = names(p, run(p));
    expect(used.length).toBeGreaterThan(0);
    const without = run(p, { abilities: { [`WAR/${used[0]}`]: false, [`WHM/${used[0]}`]: false, [`BLM/${used[0]}`]: false } });
    expect(names(p, without)).not.toContain(used[0]);
  });

  it("adds no uses for a player left out, but still keeps them above the floor", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(64000), aoe));
    const result = run(p, {}, { kind: "all" }, ["WHM"]);
    expect(result.add.length).toBeGreaterThan(0);
    expect(result.add.every((u) => p.holders.abilities.get(u.abilityId).job.id !== "WHM")).toBe(true);
    expect(lowest(p, applied(p, result))["Raidwide"]).toBeGreaterThanOrEqual(25);
  });

  it("adds healer GCD shields only when they are allowed", () => {
    const p = play(war, healer("SCH"), boss("1:00", "Raidwide", damage(64000), aoe));
    const gcd = (r: AutoPlanResult) => r.add.filter((u) => p.holders.abilities.get(u.abilityId).ability.gcd);
    expect(gcd(run(p, { gcdShields: true })).length).toBeGreaterThan(0);
    expect(gcd(run(p, { gcdShields: false }))).toEqual([]);
  });

  it("stops at the mitigation cap and says so", () => {
    const p = play(...party, boss("1:30", "Heavy", damage(90000), aoe));
    const result = run(p, { cap: 20 });
    expect(result.uncovered.map((u) => u.reason)).toEqual(["cap"]);
    for (const [, r] of calculateMitigationForAllAttacks(applied(p, result))) {
      for (const m of r.mitigations) {
        expect(m.mitigation).toBeLessThanOrEqual(0.2 + 1e-9);
      }
    }
  });

  it("lists an attack without damage, and one nothing can help", () => {
    const p = play(
      job("BLM", hp(60000)),
      boss("1:00", "Unknown", aoe),
      boss("2:00", "Physical", damage(200000), aoe)
    );
    const result = run(p, { abilities: { "BLM/Manaward": false, "BLM/Addle": false } });
    expect(result.uncovered.map((u) => [p.holders.bossAttacks.get(u.attackId).attack.name, u.reason])).toEqual([
      ["Unknown", "noDamage"],
      ["Physical", "nothingFree"],
    ]);
    expect(result.uncovered[1].lowestPercent).toBeLessThan(0);
  });

  it("plans the hardest hit first: it gets the cooldown the lighter one would take", () => {
    const p = play(...party, boss("1:00", "Light", damage(50000), aoe), boss("1:30", "Heavy", damage(90000), aoe));
    const addleFor = (order: AutoPlanSettings["order"]) => {
      const r = run(p, { order });
      const addle = r.add.find((u) => p.holders.abilities.get(u.abilityId).ability.name === "Addle");
      return addle && p.holders.bossAttacks.get(addle.attackId).attack.name;
    };
    expect(addleFor("hardest")).toBe("Heavy");
    expect(addleFor("time")).toBe("Light");
  });

  it("plans only the attacks in scope", () => {
    const p = play(
      ...party,
      boss("1:00", "First", damage(64000), aoe),
      boss("3:00", "Second", damage(64000), aoe),
      boss("5:00", "Third", damage(64000), aoe)
    );
    const ids = (r: AutoPlanResult) => [...new Set(r.add.map((u) => p.holders.bossAttacks.get(u.attackId).attack.name))];
    expect(ids(run(p, {}, { kind: "selected", attackIds: [p.attackId("Second")] }))).toEqual(["Second"]);
    expect(ids(run(p, {}, { kind: "range", from: 150, to: 330 }))).toEqual(["Second", "Third"]);
    expect(attacksInScope(p.holders, { kind: "range", from: 60, to: 60 }).map((a) => a.attack.name)).toEqual(["First"]);
  });

  it("keeps the uses in the plan, and builds on them", () => {
    const withReprisal = play(...party, boss("1:00", "Raidwide", damage(64000), aoe), jobs.WAR("0:55", "Reprisal"));
    const result = run(withReprisal);
    expect(result.remove).toEqual([]);
    expect(names(withReprisal, result)).not.toContain("Reprisal");
  });

  it("replaces only its own earlier uses, or every mitigation when planning from empty", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(64000), aoe), jobs.WAR("0:55", "Reprisal"));
    const mine = p.holders.itemUsages.getAll()[0];
    // one use auto-plan added before
    const ability = p.holders.abilities.getByParentAndAbility("BLM", "Addle");
    const auto = new AbilityUsageMap(ability.presenter, "auto-1", ability, autoUseSettings(), {
      start: new Date(mine.startAsNumber),
    } as IAbilityUsageMapData);
    p.holders.itemUsages.add(auto);
    expect(isAutoUse(auto)).toBe(true);
    expect(isAutoUse(mine)).toBe(false);

    expect(run(p, { existing: "keep" }).remove).toEqual([]);
    expect(run(p, { existing: "replaceAuto" }).remove).toEqual(["auto-1"]);
    expect(run(p, { existing: "empty" }).remove.sort()).toEqual([mine.id, "auto-1"].sort());
    // a player left out keeps theirs
    expect(run(p, { existing: "empty" }, { kind: "all" }, ["WAR"]).remove).toEqual(["auto-1"]);
  });

  it("marks what it adds, with the target for an ability used on another player", () => {
    expect(autoUseSettings()).toEqual([{ name: AUTO_PLAN_SETTING, value: true }]);
    expect(autoUseSettings("WAR")).toEqual([
      { name: "target", value: "WAR" },
      { name: AUTO_PLAN_SETTING, value: true },
    ]);
  });

  it("does not add a follow-up on its own", () => {
    const p = play(...party, boss("1:00", "Raidwide", damage(64000), aoe));
    for (const preset of builtInPresets()) {
      const r = autoPlan(p.holders, { settings: preset.settings, scope: { kind: "all" }, excludedPlayers: [] });
      expect(r.add.every((u) => !p.holders.abilities.get(u.abilityId).ability.followUp)).toBe(true);
    }
  });
});

describe("applying an auto-plan", () => {
  const plan = () => play(...party, boss("1:00", "Raidwide", damage(64000), aoe), jobs.WAR("0:55", "Reprisal"));
  const data = (margin: number) => ({ settings: { ...defaultAutoPlanSettings(), margin }, excludedPlayers: ["WHM"] });

  it("adds the uses, marked, and keeps the settings with the plan, as one step to undo", () => {
    const p = plan();
    const mine = p.holders.itemUsages.getAll().map((u) => u.id);
    const result = run(p, { existing: "empty" });
    expect(result.remove).toEqual(mine);

    const added = p.controller.uses.applyAutoPlan(result, data(7));
    expect(added).toBe(result.add.length);
    const uses = p.holders.itemUsages.getAll();
    expect(uses.length).toBe(result.add.length);
    expect(uses.every(isAutoUse)).toBe(true);
    expect(p.holders.autoPlan).toEqual({ settings: { ...defaultAutoPlanSettings(), margin: 7 }, excludedPlayers: ["WHM"] });

    p.controller.history.undo();
    expect(p.holders.itemUsages.getAll().map((u) => u.id)).toEqual(mine);
    expect(p.holders.autoPlan).toBeNull();
    p.controller.history.redo();
    expect(p.holders.itemUsages.getAll().length).toBe(result.add.length);
    expect(p.holders.autoPlan.settings.margin).toBe(7);
  });

  it("puts the target of an ability used on another player on its use", () => {
    const p = play(job("WAR", hp(100000)), job("PLD", hp(100000)), boss("2:00", "Buster", damage(170000), tb, hits("targeted", "WAR")));
    const result = run(p, { preference: "personal" });
    const targeted = result.add.filter((u) => u.target);
    expect(targeted.length).toBeGreaterThan(0);
    p.controller.uses.applyAutoPlan(result, data(5));
    for (const u of targeted) {
      const use = p.holders.itemUsages.getAll().find((x) => x.ability.id === u.abilityId);
      expect(use.getSettingData("target").value).toBe(u.target);
    }
  });
});

describe("the plan's auto-plan settings", () => {
  it("travel as a command a client rebuilds from its data, and as a difference of sync states", () => {
    const p = play(job("WAR", hp(100000)));
    const value = { settings: defaultAutoPlanSettings(), excludedPlayers: ["WAR"], preset: "average" };
    const before = captureSyncState(p.holders);
    const data = new SetAutoPlanCommand(null, value).serialize();
    const rebuilt = new CommandFactory().createFromData(JSON.parse(JSON.stringify(data)), undefined);
    rebuilt.execute({ holders: p.holders } as never);
    expect(p.holders.autoPlan).toEqual(value);

    const diff = diffSyncState(before, captureSyncState(p.holders));
    expect(diff).toEqual([{ name: "setAutoPlan", params: { prev: null, value } }]);
    rebuilt.reverse({ holders: p.holders } as never);
    expect(p.holders.autoPlan).toBeNull();
  });

  it("are checked when they come in: a broken value gives the defaults", () => {
    const p = play(job("WAR", hp(100000)));
    new SetAutoPlanCommand(null, { settings: { raidwideFloor: 999 } } as never).execute({ holders: p.holders } as never);
    expect(p.holders.autoPlan.settings.raidwideFloor).toBe(90);
    expect(p.holders.autoPlan.excludedPlayers).toEqual([]);
  });
});

describe("auto-plan on a plan with a role slot", () => {
  const slot = job("Tank", hp(100000), main(2900), wd(126), det(1806), tenacity(615));

  it("places a slot's stand-ins and role actions as any ability", () => {
    const buster = play(slot, healer("WHM"), boss("1:00", "Buster", damage(120000), tb));
    const added = run(buster, {}, undefined, ["WHM"]);
    expect(lowest(buster, applied(buster, added)).Buster).toBeGreaterThan(0);
    const standIns = added.add.map((u) => buster.holders.abilities.get(u.abilityId).ability).filter((a) => a.standIn);
    expect(standIns.length).toBeGreaterThan(0);
    // the invulnerability is left out unless asked for, as a job's
    expect(names(buster, added)).not.toContain("Invulnerability");

    const raidwide = play(slot, healer("WHM"), boss("1:00", "Raidwide", damage(64000), aoe));
    expect(names(raidwide, run(raidwide, {}, undefined, ["WHM"]))).toContain("Party mitigation");
  });
});
