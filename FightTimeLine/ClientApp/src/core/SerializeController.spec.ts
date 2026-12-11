import { createController, createHolders } from "../tests/testFunctions";
import { DamageType, DefaultTags, IBossAbility } from "./Models";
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
  });

  it("leaves the players out of a boss template", () => {
    const { controller } = withMarkedAttack();
    const saved = (JSON.parse(controller.createSerializer().serializeBoss(true).data) as IBossSerializeData)
      .attacks[0].ability;

    expect(saved.notHealed).toBeUndefined();
    expect(saved.untargetable).toBe(true);
    // the groups mean the same in every plan, the players do not
    expect(saved.hitPattern).toBe("stack");
    expect(saved.hitTargets).toEqual(["@healers"]);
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
