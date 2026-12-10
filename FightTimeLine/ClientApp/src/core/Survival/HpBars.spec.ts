import { aoe, boss, createController, createHolders, damage, hp, job, jobs, play, tb } from "../../tests/testFunctions";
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
  shield: 0,
  damage: 0,
  hpLeft: 100000,
  dies: false,
  attacks: ["Raidwide"],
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
    controller.addJob("WHM", "WHM");
    controller.addBossAttack("", {
      offset: "0:10",
      type: DamageType.All,
      rawDamage: 1000,
      name: "Raidwide",
      tags: [DefaultTags[1]],
    } as any);
    const presenter = (controller as any).presenterManager;
    controller.applyView(presenter.view);

    controller.setSurvival(calculateMitigationForAllAttacks(holders));
    // off by default: the timeline is as it was before the option existed
    expect(presenter.view.hpBars).toBe(false);
    expect(holders.hpBars.count).toBe(0);

    presenter.view = { ...presenter.view, hpBars: true };
    controller.applyView(presenter.view);
    expect(holders.hpBars.count).toBe(1);

    presenter.view = { ...presenter.view, hpBars: false };
    controller.applyView(presenter.view);
    expect(holders.hpBars.count).toBe(0);
  });
});
