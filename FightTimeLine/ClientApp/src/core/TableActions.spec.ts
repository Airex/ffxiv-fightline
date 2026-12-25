import { createController, createHolders } from "../tests/testFunctions";
import { FightTimeLineController } from "./FightTimeLineController";
import { IdGenerator } from "./Generators";
import { Holders } from "./Holders";
import { BossAttackMap } from "./Maps";
import { IBossAbility, TimeOffset } from "./Models";
import {
  addAttackAction,
  autoPlanAction,
  addCooldownAction,
  attackActions,
  attackNameEditor,
  attackTimeEditor,
  copyAttackAction,
  deleteAttackAction,
  duplicateAttackAction,
  repeatAttackAction,
  editAttackAction,
  insertAttackAction,
  parseOffset,
  pasteAttacksAction,
  removeCooldownAction,
  TableActionHost,
  timeAfter,
  timeForNewAttack,
} from "./TableActions";
import { Utils, startOffsetConst } from "./Utils";

describe("TableActions", () => {
  let holders: Holders;
  let c: FightTimeLineController;
  let host: TableActionHost & { calls: string[] };

  const at = (offset: string) => Utils.getDateFromOffset(offset);
  const attack = (name: string) => holders.bossAttacks.getByName(name)[0];
  const addAttack = (offset: string, name: string) =>
    c.attacks.addBossAttack(null, { offset: offset as TimeOffset, name } as IBossAbility);
  const names = () =>
    holders.bossAttacks
      .getAll()
      .sort((a, b) => a.startAsNumber - b.startAsNumber)
      .map((a) => `${a.offset} ${a.attack.name}`);

  beforeEach(() => {
    localStorage.clear();
    holders = createHolders();
    const idgen = new IdGenerator();
    c = createController(holders, { idgen });
    const calls: string[] = [];
    host = {
      calls,
      holders,
      idgen,
      level: 100,
      get copiedAttacks() {
        return c.attacks.copiedAttacks;
      },
      execute: (commands) => c.history.combineAndExecute(commands),
      editAttack: (id) => calls.push("edit " + id),
      newAttack: (offset) => calls.push("new " + offset),
      addAbility: (ability, time) =>
        c.uses.addClassAbility(null, ability, time, false),
      remove: (ids) => c.items.handleDelete(ids),
      copyAttacks: (ids) => c.attacks.copy(ids),
      repeatAttacks: (ids) => calls.push("repeat " + ids.join(",")),
      pasteAttacks: (time) => c.attacks.paste(time),
      autoPlan: (ids) => calls.push("autoPlan " + ids.join(",")),
    };
  });

  describe("parseOffset", () => {
    it("reads minutes and seconds, as typed in many ways", () => {
      expect(parseOffset("1:05")).toBe("01:05");
      expect(parseOffset(" 01:05 ")).toBe("01:05");
      expect(parseOffset("1.5")).toBe("01:05");
      expect(parseOffset("65")).toBe("01:05");
      expect(parseOffset("0:00")).toBe("00:00");
      expect(parseOffset("59:59")).toBe("59:59");
    });

    it("refuses what is not a time of the first hour", () => {
      for (const text of ["", "abc", "1:60", "-0:10", "60:00", "1:2:3", "3600", undefined]) {
        expect(parseOffset(text)).toBeNull();
      }
    });
  });

  describe("times for new attacks", () => {
    it("puts a new attack 10 seconds after the last one, or at the pull", () => {
      expect(Utils.formatTime(timeForNewAttack(holders))).toBe("00:00");
      addAttack("01:00", "A");
      addAttack("00:30", "B");
      expect(Utils.formatTime(timeForNewAttack(holders))).toBe("01:10");
    });

    it("puts it in the phase the table shows: after its last attack and before its end, or at its start", () => {
      const within = (from: string, to: string) =>
        Utils.formatTime(timeForNewAttack(holders, { from: at(from).valueOf(), to: at(to).valueOf() }));
      expect(within("02:00", "03:00")).toBe("02:00");
      addAttack("01:00", "Before");
      addAttack("02:20", "A");
      addAttack("03:00", "Next phase");
      expect(within("02:00", "03:00")).toBe("02:30");
      addAttack("02:55", "B");
      expect(within("02:00", "03:00")).toBe("02:59");
      expect(within("04:00", "05:00")).toBe("04:00");
    });

    it("puts an attack inserted after another before the next one", () => {
      addAttack("00:10", "A");
      addAttack("00:30", "B");
      addAttack("00:33", "C");
      addAttack("00:34", "D");
      const after = (name: string) => Utils.formatTime(timeAfter(holders, attack(name)));
      expect(after("A")).toBe("00:15"); // 5 seconds: there is room
      expect(after("B")).toBe("00:31"); // half way to C
      expect(after("C")).toBe("00:34"); // a second: there is no room
      expect(after("D")).toBe("00:39"); // the last one
    });
  });

  describe("attack actions", () => {
    beforeEach(() => {
      addAttack("00:10", "A");
      addAttack("00:30", "B");
    });

    it("apply to a row with an attack only", () => {
      for (const action of [editAttackAction, insertAttackAction, duplicateAttackAction, repeatAttackAction, copyAttackAction, deleteAttackAction]) {
        expect(action.appliesTo({ attack: attack("A") }, host)).toBe(true);
        expect(action.appliesTo({}, host)).toBe(false);
      }
    });

    it("edit and insert through the attack dialog", () => {
      editAttackAction.run({ attack: attack("A") }, host);
      insertAttackAction.run({ attack: attack("A") }, host);
      addAttackAction.run({}, host);
      expect(host.calls).toEqual([
        "edit " + attack("A").id,
        "new 00:15",
        "new 00:40",
      ]);
    });

    it("add an attack in the phase the table shows", () => {
      addAttackAction.run({}, Object.assign(host, { phase: { from: at("00:05").valueOf(), to: at("00:30").valueOf() } }));
      expect(host.calls).toEqual(["new 00:20"]);
    });

    it("duplicate an attack at the same time, as one step to undo", () => {
      duplicateAttackAction.run({ attack: attack("A") }, host);
      expect(names()).toEqual(["00:10 A", "00:10 A", "00:30 B"]);
      c.history.undo();
      expect(names()).toEqual(["00:10 A", "00:30 B"]);
    });

    it("repeat an attack through its dialog", () => {
      repeatAttackAction.run({ attack: attack("B") }, host);
      expect(host.calls).toEqual(["repeat " + attack("B").id]);
      expect(names()).toEqual(["00:10 A", "00:30 B"]);
    });

    it("delete an attack", () => {
      deleteAttackAction.run({ attack: attack("A") }, host);
      expect(names()).toEqual(["00:30 B"]);
    });

    it("copy an attack and paste it after another", () => {
      expect(pasteAttacksAction.enabled({ attack: attack("B") }, host)).toBe(false);
      copyAttackAction.run({ attack: attack("A") }, host);
      expect(pasteAttacksAction.enabled({ attack: attack("B") }, host)).toBe(true);
      pasteAttacksAction.run({ attack: attack("B") }, host);
      expect(names()).toEqual(["00:10 A", "00:30 B", "00:35 A"]);
    });

    it("name the keys they take", () => {
      expect(deleteAttackAction.keys).toContain("Delete");
      expect(copyAttackAction.keys).toContain("Ctrl+C");
      expect(pasteAttacksAction.keys).toContain("Ctrl+V");
    });
  });

  describe("cooldowns", () => {
    let tb: BossAttackMap;
    const jobColumn = (id: string) => ({ text: id, refId: id });

    beforeEach(() => {
      c.party.addJob("WAR", "WAR");
      c.party.addJob("WHM", "WHM");
      addAttack("00:30", "Buster");
      tb = attack("Buster");
    });

    it("lists the defensives of the column's job that can be on at the attack", () => {
      const target = { attack: tb, column: jobColumn("WAR") };
      expect(addCooldownAction.appliesTo(target, host)).toBe(true);
      const choices = addCooldownAction.choices(target, host).map((ch) => ch.text);
      expect(choices).toContain("Damnation");
      expect(choices).toContain("Rampart");
      // replaced by Damnation at level 100
      expect(choices).not.toContain("Vengeance");
      expect(choices).not.toContain("Temperance");
    });

    it("is not offered outside a job's column or a row without an attack", () => {
      expect(addCooldownAction.appliesTo({ attack: tb, column: { text: "Time", name: "time" } }, host)).toBe(false);
      expect(addCooldownAction.appliesTo({ column: jobColumn("WAR") }, host)).toBe(false);
    });

    it("uses the picked one before the attack, so that it covers it", () => {
      const target = { attack: tb, column: jobColumn("WAR") };
      const rampart = addCooldownAction
        .choices(target, host)
        .find((ch) => ch.text === "Rampart");

      addCooldownAction.run(target, host, rampart);

      const usages = holders.itemUsages.getAll();
      expect(usages.length).toBe(1);
      expect(usages[0].ability.ability.name).toBe("Rampart");
      expect(usages[0].start <= tb.start).toBe(true);
      expect(usages[0].checkCoversDate(tb.start)).toBe(true);
      // on recast now: it is not listed again
      expect(addCooldownAction.choices(target, host).map((ch) => ch.text)).not.toContain("Rampart");
    });

    it("leaves out abilities above the level of the fight", () => {
      const target = { attack: tb, column: jobColumn("WAR") };
      const all = addCooldownAction.choices(target, host).length;
      (host as any).level = 50;
      expect(addCooldownAction.choices(target, host).length).toBeLessThan(all);
    });

    it("removes a cooldown, and only applies to one", () => {
      c.uses.addClassAbility(null, holders.abilities.getByParentAndAbility("WAR", "Rampart"), at("00:25"), false);
      const usage = holders.itemUsages.getAll()[0];

      expect(removeCooldownAction.appliesTo({ itemId: tb.id }, host)).toBe(false);
      expect(removeCooldownAction.appliesTo({}, host)).toBe(false);
      expect(removeCooldownAction.appliesTo({ itemId: usage.id }, host)).toBe(true);

      removeCooldownAction.run({ itemId: usage.id }, host);
      expect(holders.itemUsages.getAll().length).toBe(0);
      expect(removeCooldownAction.appliesTo({ itemId: usage.id }, host)).toBe(false);
    });
  });

  describe("cell editors", () => {
    beforeEach(() => {
      addAttack("00:10", "A");
    });

    it("edit the time of an attack, in the column named time", () => {
      const target = { attack: attack("A") };
      expect(attackTimeEditor.column).toBe("time");
      expect(attackTimeEditor.read(target)).toBe("00:10");
      expect(attackTimeEditor.parse("x", target)).toEqual({ error: "tableview.edit.invalidTime" });

      const parsed = attackTimeEditor.parse("1:05", target) as { value: unknown };
      attackTimeEditor.save(target, parsed.value, host);

      expect(names()).toEqual(["01:05 A"]);
      c.history.undo();
      expect(names()).toEqual(["00:10 A"]);
    });

    it("rename one attack only, in the column named boss", () => {
      addAttack("00:20", "A");
      const target = { attack: attack("A") };
      expect(attackNameEditor.column).toBe("boss");
      expect(attackNameEditor.parse("   ", target)).toEqual({ error: "tableview.edit.invalidName" });

      attackNameEditor.save(target, (attackNameEditor.parse(" Cleave ", target) as { value: unknown }).value, host);

      expect(names()).toEqual(["00:10 Cleave", "00:20 A"]);
    });

    it("change nothing when the value is the same", () => {
      const target = { attack: attack("A") };
      attackTimeEditor.save(target, "00:10", host);
      attackNameEditor.save(target, "A", host);
      expect(c.history.canUndo).toBe(true); // adding the attack
      c.history.undo();
      expect(c.history.canUndo).toBe(false);
    });
  });

  it("opens Auto-plan from the top bar, with the selected attack if there is one", () => {
    addAttack("0:20", "A");
    expect(autoPlanAction.place).toBe("table");

    autoPlanAction.run({}, host);
    autoPlanAction.run({ attack: attack("A") }, host);

    expect(host.calls).toEqual(["autoPlan ", "autoPlan " + attack("A").id]);
  });

  it("offers attack actions in a set templates start from", () => {
    expect(attackActions.map((a) => a.id)).toEqual([
      "addAttack",
      "autoPlan",
      "editAttack",
      "insertAttack",
      "duplicateAttack",
      "repeatAttack",
      "copyAttack",
      "pasteAttacks",
      "deleteAttack",
      "removeCooldown",
    ]);
    expect(attackActions.every((a) => a.label.startsWith("tableview.actions."))).toBe(true);
    expect(startOffsetConst).toBeGreaterThan(0);
  });
});
