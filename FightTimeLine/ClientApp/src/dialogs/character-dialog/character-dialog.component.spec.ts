import { TestBed } from "@angular/core/testing";
import { HeartOutline, UndoOutline, WarningOutline } from "@ant-design/icons-angular/icons";
import { provideTranslateService } from "@ngx-translate/core";
import { provideNzIcons } from "ng-zorro-antd/icon";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import type { GearSet, GearSource } from "../../core/GearSet";
import { IJobStats, Role } from "../../core/Models";
import { XivGearService } from "../../services/XivGearService";
import { CharacterDialogData } from "./character.model";
import { CharacterDialogComponent } from "./character-dialog.component";

describe("CharacterDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };

  const defaults: IJobStats = { hp: 100000, attackMagicPotency: 2900, weaponDamage: 126, determination: 1800, tenacity: 615 };

  const open = (stats: IJobStats, role = Role.Tank, estimate = (s: IJobStats) => s.attackMagicPotency, party?: CharacterDialogData["party"]) =>
    new CharacterDialogComponent(dialogRef as unknown as NzModalRef, {
      stats,
      defaults,
      job: { title: "Paladin", role },
      level: 100,
      estimate,
      party,
    } as CharacterDialogData);

  const ann = { ref: { partyId: "p", memberId: "ann" }, name: "Ann", party: "Static", stats: { hp: 90000 } };
  const bob = { ref: { partyId: "p", memberId: "bob" }, name: "Bob", party: "Static" };

  beforeEach(() => {
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
  });

  it("saves the changed stats", () => {
    const dialog = open({ ...defaults });
    dialog.values.hp = 120000;

    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith({ stats: { ...defaults, hp: 120000 }, changed: true, saveTo: undefined });
  });

  // an unchanged Save added a step to undo
  it("closes with nothing when no stat changed", () => {
    const dialog = open({ ...defaults });

    dialog.save();

    expect(dialog.changed).toBe(false);
    expect(dialogRef.close).toHaveBeenCalledWith(undefined);
  });

  it("does not change the stats it is opened with", () => {
    const stats = { ...defaults };
    const dialog = open(stats);
    dialog.values.hp = 1;
    dialog.save();

    expect(stats).toEqual(defaults);
  });

  it("keeps the tenacity of a job that is not a tank", () => {
    const dialog = open({ hp: 5, tenacity: 700 }, Role.Healer);
    dialog.values.hp = 6;

    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith(expect.objectContaining({ stats: { hp: 6, tenacity: 700 } }));
  });

  it("marks the stats that are not the role's default, and puts the defaults back", () => {
    const dialog = open({ ...defaults, hp: 1 });

    expect(dialog.differs("hp")).toBe(true);
    expect(dialog.atDefaults).toBe(false);

    dialog.resetToDefaults();

    expect(dialog.atDefaults).toBe(true);
    expect(dialog.changed).toBe(true);
  });

  it("estimates from the stats in the form, and shows none without them", () => {
    const dialog = open({ ...defaults });
    dialog.values.attackMagicPotency = 3000;
    expect(dialog.estimate).toBe(3000);

    dialog.values.attackMagicPotency = null;
    expect(dialog.estimate).toBeNull();
  });

  it("warns when HP is not set", () => {
    const dialog = open({ attackMagicPotency: 1 });
    expect(dialog.hpMissing).toBe(true);
    dialog.values.hp = 10;
    expect(dialog.hpMissing).toBe(false);
  });

  describe("party members", () => {
    it("opens on the member the job is, and saves to them", () => {
      const dialog = open({ ...defaults }, Role.Tank, undefined, { members: [ann, bob], linked: ann.ref });

      expect(dialog.selectedMember).toBe(ann);
      expect(dialog.saveToMember).toBe(true);
      dialog.save();

      // unchanged stats still go to the member
      expect(dialogRef.close).toHaveBeenCalledWith({ stats: defaults, changed: false, saveTo: ann.ref });
    });

    it("fills the fields from a member, the role's where the member has nothing", () => {
      const dialog = open({ hp: 1 }, Role.Tank, undefined, { members: [ann, bob] });

      dialog.selectMember("p/ann");
      dialog.fillFromMember();

      expect(dialog.result).toEqual({ ...defaults, hp: 90000 });
    });

    it("saves to no member when told not to", () => {
      const dialog = open({ ...defaults }, Role.Tank, undefined, { members: [ann], linked: ann.ref });
      dialog.saveToMember = false;

      dialog.save();

      expect(dialogRef.close).toHaveBeenCalledWith(undefined);
    });

    it("has no member to choose without parties", () => {
      const dialog = open({ ...defaults });
      expect(dialog.memberGroups).toEqual([]);
      expect(dialog.selectedMember).toBeUndefined();
    });
  });

  describe("gear sets", () => {
    const source: GearSource = { page: "bis|pld|current", set: 1, name: "2.50" };
    const set: GearSet = {
      index: 1, name: "2.50", job: "PLD", level: 100,
      stats: { weaponDamage: 158, mainStat: 6795, determination: 2567, criticalHit: 3344, directHit: 1234, skillSpeed: 420, spellSpeed: 420, tenacity: 900, hp: 325262 },
    };
    const given: IJobStats = {
      attackMagicPotency: 6795, weaponDamage: 158, determination: 2567, criticalHit: 3344, directHit: 1234, tenacity: 900, hp: 325262,
    };
    const saved = () => dialogRef.close.mock.calls[0][0];

    it("fill the fields, and go into the plan with Save only", () => {
      const stats = { ...defaults };
      const dialog = open(stats);
      dialog.fillFromGear({ set, source });

      expect(dialog.values.hp).toBe(325262);
      expect(dialog.source).toEqual(source);
      expect(stats).toEqual(defaults);
      expect(dialogRef.close).not.toHaveBeenCalled();

      dialog.save();
      expect(saved()).toEqual({ stats: { ...given, gear: source }, changed: true, saveTo: undefined });
    });

    it("keep the tenacity of a job that is not a tank", () => {
      const dialog = open({ hp: 5, tenacity: 700 }, Role.Healer);
      dialog.fillFromGear({ set, source });
      expect(dialog.result.tenacity).toBe(700);
    });

    it("are marked as changed when a field is not what the set gave, and not once it is again", () => {
      const dialog = open({ ...defaults });
      dialog.fillFromGear({ set, source });
      dialog.values.hp = 300000;
      expect(dialog.result.gear).toEqual({ ...source, edited: true });
      // the same object on every check: the picker would be drawn again and again
      expect(dialog.source).toBe(dialog.source);
      dialog.values.hp = 325262;
      expect(dialog.result.gear).toEqual(source);
    });

    it("of a job that has one are marked against what the dialog opened with", () => {
      const dialog = open({ ...given, gear: source });
      expect(dialog.changed).toBe(false);
      dialog.save();
      expect(dialogRef.close).toHaveBeenCalledWith(undefined);

      dialog.values.determination = null;
      expect(dialog.result.gear).toEqual({ ...source, edited: true });
      expect(dialog.changed).toBe(true);
    });

    it("picked again are a change even when the numbers are the same", () => {
      const dialog = open({ ...given, gear: { ...source, edited: true } });
      dialog.fillFromGear({ set, source });
      expect(dialog.changed).toBe(true);
      expect(dialog.result.gear).toEqual(source);
    });

    it("go with the role's defaults", () => {
      const dialog = open({ ...defaults, gear: source });
      expect(dialog.atDefaults).toBe(false);
      dialog.resetToDefaults();
      expect(dialog.source).toBeUndefined();
      expect(dialog.result).toEqual(defaults);
      expect(dialog.atDefaults).toBe(true);
    });

    it("come with a party member's stats, and go with those of one who has none", () => {
      const cat = { ref: { partyId: "p", memberId: "cat" }, name: "Cat", party: "Static", stats: { hp: 1, gear: source } };
      const dialog = open({ ...defaults }, Role.Tank, undefined, { members: [ann, cat] });
      dialog.selectMember("p/cat");
      dialog.fillFromMember();
      expect(dialog.result).toEqual({ ...defaults, hp: 1, gear: source });
      dialog.selectMember("p/ann");
      dialog.fillFromMember();
      expect("gear" in dialog.result).toBe(false);
    });

    it("that are none are not shown, and opening them is no change", () => {
      const dialog = open({ ...defaults, gear: { ...source, page: "javascript:alert(1)" } });
      expect(dialog.source).toBeUndefined();
      expect(dialog.changed).toBe(false);
    });

    it("are offered between the member and the fields, with the party bonus", async () => {
      const sheet = jest.fn(async () => ({ page: source.page, name: "", sets: [set] }));
      TestBed.configureTestingModule({
        imports: [CharacterDialogComponent],
        providers: [
          provideTranslateService(),
          provideNzIcons([HeartOutline, UndoOutline, WarningOutline]),
          { provide: NzModalRef, useValue: { ...dialogRef, updateConfig: jest.fn() } },
          { provide: XivGearService, useValue: { sheet } },
          {
            provide: NZ_MODAL_DATA,
            useValue: { stats: { ...defaults }, defaults, job: { title: "Paladin", name: "PLD", role: Role.Tank }, level: 90, estimate: () => 1 } as CharacterDialogData,
          },
        ],
      });
      const fixture = TestBed.createComponent(CharacterDialogComponent);
      fixture.autoDetectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector("gear-picker").nextElementSibling.classList).toContain("group");

      root.querySelector<HTMLElement>(".gp-toggle").click();
      root.querySelector<HTMLElement>(".gp-bis").click();
      await new Promise((resolve) => setTimeout(resolve, 1));

      expect(sheet).toHaveBeenCalledWith("bis|pld|current", true);
      expect(fixture.componentInstance.result).toEqual({ ...given, gear: source });
      expect(root.querySelector("[role=status]").textContent).toContain("gear.otherLevel");

      // Enter in the link field is the picker's: the dialog does not save
      root.querySelector<HTMLElement>(".gp-toggle").click();
      root.querySelector(".gp-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 1));
      expect(dialogRef.close).not.toHaveBeenCalled();
    });
  });

  it.each([[true, false], [false, true]])("with a role slot %s offers gear sets %s, and the numbers either way", (slot, picker) => {
    TestBed.configureTestingModule({
      imports: [CharacterDialogComponent],
      providers: [
        provideTranslateService(),
        provideNzIcons([HeartOutline, UndoOutline, WarningOutline]),
        { provide: NzModalRef, useValue: { ...dialogRef, updateConfig: jest.fn() } },
        { provide: XivGearService, useValue: {} },
        {
          provide: NZ_MODAL_DATA,
          useValue: { stats: { ...defaults }, defaults, job: { title: "Any tank", name: "Tank", role: Role.Tank, slot }, level: 100, estimate: () => 1 } as CharacterDialogData,
        },
      ],
    });
    const fixture = TestBed.createComponent(CharacterDialogComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(!!root.querySelector("gear-picker")).toBe(picker);
    expect(root.querySelector(".slot-hint")?.textContent).toBe(slot ? "dialog.character.slot" : undefined);
    expect(root.querySelector("#stat-hp")).not.toBeNull();
  });

  it("cancels without stats", () => {
    open({ ...defaults }).cancel();
    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
