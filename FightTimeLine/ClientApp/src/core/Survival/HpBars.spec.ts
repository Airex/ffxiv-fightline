import { aoe, boss, createController, createHolders, damage, hp, job, jobs, notHealed, play, tb } from "../../tests/testFunctions";
import { calculateMitigationForAllAttacks } from "../Defensives/functions";
import { DamageType, DefaultTags } from "../Models";
import { HpBar, hpBarItem, hpBarParts, shortAmount } from "./HpBars";

afterEach(() => {
  localStorage.clear();
});

const bar = (values: Partial<HpBar>): HpBar => ({
  id: "b",
  jobId: "WAR",
  start: new Date(0),
  maxHp: 100000,
  startHp: 100000,
  notHealed: false,
  shield: 0,
  damage: 0,
  hpLeft: 100000,
  dies: false,
  attacks: ["Raidwide"],
  attackIds: ["a"],
  ...values,
});

describe("HP bars of a plan", () => {
  it("has one bar for each player an attack hits", () => {
    const bars = play(
      job("WAR", hp(100000)),
      job("WHM", hp(60000)),
      boss("0:10", "Raidwide", damage(30000), aoe),
      boss("0:20", "Buster", damage(80000), tb)
    ).bars();

    expect(bars.map((b) => [b.jobId, b.attacks.join()]).sort()).toEqual([
      ["WAR", "Buster"],
      ["WAR", "Raidwide"],
      ["WHM", "Raidwide"],
    ]);
    const whm = bars.find((b) => b.jobId === "WHM")!;
    expect(whm.maxHp).toBe(60000);
    expect(whm.damage).toBe(30000);
    expect(whm.hpLeft).toBe(30000);
    expect(whm.dies).toBe(false);
  });

  it("sums the hits of the same second into one bar", () => {
    const bars = play(
      job("WHM", hp(60000)),
      boss("0:10", "First", damage(25000), aoe),
      boss("0:10.5", "Second", damage(25000), aoe)
    ).bars();

    expect(bars).toHaveLength(1);
    expect(bars[0].attacks).toEqual(["First", "Second"]);
    expect(bars[0].damage).toBe(50000);
    expect(bars[0].hpLeft).toBe(10000);
  });

  it("marks a bar whose hits kill", () => {
    const [whm] = play(job("WHM", hp(60000)), boss("0:10", "Big", damage(70000), aoe)).bars();

    expect(whm.dies).toBe(true);
    expect(whm.hpLeft).toBe(-10000);
  });

  it("counts the shield before the hit", () => {
    // BLM Manaward: 10% of max HP
    const [blm] = play(
      job("BLM", hp(100000)),
      jobs.BLM("0:00", "Manaward"),
      boss("0:05", "Raidwide", damage(4000), aoe)
    ).bars();

    expect(blm.shield).toBe(10000);
    expect(blm.hpLeft).toBe(106000);
  });

  it("leaves out a player without HP", () => {
    expect(play(job("WAR", hp(0)), boss("0:10", "Raidwide", damage(1000), aoe)).bars()).toEqual([]);
  });
});

describe("hpBarParts", () => {
  it("shows the HP left as a share of max HP", () => {
    expect(hpBarParts(bar({ damage: 25000, hpLeft: 75000 }))).toEqual({ hp: 0.75, shield: 0 });
  });

  it("takes the damage out of the shield first, and shows what is left of it", () => {
    expect(hpBarParts(bar({ shield: 20000, damage: 5000, hpLeft: 115000 }))).toEqual({ hp: 1, shield: 0.15 });
    expect(hpBarParts(bar({ shield: 20000, damage: 30000, hpLeft: 90000 }))).toEqual({ hp: 0.9, shield: 0 });
  });

  it("starts from the HP before the hit, for a player not healed", () => {
    expect(hpBarParts(bar({ startHp: 60000, damage: 20000, hpLeft: 40000 }))).toEqual({ hp: 0.4, shield: 0 });
  });

  it("stays within the bar", () => {
    expect(hpBarParts(bar({ damage: 150000, hpLeft: -50000 }))).toEqual({ hp: 0, shield: 0 });
    expect(hpBarParts(bar({ shield: 300000, hpLeft: 400000 })).shield).toBe(1);
    expect(hpBarParts(bar({ maxHp: 0 }))).toEqual({ hp: 0, shield: 0 });
  });
});

describe("shortAmount", () => {
  it("writes an amount in a few characters", () => {
    expect([950, 4520, 45230, 999600, 1240000, 2000000].map(shortAmount)).toEqual([
      "950", "4.5k", "45k", "1000k", "1.2M", "2M",
    ]);
  });
});

describe("hpBarItem", () => {
  it("is a bar on the player's row that cannot be selected or moved", () => {
    const item = hpBarItem(bar({ damage: 25000, hpLeft: 75000 }), "Warrior", false);

    expect(item.group).toBe("WAR");
    expect(item.className).toBe("hpBar");
    expect((item as any).selectable).toBe(false);
    expect((item as any).editable).toBe(false);
    expect(item.content).toContain('class="hp-left" style="width:75.0%"');
    expect(item.content).toContain(">25k<");
    expect(item.content).not.toContain("dead");
  });

  it("is red when the hits kill, and a dot on a phone", () => {
    expect(hpBarItem(bar({ dies: true, hpLeft: -1 }), "Warrior", false).content).toContain('hp-bar dead');
    const dot = hpBarItem(bar({ dies: true, hpLeft: -1 }), "Warrior", true).content as string;
    expect(dot).toBe('<div class="hp-dot dead"></div>');
  });

  it("links a bar not healed before to the one before, and says from what HP it starts", () => {
    const item = hpBarItem(bar({ notHealed: true, startHp: 60000, damage: 20000, hpLeft: 40000 }), "Warrior", false);

    expect(item.className).toBe("hpBar notHealed");
    expect(item.content).toContain('class="hp-link"');
    expect(item.title).toContain("⛓ HP 60k / 100k");
    expect(hpBarItem(bar({}), "Warrior", false).content).not.toContain("hp-link");
    // a dot is ringed by its class
    expect(hpBarItem(bar({ notHealed: true }), "Warrior", true).content).toBe('<div class="hp-dot"></div>');
  });

  it("ends its title with what a click does", () => {
    const item = hpBarItem(bar({}), "Warrior", false, "Click <here>");

    expect((item.title as string).endsWith("<i>Click &lt;here&gt;</i>")).toBe(true);
    expect(hpBarItem(bar({}), "Warrior", false).title).not.toContain("<i>");
  });

  // the timeline shows the title as HTML
  it("escapes the attack names in its title", () => {
    const item = hpBarItem(bar({ attacks: ["<img src=x onerror=alert(1)>"] }), "Warrior", false);

    expect(item.title).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(item.title).not.toContain("<img");
  });
});

describe("View → HP Bars", () => {
  it("draws nothing while off, the bars once on, and takes them away when turned off", () => {
    const holders = createHolders();
    const controller = createController(holders);
    controller.party.addJob("WHM", "WHM");
    controller.attacks.addBossAttack("", {
      offset: "0:10",
      type: DamageType.All,
      rawDamage: 1000,
      name: "Raidwide",
      tags: [DefaultTags[1]],
    } as any);
    const presenter = (controller as any).presenterManager;
    controller.view.applyView(presenter.view);

    controller.overlays.setSurvival(calculateMitigationForAllAttacks(holders));
    // off by default: the timeline is as it was before the option existed
    expect(presenter.view.hpBars).toBe(false);
    expect(holders.hpBars.count).toBe(0);

    presenter.view = { ...presenter.view, hpBars: true };
    controller.view.applyView(presenter.view);
    expect(holders.hpBars.count).toBe(1);

    presenter.view = { ...presenter.view, hpBars: false };
    controller.view.applyView(presenter.view);
    expect(holders.hpBars.count).toBe(0);
  });
});

describe("not healed before a hit", () => {
  const raidwide = (offset: string, name: string) =>
    ({ offset, type: DamageType.All, rawDamage: 30000, name, tags: [DefaultTags[1]] }) as any;

  const setUp = () => {
    const holders = createHolders();
    const controller = createController(holders);
    controller.party.addJob("WHM", "WHM");
    controller.party.addJob("SCH", "SCH");
    controller.party.setJobStats("WHM", { ...holders.jobs.get("WHM").stats, hp: 100000 });
    controller.party.setJobStats("SCH", { ...holders.jobs.get("SCH").stats, hp: 100000 });
    controller.attacks.addBossAttack("", raidwide("0:05", "first"));
    controller.attacks.addBossAttack("", raidwide("0:10", "second"));
    const presenter = (controller as any).presenterManager;
    presenter.view = { ...presenter.view, hpBars: true };
    controller.view.applyView(presenter.view);
    const second = holders.bossAttacks.getByName("second")[0];
    const redraw = () => controller.overlays.setSurvival(calculateMitigationForAllAttacks(holders));
    const barOf = (jobId: string) => `hpbar_${jobId}_${Math.floor(second.startAsNumber / 1000)}`;
    redraw();
    return { holders, controller, second, redraw, barOf };
  };

  it("is marked by a click on the player's bar, and unmarked by another", () => {
    const { controller, second, redraw, barOf } = setUp();

    controller.overlays.clickHpBar(barOf("WHM"), false);
    expect(second.attack.notHealed).toEqual(["WHM"]);

    redraw();
    controller.overlays.clickHpBar(barOf("WHM"), false);
    // the list is gone, not left empty: the attack is as it was
    expect("notHealed" in second.attack).toBe(false);
  });

  it("is marked for everyone the hit reaches with Ctrl+click", () => {
    const { controller, second, barOf } = setUp();

    controller.overlays.clickHpBar(barOf("SCH"), true);
    expect([...second.attack.notHealed].sort()).toEqual(["SCH", "WHM"]);
  });

  it("is one step to undo", () => {
    const { controller, second, barOf } = setUp();

    controller.overlays.clickHpBar(barOf("WHM"), false);
    controller.history.undo();
    expect(second.attack.notHealed).toBeUndefined();
  });

  it("is set from the side panel, also with the bars off", () => {
    const { holders, controller, second, redraw } = setUp();
    const presenter = (controller as any).presenterManager;
    presenter.view = { ...presenter.view, hpBars: false };
    controller.view.applyView(presenter.view);

    controller.attacks.setNotHealed(second.id, ["SCH"], true);
    redraw();
    expect(holders.hpBars.count).toBe(0);
    const sch = calculateMitigationForAllAttacks(holders).get(second.id).mitigations.find((m) => m.id === "SCH");
    expect(sch.startHp).toBeLessThan(100000);

    controller.attacks.setNotHealed(second.id, ["SCH"], false);
    expect(second.attack.notHealed).toBeUndefined();
  });

  it("does nothing for a bar it does not know", () => {
    const { controller, second } = setUp();

    controller.overlays.clickHpBar("hpbar_WHM_999", false);
    expect(second.attack.notHealed).toBeUndefined();
  });
});

describe("HP bars of hits not healed before", () => {
  it("start from what the bar before left", () => {
    const bars = play(
      job("WAR", hp(100000)),
      boss("0:05", "first", damage(30000), aoe),
      boss("0:10", "second", damage(30000), aoe, notHealed("WAR"))
    ).bars();
    const second = bars.find((b) => b.attacks.includes("second"));

    expect(second.notHealed).toBe(true);
    expect(second.startHp).toBe(70000);
    expect(hpBarParts(second).hp).toBeCloseTo(0.4, 5);
  });
});
