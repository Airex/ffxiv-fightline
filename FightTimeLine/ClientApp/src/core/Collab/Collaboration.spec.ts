import { createController, createHolders } from "../../tests/testFunctions";
import { FakeServer, SimPeer, quiesce, random, settle } from "../../tests/collabSim";
import { ChangeBossAttackCommand } from "../commands/ChangeBossAttackCommand";
import { DamageType, IBoss, IBossAbility } from "../Models";
import { ILocalOp } from "../UndoRedo";
import { Utils } from "../Utils";
import { ISyncState, captureSyncState } from "./SyncState";

/**
 * Clients that follow one fight, each with the real controller of the timeline.
 * The tests decide the order things arrive in and check that the clients end up
 * with the same fight, the one a client gets that loads it afterwards.
 */

const fight = "f1";

class FightClient {
  holders = createHolders();
  controller = createController(this.holders);
  peer: SimPeer;
  /** While the fight loads the page takes no input. */
  loaded = false;

  constructor(readonly server: FakeServer, readonly name: string) {
    this.peer = new SimPeer(server, fight, name, {
      applyRemote: (data) => this.controller.history.applyRemote(data),
      changed: () => {},
    });
    this.controller.history.commandExecuted.subscribe((op: ILocalOp) =>
      this.peer.session.submit(op)
    );
  }

  /** Follows the fight: what the server pushes from now on arrives. */
  follow(): this {
    this.peer.connect();
    return this;
  }

  /** Loads the fight as the server has it now and starts executing what was pushed since. */
  load(): this {
    const page = this.server.page(fight, 0);
    const commands = this.peer.session.prepareReplay(page.items);
    this.controller.loader.loadFight({ id: fight } as any, {} as any, commands);
    this.peer.session.start(page.lastId);
    this.loaded = true;
    return this;
  }

  state(): string {
    return canonical(captureSyncState(this.holders));
  }

  // What a user does

  addJob(name: string): string {
    return this.controller.party.addJob(null, name);
  }

  use(job: string, ability: string, offset: string): string {
    const before = new Set(this.holders.itemUsages.getAll().map((it) => it.id));
    this.controller.uses.addClassAbility(
      null,
      this.holders.abilities.getByParentAndAbility(job, ability),
      Utils.getDateFromOffset(offset),
      false
    );
    return this.holders.itemUsages.getAll().find((it) => !before.has(it.id))?.id;
  }

  move(id: string, offset: string): void {
    this.controller.items.notifyMove([
      { id, start: Utils.getDateFromOffset(offset) } as any,
    ]);
  }

  remove(...ids: string[]): void {
    this.controller.items.handleDelete(ids);
  }

  attack(name: string, offset: string): string {
    const before = new Set(this.holders.bossAttacks.getAll().map((it) => it.id));
    this.controller.attacks.addBossAttack(null, {
      name,
      offset,
      type: DamageType.Physical,
    } as IBossAbility);
    return this.holders.bossAttacks.getAll().find((it) => !before.has(it.id))?.id;
  }

  usage(id: string) {
    return this.holders.itemUsages.get(id);
  }
}

function canonical(state: ISyncState): string {
  const entries = <T>(map: Map<string, T>, value: (it: T) => any = (it) => it) =>
    Array.from(map.entries())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([id, it]) => [id, value(it)]);
  return JSON.stringify(
    {
      jobs: entries(state.jobs),
      usages: entries(state.usages),
      stances: entries(state.stances),
      attacks: entries(state.attacks, (json) => sortKeys(JSON.parse(json))),
      downtimes: entries(state.downtimes),
      target: state.target,
      shieldsCarryOver: state.shieldsCarryOver,
      fromPrivateReport: state.fromPrivateReport,
      autoPlan: state.autoPlan,
      sequences: entries(state.sequences, (json) => sortKeys(JSON.parse(json))),
      note: state.note,
    },
    null,
    1
  );
}

function sortKeys(value: any): any {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        if (value[key] !== undefined && value[key] !== null) {
          result[key] = sortKeys(value[key]);
        }
        return result;
      }, {} as any);
  }
  return value;
}

/** The fight a client gets that loads it now. */
function loaded(server: FakeServer): string {
  return new FightClient(server, "loader").load().state();
}

async function together(...clients: FightClient[]): Promise<void> {
  await quiesce(clients.map((it) => it.peer));
}

let errors: jest.SpyInstance;

beforeEach(() => {
  localStorage.setItem("lang", "en");
  // commands that do not fit the fight any more are reported there
  errors = jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errors.mockRestore();
  localStorage.clear();
});

describe("Clients that follow one fight", () => {
  it("get each other's changes", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();

    const war = a.addJob("WAR");
    await together(a, b);
    const usage = b.use(war, "Rampart", "0:10");
    a.attack("Buster", "0:15");
    await together(a, b);

    expect(a.usage(usage).offset).toBe("00:10");
    expect(b.holders.bossAttacks.getAll().map((it) => it.attack.name)).toEqual(["Buster"]);
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });

  it("get a role slot and the uses of its stand-ins", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();

    const tank = a.addJob("Tank");
    const second = a.addJob("Tank");
    await together(a, b);
    const major = b.use(tank, "Major cooldown", "0:10");
    a.use(second, "Party mitigation", "0:20");
    await together(a, b);
    b.move(major, "0:30");
    await together(a, b);

    expect(b.holders.jobs.getAll().map((j) => j.job.name)).toEqual(["Tank", "Tank"]);
    expect(a.usage(major).offset).toBe("00:30");
    expect(a.usage(major).ability.ability.standIn.group).toBe("tank.major");
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
    expect(errors).not.toHaveBeenCalled();
  });

  it("end up with the same fight when two of them move the same usage", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    await together(a, b);

    // each before it knows of the move of the other
    a.move(usage, "0:20");
    b.move(usage, "0:30");
    await b.peer.arrive();
    await a.peer.arrive();
    await together(a, b);

    // the server stored the move of A last
    expect(a.usage(usage).offset).toBe("00:20");
    expect(b.usage(usage).offset).toBe("00:20");
    expect(loaded(server)).toBe(a.state());
  });

  it("end up with the same fight when one removes what the other moves", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const first = a.use(war, "Rampart", "0:10");
    const second = a.use(war, "Vengeance", "0:10") || a.use(war, "Thrill of Battle", "0:10");
    await together(a, b);

    a.remove(first, second);
    b.move(first, "0:30");
    await b.peer.arrive();
    await a.peer.arrive();
    await together(a, b);

    expect(a.usage(first)).toBeUndefined();
    expect(b.usage(first)).toBeUndefined();
    expect(b.usage(second)).toBeUndefined();
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });

  it("keep one of two usages made at the same time that cannot both be there", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    await together(a, b);

    // within the cooldown of each other
    const ofA = a.use(war, "Rampart", "0:10");
    const ofB = b.use(war, "Rampart", "0:20");
    await b.peer.arrive();
    await a.peer.arrive();
    await together(a, b);

    // the one the server stored first
    expect(a.usage(ofB)).toBeDefined();
    expect(a.usage(ofA)).toBeUndefined();
    expect(b.usage(ofA)).toBeUndefined();
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });

  it("do not lose what was done while a client was loading the fight", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const war = a.addJob("WAR");
    await together(a);

    const b = new FightClient(server, "B").follow();
    const before = a.use(war, "Rampart", "0:10");
    await together(a);
    await b.peer.push();
    b.load();
    const after = a.use(war, "Rampart", "3:00");
    await together(a, b);

    expect(b.usage(before)).toBeDefined();
    expect(b.usage(after)).toBeDefined();
    expect(a.state()).toBe(b.state());
  });

  it("catch up after the connection was gone", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    await together(a, b);

    b.peer.disconnect();
    const usage = a.use(war, "Rampart", "0:10");
    a.move(usage, "0:40");
    const ofB = b.use(war, "Reprisal", "1:00");
    await quiesce([a.peer]);
    expect(b.usage(usage)).toBeUndefined();

    b.peer.reconnect();
    await together(a, b);

    expect(b.usage(usage).offset).toBe("00:40");
    expect(a.usage(ofB)).toBeDefined();
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });
});

describe("Undo with others in the fight", () => {
  it("takes back the boss template that was loaded, with its attacks, for everyone", async () => {
    const template = (id: string, attack: string): IBoss => ({
      id, name: "Template " + id, userName: "", isPrivate: false, ref: 1, game: "ffxiv",
      data: JSON.stringify({ attacks: [{ ability: { name: attack, offset: "0:10", type: DamageType.Magical } }], downTimes: [] }),
    });
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    a.controller.loader.loadBoss(template("t1", "Raidwide"));
    await together(a, b);
    a.controller.loader.loadBoss(template("t2", "Buster"));
    await together(a, b);
    expect(b.controller.data.boss.id).toBe("t2");

    a.controller.history.undo();
    await together(a, b);

    for (const client of [a, b, new FightClient(server, "loader").load()]) {
      expect(client.controller.data.boss.id).toBe("t1");
      expect(client.holders.bossAttacks.getAll().map((it) => it.attack.name)).toEqual(["Raidwide"]);
    }
    expect(loaded(server)).toBe(a.state());
  });

  it("takes back the own change, not the last one of somebody else", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    await together(a, b);
    const ofA = a.use(war, "Rampart", "0:10");
    await together(a, b);
    const ofB = b.use(war, "Reprisal", "0:30");
    await together(a, b);

    a.controller.history.undo();
    await together(a, b);

    expect(a.usage(ofA)).toBeUndefined();
    expect(b.usage(ofA)).toBeUndefined();
    expect(a.usage(ofB)).toBeDefined();
    expect(b.usage(ofB)).toBeDefined();
    expect(loaded(server)).toBe(a.state());

    a.controller.history.redo();
    await together(a, b);

    expect(b.usage(ofA).offset).toBe("00:10");
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });

  it("does nothing to the others when there is nothing to take back", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    await together(a, b);
    const stored = server.of(fight).length;

    b.controller.history.undo();
    await together(a, b);

    expect(a.usage(usage)).toBeDefined();
    expect(b.usage(usage)).toBeDefined();
    expect(server.of(fight).length).toBe(stored);
  });

  it("cannot take back what the fight was loaded with", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const war = a.addJob("WAR");
    a.use(war, "Rampart", "0:10");
    await together(a);

    const b = new FightClient(server, "B").follow().load();

    expect(b.controller.history.canUndo).toBe(false);
    expect(b.controller.hasChanges).toBe(true);
    b.controller.history.undo();
    expect(b.state()).toBe(a.state());
  });

  it("restores a moved usage on every client", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    await together(a, b);

    a.move(usage, "0:50");
    await together(a, b);
    expect(b.usage(usage).offset).toBe("00:50");

    a.controller.history.undo();
    await together(a, b);

    expect(a.usage(usage).offset).toBe("00:10");
    expect(b.usage(usage).offset).toBe("00:10");
  });

  it("restores a changed boss attack as it was, also what the change added", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const id = a.attack("Buster", "0:15");
    await together(a, b);

    a.controller.attacks.toggleBossAttackPin(id);
    await together(a, b);
    expect(b.holders.bossAttacks.get(id).pinned).toBe(true);

    a.controller.history.undo();
    await together(a, b);

    expect(a.holders.bossAttacks.get(id).pinned).toBe(false);
    expect(b.holders.bossAttacks.get(id).pinned).toBe(false);
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });

  it("removes a job for everybody, with what others planned for it", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    await together(a, b);
    const ofB = b.use(war, "Rampart", "0:10");
    await together(a, b);

    a.controller.history.undo();
    await together(a, b);

    expect(a.holders.jobs.get(war)).toBeUndefined();
    expect(b.holders.jobs.get(war)).toBeUndefined();
    expect(a.usage(ofB)).toBeUndefined();
    expect(b.usage(ofB)).toBeUndefined();
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });

  it("restores a removed job with its usages on every client", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    a.controller.party.setJobStats(war, { hp: 120000 });
    await together(a, b);
    const before = a.state();

    a.controller.party.removeJob(war);
    await together(a, b);
    expect(b.holders.jobs.get(war)).toBeUndefined();

    a.controller.history.undo();
    await together(a, b);

    expect(b.holders.jobs.get(war).stats.hp).toBe(120000);
    expect(b.usage(usage).offset).toBe("00:10");
    expect(a.state()).toBe(before);
    expect(b.state()).toBe(before);
    expect(loaded(server)).toBe(before);
  });

  it("gives every client the gear set of a job's stats, and takes it back with undo", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    a.controller.party.setJobStats(war, { hp: 100000 });
    await together(a, b);
    const gear = { page: "bis|war|current", set: 1, name: "2.50" };

    a.controller.party.setJobStats(war, { hp: 325262, gear });
    await together(a, b);
    expect(b.holders.jobs.get(war).stats).toEqual({ hp: 325262, gear });

    // an undo reaches the others as the difference of two states
    a.controller.history.undo();
    await together(a, b);
    expect(b.holders.jobs.get(war).stats).toEqual({ hp: 100000 });

    a.controller.history.redo();
    await together(a, b);
    expect(b.holders.jobs.get(war).stats).toEqual({ hp: 325262, gear });
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
  });

  it("ends up the same on every client when it meets a change of somebody else", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    await together(a, b);
    a.move(usage, "0:50");
    await together(a, b);

    // A takes its move back while B moves the usage, neither knows of the other yet
    a.controller.history.undo();
    b.move(usage, "1:30");
    await b.peer.arrive();
    await a.peer.arrive();
    await together(a, b);

    expect(a.usage(usage).offset).toBe("00:10");
    expect(b.usage(usage).offset).toBe("00:10");
    expect(loaded(server)).toBe(a.state());
  });
});

describe("Clients that follow one fight, whatever happens in between", () => {
  const jobs = ["WAR", "PLD", "WHM", "SCH", "DRG", "BLM"];
  const colors = ["red", "blue", "green", "purple"];

  // To look into one run: COLLAB_SEED=7 COLLAB_STEPS=90 COLLAB_TRACE=1 npx jest Collaboration
  // To try more of them: COLLAB_RUNS=1000 npx jest Collaboration
  const env: { [name: string]: string } = (globalThis as any).process?.env || {};
  const onlySeed = +env.COLLAB_SEED || 0;
  const steps = +env.COLLAB_STEPS || 160;
  const trace: string[] = [];

  function act(client: FightClient, rnd: () => number): void {
    const before = client.server.of(fight).length;
    const sentBefore = client.peer.session.lastOwn;
    doAct(client, rnd);
    if (client.peer.session.lastOwn !== sentBefore || before < 0) {
      trace.push(`${client.name} makes #${client.peer.session.lastOwn}`);
    }
  }

  function doAct(client: FightClient, rnd: () => number): void {
    const pick = <T>(items: T[]): T => items[Math.floor(rnd() * items.length)];
    const offset = () => Utils.formatTime(Utils.getDateFromOffset(Math.floor(rnd() * 300)));
    const c = client.controller;
    const h = client.holders;
    const usages = h.itemUsages.getAll();
    const attacks = h.bossAttacks.getAll();
    const downtimes = h.bossDownTime.getAll();
    const allJobs = h.jobs.getAll();

    const roll = rnd();
    if (roll < 0.08 || !allJobs.length) {
      if (allJobs.length < 4) {
        client.addJob(pick(jobs));
      }
    } else if (roll < 0.11) {
      c.party.removeJob(pick(allJobs).id);
    } else if (roll < 0.36) {
      const abilities = h.abilities.getByParentId(pick(allJobs).id).filter((it) => !it.isStance);
      c.uses.addClassAbility(null, pick(abilities), Utils.getDateFromOffset(offset()), false);
    } else if (roll < 0.5 && usages.length) {
      client.move(pick(usages).id, offset());
    } else if (roll < 0.57 && usages.length) {
      client.remove(pick(usages).id, pick(usages).id);
    } else if (roll < 0.61 && usages.length) {
      c.uses.updateAbilitySettings(pick(usages).id, [{ name: "note", value: "n" + Math.floor(rnd() * 100) }]);
    } else if (roll < 0.7) {
      client.attack("Attack " + Math.floor(rnd() * 4), offset());
    } else if (roll < 0.75 && attacks.length) {
      client.move(pick(attacks).id, offset());
    } else if (roll < 0.8 && attacks.length) {
      const attack = pick(attacks);
      c.history.combineAndExecute([
        new ChangeBossAttackCommand(attack.id, { ...attack.attack, color: pick(colors) }, rnd() < 0.3),
      ]);
    } else if (roll < 0.83 && attacks.length) {
      c.attacks.toggleBossAttackPin(pick(attacks).id);
    } else if (roll < 0.86 && attacks.length) {
      client.remove(pick(attacks).id);
    } else if (roll < 0.89) {
      const start = Math.floor(rnd() * 200);
      c.downtimes.addDownTime(
        {
          start: Utils.getDateFromOffset(start),
          startId: "s" + rnd(),
          end: Utils.getDateFromOffset(start + 20),
          endId: "e" + rnd(),
        },
        pick(colors),
        ""
      );
    } else if (roll < 0.91 && downtimes.length) {
      c.downtimes.setDownTimeComment(pick(downtimes).id, "phase " + Math.floor(rnd() * 9));
    } else if (roll < 0.92 && downtimes.length) {
      c.downtimes.removeDownTime(pick(downtimes).id);
    } else if (roll < 0.97) {
      c.history.undo();
    } else {
      c.history.redo();
    }
  }

  async function step(clients: FightClient[], rnd: () => number): Promise<void> {
    const client = clients[Math.floor(rnd() * clients.length)];
    const peer = client.peer;
    const roll = rnd();
    const note = (what: string, done: boolean = true) => done && trace.push(`${client.name} ${what}`);
    if (roll < 0.34) {
      if (client.loaded) {
        act(client, rnd);
        await settle();
      }
    } else if (roll < 0.56) {
      note("request arrives", await peer.arrive());
    } else if (roll < 0.74) {
      note("gets answer", await peer.answer());
    } else if (roll < 0.92) {
      note("gets push", await peer.push());
    } else if (roll < 0.94) {
      note("request lost", await peer.loseRequest());
    } else if (roll < 0.96) {
      note("answer lost", await peer.loseAnswer());
    } else if (roll < 0.98) {
      if (peer.link.connected) {
        peer.disconnect();
        note("disconnected");
      } else {
        peer.reconnect();
        await settle();
        note("reconnected");
      }
    } else {
      note("timers", await peer.fireTimers());
    }
  }

  const seeds = Array.from({ length: +env.COLLAB_RUNS || 40 }, (_, index) => index + 1).filter(
    (seed) => !onlySeed || seed === onlySeed
  );

  it.each(seeds)("end up with the same fight (run %i)", async (seed) => {
    const rnd = random(seed);
    const server = new FakeServer(1000);
    const clients = [
      new FightClient(server, "A").follow().load(),
      new FightClient(server, "B").follow().load(),
      new FightClient(server, "C").follow().load(),
    ];

    trace.length = 0;
    for (let i = 0; i < steps; i++) {
      // other fights store commands too
      if (rnd() < 0.2) {
        server.skipIds(1 + Math.floor(rnd() * 5));
      }
      // once in a while the server forgets what it keeps in memory, as a restart does
      if (rnd() < 0.01) {
        server.forget();
      }
      // a client joins late: it follows first and loads the fight a little later
      if (i === 60) {
        clients.push(new FightClient(server, "D").follow());
      }
      if (i === 70) {
        clients[3].load();
      }
      await step(clients, rnd);
    }

    await together(...clients);

    if (env.COLLAB_TRACE) {
      const log = server.of(fight).map((it) => `${it.id} ${it.data.slice(0, 150)}`);
      console.log(trace.join("\n") + "\n\n" + log.join("\n"));
    }

    const failures = clients.map((it) => it.peer.failure).filter((it) => !!it);
    if (failures.length && env.COLLAB_TRACE) {
      const reported = errors.mock.calls.map((call) => String((call[0] && call[0].stack) || call[0]).slice(0, 700));
      console.log(reported.filter((it) => it.indexOf('.reverse') >= 0 || it.indexOf('rollback') >= 0).slice(-3).join("\n---\n"));
    }
    expect(failures).toEqual([]);
    expect(clients.map((it) => it.peer.session.pending)).toEqual(clients.map(() => 0));

    const expected = loaded(server);
    const different = clients.filter((it) => it.state() !== expected).map((it) => it.name);
    expect(different).toEqual([]);
    for (const client of clients) {
      expect(client.state()).toBe(expected);
    }
  });
});

describe("Undo with others in the fight, for every kind of change", () => {
  async function pair() {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    return { server, a, b };
  }

  /** What A does is taken back and done again: B and a later load follow each time. */
  async function undone(
    a: FightClient,
    b: FightClient,
    server: FakeServer,
    change: () => void
  ): Promise<void> {
    await together(a, b);
    const before = a.state();

    change();
    await together(a, b);
    const after = a.state();
    expect(after).not.toBe(before);
    expect(b.state()).toBe(after);

    a.controller.history.undo();
    await together(a, b);
    expect(a.state()).toBe(before);
    expect(b.state()).toBe(before);
    expect(loaded(server)).toBe(before);

    a.controller.history.redo();
    await together(a, b);
    expect(a.state()).toBe(after);
    expect(b.state()).toBe(after);
    expect(loaded(server)).toBe(after);
  }

  it("a usage that is added", async () => {
    const { server, a, b } = await pair();
    const war = a.addJob("WAR");
    await undone(a, b, server, () => a.use(war, "Rampart", "0:10"));
  });

  it("a usage that is removed, with its note", async () => {
    const { server, a, b } = await pair();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    a.controller.uses.updateAbilitySettings(usage, [{ name: "note", value: "for the buster" }]);
    await undone(a, b, server, () => a.remove(usage));
    expect(b.usage(usage)).toBeUndefined();
  });

  it("the settings of a usage", async () => {
    const { server, a, b } = await pair();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    await undone(a, b, server, () =>
      a.controller.uses.updateAbilitySettings(usage, [{ name: "note", value: "for the buster" }])
    );
    expect(b.usage(usage).getSettingData("note").value).toBe("for the buster");
  });

  it("several usages moved at once", async () => {
    const { server, a, b } = await pair();
    const war = a.addJob("WAR");
    const first = a.use(war, "Rampart", "0:10");
    const second = a.use(war, "Reprisal", "0:10");
    await undone(a, b, server, () =>
      a.controller.items.notifyMove([
        { id: first, start: Utils.getDateFromOffset("1:00") } as any,
        { id: second, start: Utils.getDateFromOffset("1:05") } as any,
      ])
    );
  });

  it("a boss attack that is added, moved, changed and removed", async () => {
    const { server, a, b } = await pair();
    let id: string;
    await undone(a, b, server, () => (id = a.attack("Buster", "0:15")));
    await undone(a, b, server, () => a.move(id, "0:45"));
    await undone(a, b, server, () =>
      a.controller.history.combineAndExecute([
        new ChangeBossAttackCommand(
          id,
          { ...a.holders.bossAttacks.get(id).attack, color: "red", tags: ["Tank Buster"] },
          false
        ),
      ])
    );
    await undone(a, b, server, () => a.remove(id));
  });

  it("a change to all boss attacks of a name", async () => {
    const { server, a, b } = await pair();
    const first = a.attack("Raidwide", "0:15");
    a.attack("Raidwide", "1:15");
    a.attack("Other", "2:15");
    await undone(a, b, server, () =>
      a.controller.history.combineAndExecute([
        new ChangeBossAttackCommand(
          first,
          { ...a.holders.bossAttacks.get(first).attack, color: "blue" },
          true
        ),
      ])
    );
    expect(b.holders.bossAttacks.getAll().filter((it) => it.attack.color === "blue").length).toBe(2);
  });

  it("a phase that is added, commented, coloured and removed", async () => {
    const { server, a, b } = await pair();
    await undone(a, b, server, () =>
      a.controller.downtimes.addDownTime(
        {
          start: Utils.getDateFromOffset("1:00"),
          startId: "start",
          end: Utils.getDateFromOffset("1:30"),
          endId: "end",
        },
        "#ff0000",
        "phase 1"
      )
    );
    const id = a.holders.bossDownTime.getAll()[0].id;
    await undone(a, b, server, () => a.controller.downtimes.setDownTimeComment(id, "transition"));
    await undone(a, b, server, () => a.controller.downtimes.setDownTimeColor(id, "#00ff00"));
    await undone(a, b, server, () => a.controller.downtimes.setDownTimeCheckpoint(id, true));
    a.controller.downtimes.setDownTimeCheckpoint(id, true);
    await together(a, b);
    expect(b.holders.bossDownTime.get(id).checkpoint).toBe(true);
    // removed and put back by the undo: with its checkpoint
    await undone(a, b, server, () => a.controller.downtimes.removeDownTime(id));
  });

  it("a job that is added, and its stats", async () => {
    const { server, a, b } = await pair();
    let war: string;
    await undone(a, b, server, () => (war = a.addJob("WAR")));
    await undone(a, b, server, () => a.controller.party.setJobStats(war, { hp: 130000 }));
  });

  it("the tank the boss starts on", async () => {
    const { server, a, b } = await pair();
    a.addJob("WAR");
    const pld = a.addJob("PLD");
    await undone(a, b, server, () =>
      a.controller.party.switchInitialBossTarget(a.holders.jobs.get(pld), true)
    );
    expect(b.holders.bossTargets.initialBossTarget).toBe(pld);
  });

  it("a plan setting", async () => {
    const { server, a, b } = await pair();
    await undone(a, b, server, () => a.controller.setPlanSetting("shieldsCarryOver", true));
    expect(b.holders.shieldsCarryOver).toBe(true);
  });

  it("the plan's notes", async () => {
    const { server, a, b } = await pair();
    a.controller.setPlanNote("LB3 at **8:00**");
    await undone(a, b, server, () => a.controller.setPlanNote("LB3 at **9:00**"));
    expect(b.holders.note).toBe("LB3 at **9:00**");
    await undone(a, b, server, () => a.controller.setPlanNote(""));
    expect(b.holders.note).toBe("");
  });

  it("the mark of a plan made from a private report", async () => {
    const { server, a, b } = await pair();
    await undone(a, b, server, () => a.controller.setPlanSetting("fromPrivateReport", true));
    expect(b.holders.fromPrivateReport).toBe(true);
  });

  it("another job for a player, with the uses that go along", async () => {
    const { server, a, b } = await pair();
    const war = a.addJob("WAR");
    a.addJob("PLD");
    a.use(war, "Rampart", "0:10");
    a.use(war, "Holmgang", "0:20");
    a.use(war, "Inner Release", "0:30");
    await undone(a, b, server, () => a.controller.party.changeJob(war, "GNB", { Rampart: "Rampart", Holmgang: "Superbolide" }));
    expect(b.holders.jobs.get(war).job.name).toBe("GNB");
    expect(b.holders.itemUsages.getAll().map((it) => it.ability.ability.name).sort()).toEqual(["Rampart", "Superbolide"]);
    // the row stays where it was for the others too
    const rows = (c: FightClient) => c.holders.jobs.getAll().slice().sort((x, y) => x.index - y.index).map((j) => j.job.name);
    expect([rows(a), rows(b)]).toEqual([["GNB", "PLD"], ["GNB", "PLD"]]);
  });

  it("another job for a player, while somebody else uses the old one", async () => {
    const { server, a, b } = await pair();
    const war = a.addJob("WAR");
    await together(a, b);
    b.use(war, "Rampart", "0:10");
    b.use(war, "Holmgang", "0:20");
    a.controller.party.changeJob(war, "GNB", { Rampart: "Rampart" });
    await together(a, b);
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());
    expect(a.holders.jobs.get(war).job.name).toBe("GNB");
  });

  it("a tank that is removed while it is the one the boss starts on", async () => {
    const { server, a, b } = await pair();
    const war = a.addJob("WAR");
    a.addJob("PLD");
    a.use(war, "Rampart", "0:10");
    await undone(a, b, server, () => a.controller.party.removeJob(war));
  });
});

describe("The settings a new plan starts with", () => {
  it("reach everyone who opens the plan before it is saved, and are not something to undo", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    a.controller.applyNewPlanDefaults();
    await together(a, b);

    expect(a.holders.shieldsCarryOver).toBe(true);
    expect(b.holders.shieldsCarryOver).toBe(true);
    expect(new FightClient(server, "loader").load().holders.shieldsCarryOver).toBe(true);

    a.controller.history.undo();
    await together(a, b);
    expect(a.holders.shieldsCarryOver).toBe(true);
    expect(b.holders.shieldsCarryOver).toBe(true);
  });
});

describe("A change that does not fit the fight any more", () => {
  it("does not keep the rest of what was asked for from happening", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const first = a.use(war, "Rampart", "0:10");
    const second = a.use(war, "Reprisal", "0:10");
    await together(a, b);

    // B removes two usages; A removed one of them a moment before
    a.remove(first);
    b.remove(first, second);
    await a.peer.arrive();
    await b.peer.arrive();
    await together(a, b);

    expect(a.usage(second)).toBeUndefined();
    expect(b.usage(second)).toBeUndefined();
    expect(a.state()).toBe(b.state());
    expect(loaded(server)).toBe(a.state());

    // taking it back brings back what it removed, here the one usage
    b.controller.history.undo();
    await together(a, b);

    expect(a.usage(second)).toBeDefined();
    expect(a.usage(first)).toBeUndefined();
    expect(a.state()).toBe(b.state());
  });

  it("is not undone later", async () => {
    const server = new FakeServer();
    const a = new FightClient(server, "A").follow().load();
    const b = new FightClient(server, "B").follow().load();
    const war = a.addJob("WAR");
    const usage = a.use(war, "Rampart", "0:10");
    await together(a, b);

    // B moves the usage, A removed it a moment before: the move does nothing any more
    a.remove(usage);
    b.move(usage, "0:40");
    await a.peer.arrive();
    await b.peer.arrive();
    await together(a, b);
    expect(b.usage(usage)).toBeUndefined();

    const stored = server.of(fight).length;
    b.controller.history.undo();
    await together(a, b);

    // nothing came back and nothing was sent
    expect(b.usage(usage)).toBeUndefined();
    expect(server.of(fight).length).toBe(stored);
    expect(a.state()).toBe(b.state());
  });
});

describe("A fight stored by a version before undo was a matter of each client", () => {
  it("is loaded with its undo and redo taking back and repeating the command before them", async () => {
    const server = new FakeServer();
    const author = new FightClient(server, "author").follow().load();
    const war = author.addJob("WAR");
    const usage = author.use(war, "Rampart", "0:10");
    author.move(usage, "0:40");
    await together(author);
    const moves = server.of(fight).map((it) => it.data);
    expect(moves.length).toBe(3);

    // what such a version stored: the commands, then "undo", "undo", "redo"
    const old = new FakeServer();
    old.append(fight, "", 0, [...moves, '{"name":"undo"}', '{"name":"undo"}', '{"name":"redo"}']);

    const client = new FightClient(old, "now").follow().load();

    // the move was taken back, the usage was taken back and added again
    expect(client.usage(usage).offset).toBe("00:10");
    // and none of that is for this client to undo
    expect(client.controller.history.canUndo).toBe(false);
    expect(client.controller.history.canRedo).toBe(false);
  });
});
