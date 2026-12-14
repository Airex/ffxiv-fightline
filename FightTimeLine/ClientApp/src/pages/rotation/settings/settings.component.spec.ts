import { loadRotationJob } from "../../../core/Rotation/jobs";
import { defaultSettings, RotationJob, RotationSettings } from "../../../core/Rotation/model";
import { RotationSettingsComponent, switched } from "./settings.component";

describe("RotationSettingsComponent", () => {
  let job: RotationJob;
  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  /** The panel with these settings; what it asks to change is applied, as the page does. */
  function panel(change: Partial<RotationSettings> = {}) {
    const component = new RotationSettingsComponent();
    component.job = job;
    component.settings = { ...defaultSettings(job), ...change };
    const emitted: Partial<RotationSettings>[] = [];
    component.changed.subscribe((c) => {
      emitted.push(c);
      component.settings = { ...component.settings, ...c };
    });
    return { component, emitted };
  }
  const input = (value: string | number) => ({ target: { value: String(value) } } as unknown as Event);

  it("offers the stats of the job's role", () => {
    const { component } = panel();
    expect(component.stats.map((f) => f.key)).toEqual(["weaponDamage", "mainStat", "criticalHit", "determination", "directHit", "speed", "tenacity"]);
    expect(component.stats[1].label).toBe("rotation.settings.stat.Strength");
    expect(component.stats[5].label).toBe("rotation.settings.skillSpeed");
    expect(component.gcd).toBe("2.50");
    expect(component.fightClock).toBe("10:00");
  });

  it("keeps numbers within what makes sense", () => {
    const { component, emitted } = panel();
    component.setFight(input(5));
    component.setFight(input(99999));
    component.setFight(input("abc"));
    expect(emitted.map((e) => e.fight)).toEqual([10, 1800, 1800]);
    component.setTargets(input(0));
    component.setLock(input(9));
    expect(component.settings.targets).toBe(1);
    expect(component.settings.lock).toBe(1.5);
    component.setStat("speed", input(837));
    expect(component.settings.stats.speed).toBe(837);
    expect(component.settings.stats.mainStat).toBe(job.def.defaultStats.mainStat);
    expect(component.gcd).toBe("2.45");
    component.setStat("criticalHit", input(-5));
    expect(component.settings.stats.criticalHit).toBe(0);
  });

  it("switches the party bonus and picks the potion", () => {
    const { component } = panel();
    component.togglePartyBonus();
    expect(component.settings.partyBonus).toBe(false);
    component.setPotion(input(job.potions[1].id));
    expect(component.settings.potion).toBe(job.potions[1].id);
  });

  it("does not offer a Dragoon its own Battle Litany, and shows a Monk the global cooldown of its trait", async () => {
    const dragoon = new RotationSettingsComponent();
    dragoon.job = await loadRotationJob("DRG");
    dragoon.settings = defaultSettings(dragoon.job);
    dragoon.changed.subscribe((c) => (dragoon.settings = { ...dragoon.settings, ...c }));
    expect(dragoon.hasBuffs("DRG")).toBe(false);
    expect(dragoon.hasBuffs("SCH")).toBe(true);
    dragoon.toggleJob("DRG");
    expect(dragoon.settings.party).toEqual([]);
    // no tenacity for a melee DPS
    expect(dragoon.stats.map((f) => f.key)).toEqual(["weaponDamage", "mainStat", "criticalHit", "determination", "directHit", "speed"]);
    const monk = new RotationSettingsComponent();
    monk.job = await loadRotationJob("MNK");
    monk.settings = defaultSettings(monk.job);
    expect(monk.gcd).toBe("2.00");
    const ninja = new RotationSettingsComponent();
    ninja.job = await loadRotationJob("NIN");
    ninja.settings = defaultSettings(ninja.job);
    expect(ninja.stats[1].label).toBe("rotation.settings.stat.Dexterity");
    expect(ninja.gcd).toBe("2.12");
  });

  it("adds a job's buffs at their usual times and takes them out again", () => {
    const { component } = panel();
    expect(component.hasBuffs("SCH")).toBe(true);
    expect(component.hasBuffs("WAR")).toBe(false);
    component.toggleJob("SCH");
    component.toggleJob("DNC");
    expect(component.inParty("SCH")).toBe(true);
    expect(component.settings.party.map((b) => [b.buff, !!b.off])).toEqual([["SCH.chain", false], ["DNC.technical", false], ["DNC.standard", true], ["DNC.devilment", true]]);
    component.toggleJob("SCH");
    expect(component.inParty("SCH")).toBe(false);
    expect(component.settings.party.length).toBe(3);
  });

  it("switches one buff on and off and moves its first use", () => {
    const { component } = panel({ party: [{ buff: "SCH.chain", first: 7 }, { buff: "DNC.devilment", first: 7.2, off: true }] });
    component.toggleBuff(component.settings.party[0]);
    component.toggleBuff(component.settings.party[1]);
    expect(component.settings.party).toEqual([{ buff: "SCH.chain", first: 7, off: true }, { buff: "DNC.devilment", first: 7.2 }]);
    // switching keeps what else the buff has
    expect(switched({ buff: "SCH.chain", first: 7, delays: [0, 5] })).toEqual({ buff: "SCH.chain", first: 7, delays: [0, 5], off: true });
    expect(switched({ buff: "SCH.chain", first: 7, delays: [0, 5], off: true })).toEqual({ buff: "SCH.chain", first: 7, delays: [0, 5] });
    component.setFirst(component.settings.party[1], input(12.34));
    expect(component.settings.party[1].first).toBe(12.3);
    component.setFirst(component.settings.party[1], input(-3));
    expect(component.settings.party[1].first).toBe(0);
  });

  it("says what a buff does, in texts to translate", () => {
    const { component } = panel();
    const keys = (buff: string) => component.effect({ buff, first: 0 }).map((p) => [p.key.split(".").pop(), p.params]);
    expect(keys("AST.divination")).toEqual([["damage", { percent: 6 }], ["timing", { duration: 20, every: 120 }]]);
    // a tank is on the Balance's side of the cards
    expect(keys("AST.spear")[0]).toEqual(["damage", { percent: 3 }]);
  });

  it("adds, changes and removes downtime", () => {
    const { component } = panel();
    component.addDowntime();
    component.addDowntime();
    expect(component.settings.downtime).toEqual([[120, 140], [200, 220]]);
    component.setDowntime(0, 0, input(150));
    expect(component.settings.downtime[0]).toEqual([150, 151]);
    component.setDowntime(0, 1, input(170));
    expect(component.settings.downtime[0]).toEqual([150, 170]);
    component.setDowntime(0, 1, input(100));
    expect(component.settings.downtime[0]).toEqual([99, 100]);
    component.removeDowntime(1);
    expect(component.settings.downtime.length).toBe(1);
  });

  it("names things in the page's language", () => {
    const { component } = panel();
    component.lang = "fr";
    expect(component.name(job.potions[0].name)).toBe("Philtre prodigieux de force IV");
    expect(component.name(undefined)).toBe("");
  });
});
