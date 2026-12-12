import { NzModalRef } from "ng-zorro-antd/modal";
import { TranslateService } from "@ngx-translate/core";
import { DamageType, IBossAbility, SyncOperation } from "../../core/Models";
import { BossAttackDialogData } from "./bossAttack.model";
import { BossAttackDialogComponent } from "./bossAttackDialog.component";

describe("BossAttackDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  const translate = { instant: (key: string) => key.split(".").pop() } as unknown as TranslateService;

  const open = (attack: IBossAbility, data: Partial<BossAttackDialogData> = {}) =>
    new BossAttackDialogComponent(dialogRef as unknown as NzModalRef, {
      attack,
      tags: ["Raid"],
      players: [
        { id: "j1", name: "Paladin", icon: "", role: 0 },
        { id: "j2", name: "White Mage", icon: "", role: 1 },
      ],
      attackNames: ["Akh Morn", "Gigaflare"],
      phases: [],
      sameName: attack.name ? 1 : 0,
      sync: true,
      ...data,
    }, translate);

  const akhMorn: IBossAbility = { name: "Akh Morn", offset: "01:30", type: DamageType.Magical, tags: ["Share Damage"] };

  beforeEach(() => {
    jest.useFakeTimers();
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
  });

  afterEach(() => jest.useRealTimers());

  it("adds a new attack", () => {
    const dialog = open({ offset: "00:10" });
    dialog.form.name = "Gigaflare";

    dialog.save();

    expect(dialog.isNew).toBe(true);
    expect(dialogRef.close).toHaveBeenCalledWith({
      updateAllWithSameName: false,
      data: expect.objectContaining({ name: "Gigaflare", offset: "00:10", type: DamageType.None, syncSettings: null }),
    });
  });

  it("saves the changes to an attack", () => {
    const dialog = open({ ...akhMorn });
    dialog.form.rawDamage = 90000;
    dialog.form.time = "1:45";

    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith({
      updateAllWithSameName: false,
      data: expect.objectContaining({ name: "Akh Morn", offset: "01:45", rawDamage: 90000 }),
    });
  });

  // an unchanged Save added a step to undo
  it("closes with nothing when the attack is unchanged", () => {
    const dialog = open({ ...akhMorn, color: null, source: null });

    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith(undefined);
  });

  it("does not change the attack it is opened with", () => {
    const attack = { ...akhMorn, tags: ["AoE"] };
    const dialog = open(attack);
    dialog.form.tags.push("Raid");
    dialog.addCondition(dialog.rule.root);
    dialog.save();

    expect(attack).toEqual({ ...akhMorn, tags: ["AoE"] });
  });

  it("does not save without a name or a valid time, and shows the attack tab", () => {
    const dialog = open({ offset: "00:10" });
    dialog.tab = 1;
    dialog.form.time = "1:99";

    dialog.save();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(dialog.submitted).toBe(true);
    expect(dialog.tab).toBe(0);
    expect(dialog.problems).toEqual({ name: "nameRequired", time: "timeFormat" });
  });

  it("does not save a sync rule that can never match, and shows its tab", () => {
    const dialog = open({ ...akhMorn });
    dialog.rule.root.children.push({ kind: "condition", key: 99, type: "name", description: "", payload: { name: "" } });

    dialog.save();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(dialog.tab).toBe(1);
    expect(dialog.ruleProblemCount).toBe(1);
  });

  it("starts a rule with the attack's name", () => {
    const dialog = open({ ...akhMorn });

    dialog.addCondition(dialog.rule.root);
    dialog.rule.offset = "-0:2";
    dialog.save();

    const saved = JSON.parse(dialogRef.close.mock.calls[0][0].data.syncSettings);
    expect(saved).toEqual({ offset: "-00:02", condition: { operation: "and", operands: [{ type: "name", description: "", payload: { name: "Akh Morn" } }] } });
  });

  it("adds a group of the other kind, and removes it", () => {
    const dialog = open({ ...akhMorn });
    dialog.addCondition(dialog.rule.root);
    dialog.addGroup(dialog.rule.root);

    const group = dialog.rule.root.children[1];
    expect(group).toEqual(expect.objectContaining({ kind: "group", operation: SyncOperation.Or }));

    dialog.remove(group);
    expect(dialog.rule.root.children.length).toBe(1);
  });

  it("takes a rule away", () => {
    const syncSettings = JSON.stringify({ offset: "00:00", condition: { operation: "and", operands: [{ type: "name", description: "", payload: { name: "Akh Morn" } }] } });
    const dialog = open({ ...akhMorn, syncSettings });
    expect(dialog.hasRule).toBe(true);

    dialog.clearRule();
    dialog.save();

    expect(dialogRef.close.mock.calls[0][0].data.syncSettings).toBeNull();
  });

  it("leaves the sync fields alone where they are not offered", () => {
    const dialog = open({ ...akhMorn, syncSettings: "kept", syncDowntime: "d1" }, { sync: false });
    dialog.form.name = "Akh Morn II";

    dialog.save();

    expect(dialog.tabs).toEqual(["attack"]);
    expect(dialogRef.close.mock.calls[0][0].data).toEqual(expect.objectContaining({ syncSettings: "kept", syncDowntime: "d1" }));
  });

  it("links and unlinks phases", () => {
    const phases = [{ id: "p1", start: "02:00", end: "02:30", comment: "Adds" }];
    const dialog = open({ ...akhMorn, syncPreDowntime: "gone" }, { phases });

    expect(dialog.phases.map((p) => p.id)).toEqual(["p1", "gone"]);
    expect(dialog.phaseLabel(dialog.phases[1])).toBe("missing");

    dialog.form.syncDowntime = "p1";
    dialog.form.syncPreDowntime = null;
    dialog.save();

    expect(dialogRef.close.mock.calls[0][0].data).toEqual(expect.objectContaining({ syncDowntime: "p1", syncPreDowntime: null }));
  });

  it("offers Save to all only when another attack has the name", () => {
    expect(open({ offset: "00:10" }, { sameName: 0 }).canSaveAll).toBe(false);
    expect(open({ ...akhMorn }, { sameName: 1 }).canSaveAll).toBe(false);
    expect(open({ ...akhMorn }, { sameName: 3 }).canSaveAll).toBe(true);
  });

  it("saves to all with the same name even when this one is unchanged", () => {
    const dialog = open({ ...akhMorn }, { sameName: 3 });

    dialog.save(true);

    expect(dialogRef.close).toHaveBeenCalledWith({ updateAllWithSameName: true, data: expect.objectContaining({ name: "Akh Morn" }) });
  });

  it("offers the plan's names that contain what is typed", () => {
    const dialog = open({ ...akhMorn });

    expect(dialog.namesLike("giga")).toEqual(["Gigaflare"]);
    expect(dialog.namesLike("")).toEqual(["Akh Morn", "Gigaflare"]);
    // the name typed in full needs no suggestion
    expect(dialog.namesLike("akh morn")).toEqual([]);
  });

  it("saves on Enter in a field, but not in the description or a list", () => {
    const dialog = open({ ...akhMorn, rawDamage: 1 });
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const enter = (target: HTMLElement) => {
      const event = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
      Object.defineProperty(event, "target", { value: target });
      return event;
    };

    dialog.onEnter(enter(textarea));
    const handled = enter(input);
    handled.preventDefault();
    dialog.onEnter(handled);
    jest.runAllTimers();
    expect(dialogRef.close).not.toHaveBeenCalled();

    dialog.form.rawDamage = 2;
    dialog.onEnter(enter(input));
    jest.runAllTimers();
    expect(dialogRef.close).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ rawDamage: 2 }) }));
  });

  it("cancels without an answer", () => {
    open({ ...akhMorn }).cancel();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
  it("saves who the attack hits as picked", () => {
    const dialog = open(akhMorn);
    expect(dialog.hit).toEqual({ pattern: "stack", targets: ["@tanks"] });

    dialog.setHit({ pattern: "targeted", targets: ["j2"] });
    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith({
      updateAllWithSameName: false,
      data: expect.objectContaining({ hitPattern: "targeted", hitTargets: ["j2"], tags: [] }),
    });
  });

  it("closes with nothing when an old attack is saved with its hit unchanged", () => {
    const dialog = open(akhMorn);

    dialog.save();

    expect(dialogRef.close).toHaveBeenCalledWith(undefined);
  });

  describe("an attack the plan has", () => {
    const planAttacks: IBossAbility[] = [
      { name: "Akh Morn", offset: "01:00", type: DamageType.Magical, rawDamage: 100000, tags: ["Share Damage", "Party"], color: "red", syncSettings: "{}" },
      { name: "Akh Morn", offset: "05:00", type: DamageType.Magical, rawDamage: 150000, tags: ["Share Damage", "Party"] },
      { name: "Gigaflare", offset: "02:00", type: DamageType.Physical },
    ];

    it("offers the plan's attacks for the name of a new attack, not of one that is edited", () => {
      const added = open({ offset: "03:00" }, { planAttacks });
      expect(added.nameOptions.map((k) => k.name)).toEqual(["Akh Morn", "Gigaflare"]);
      added.form.name = "giga";
      expect(added.nameOptions.map((k) => k.name)).toEqual(["Gigaflare"]);

      const edited = open({ ...akhMorn }, { planAttacks });
      expect(edited.nameOptions).toEqual([]);
      expect(edited.sameNamed).toBeNull();
    });

    it("fills the form in from the attack picked, as it is at the time, and adds it without its sync rule", () => {
      const dialog = open({ offset: "03:00" }, { planAttacks });
      dialog.form.name = "akh";

      dialog.fill(dialog.nameOptions[0]);

      expect(dialog.filled.name).toBe("Akh Morn");
      expect(dialog.form).toEqual(
        expect.objectContaining({ name: "Akh Morn", time: "03:00", rawDamage: 100000, tags: ["Party"], hitPattern: "stack", color: "red" })
      );

      dialog.save();
      expect(dialogRef.close).toHaveBeenCalledWith({
        updateAllWithSameName: false,
        data: expect.objectContaining({
          name: "Akh Morn",
          offset: "03:00",
          rawDamage: 100000,
          tags: ["Party", "Share Damage"],
          hitPattern: "stack",
          hitTargets: ["@tanks"],
          color: "red",
          syncSettings: null,
        }),
      });
    });

    it("takes the values the attack has at the time of the form", () => {
      const dialog = open({ offset: "03:00" }, { planAttacks });
      dialog.form.time = "6:00";

      dialog.fill(dialog.nameOptions.find((k) => k.name === "Akh Morn"));

      expect(dialog.form.rawDamage).toBe(150000);
      expect(dialog.form.time).toBe("6:00");
    });

    it("offers to fill in when the name typed is one the plan has, until it is filled in", () => {
      const dialog = open({ offset: "03:00" }, { planAttacks });
      expect(dialog.sameNamed).toBeNull();

      dialog.form.name = " gigaflare ";
      expect(dialog.sameNamed.name).toBe("Gigaflare");

      dialog.fill(dialog.sameNamed);
      expect(dialog.sameNamed).toBeNull();
      expect(dialog.form.type).toBe(DamageType.Physical);
    });

    it("undoes the fill: what the form had comes back, with the name and the time it has now", () => {
      const dialog = open({ offset: "03:00" }, { planAttacks });
      dialog.form.rawDamage = 5000;
      dialog.form.tags = ["Mine"];
      dialog.form.name = "Akh Morn";
      dialog.fill(dialog.sameNamed);
      // a second fill does not become what Undo goes back to
      dialog.fill(dialog.nameOptions[0]);
      dialog.form.time = "03:30";

      dialog.undoFill();

      expect(dialog.filled).toBeNull();
      expect(dialog.form).toEqual(
        expect.objectContaining({ name: "Akh Morn", time: "03:30", rawDamage: 5000, tags: ["Mine"], hitPattern: "raidwide", color: null })
      );
    });

    it("offers the attacks of the picked catalogs after the plan's, and fills in from one", () => {
      const catalogs = [{ id: "c1", name: "Alice's", attacks: [
        { name: "Twin Fury", type: DamageType.Physical, hitPattern: "targeted" as const, hitTargets: ["@target"], rawDamage: 90000 },
        { name: "Gigaflare", type: DamageType.Physical },
      ] }];
      const dialog = open({ offset: "03:00" }, { planAttacks, catalogs });

      expect(dialog.nameOptions.map((k) => [k.name, k.catalog])).toEqual([
        ["Akh Morn", undefined], ["Gigaflare", undefined], ["Twin Fury", "Alice's"],
      ]);
      dialog.form.name = "twin fury";
      expect(dialog.sameNamed.catalog).toBe("Alice's");

      dialog.fill(dialog.sameNamed);

      expect(dialog.filled.catalog).toBe("Alice's");
      expect(dialog.form).toEqual(expect.objectContaining({
        name: "Twin Fury", time: "03:00", type: DamageType.Physical, hitPattern: "targeted", hitTargets: ["@target"], rawDamage: 90000,
      }));
    });

    it("offers the plan's attacks as their last one is, for an attack of a catalog, which has no time", () => {
      const dialog = open({ offset: "00:00" }, { planAttacks, noTime: true, sync: false });

      expect(dialog.tabs).toEqual(["attack"]);
      expect(dialog.nameOptions.find((k) => k.name === "Akh Morn").attack.rawDamage).toBe(150000);
    });

    it("offers no catalog attack for an attack that is edited", () => {
      const catalogs = [{ id: "c1", name: "Alice's", attacks: [{ name: "Twin Fury" }] }];

      expect(open({ ...akhMorn }, { planAttacks, catalogs }).nameOptions).toEqual([]);
    });

    it("adds an attack handed over with its name, and does not offer to fill it in again", () => {
      const handed: IBossAbility = { name: "Akh Morn", offset: "03:00", type: DamageType.Magical, rawDamage: 100000 };
      const dialog = open(handed, { isNew: true, planAttacks, sameName: 0 });

      expect(dialog.isNew).toBe(true);
      expect(dialog.canSaveAll).toBe(false);
      expect(dialog.sameNamed).toBeNull();

      dialog.save();
      expect(dialogRef.close).toHaveBeenCalledWith({
        updateAllWithSameName: false,
        data: expect.objectContaining({ name: "Akh Morn", offset: "03:00", rawDamage: 100000 }),
      });

      dialog.form.name = "Gigaflare";
      expect(dialog.sameNamed.name).toBe("Gigaflare");
    });
  });
});
