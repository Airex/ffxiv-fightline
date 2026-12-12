import { createController, createHolders } from "../../tests/testFunctions";
import { AttackSequence } from "../AttackSequences";
import { captureSyncState, diffSyncState, sameSyncState } from "../Collab/SyncState";
import { CommandFactory } from "../CommandFactory";
import { SetSequenceCommand } from "../commands/SetSequenceCommand";
import { IDialogs } from "../FightTimeLineController";
import { DamageType, IBossAbility } from "../Models";
import { IFightSerializeData } from "../SerializeController";
import { Utils } from "../Utils";

function createFightLine(dialogs: Partial<IDialogs> = {}) {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const controller = createController(holders, { dialogs: dialogs as IDialogs });
  return { controller, holders };
}

type FightLine = ReturnType<typeof createFightLine>;

function addAttack(fightLine: FightLine, name: string, offset: string, more: Partial<IBossAbility> = {}) {
  const before = new Set(fightLine.holders.bossAttacks.getAll().map((a) => a.id));
  fightLine.controller.attacks.addBossAttack("", { name, offset, type: DamageType.Magical, ...more } as IBossAbility);
  return fightLine.holders.bossAttacks.getAll().find((a) => !before.has(a.id));
}

const offsets = (fightLine: FightLine) =>
  fightLine.holders.bossAttacks.getAll().map((a) => `${a.attack.offset} ${a.attack.name}`).sort();

const names = (fightLine: FightLine) => fightLine.holders.sequences.map((s) => s.name);

const opening = (id = "s1", name = "Opening"): AttackSequence => ({
  id,
  name,
  attacks: [
    { at: 0, attack: { name: "Akh Rhai", type: DamageType.Physical } },
    { at: 10, attack: { name: "Akh Morn", type: DamageType.Magical, rawDamage: 320000 } },
  ],
});

afterEach(() => localStorage.clear());

describe("repeating boss attacks", () => {
  it("adds the attacks again by the rule, as one step to undo", () => {
    const fightLine = createFightLine();
    const a = addAttack(fightLine, "Akh Rhai", "00:20");
    const b = addAttack(fightLine, "Akh Morn", "00:30", { syncSettings: "rule" });
    addAttack(fightLine, "Gigaflare", "00:50");
    fightLine.controller.history.clear();

    const added = fightLine.controller.attacks.repeat([b.id, a.id], { kind: "every", interval: 60, count: 2 });

    expect(added).toHaveLength(4);
    expect(offsets(fightLine)).toEqual([
      "00:20 Akh Rhai", "00:30 Akh Morn", "00:50 Gigaflare",
      "01:20 Akh Rhai", "01:30 Akh Morn", "02:20 Akh Rhai", "02:30 Akh Morn",
    ]);
    expect(fightLine.holders.bossAttacks.get(added[1]).attack.syncSettings).toBeUndefined();

    fightLine.controller.history.undo();
    expect(offsets(fightLine)).toEqual(["00:20 Akh Rhai", "00:30 Akh Morn", "00:50 Gigaflare"]);
    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("does not add again what the plan has in that second", () => {
    const fightLine = createFightLine();
    const first = addAttack(fightLine, "Gigaflare", "00:50");
    addAttack(fightLine, "Gigaflare", "01:10");

    const added = fightLine.controller.attacks.repeat([first.id], { kind: "every", interval: 20, count: 2 });

    expect(added).toHaveLength(1);
    expect(offsets(fightLine)).toEqual(["00:50 Gigaflare", "01:10 Gigaflare", "01:30 Gigaflare"]);
  });

  it("adds nothing, and no step to undo, when nothing is to add", () => {
    const fightLine = createFightLine();
    const first = addAttack(fightLine, "Gigaflare", "00:50");
    fightLine.controller.history.clear();

    // every run would land on the attack itself
    expect(fightLine.controller.attacks.repeat([first.id], { kind: "every", interval: 0, count: 3 })).toEqual([]);
    expect(fightLine.controller.attacks.repeat(["gone"], { kind: "at", time: 10 })).toEqual([]);
    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("asks the dialog how, with the plan's other attacks to suggest from, and tells what was added", () => {
    const repeatAttacks = jest.fn((_: IBossAbility[], __: IBossAbility[], cb: (rule: any) => void) => cb({ kind: "at", time: 120 }));
    const fightLine = createFightLine({ repeatAttacks });
    const a = addAttack(fightLine, "Akh Rhai", "00:20");
    addAttack(fightLine, "Gigaflare", "00:50");
    const added = jest.fn();

    fightLine.controller.attacks.repeatBossAttacks([a.id], added);

    const [picked, others] = repeatAttacks.mock.calls[0];
    expect(picked.map((p) => p.name)).toEqual(["Akh Rhai"]);
    // a copy: the dialog cannot change the plan's attack
    expect(picked[0]).not.toBe(a.attack);
    expect(others.map((o) => o.name)).toEqual(["Gigaflare"]);
    expect(offsets(fightLine)).toContain("02:00 Akh Rhai");
    expect(added).toHaveBeenCalledWith([expect.any(String)]);
  });

  it("changes nothing when the dialog is dismissed, and opens none for no attack", () => {
    const repeatAttacks = jest.fn((_: IBossAbility[], __: IBossAbility[], cb: (rule: any) => void) => cb(undefined));
    const fightLine = createFightLine({ repeatAttacks });
    const a = addAttack(fightLine, "Akh Rhai", "00:20");
    const added = jest.fn();

    fightLine.controller.attacks.repeatBossAttacks([a.id], added);
    fightLine.controller.attacks.repeatBossAttacks(["gone"], added);

    expect(repeatAttacks).toHaveBeenCalledTimes(1);
    expect(added).not.toHaveBeenCalled();
    expect(offsets(fightLine)).toEqual(["00:20 Akh Rhai"]);
  });
});

describe("the sequences of a plan", () => {
  it("keeps a sequence, changes it and removes it, each as one step to undo", () => {
    const fightLine = createFightLine();
    const attacks = fightLine.controller.attacks;

    expect(attacks.putSequence(opening())).toBe(true);
    expect(attacks.putSequence({ ...opening(), name: "Opener" })).toBe(true);
    attacks.removeSequence("s1");
    attacks.removeSequence("gone");

    expect(names(fightLine)).toEqual([]);
    fightLine.controller.history.undo();
    expect(names(fightLine)).toEqual(["Opener"]);
    fightLine.controller.history.undo();
    expect(names(fightLine)).toEqual(["Opening"]);
    fightLine.controller.history.undo();
    expect(names(fightLine)).toEqual([]);
    expect(fightLine.controller.history.canUndo).toBe(false);
    fightLine.controller.history.redo();
    expect(fightLine.holders.sequences).toEqual([opening()]);
  });

  it("has each name once: a sequence kept under the name of another takes its place, in one step", () => {
    const fightLine = createFightLine();
    const attacks = fightLine.controller.attacks;
    attacks.putSequence(opening("a", "Opening"));
    attacks.putSequence(opening("b", "Adds"));
    fightLine.controller.history.clear();

    attacks.putSequence(opening("c", "opening"));

    expect(fightLine.holders.sequences.map((s) => `${s.id} ${s.name}`)).toEqual(["b Adds", "c opening"]);
    fightLine.controller.history.undo();
    expect(fightLine.holders.sequences.map((s) => `${s.id} ${s.name}`).sort()).toEqual(["a Opening", "b Adds"]);
    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("never changes the list it had: what read it before still has what it read", () => {
    const fightLine = createFightLine();
    const before = fightLine.holders.sequences;

    fightLine.controller.attacks.putSequence(opening());

    expect(before).toEqual([]);
    expect(fightLine.holders.sequences).not.toBe(before);
  });

  it("takes no more sequences than a plan may hold, but still replaces one", () => {
    const fightLine = createFightLine();
    const attacks = fightLine.controller.attacks;
    fightLine.holders.sequences = Array.from({ length: 50 }, (_, i) => opening("s" + i, "Sequence " + i));

    expect(attacks.canAddSequence).toBe(false);
    expect(attacks.putSequence(opening("new", "One more"))).toBe(false);
    expect(attacks.keepSequence(opening("x", "From a catalog"))).toBe(false);
    expect(attacks.putSequence(opening("new", "sequence 7"))).toBe(true);
    expect(attacks.putSequence({ ...opening("s3", "Sequence 3"), attacks: [{ at: 0, attack: { name: "Changed" } }] })).toBe(true);
    expect(fightLine.holders.sequences).toHaveLength(50);
  });

  it("makes a sequence of the attacks picked, as the dialog names it", () => {
    let opened: { sequence: AttackSequence; options: { isNew: boolean; others: readonly AttackSequence[] } };
    const fightLine = createFightLine({
      editSequence: (sequence, options, cb) => {
        opened = { sequence, options };
        cb({ ...sequence, name: "Limit Cut" });
      },
    });
    fightLine.controller.attacks.putSequence(opening("a", "Opening"));
    const b = addAttack(fightLine, "Akh Morn", "02:10", { rawDamage: 320000 });
    const a = addAttack(fightLine, "Akh Rhai", "02:00");
    fightLine.controller.history.clear();

    fightLine.controller.attacks.saveAsSequence([b.id, a.id]);

    expect(opened.options.isNew).toBe(true);
    expect(opened.options.others.map((s) => s.name)).toEqual(["Opening"]);
    expect(opened.sequence.name).toBe("");
    const kept = fightLine.holders.sequences.find((s) => s.name === "Limit Cut");
    expect(kept.attacks.map((x) => `${x.at} ${x.attack.name}`)).toEqual(["0 Akh Rhai", "10 Akh Morn"]);
    // the attacks themselves stay as they are
    expect(offsets(fightLine)).toEqual(["02:00 Akh Rhai", "02:10 Akh Morn"]);
    fightLine.controller.history.undo();
    expect(names(fightLine)).toEqual(["Opening"]);
  });

  it("keeps nothing when the dialog is dismissed, and opens none without a named attack", () => {
    const editSequence = jest.fn((_: AttackSequence, __: unknown, cb: (s: AttackSequence | undefined) => void) => cb(undefined));
    const fightLine = createFightLine({ editSequence });
    const a = addAttack(fightLine, "Akh Rhai", "02:00");
    const unnamed = addAttack(fightLine, " ", "02:05");

    fightLine.controller.attacks.saveAsSequence([a.id]);
    fightLine.controller.attacks.saveAsSequence([unnamed.id]);
    fightLine.controller.attacks.saveAsSequence(["gone"]);

    expect(editSequence).toHaveBeenCalledTimes(1);
    expect(names(fightLine)).toEqual([]);
  });

  it("changes a sequence in its dialog, which gets a copy and the other sequences", () => {
    let opened: { sequence: AttackSequence; others: readonly AttackSequence[]; isNew: boolean };
    const fightLine = createFightLine({
      editSequence: (sequence, options, cb) => {
        opened = { sequence, others: options.others, isNew: options.isNew };
        sequence.attacks[1].at = 15;
        cb(sequence);
      },
    });
    fightLine.controller.attacks.putSequence(opening("a", "Opening"));
    fightLine.controller.attacks.putSequence(opening("b", "Adds"));
    const before = fightLine.holders.sequences[0];
    fightLine.controller.history.clear();

    fightLine.controller.attacks.editSequence("a");

    expect(opened.isNew).toBe(false);
    expect(opened.others.map((s) => s.id)).toEqual(["b"]);
    // the sequence the plan had is not changed in place: undo has it
    expect(before.attacks[1].at).toBe(10);
    expect(fightLine.holders.sequences.find((s) => s.id === "a").attacks[1].at).toBe(15);
    fightLine.controller.history.undo();
    expect(fightLine.holders.sequences.find((s) => s.id === "a").attacks[1].at).toBe(10);
  });

  it("makes no step to undo when the dialog is saved unchanged, or there is no such sequence", () => {
    const editSequence = jest.fn((sequence: AttackSequence, _: unknown, cb: (s: AttackSequence | undefined) => void) => cb(sequence));
    const fightLine = createFightLine({ editSequence });
    fightLine.controller.attacks.putSequence(opening());
    fightLine.controller.history.clear();

    fightLine.controller.attacks.editSequence("s1");
    fightLine.controller.attacks.editSequence("gone");

    expect(editSequence).toHaveBeenCalledTimes(1);
    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("keeps a copy of a catalog's sequence under a name the plan does not have yet", () => {
    const fightLine = createFightLine();
    const attacks = fightLine.controller.attacks;
    const fromCatalog = opening("catalog:0", "Opening");
    attacks.putSequence(opening("a", "Opening"));
    attacks.putSequence(opening("b", "Opening (2)"));

    expect(attacks.keepSequence(fromCatalog)).toBe(true);

    expect(names(fightLine)).toEqual(["Opening", "Opening (2)", "Opening (3)"]);
    const kept = fightLine.holders.sequences[2];
    expect(kept.id).not.toBe("catalog:0");
    expect(kept.attacks).toEqual(fromCatalog.attacks);
    expect(kept.attacks).not.toBe(fromCatalog.attacks);
  });
});

describe("placing a sequence", () => {
  it("adds its attacks with the first at the time, as one step to undo", () => {
    const fightLine = createFightLine();
    addAttack(fightLine, "Gigaflare", "00:50");
    fightLine.controller.history.clear();

    const ids = fightLine.controller.attacks.stampSequence(opening(), Utils.getDateFromOffset("02:05"));

    expect(ids).toHaveLength(2);
    expect(offsets(fightLine)).toEqual(["00:50 Gigaflare", "02:05 Akh Rhai", "02:15 Akh Morn"]);
    expect(fightLine.holders.bossAttacks.get(ids[1]).attack.rawDamage).toBe(320000);
    fightLine.controller.history.undo();
    expect(offsets(fightLine)).toEqual(["00:50 Gigaflare"]);
    expect(fightLine.controller.history.canUndo).toBe(false);
  });

  it("adds nothing before the pull, and leaves out what comes after the end of the timeline", () => {
    const fightLine = createFightLine();

    expect(fightLine.controller.attacks.stampSequence(opening(), Utils.getDateFromOffset("-0:05"))).toEqual([]);
    expect(fightLine.controller.attacks.stampSequence(opening(), Utils.getDateFromOffset("59:55"))).toHaveLength(1);
    expect(offsets(fightLine)).toEqual(["59:55 Akh Rhai"]);
  });

  it("hits the groups and the players the plan has, not players it does not have", () => {
    const fightLine = createFightLine();
    fightLine.controller.party.addJob("WAR", "WAR");
    const sequence: AttackSequence = {
      id: "s",
      name: "Busters",
      attacks: [
        { at: 0, attack: { name: "Buster", hitPattern: "targeted", hitTargets: ["WAR", "gone-job", "@target"] } },
        { at: 5, attack: { name: "Other buster", hitPattern: "targeted", hitTargets: ["gone-job"] } },
      ],
    };

    const [first, second] = fightLine.controller.attacks.stampSequence(sequence, Utils.getDateFromOffset("01:00"));

    expect(fightLine.holders.bossAttacks.get(first).attack.hitTargets).toEqual(["WAR", "@target"]);
    expect(fightLine.holders.bossAttacks.get(second).attack.hitTargets).toBeUndefined();
    // the sequence itself keeps what it had
    expect(sequence.attacks[0].attack.hitTargets).toEqual(["WAR", "gone-job", "@target"]);
  });

  it("places the sequence chosen in the quick add box at the time of the box", () => {
    const fightLine = createFightLine({
      newBossAttack: (_offset, _point, cb) => cb(undefined, { attacks: opening().attacks, offset: "03:00" as IBossAbility["offset"] }),
    });
    const added = jest.fn();

    fightLine.controller.attacks.newBossAttack(Utils.getDateFromOffset("01:00"), added);

    expect(offsets(fightLine)).toEqual(["03:00 Akh Rhai", "03:10 Akh Morn"]);
    const first = fightLine.holders.bossAttacks.getAll().find((a) => a.attack.name === "Akh Rhai");
    expect(added).toHaveBeenCalledWith(first.id);
  });
});

describe("sequences are part of the plan", () => {
  const save = (fightLine: FightLine) => {
    const fight = fightLine.controller.createSerializer().serializeFight();
    return { fight, data: JSON.parse(fight.data) as IFightSerializeData };
  };

  it("saves them with the plan and opens the plan with them", () => {
    const fightLine = createFightLine();
    fightLine.controller.attacks.putSequence(opening());
    const { fight, data } = save(fightLine);

    const opened = createFightLine();
    opened.holders.sequences = [opening("old", "Of the plan before")];
    opened.controller.loader.loadFight(fight, data);

    expect(data.sequences).toEqual([opening()]);
    expect(opened.holders.sequences).toEqual([opening()]);
    expect(opened.controller.history.canUndo).toBe(false);
  });

  it("saves none for a plan without sequences, and opens an older plan with none", () => {
    const fightLine = createFightLine();
    const { fight, data } = save(fightLine);

    const opened = createFightLine();
    opened.holders.sequences = [opening()];
    opened.controller.loader.loadFight(fight, data);

    expect("sequences" in data).toBe(false);
    expect(opened.holders.sequences).toEqual([]);
  });

  it("opens a plan whose saved sequences are broken with those that can be read", () => {
    const fightLine = createFightLine();
    const { fight, data } = save(fightLine);
    (data as any).sequences = [opening(), { id: "x" }, "nonsense"];

    const opened = createFightLine();
    opened.controller.loader.loadFight(fight, data);

    expect(opened.holders.sequences).toEqual([opening()]);
  });

  it("does not carry them into the next plan", () => {
    const fightLine = createFightLine();
    fightLine.controller.attacks.putSequence(opening());

    fightLine.holders.clear();

    expect(fightLine.holders.sequences).toEqual([]);
  });

  it("tells the others who follow the plan what changed: a sequence added, changed or removed", () => {
    const fightLine = createFightLine();
    const attacks = fightLine.controller.attacks;
    attacks.putSequence(opening("a", "Opening"));
    attacks.putSequence(opening("b", "Adds"));
    const before = captureSyncState(fightLine.holders);

    attacks.putSequence({ ...opening("a", "Opening"), attacks: [{ at: 0, attack: { name: "Changed" } }] });
    attacks.removeSequence("b");
    attacks.putSequence(opening("c", "Enrage"));
    const after = captureSyncState(fightLine.holders);

    const commands = diffSyncState(before, after).filter((c) => c.name === "setSequence");
    expect(commands.map((c) => `${c.params.id} ${c.params.prev?.name || "-"} > ${c.params.value?.name || "-"}`).sort()).toEqual([
      "a Opening > Opening",
      "b Adds > -",
      "c - > Enrage",
    ]);
    expect(sameSyncState(before, after)).toBe(false);
    expect(sameSyncState(after, captureSyncState(fightLine.holders))).toBe(true);
  });

  it("applies a change of another client as it gets it, read with care", () => {
    const fightLine = createFightLine();
    const factory = new CommandFactory();
    const sent = { name: "setSequence", params: { id: "a", prev: null, value: { ...opening("a"), owner: "Mallory", attacks: [{ at: 7, attack: { name: "Akh Morn", pinned: true } }] } } };

    const command = factory.createFromData(sent, null);

    expect(command).toBeInstanceOf(SetSequenceCommand);
    fightLine.controller.history.replay(sent);
    expect(fightLine.holders.sequences).toEqual([{ id: "a", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Morn" } }] }]);

    fightLine.controller.history.replay({ name: "setSequence", params: { id: "a", prev: null, value: null } });
    expect(fightLine.holders.sequences).toEqual([]);
  });

  it("sends a command as it is, so that the others do the same", () => {
    const command = new SetSequenceCommand("a", null, opening("a"));

    expect(command.serialize()).toEqual({ name: "setSequence", params: { id: "a", prev: null, value: opening("a") } });
  });

  it("takes a command back to what the client that made it had, when it was not run here", () => {
    const fightLine = createFightLine();
    fightLine.holders.sequences = [opening("a", "Changed here"), opening("b", "Adds")];
    const context = { holders: fightLine.holders } as any;

    new SetSequenceCommand("a", opening("a", "As it was"), opening("a", "Changed here")).reverse(context);
    new SetSequenceCommand("b", null, opening("b", "Adds")).reverse(context);

    expect(fightLine.holders.sequences).toEqual([opening("a", "As it was")]);
  });
});
