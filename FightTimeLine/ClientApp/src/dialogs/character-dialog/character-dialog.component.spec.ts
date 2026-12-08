import { NzModalRef } from "ng-zorro-antd/modal";
import { IJobStats, Role } from "../../core/Models";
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

  it("cancels without stats", () => {
    open({ ...defaults }).cancel();
    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
