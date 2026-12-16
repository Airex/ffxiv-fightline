import { createController, createHolders } from "../tests/testFunctions";
import { ChangeBossAttackCommand } from "./commands/ChangeBossAttackCommand";
import { DamageType, IBoss, IBossAbility, SettingsEnum, defaultFilter, defaultView } from "./Models";
import { Utils } from "./Utils";
import { knownAttacks } from "./AttackLibrary";
import { JobStanceMap } from "./Maps/index";
import { drawnAsPoint, IDialogs } from "./FightTimeLineController";

function createFightLine(dialogs?: IDialogs) {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const controller = createController(holders, { dialogs });
  return { controller, holders };
}

function addAttack(
  fightLine: ReturnType<typeof createFightLine>,
  attack: Partial<IBossAbility>
) {
  const before = new Set(fightLine.holders.bossAttacks.getAll().map((a) => a.id));
  fightLine.controller.attacks.addBossAttack("", {
    offset: "0:10",
    type: DamageType.Physical,
    ...attack,
  } as IBossAbility);
  return fightLine.holders.bossAttacks.getAll().find((a) => !before.has(a.id));
}

function addUsage(
  fightLine: ReturnType<typeof createFightLine>,
  job: string,
  ability: string,
  offset: string,
  settings?: { name: string; value: any }[]
) {
  if (!fightLine.holders.jobs.get(job)) {
    fightLine.controller.party.addJob(job, job);
  }
  const before = new Set(fightLine.holders.itemUsages.getAll().map((u) => u.id));
  fightLine.controller.uses.addClassAbility(
    "",
    fightLine.holders.abilities.getByParentAndAbility(job, ability),
    Utils.getDateFromOffset(offset),
    false,
    settings && JSON.stringify(settings)
  );
  return fightLine.holders.itemUsages.getAll().find((u) => !before.has(u.id));
}

function addDowntime(
  fightLine: ReturnType<typeof createFightLine>,
  comment: string
) {
  fightLine.controller.downtimes.addDownTime(
    {
      start: Utils.getDateFromOffset("1:00"),
      startId: "start",
      end: Utils.getDateFromOffset("1:30"),
      endId: "end",
    },
    "#ff0000",
    comment
  );
  return fightLine.holders.bossDownTime.getAll()[0];
}

afterEach(() => {
  localStorage.clear();
});

describe("FightTimeLineController boss attacks", () => {
  it("keeps the tags of an attack that is dragged", () => {
    const fightLine = createFightLine();
    const attack = addAttack(fightLine, { name: "Buster", tags: ["Tank Buster"] });

    fightLine.controller.items.notifyMove([
      { id: attack.id, start: Utils.getDateFromOffset("0:11") } as any,
    ]);

    expect(attack.attack.offset).toBe("00:11");
    expect(attack.attack.tags).toEqual(["Tank Buster"]);
    expect(attack.isTankBuster).toBe(true);
  });

  it("moves an attack with the arrow keys keeping its tags, and undoes the move", () => {
    const fightLine = createFightLine();
    const attack = addAttack(fightLine, { name: "Buster", tags: ["Tank Buster"] });

    fightLine.controller.items.moveSelection(1, [attack.id]);
    expect(attack.offset).toBe("00:11");
    expect(attack.attack.tags).toEqual(["Tank Buster"]);

    fightLine.controller.history.undo();
    expect(attack.offset).toBe("00:10");
    expect(attack.attack.tags).toEqual(["Tank Buster"]);
  });

  it("replaces the tags when an edit carries them", () => {
    const fightLine = createFightLine();
    const attack = addAttack(fightLine, {
      name: "Buster",
      tags: ["Tank Buster", "Share Damage"],
    });

    fightLine.controller.history.combineAndExecute([
      new ChangeBossAttackCommand(
        attack.id,
        { ...attack.attack, tags: ["AoE"] },
        false
      ),
    ]);

    expect(attack.attack.tags).toEqual(["AoE"]);
  });

  it("does not change the tags of other attacks when one of a group updated together is edited", () => {
    const fightLine = createFightLine();
    const first = addAttack(fightLine, { name: "Cleave", offset: "0:10" as any });
    const second = addAttack(fightLine, { name: "Cleave", offset: "0:20" as any });

    fightLine.controller.history.combineAndExecute([
      new ChangeBossAttackCommand(
        first.id,
        { ...first.attack, tags: ["Tank Buster", "Share Damage"] },
        true
      ),
    ]);
    expect(second.attack.tags).toEqual(["Tank Buster", "Share Damage"]);

    fightLine.controller.history.combineAndExecute([
      new ChangeBossAttackCommand(
        second.id,
        { ...second.attack, tags: ["AoE"] },
        false
      ),
    ]);

    expect(second.attack.tags).toEqual(["AoE"]);
    expect(first.attack.tags).toEqual(["Tank Buster", "Share Damage"]);
  });

  it("removes the pin when pinning is undone", () => {
    const fightLine = createFightLine();
    const attack = addAttack(fightLine, { name: "Buster" });
    expect(attack.pinned).toBe(false);

    fightLine.controller.attacks.toggleBossAttackPin(attack.id);
    expect(attack.pinned).toBe(true);

    fightLine.controller.history.undo();
    expect(attack.pinned).toBe(false);
  });

  it("undoes a rename of all attacks with the same name when another attack already has the new name", () => {
    const fightLine = createFightLine();
    const first = addAttack(fightLine, { name: "Foo", offset: "0:10" as any });
    const second = addAttack(fightLine, { name: "Foo", offset: "0:20" as any });
    const other = addAttack(fightLine, { name: "Bar", offset: "0:30" as any });

    fightLine.controller.history.combineAndExecute([
      new ChangeBossAttackCommand(first.id, { ...first.attack, name: "Bar" }, true),
    ]);
    expect([first.attack.name, second.attack.name]).toEqual(["Bar", "Bar"]);

    fightLine.controller.history.undo();

    expect([first.attack.name, second.attack.name]).toEqual(["Foo", "Foo"]);
    expect(first.offset).toBe("00:10");
    expect(second.offset).toBe("00:20");
    expect(other.attack.name).toBe("Bar");
  });

  it("escapes the offset shown as the tooltip of an attack", () => {
    const fightLine = createFightLine();
    const attack = addAttack(fightLine, { name: "Buster" });

    const item = attack.createBossAttack(
      attack.id,
      { ...attack.attack, offset: "0:10<img src=x onerror=alert(1)>" as any },
      false
    );

    expect(item.title).not.toContain("<img");
  });
});

describe("FightTimeLineController.newBossAttack", () => {
  /**
   * A plan whose quick add box returns `answer` at the time it was opened for, and records
   * that time and the point of the page it was opened at.
   */
  function withDialog(answer: Partial<IBossAbility> | undefined) {
    const opened: { offset: string }[] = [];
    const points: unknown[] = [];
    const fightLine = createFightLine({
      newBossAttack: (offset: IBossAbility["offset"], point: unknown, cb: (attack: IBossAbility | undefined) => void) => {
        opened.push({ offset });
        points.push(point);
        cb(answer && { offset, type: DamageType.Physical, ...answer });
      },
      // the attack dialog is not what a new attack opens
    } as Partial<IDialogs> as IDialogs);
    return { ...fightLine, opened, points };
  }

  it("opens the quick add box at the pull when the plan has no attacks, and adds the attack as one undo step", () => {
    const fightLine = withDialog({ name: "Opener" });
    const added: string[] = [];
    expect(fightLine.holders.bossAttacks.isEmpty).toBe(true);

    fightLine.controller.attacks.newBossAttack(undefined, (id) => added.push(id));

    expect(fightLine.opened.map((a) => a.offset)).toEqual(["00:00"]);
    expect(added).toHaveLength(1);
    expect(fightLine.holders.bossAttacks.get(added[0]).attack.name).toBe("Opener");
    expect(fightLine.holders.bossAttacks.isEmpty).toBe(false);

    fightLine.controller.history.undo();
    expect(fightLine.holders.bossAttacks.isEmpty).toBe(true);
  });

  it("opens the quick add box 10 seconds after the last attack", () => {
    const fightLine = withDialog(undefined);
    addAttack(fightLine, { offset: "1:05" as any });
    addAttack(fightLine, { offset: "0:30" as any });

    fightLine.controller.attacks.newBossAttack();

    expect(fightLine.opened.map((a) => a.offset)).toEqual(["01:15"]);
  });

  it("adds nothing when the quick add box is dismissed", () => {
    const fightLine = withDialog(undefined);
    const added: string[] = [];

    fightLine.controller.attacks.newBossAttack(undefined, (id) => added.push(id));

    expect(added).toEqual([]);
    expect(fightLine.holders.bossAttacks.isEmpty).toBe(true);
  });

  it("uses the time it is given, without its milliseconds, and opens nothing before the pull", () => {
    const fightLine = withDialog(undefined);
    const at = Utils.getDateFromOffset("0:42");
    at.setMilliseconds(600);

    fightLine.controller.attacks.newBossAttack(at);
    fightLine.controller.attacks.newBossAttack(Utils.getDateFromOffset("-0:05"));

    expect(fightLine.opened.map((a) => a.offset)).toEqual(["00:42"]);
    expect(at.getMilliseconds()).toBe(600);
  });

  it("is what a double click on an empty spot of the boss row opens", () => {
    const fightLine = withDialog({ name: "Clicked" });

    fightLine.controller.items.notifyDoubleClick(undefined, undefined, Utils.getDateFromOffset("0:20"));

    expect(fightLine.opened.map((a) => a.offset)).toEqual(["00:20"]);
    expect(fightLine.holders.bossAttacks.getAll().map((a) => a.attack.name)).toEqual(["Clicked"]);
    expect(fightLine.points).toEqual([undefined]);
  });

  it("opens the quick add box where the pointer was", () => {
    const fightLine = withDialog(undefined);

    fightLine.controller.items.notifyDoubleClick(undefined, undefined, Utils.getDateFromOffset("0:20"), { x: 300, y: 120 });
    fightLine.controller.attacks.newBossAttack(undefined, undefined, { x: 40, y: 60 });

    expect(fightLine.points).toEqual([{ x: 300, y: 120 }, { x: 40, y: 60 }]);
  });
});

describe("FightTimeLineController: the copies of a boss attack", () => {
  const offsets = (fightLine: ReturnType<typeof createFightLine>) =>
    fightLine.holders.bossAttacks.getAll()
      .map((a) => `${a.attack.offset} ${a.attack.name} ${a.attack.rawDamage || ""}`.trim())
      .sort();

  it("stamps another one of an attack with the values it has at that time", () => {
    const fightLine = createFightLine();
    addAttack(fightLine, { name: "Akh Morn", offset: "01:00" as any, rawDamage: 100000, tags: ["Party"], syncSettings: "{}", pinned: true });
    addAttack(fightLine, { name: "Akh Morn", offset: "05:00" as any, rawDamage: 150000, tags: ["Party"] });
    const known = knownAttacks(fightLine.holders.bossAttacks.getAll().map((a) => a.attack))[0];

    const early = fightLine.controller.attacks.stampAttack(known, Utils.getDateFromOffset("2:00"));
    const late = fightLine.controller.attacks.stampAttack(known, Utils.getDateFromOffset("6:30"));

    expect(offsets(fightLine)).toEqual(["01:00 Akh Morn 100000", "02:00 Akh Morn 100000", "05:00 Akh Morn 150000", "06:30 Akh Morn 150000"]);
    const stamped = fightLine.holders.bossAttacks.get(early).attack;
    expect(stamped.tags).toEqual(["Party"]);
    expect(stamped.syncSettings).toBeUndefined();
    expect(stamped.pinned).toBeUndefined();
    // each stamp is a step of its own to undo
    fightLine.controller.history.undo();
    expect(fightLine.holders.bossAttacks.get(late)).toBeUndefined();
    expect(fightLine.holders.bossAttacks.get(early)).toBeDefined();
  });

  it("stamps an attack the plan does not have as it is given, and nothing before the pull", () => {
    const fightLine = createFightLine();
    const fromCatalog = { key: "c", name: "Twin Fury", count: 0, catalog: "Alice's", attack: { name: "Twin Fury", offset: "00:00", type: DamageType.Physical, rawDamage: 90000 } as IBossAbility };

    expect(fightLine.controller.attacks.stampAttack(fromCatalog, Utils.getDateFromOffset("-0:05"))).toBeNull();
    const id = fightLine.controller.attacks.stampAttack(fromCatalog, Utils.getDateFromOffset("0:40"));

    expect(fightLine.holders.bossAttacks.get(id).attack).toEqual(expect.objectContaining({ name: "Twin Fury", offset: "00:40", rawDamage: 90000 }));
    expect(offsets(fightLine)).toEqual(["00:40 Twin Fury 90000"]);
  });

  it("changes all copies of an attack together, each keeping what is its own, as one step to undo", () => {
    let opened: { attack: IBossAbility; copies: number };
    const fightLine = createFightLine({
      editBossAttacks: (attack: IBossAbility, copies: number, cb: (changed: IBossAbility | undefined) => void) => {
        opened = { attack, copies };
        cb({ ...attack, rawDamage: 180000, color: "red", tags: ["Party"] });
      },
    } as Partial<IDialogs> as IDialogs);
    const a = addAttack(fightLine, { name: "Akh Morn", offset: "01:00" as any, rawDamage: 100000, syncSettings: "first", notHealed: ["j1"], pinned: true });
    const b = addAttack(fightLine, { name: "Akh Morn", offset: "05:00" as any, rawDamage: 150000, syncSettings: "second" });
    const other = addAttack(fightLine, { name: "Gigaflare", offset: "03:00" as any });
    fightLine.controller.history.clear();

    fightLine.controller.attacks.updateBossAttacks([b.id, a.id, "gone"]);

    // the dialog shows the latest of them, and says how many it stands for
    expect(opened).toEqual({ attack: expect.objectContaining({ offset: "05:00", rawDamage: 150000 }), copies: 2 });
    expect(a.attack).toEqual(expect.objectContaining({ offset: "01:00", rawDamage: 180000, color: "red", tags: ["Party"], syncSettings: "first", notHealed: ["j1"], pinned: true }));
    expect(b.attack).toEqual(expect.objectContaining({ offset: "05:00", rawDamage: 180000, color: "red", syncSettings: "second" }));
    expect(b.attack.pinned).toBeUndefined();
    expect(other.attack.rawDamage).toBeUndefined();

    fightLine.controller.history.undo();
    expect([a.attack.rawDamage, b.attack.rawDamage]).toEqual([100000, 150000]);
    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("changes nothing when the dialog on all copies is cancelled, or there is no attack to show", () => {
    const editBossAttacks = jest.fn((_: IBossAbility, __: number, cb: (changed: IBossAbility | undefined) => void) => cb(undefined));
    const fightLine = createFightLine({ editBossAttacks } as Partial<IDialogs> as IDialogs);
    const a = addAttack(fightLine, { name: "Akh Morn", rawDamage: 100000 });
    fightLine.controller.history.clear();

    fightLine.controller.attacks.updateBossAttacks([a.id]);
    fightLine.controller.attacks.updateBossAttacks(["gone"]);

    expect(editBossAttacks).toHaveBeenCalledTimes(1);
    expect(a.attack.rawDamage).toBe(100000);
    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("colours attacks at once, and takes their colour away", () => {
    const fightLine = createFightLine();
    const a = addAttack(fightLine, { name: "Akh Morn" });
    const b = addAttack(fightLine, { name: "Akh Morn", offset: "0:20" as any, color: "blue" });
    fightLine.controller.history.clear();

    fightLine.controller.attacks.setAttacksColor([a.id, b.id, "gone"], "red");
    expect([a.attack.color, b.attack.color]).toEqual(["red", "red"]);
    fightLine.controller.history.undo();
    expect([a.attack.color, b.attack.color]).toEqual([undefined, "blue"]);

    fightLine.controller.attacks.setAttacksColor([b.id], undefined);
    expect(fightLine.holders.bossAttacks.get(b.id).attack.color).toBeUndefined();
  });
});

describe("FightTimeLineController ability usages", () => {
  it("undoes an arrow key move of a usage", () => {
    const fightLine = createFightLine();
    const usage = addUsage(fightLine, "WAR", "Rampart", "0:10");

    fightLine.controller.items.moveSelection(1, [usage.id]);
    expect(Utils.formatTime(usage.start)).toBe("00:11");

    fightLine.controller.history.undo();
    expect(Utils.formatTime(usage.start)).toBe("00:10");
  });

  it("allows moving a usage whose effect lasts longer than its cooldown", () => {
    const fightLine = createFightLine();
    const usage = addUsage(fightLine, "WHM", "Divine Caress", "0:10");
    const length = usage.endAsNumber - usage.startAsNumber;
    expect(length).toBeGreaterThan(usage.ability.ability.cooldown * 1000);

    const moved = {
      id: usage.id,
      group: usage.ability.id,
      start: new Date(usage.startAsNumber + 1000),
      end: new Date(usage.endAsNumber + 1000),
    } as any;

    // the items being moved are passed as the selection, so they do not block themselves
    expect(fightLine.controller.items.canMove(moved, [usage.id])).toBe(true);
  });

  it("does not allow resizing a usage", () => {
    const fightLine = createFightLine();
    const usage = addUsage(fightLine, "WAR", "Rampart", "0:10");

    const resized = {
      id: usage.id,
      group: usage.ability.id,
      start: usage.start,
      end: new Date(usage.endAsNumber + 5000),
    } as any;

    expect(fightLine.controller.items.canMove(resized, [usage.id])).toBe(false);
  });

  it("finds the changes target setting of Provoke by its name", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("WAR", "WAR");
    const provoke = fightLine.holders.abilities.getByParentAndAbility("WAR", "Provoke");

    expect(provoke.getSettingOfType(SettingsEnum.ChangesTarget)?.name).toBe(
      SettingsEnum.ChangesTarget
    );
    expect(provoke.getSettingOfType("boolean")).toBeUndefined();
  });

  it("turns damage oGCDs already in the plan into points when the view asks for it", () => {
    const fightLine = createFightLine();
    const presenter = (fightLine.controller as any).presenterManager;
    const geirskogul = addUsage(fightLine, "DRG", "Geirskogul", "0:10");
    const feint = addUsage(fightLine, "DRG", "Feint", "0:20");
    const type = (usage: any) => (fightLine.holders.itemUsages.get(usage.id) as any).item.type;
    expect([type(geirskogul), type(feint)]).toEqual(["range", "range"]);

    presenter.view = { ...presenter.view, ogcdAsPoints: true };
    fightLine.controller.view.applyView(presenter.view);
    // Geirskogul has no statuses at all: before, only abilities with an empty list were turned
    expect([type(geirskogul), type(feint)]).toEqual(["point", "range"]);

    presenter.view = { ...presenter.view, ogcdAsPoints: false };
    fightLine.controller.view.applyView(presenter.view);
    expect([type(geirskogul), type(feint)]).toEqual(["range", "range"]);
  });

  it("adds a damage oGCD as a point with the view on, and an ability with an effect as a bar", () => {
    const fightLine = createFightLine();
    const ability = (name: string) => fightLine.holders.abilities.getByParentAndAbility("DRG", name)
      ?? (fightLine.controller.party.addJob("DRG", "DRG"), fightLine.holders.abilities.getByParentAndAbility("DRG", name));

    expect(drawnAsPoint(ability("Geirskogul").ability, true)).toBe(true);
    expect(drawnAsPoint(ability("Geirskogul").ability, false)).toBe(false);
    expect(drawnAsPoint(ability("Feint").ability, true)).toBe(false);
  });

  it("draws a job label with a chevron that follows collapsing and a closed name", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("WAR", "WAR");
    const label = () => (fightLine.holders.jobs.get("WAR") as any).item.content as HTMLElement;

    expect(label().querySelector(".expand-sign").classList.contains("collapsed")).toBe(false);
    expect(label().querySelector(".jobName").children.length).toBe(0);

    fightLine.controller.view.toggleJobCollapsed("WAR");
    expect(label().querySelector(".expand-sign").classList.contains("collapsed")).toBe(true);
  });

  it("escapes the note shown in the tooltip of a usage", () => {
    const fightLine = createFightLine();
    const usage = addUsage(fightLine, "WAR", "Rampart", "0:10", [
      { name: "note", value: "<img src=x onerror=alert(1)> & co" },
    ]);

    const item = usage.createAbilityUsage(usage.id, usage.ability, {
      start: usage.start,
    });

    expect(item.title).not.toContain("<img src=x");
    expect(item.title).toContain("&lt;img src=x onerror=alert(1)&gt; &amp; co");
  });
});

describe("FightTimeLineController downtimes", () => {
  it("restores the comment of a removed downtime on undo", () => {
    const fightLine = createFightLine();
    const downtime = addDowntime(fightLine, "P2 intermission");

    fightLine.controller.downtimes.removeDownTime(downtime.id);
    expect(fightLine.holders.bossDownTime.getAll()).toEqual([]);

    fightLine.controller.history.undo();
    expect(fightLine.holders.bossDownTime.getAll()[0].comment).toBe("P2 intermission");
  });

  it("escapes the comment shown on the timeline", () => {
    const fightLine = createFightLine();
    const downtime = addDowntime(fightLine, "<img src=x onerror=alert(1)>");

    const item = downtime.createDownTime(
      downtime.id,
      downtime.start,
      downtime.end,
      downtime.color
    );

    expect(item.content).toBe("&lt;img src=x onerror=alert(1)&gt;");
    // the comment itself is kept as entered
    expect(downtime.comment).toBe("<img src=x onerror=alert(1)>");
  });

  it("can be told to show downtimes in the party area more than once", () => {
    const fightLine = createFightLine();
    fightLine.holders.bossDownTime.setShowInPartyArea(true);
    addDowntime(fightLine, "P2");

    expect(() => fightLine.holders.bossDownTime.setShowInPartyArea(true)).not.toThrow();
    expect(() => fightLine.holders.bossDownTime.setShowInPartyArea(false)).not.toThrow();
  });
});

describe("FightTimeLineController boss templates", () => {
  const template = (id: string, data: object): IBoss =>
    ({ id, name: "Template " + id, userName: "", isPrivate: false, ref: 1, game: "ffxiv", data: JSON.stringify(data) });
  const attackEntry = (name: string, offset: string) =>
    ({ ability: { name, offset, type: DamageType.Magical } as IBossAbility });

  it("loads a template saved without phases or without attacks", () => {
    const fightLine = createFightLine();

    fightLine.controller.loader.loadBoss(template("a", { attacks: [attackEntry("Raidwide", "0:10")] }));
    expect(fightLine.holders.bossAttacks.getAll().map((a) => a.attack.name)).toEqual(["Raidwide"]);
    expect(fightLine.holders.bossDownTime.getAll()).toEqual([]);

    fightLine.controller.loader.loadBoss(template("b", { downTimes: [{ start: "1:00", end: "1:30", color: "#ff0000", comment: "" }] }));
    expect(fightLine.holders.bossAttacks.getAll()).toEqual([]);
    expect(fightLine.holders.bossDownTime.getAll().length).toBe(1);
    expect(fightLine.controller.data.boss.id).toBe("b");
  });

  // saving the template after the undo wrote the old attacks over the template that was loaded
  it("undoes the template together with its attacks, and redoes both", () => {
    const fightLine = createFightLine();
    fightLine.controller.loader.loadBoss(template("a", { attacks: [attackEntry("Raidwide", "0:10")] }));
    fightLine.controller.loader.loadBoss(template("b", { attacks: [attackEntry("Buster", "0:20")] }));

    fightLine.controller.history.undo();

    expect(fightLine.controller.data.boss.id).toBe("a");
    const saved = fightLine.controller.createSerializer().serializeBoss();
    expect(saved.id).toBe("a");
    expect(JSON.parse(saved.data).attacks.map((a: any) => a.ability.name)).toEqual(["Raidwide"]);

    fightLine.controller.history.redo();

    expect(fightLine.controller.data.boss.id).toBe("b");
    expect(fightLine.holders.bossAttacks.getAll().map((a) => a.attack.name)).toEqual(["Buster"]);
  });

  it("keeps the template of the plan when the one to load cannot be read", () => {
    const fightLine = createFightLine();
    fightLine.controller.loader.loadBoss(template("a", { attacks: [attackEntry("Raidwide", "0:10")] }));

    expect(() => fightLine.controller.loader.loadBoss({ ...template("b", {}), data: "not a template" })).toThrow();

    expect(fightLine.controller.data.boss.id).toBe("a");
    expect(fightLine.holders.bossAttacks.getAll().length).toBe(1);
  });
});

describe("FightTimeLineController undo stack", () => {
  it("does not add an undo step when there is nothing to delete", () => {
    const fightLine = createFightLine();
    expect(fightLine.controller.history.canUndo).toBe(false);

    fightLine.controller.items.handleDelete([]);

    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("still deletes what is selected, as one undo step", () => {
    const fightLine = createFightLine();
    const usage = addUsage(fightLine, "WAR", "Rampart", "0:10");

    fightLine.controller.items.handleDelete([usage.id]);
    expect(fightLine.holders.itemUsages.getAll()).toEqual([]);

    fightLine.controller.history.undo();
    expect(fightLine.holders.itemUsages.getAll().length).toBe(1);
  });
});

describe("FightTimeLineController presets", () => {
  it("loads a preset into a fight that has not been saved yet", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("WAR", "WAR");
    const presenter = (fightLine.controller as any).presenterManager;
    presenter.presets = {
      mine: { filter: defaultFilter(), view: defaultView(), jobFilters: {} },
    };

    expect(() => fightLine.controller.loader.loadPreset("mine", "draft-id")).not.toThrow();
    expect(localStorage.getItem("presenter_draft-id")).not.toBeNull();

    expect(() => fightLine.controller.loader.loadPreset("mine")).not.toThrow();
  });

  const isVertical = (fightLine: ReturnType<typeof createFightLine>) =>
    fightLine.holders.bossAttacks.getAll().map((a) => ((a as any).item.className || "").split(" ").includes("vertical"));

  // a preset used to bring only its ability rows: its boss attacks and view came with the next change
  it("applies the boss attack filter and the view of a preset", () => {
    const fightLine = createFightLine();
    addAttack(fightLine, { name: "Raidwide", tags: ["AoE"] });
    addAttack(fightLine, { name: "Buster", tags: ["Tank Buster"] });
    const presenter = (fightLine.controller as any).presenterManager;
    const filter = defaultFilter();
    filter.attacks.tags = ["Tank Buster", "Other"];
    presenter.presets = {
      busters: { filter, view: { ...defaultView(), verticalBossAttacks: true }, jobFilters: {} },
    };

    fightLine.controller.loader.loadPreset("busters");

    expect(fightLine.holders.bossAttacks.getAll().map((a) => [a.attack.name, a.visible]))
      .toEqual([["Raidwide", false], ["Buster", true]]);
    expect(isVertical(fightLine)).toEqual([true, true]);
    expect(presenter.selectedPreset).toBe("busters");
  });

  it("leaves the preset as it was saved when the plan is changed after it is loaded", () => {
    const fightLine = createFightLine();
    const presenter = (fightLine.controller as any).presenterManager;
    presenter.presets = {
      mine: { filter: defaultFilter(), view: defaultView(), jobFilters: {} },
    };
    fightLine.controller.loader.loadPreset("mine");

    presenter.filter.abilities.enmity = false;
    presenter.filter.attacks.tags.length = 0;
    presenter.view.compactView = true;

    expect(presenter.presets.mine).toEqual({ filter: defaultFilter(), view: defaultView(), jobFilters: {} });
  });
});

describe("FightTimeLineController view", () => {
  const isVertical = (fightLine: ReturnType<typeof createFightLine>) =>
    fightLine.holders.bossAttacks.getAll().map((a) => ((a as any).item.className || "").split(" ").includes("vertical"));

  // a new plan has drawn no view yet: the first change was compared with itself and not drawn
  it("draws the first change of a view option on a new plan", () => {
    const fightLine = createFightLine();
    addAttack(fightLine, { name: "Raidwide" });
    const presenter = (fightLine.controller as any).presenterManager;

    presenter.view = { ...presenter.view, verticalBossAttacks: true };
    fightLine.controller.view.applyView(presenter.view);

    expect(isVertical(fightLine)).toEqual([true]);
  });

  it("draws the changes that follow", () => {
    const fightLine = createFightLine();
    addAttack(fightLine, { name: "Raidwide" });
    const presenter = (fightLine.controller as any).presenterManager;
    presenter.view = { ...presenter.view, verticalBossAttacks: true };
    fightLine.controller.view.applyView(presenter.view);

    presenter.view = { ...presenter.view, verticalBossAttacks: false };
    fightLine.controller.view.applyView(presenter.view);

    expect(isVertical(fightLine)).toEqual([false]);
  });
});

describe("FightTimeLineController jobs", () => {
  // Stances come from fights saved and commands stored by older versions only
  function addStance(fightLine: ReturnType<typeof createFightLine>, job: string, id: string) {
    const ability = fightLine.holders.abilities.getByParentId(job)[0];
    fightLine.holders.stances.add(new JobStanceMap(ability.presenter, id, ability, ability.ability, {
      start: Utils.getDateFromOffset("0:10"),
      end: Utils.getDateFromOffset("0:40"),
    }));
  }

  it("removes several jobs as one step to undo", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("war", "WAR");
    fightLine.controller.party.addJob("whm", "WHM");
    fightLine.controller.party.addJob("sch", "SCH");

    fightLine.controller.party.removeJobs(["war", "sch"]);

    expect(fightLine.holders.jobs.getAll().map((j) => j.id)).toEqual(["whm"]);

    fightLine.controller.history.undo();

    expect(fightLine.holders.jobs.getAll().map((j) => j.id).sort()).toEqual(["sch", "war", "whm"]);
  });

  it("removes the stances of a job that is removed, and puts them back on undo", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("war", "WAR");
    fightLine.controller.party.addJob("whm", "WHM");
    addStance(fightLine, "war", "s1");
    addStance(fightLine, "whm", "s2");

    fightLine.controller.party.removeJob("war");

    expect(fightLine.holders.stances.getAll().map((it) => it.id)).toEqual(["s2"]);

    fightLine.controller.history.undo();

    expect(fightLine.holders.stances.getAll().map((it) => it.id).sort()).toEqual(["s1", "s2"]);
    const stance = fightLine.holders.stances.get("s1");
    expect(stance.ability).toBe(fightLine.holders.abilities.getByParentId("war")[0]);
    expect(Utils.formatTime(stance.start)).toBe("00:10");
  });

  it("removes the stances of a job when adding it is undone", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("whm", "WHM");
    fightLine.controller.party.addJob("war", "WAR");
    addStance(fightLine, "war", "s1");
    addStance(fightLine, "whm", "s2");

    fightLine.controller.history.undo();

    expect(fightLine.holders.jobs.get("war")).toBeUndefined();
    expect(fightLine.holders.stances.getAll().map((it) => it.id)).toEqual(["s2"]);
  });
});

describe("Holders.clear", () => {
  it("does not carry the boss target and the level into the next fight", () => {
    const { holders } = createFightLine();
    const initial = holders.bossTargets.initialBossTarget;
    holders.bossTargets.initialBossTarget = "some-job-id";
    holders.level = 70;

    holders.clear();

    expect(holders.bossTargets.initialBossTarget).toBe(initial);
    expect(holders.level).toBe(100);
  });
});

describe("FightTimeLineController.addJobs", () => {
  it("adds a party with its names and stats as one step to undo", () => {
    const { controller, holders } = createFightLine();

    const ids = controller.party.addJobs([
      { name: "WAR", actorName: "Bob", stats: { hp: 120000 } },
      { name: "WHM", actorName: "Ann" },
      { name: "XYZ", actorName: "Nobody" },
    ]);

    expect(ids.length).toBe(2);
    const [war, whm] = ids.map((id) => holders.jobs.get(id));
    expect(war.actorName).toBe("Bob");
    // the stats the member has, and the role's for the others
    expect(war.stats).toMatchObject({ hp: 120000, determination: 1806 });
    expect(whm.actorName).toBe("Ann");
    expect(whm.stats.hp).toBeGreaterThan(0);

    controller.history.undo();

    expect(holders.jobs.getAll().length).toBe(0);
  });

  it("brings a member's gear set along, and none where the member has none", () => {
    const { controller, holders } = createFightLine();
    const gear = { page: "bis|war|current", set: 1, name: "2.50" };

    const [war, pld] = controller.party.addJobs([{ name: "WAR", stats: { hp: 1, gear } }, { name: "PLD", stats: { hp: 1 } }]);
    expect(holders.jobs.get(war).stats.gear).toEqual(gear);
    expect("gear" in holders.jobs.get(pld).stats).toBe(false);

    // a member without one who takes the job over takes the gear set away with the stats
    controller.party.replaceParty([{ name: "WAR", actorName: "Bob", stats: { hp: 2 } }]);
    expect("gear" in holders.jobs.get(war).stats).toBe(false);
  });

  it("does nothing for no jobs", () => {
    const { controller, holders } = createFightLine();
    expect(controller.party.addJobs([])).toEqual([]);
    expect(holders.jobs.getAll().length).toBe(0);
  });
});

describe("FightTimeLineController party and uses", () => {
  const jobs = (fightLine: ReturnType<typeof createFightLine>) =>
    fightLine.holders.jobs.getAll().map((j) => `${j.job.name}:${j.actorName}:${j.stats.hp ?? ""}`);

  it("clears every ability and stance use as one step to undo, and keeps jobs and attacks", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("war", "WAR");
    fightLine.controller.party.addJob("whm", "WHM");
    addUsage(fightLine, "war", "Rampart", "0:05");
    addUsage(fightLine, "whm", "Temperance", "0:08");
    addAttack(fightLine, { name: "Raidwide" });
    const ability = fightLine.holders.abilities.getByParentId("war")[0];
    fightLine.holders.stances.add(new JobStanceMap(ability.presenter, "s1", ability, ability.ability, {
      start: Utils.getDateFromOffset("0:10"),
      end: Utils.getDateFromOffset("0:40"),
    }));
    expect(fightLine.controller.items.abilityUseCount).toBe(3);

    expect(fightLine.controller.items.clearAbilityUses()).toBe(3);

    expect(fightLine.holders.itemUsages.getAll()).toEqual([]);
    expect(fightLine.holders.stances.getAll()).toEqual([]);
    expect(fightLine.holders.jobs.getAll().length).toBe(2);
    expect(fightLine.holders.bossAttacks.getAll().length).toBe(1);

    fightLine.controller.history.undo();

    expect(fightLine.controller.items.abilityUseCount).toBe(3);
  });

  it("clears nothing, and adds no step to undo, in a plan without uses", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("war", "WAR");
    const canUndo = fightLine.controller.history.canUndo;

    expect(fightLine.controller.items.clearAbilityUses()).toBe(0);
    expect(fightLine.controller.history.canUndo).toBe(canUndo);
  });

  it("replaces the party: keeps the jobs members play with their uses, as one step to undo", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJobs([
      { name: "WAR", actorName: "Bob", stats: { hp: 110000 } },
      { name: "WHM" },
      { name: "BLM", actorName: "Cid" },
    ]);
    const [war] = fightLine.holders.jobs.getAll();
    const use = addUsage(fightLine, war.id, "Rampart", "0:05");
    const before = jobs(fightLine);

    const change = fightLine.controller.party.replaceParty([
      { name: "WAR", actorName: "Alice", stats: { hp: 124000 } },
      { name: "WHM", actorName: "Dan" },
      { name: "SGE", actorName: "Eve" },
    ]);

    expect(change.remove.length).toBe(1);
    expect(change.add.map((m) => m.actorName)).toEqual(["Eve"]);
    expect(jobs(fightLine)).toEqual(expect.arrayContaining(["WAR:Alice:124000", "SGE:Eve:" + fightLine.holders.jobs.getAll().find((j) => j.job.name === "SGE").stats.hp]));
    expect(fightLine.holders.jobs.getAll().map((j) => j.job.name).sort()).toEqual(["SGE", "WAR", "WHM"]);
    expect(fightLine.holders.jobs.getAll().find((j) => j.job.name === "WHM").actorName).toBe("Dan");
    // the warrior is the same job, with its use
    expect(fightLine.holders.itemUsages.get(use.id)).toBeTruthy();

    fightLine.controller.history.undo();

    expect(jobs(fightLine).sort()).toEqual(before.sort());
    expect(fightLine.holders.itemUsages.get(use.id)).toBeTruthy();
  });

  it("gives the name back to a job that had none, on undo", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJobs([{ name: "WHM" }]);

    fightLine.controller.party.replaceParty([{ name: "WHM", actorName: "Dan" }]);
    expect(fightLine.holders.jobs.getAll()[0].actorName).toBe("Dan");

    fightLine.controller.history.undo();
    expect(fightLine.holders.jobs.getAll()[0].actorName).toBe("");
  });
});
