import { createController, createHolders } from "../tests/testFunctions";
import { defaultStats } from "../Jobs/FFXIV/defaults";
import { LocalStorageService } from "../services/LocalStorageService";
import { captureSyncState } from "./Collab/SyncState";
import { DamageType, DefaultTags, IBossAbility, IJobStats } from "./Models";
import { PresenterManager } from "./PresentationManager";
import { IBossSerializeData, IFightSerializeData } from "./SerializeController";
import { Utils } from "./Utils";

const allLanguages = ["en", "de", "fr", "ja", "cn"];
const translatedLanguages = ["de", "fr", "ja", "cn"];

const jobName = "WAR";
const abilityName = "Rampart";
const usageOffset = "00:10";

function createFightLine(language: string) {
  // PresenterManager reads the UI language from local storage when it is created
  localStorage.setItem("lang", language);
  const holders = createHolders();
  const controller = createController(holders);
  return { controller, holders };
}

function createFightLineWithUsage(language: string) {
  const fightLine = createFightLine(language);
  fightLine.controller.party.addJob(jobName, jobName);
  const ability = fightLine.holders.abilities.getByParentAndAbility(
    jobName,
    abilityName
  );
  fightLine.controller.uses.addClassAbility(
    "",
    ability,
    Utils.getDateFromOffset(usageOffset),
    false
  );
  return fightLine;
}

function serialize(language: string) {
  const { controller } = createFightLineWithUsage(language);
  const fight = controller.createSerializer().serializeFight();
  return { fight, data: JSON.parse(fight.data) as IFightSerializeData };
}

function load(
  language: string,
  fight: ReturnType<typeof serialize>["fight"],
  data: IFightSerializeData
) {
  const { controller, holders } = createFightLine(language);
  controller.loader.loadFight(fight, data);
  return holders;
}

function expectJobAndUsageLoaded(holders: ReturnType<typeof load>) {
  const jobs = holders.jobs.getAll();
  expect(jobs.map((j) => j.job.name)).toEqual([jobName]);

  const usages = holders.itemUsages.getAll();
  expect(usages.map((u) => u.ability.ability.name)).toEqual([abilityName]);
  expect(Utils.formatTime(usages[0].start)).toBe(usageOffset);
}

describe("SerializeController.serializeFight", () => {
  afterEach(() => {
    localStorage.removeItem("lang");
  });

  it("tells where the fight is among its commands", () => {
    const { controller } = createFightLineWithUsage("en");

    const fight = controller.createSerializer().serializeFight({
      seq: 42,
      own: { o: "mine", n: 3 },
      sessions: { other: 7, mine: 3 },
    });

    const data = JSON.parse(fight.data) as IFightSerializeData;
    expect(data.seq).toBe(42);
    expect(data.own).toEqual({ o: "mine", n: 3 });
    expect(data.sessions).toEqual({ other: 7, mine: 3 });
  });

  it.each(allLanguages)(
    "stores English job and ability names when the UI language is %s",
    (language) => {
      const { data } = serialize(language);

      expect(data.jobs.map((j) => j.name)).toEqual([jobName]);
      expect(data.abilities.map((a) => a.name)).toEqual([abilityName]);
    }
  );

  it.each(allLanguages)(
    "produces a fight that loads back when the UI language is %s",
    (language) => {
      const { fight, data } = serialize(language);

      expectJobAndUsageLoaded(load(language, fight, data));
    }
  );
});

describe("SerializeController and the boss attack filter", () => {
  afterEach(() => {
    localStorage.clear();
  });

  function createFightLineWithHiddenAttack() {
    const fightLine = createFightLine("en");
    fightLine.controller.attacks.addBossAttack("", {
      name: "Buster",
      offset: "0:10",
      type: DamageType.Physical,
      tags: [DefaultTags[0]],
    } as IBossAbility);
    fightLine.controller.attacks.addBossAttack("", {
      name: "Raidwide",
      offset: "0:20",
      type: DamageType.Magical,
      tags: [DefaultTags[1]],
    } as IBossAbility);

    // show only the second attack
    const presenter = (fightLine.controller as any).presenterManager;
    presenter.filter.attacks.tags = [DefaultTags[1]];
    fightLine.controller.view.applyFilter();

    return fightLine;
  }

  const visibility = (holders: ReturnType<typeof createFightLine>["holders"]) =>
    holders.bossAttacks
      .getAll()
      .sort((a, b) => a.startAsNumber - b.startAsNumber)
      .map((a) => [a.attack.name, a.visible]);

  it("hides an attack that does not pass the filter", () => {
    const { holders } = createFightLineWithHiddenAttack();

    expect(visibility(holders)).toEqual([
      ["Buster", false],
      ["Raidwide", true],
    ]);
  });

  it("saves the attacks the filter hides along with the fight", () => {
    const { controller } = createFightLineWithHiddenAttack();

    const fight = controller.createSerializer().serializeFight();
    const boss = JSON.parse(
      (JSON.parse(fight.data) as IFightSerializeData).boss.data
    ) as IBossSerializeData;

    expect(boss.attacks.map((a) => a.ability.name).sort()).toEqual([
      "Buster",
      "Raidwide",
    ]);
  });

  it("saves the attacks the filter hides along with a boss template", () => {
    const { controller } = createFightLineWithHiddenAttack();

    const boss = JSON.parse(
      controller.createSerializer().serializeBoss().data
    ) as IBossSerializeData;

    expect(boss.attacks.map((a) => a.ability.name).sort()).toEqual([
      "Buster",
      "Raidwide",
    ]);
  });

  it("loads the hidden attacks back, still hidden by the saved filter", () => {
    const { controller } = createFightLineWithHiddenAttack();
    const fight = controller.createSerializer().serializeFight();
    const data = JSON.parse(fight.data) as IFightSerializeData;

    const loaded = createFightLine("en");
    (loaded.controller as any).presenterManager.filter = data.filter;
    loaded.controller.loader.loadFight(fight, data);

    expect(visibility(loaded.holders)).toEqual([
      ["Buster", false],
      ["Raidwide", true],
    ]);
  });
});

describe("SerializeController and the plan setting \"Shields carry over between hits\"", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("saves the setting and opens the plan with it", () => {
    const { controller, holders } = createFightLineWithUsage("en");
    holders.shieldsCarryOver = true;
    const fight = controller.createSerializer().serializeFight();
    const data = JSON.parse(fight.data) as IFightSerializeData;

    expect(data.shieldsCarryOver).toBe(true);
    expect(load("en", fight, data).shieldsCarryOver).toBe(true);
  });

  it("opens a plan saved before the setting existed with it off", () => {
    const { fight, data } = serialize("en");
    delete data.shieldsCarryOver;

    // the page had a plan with the setting on before
    const { controller, holders } = createFightLine("en");
    holders.shieldsCarryOver = true;
    controller.loader.loadFight(fight, data);

    expect(holders.shieldsCarryOver).toBe(false);
  });
});

describe("SerializeController and what only the plan knows of a boss attack", () => {
  afterEach(() => {
    localStorage.clear();
  });

  const withMarkedAttack = () => {
    const fightLine = createFightLineWithUsage("en");
    fightLine.controller.attacks.addBossAttack("", {
      offset: "0:20",
      type: DamageType.All,
      name: "Raidwide",
      tags: [DefaultTags[1]],
      untargetable: true,
      notHealed: [jobName],
      hitPattern: "stack",
      hitTargets: [jobName, "@healers"],
      fflogsData: { [jobName]: { amount: 61000, unmitigated: 90000, hits: 2 } },
    } as IBossAbility);
    return fightLine;
  };

  it("saves who is not healed before an attack, and the boss that cannot be targeted, with the plan", () => {
    const { controller } = withMarkedAttack();
    const fight = controller.createSerializer().serializeFight();
    const data = JSON.parse(fight.data) as IFightSerializeData;
    const saved = (JSON.parse(data.boss.data) as IBossSerializeData).attacks[0].ability;

    expect(saved.notHealed).toEqual([jobName]);
    expect(saved.untargetable).toBe(true);
    expect(saved.hitPattern).toBe("stack");
    expect(saved.hitTargets).toEqual([jobName, "@healers"]);

    const loaded = createFightLine("en");
    loaded.controller.loader.loadFight(fight, data);
    const attack = loaded.holders.bossAttacks.getByName("Raidwide")[0].attack;
    expect(attack.notHealed).toEqual([jobName]);
    expect(attack.untargetable).toBe(true);
    // the Damage Taken table and the attack's panel read it
    expect(attack.fflogsData).toEqual({ [jobName]: { amount: 61000, unmitigated: 90000, hits: 2 } });
  });

  it("leaves the players out of a boss template", () => {
    const { controller } = withMarkedAttack();
    const saved = (JSON.parse(controller.createSerializer().serializeBoss(true).data) as IBossSerializeData)
      .attacks[0].ability;

    expect(saved.notHealed).toBeUndefined();
    expect(saved.fflogsData).toBeUndefined();
    expect(saved.untargetable).toBe(true);
    // the groups mean the same in every plan, the players do not
    expect(saved.hitPattern).toBe("stack");
    expect(saved.hitTargets).toEqual(["@healers"]);
  });
});

describe("SerializeController and the order of the jobs", () => {
  afterEach(() => {
    localStorage.clear();
  });

  const byRow = (holders: ReturnType<typeof load>) =>
    holders.jobs.getAll().slice().sort((a, b) => a.order - b.order).map((j) => j.job.name);

  // the rows came back upside down each time a saved plan was opened
  it("opens a plan with its jobs in the order they were saved in, also the second time", () => {
    const { controller, holders } = createFightLine("en");
    ["SCH", "WAR", "DRG"].forEach((name) => controller.party.addJob(null, name));
    expect(byRow(holders)).toEqual(["SCH", "WAR", "DRG"]);

    const once = createFightLine("en");
    const fight = controller.createSerializer().serializeFight();
    once.controller.loader.loadFight(fight, JSON.parse(fight.data));
    expect(byRow(once.holders)).toEqual(["SCH", "WAR", "DRG"]);

    const twice = createFightLine("en");
    const again = once.controller.createSerializer().serializeFight();
    twice.controller.loader.loadFight(again, JSON.parse(again.data));
    expect(byRow(twice.holders)).toEqual(["SCH", "WAR", "DRG"]);
  });
});

describe("SerializeController and the fight level", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("saves the level of the fight", () => {
    const { controller } = createFightLineWithUsage("en");
    (controller as any).presenterManager.fightLevel = 70;

    const fight = controller.createSerializer().serializeFight();

    expect((JSON.parse(fight.data) as IFightSerializeData).level).toBe(70);
  });

  it("saves level 100 for a fight whose level was never changed", () => {
    const { data } = serialize("en");

    expect(data.level).toBe(100);
  });
});

describe("FightTimeLineController.loadFight with names saved by older versions", () => {
  afterEach(() => {
    localStorage.removeItem("lang");
  });

  // older versions stored the names translated to the UI language of whoever saved the fight
  function serializeAsOlderVersion(language: string) {
    const { controller, holders } = createFightLineWithUsage(language);
    const fight = controller.createSerializer().serializeFight();
    const data = JSON.parse(fight.data) as IFightSerializeData;

    const job = holders.jobs.getAll()[0].job;
    const ability = holders.abilities.getByParentAndAbility(
      jobName,
      abilityName
    ).ability;
    data.jobs[0].name = job.translation[language];
    data.abilities[0].name = ability.translation[language];

    return { fight, data };
  }

  it("uses job and ability names that differ from the English ones in German", () => {
    const { data } = serializeAsOlderVersion("de");

    expect(data.jobs[0].name).not.toBe(jobName);
    expect(data.abilities[0].name).not.toBe(abilityName);
  });

  it.each(translatedLanguages)(
    "loads a fight saved with %s names in the same UI language",
    (language) => {
      const { fight, data } = serializeAsOlderVersion(language);

      expectJobAndUsageLoaded(load(language, fight, data));
    }
  );

  it.each(translatedLanguages)(
    "loads a fight saved with %s names in the English UI",
    (language) => {
      const { fight, data } = serializeAsOlderVersion(language);

      expectJobAndUsageLoaded(load("en", fight, data));
    }
  );

  it("skips a usage whose ability name is unknown or missing", () => {
    const { fight, data } = serialize("en");
    data.abilities = [
      { ...data.abilities[0], id: "", name: "No Such Ability" },
      { ...data.abilities[0], id: "", name: undefined },
      { ...data.abilities[0], id: "", name: "" },
    ];

    const holders = load("en", fight, data);

    expect(holders.jobs.getAll().map((j) => j.job.name)).toEqual([jobName]);
    expect(holders.itemUsages.getAll()).toEqual([]);
  });
});

describe("SerializeController and the stats and player of each job", () => {
  afterEach(() => localStorage.clear());

  const gear = { page: "bis|whm|current", set: 1, name: "2.50" };

  /** A plan as a viewer at this fight level has it. */
  function planAt(level: number) {
    localStorage.setItem("lang", "en");
    const holders = createHolders();
    const presenter = new PresenterManager(new LocalStorageService());
    presenter.setFightLevel(level);
    const controller = createController(holders, { presenter });
    const job = (id: string) => holders.jobs.get(id);
    return { holders, controller, job };
  }

  /** The plan's save, read back as the page reads it; `change` is what another version or person wrote. */
  function saved(plan: ReturnType<typeof planAt>, change?: (jobs: any[]) => void) {
    const fight = plan.controller.createSerializer().serializeFight();
    const data = JSON.parse(fight.data) as IFightSerializeData;
    change?.(data.jobs);
    return { fight, data };
  }

  function open(level: number, { fight, data }: ReturnType<typeof saved>, commands?: { name: string; params: any }[]) {
    const plan = planAt(level);
    const sent = jest.fn();
    plan.controller.history.commandExecuted.subscribe(sent);
    plan.controller.loader.loadFight(fight, data, commands);
    return { ...plan, sent };
  }

  // Save kept neither: a saved plan opened without names and with the role's default stats
  it("opens a saved plan with the same stats, gear sets and names", () => {
    const plan = planAt(100);
    const { party } = plan.controller;
    party.addJob("typed", "WAR", "Bob");
    party.setJobStats("typed", { hp: 123456, determination: 2000, tenacity: 1 });
    party.addJob("log", "WHM", "Ann");
    party.setJobStats("log", { ...plan.job("log").storedStats, hp: 170000 });
    party.addJob("gear", "SCH");
    party.setJobStats("gear", { hp: 1, gear });
    party.addJob("edited", "SGE");
    party.setJobStats("edited", { hp: 2, gear: { ...gear, edited: true } });
    party.addJob("empty", "BLM", "Cid");
    party.setJobStats("empty", {});
    party.addJob("untouched", "DRG");

    const opened = open(100, saved(plan));

    expect(opened.job("typed").storedStats).toEqual({ hp: 123456, determination: 2000, tenacity: 1 });
    expect(opened.job("typed").actorName).toBe("Bob");
    expect(opened.job("log").storedStats).toEqual({ ...defaultStats(opened.job("log").job, 100), hp: 170000 });
    expect(opened.job("gear").storedStats).toEqual({ hp: 1, gear });
    expect(opened.job("gear").actorName).toBe("");
    expect(opened.job("edited").storedStats).toEqual({ hp: 2, gear: { ...gear, edited: true } });
    expect(opened.job("empty").storedStats).toEqual({});
    expect(captureSyncState(opened.holders)).toEqual(captureSyncState(plan.holders));
  });

  it("writes no name for a job without one", () => {
    const plan = planAt(100);
    plan.controller.party.addJob("war", "WAR");

    expect("actorName" in saved(plan).data.jobs[0]).toBe(false);
  });

  it("saves what the plan keeps, not what the saver's fight level shows", () => {
    const plan = planAt(100);
    plan.controller.party.addJob("whm", "WHM");
    const stored = { ...plan.job("whm").storedStats };
    (plan.controller as any).presenterManager.setFightLevel(70);
    expect(plan.job("whm").stats).not.toEqual(stored);

    expect(saved(plan).data.jobs[0].stats).toEqual(stored);
  });

  it("opens at another fight level with that level's defaults, and typed HP as it is", () => {
    const plan = planAt(70);
    plan.controller.party.addJob("whm", "WHM");
    plan.controller.party.setJobStats("whm", { ...plan.job("whm").storedStats, hp: 17000 });

    const opened = open(100, saved(plan));

    expect(opened.job("whm").storedStats).toEqual(plan.job("whm").storedStats);
    expect(opened.job("whm").stats).toEqual({ ...defaultStats(opened.job("whm").job, 100), hp: 17000 });
  });

  it("opens a plan saved before they were kept without names and with the defaults of the fight level", () => {
    const plan = planAt(100);
    plan.controller.party.addJob("war", "WAR", "Bob");
    plan.controller.party.setJobStats("war", { hp: 1 });
    const old = saved(plan, (jobs) => jobs.forEach((j) => { delete j.stats; delete j.actorName; }));

    const opened = open(70, old);

    expect(opened.job("war").actorName).toBe("");
    expect(opened.job("war").storedStats).toEqual(defaultStats(opened.job("war").job, 70));
  });

  it("puts what was changed after the save on top", () => {
    const plan = planAt(100);
    plan.controller.party.addJob("war", "WAR", "Bob");
    plan.controller.party.setJobStats("war", { hp: 1 });

    const opened = open(100, saved(plan), [
      { name: "changeJobStats", params: { id: "war", newData: JSON.stringify({ hp: 2 }) } },
      { name: "setJobActor", params: { id: "war", actorName: "Ann" } },
    ]);

    expect(opened.job("war").storedStats).toEqual({ hp: 2 });
    expect(opened.job("war").actorName).toBe("Ann");
  });

  // the saved data can be of another person's plan
  it.each<[string, unknown, IJobStats | "defaults"]>([
    ["text", "hp", "defaults"],
    ["null", null, "defaults"],
    ["a list", [1, 2], "defaults"],
    ["a number", 5, "defaults"],
    // NaN and Infinity are saved as null
    ["numbers that are none", { hp: null, determination: "2000", criticalHit: Infinity, directHit: 7 }, { directHit: 7 }],
    ["an unknown gear page", { hp: 5, gear: { page: "https://example.com/", set: 0, name: "x" } }, { hp: 5 }],
    ["a gear set that is none", { hp: 5, gear: "bis" }, { hp: 5 }],
  ])("opens a plan whose stats are %s", (_, stats, expected) => {
    const plan = planAt(100);
    plan.controller.party.addJob("war", "WAR");
    plan.controller.party.addJob("whm", "WHM", "Ann");

    const opened = open(100, saved(plan, (jobs) => (jobs.find((j) => j.id === "war").stats = stats)));

    expect(opened.job("war").storedStats).toEqual(expected === "defaults" ? defaultStats(opened.job("war").job, 100) : expected);
    expect(opened.job("whm").actorName).toBe("Ann");
  });

  it.each([[5], [{ name: "Bob" }], [["Bob"]], [null], [true]])("opens a plan whose player's name is %p as one without a name", (name) => {
    const plan = planAt(100);
    plan.controller.party.addJob("war", "WAR", "Bob");

    const opened = open(100, saved(plan, (jobs) => (jobs[0].actorName = name)));

    expect(opened.job("war").actorName).toBe("");
  });

  it("adds nothing to undo and sends nothing by opening the plan", () => {
    const plan = planAt(100);
    plan.controller.party.addJob("war", "WAR", "Bob");
    plan.controller.party.setJobStats("war", { hp: 1 });

    const opened = open(100, saved(plan));

    expect(opened.sent).not.toHaveBeenCalled();
    expect(opened.controller.history.canUndo).toBe(false);
    expect(opened.controller.history.canRedo).toBe(false);
    expect(opened.controller.history.hasChanges).toBe(false);
  });
});
