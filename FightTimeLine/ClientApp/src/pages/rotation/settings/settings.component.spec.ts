import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import type { GearSet, GearSource } from "../../../core/GearSet";
import { loadRotationJob } from "../../../core/Rotation/jobs";
import { partyBuff } from "../../../core/Rotation/partyBuffs";
import { partyStatusIcon } from "../../../core/Rotation/statusIcons";
import { defaultSettings, RotationJob, RotationSettings } from "../../../core/Rotation/model";
import { XivGearService } from "../../../services/XivGearService";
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

  it("shows the icon of a party buff's status", () => {
    TestBed.configureTestingModule({ imports: [RotationSettingsComponent], providers: [provideTranslateService(), { provide: XivGearService, useValue: {} }] });
    const fixture = TestBed.createComponent(RotationSettingsComponent);
    const icon = partyStatusIcon(partyBuff("SCH.chain").status);
    const inputs = {
      job, settings: { ...defaultSettings(job), party: [{ buff: "SCH.chain", first: 7 }] }, lang: "en", partyJobs: [],
      // as the page names them
      buffName: (key: string) => ({ name: undefined, icon: partyStatusIcon(partyBuff(key).status) }),
    };
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    fixture.detectChanges();
    expect([...fixture.nativeElement.querySelectorAll(".rs-buff img")].map((img: Element) => img.getAttribute("src"))).toEqual([icon]);
  });

  describe("gear sets", () => {
    const source: GearSource = { page: "bis|drk|current", set: 1, name: "2.46" };
    const set: GearSet = {
      index: 1, name: "2.46", job: "DRK", level: 100,
      stats: { weaponDamage: 158, mainStat: 6472, determination: 2567, criticalHit: 3344, directHit: 1234, skillSpeed: 700, spellSpeed: 420, tenacity: 900, hp: 309782 },
    };

    it("takes the stats of a set and where they came from as one change", () => {
      const { component, emitted } = panel();
      component.setGear({ set, source });
      expect(emitted).toEqual([
        { stats: { weaponDamage: 158, mainStat: 6472, determination: 2567, criticalHit: 3344, directHit: 1234, speed: 700, tenacity: 900 }, gear: source },
      ]);
      // the same set again, as Refresh gives it, is no change to undo
      component.setGear({ set, source: { ...source } });
      expect(emitted.length).toBe(1);
    });

    it("marks the set as changed once a stat is another one", () => {
      const { component, emitted } = panel({ gear: source });
      component.setStat("speed", input(component.settings.stats.speed));
      expect("gear" in emitted[0]).toBe(false);
      component.setStat("speed", input(837));
      expect(emitted[1]).toEqual({ stats: { ...job.def.defaultStats, speed: 837 }, gear: { ...source, edited: true } });
      expect(source.edited).toBeUndefined();
      // Refresh takes the mark away
      component.setGear({ set, source });
      expect(component.settings.gear).toEqual(source);
    });

    it("adds no gear set to stats typed by hand", () => {
      const { component, emitted } = panel();
      component.setStat("speed", input(837));
      expect("gear" in emitted[0]).toBe(false);
    });

    it("shows the global cooldown of a set in the list", () => {
      expect(panel().component.gearLine(set, "en")).toEqual({ key: "rotation.settings.gcd", params: { seconds: "2.46" } });
    });

    it("has the picker at the top of the stats, for level 100 and without the party bonus", async () => {
      const sheet = jest.fn(async () => ({ page: source.page, name: "", sets: [set, { ...set, index: 2, level: 90 }] }));
      TestBed.configureTestingModule({
        imports: [RotationSettingsComponent],
        providers: [provideTranslateService(), { provide: XivGearService, useValue: { sheet } }],
      });
      const fixture = TestBed.createComponent(RotationSettingsComponent);
      const inputs = { job, settings: defaultSettings(job), lang: "en", partyJobs: [], buffName: () => ({ name: undefined }) };
      Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
      const emitted: Partial<RotationSettings>[] = [];
      fixture.componentInstance.changed.subscribe((c) => emitted.push(c));
      fixture.autoDetectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector("#rs-stats").nextElementSibling.tagName).toBe("GEAR-PICKER");

      root.querySelector<HTMLElement>(".gp-toggle").click();
      root.querySelector<HTMLElement>(".gp-bis").click();
      await new Promise((resolve) => setTimeout(resolve, 1));

      expect(sheet).toHaveBeenCalledWith("bis|drk|current", false);
      // the set of level 90 does not count: there is one to take
      expect(emitted.map((c) => c.gear)).toEqual([source]);
    });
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
