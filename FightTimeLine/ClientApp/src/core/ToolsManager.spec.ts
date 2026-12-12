import { createController, createHolders } from "../tests/testFunctions";
import { DamageType, IBossAbility } from "./Models";
import { knownAttacks } from "./AttackLibrary";
import { knownSequences, Stampable } from "./AttackSequences";
import { CopyPasteTool, DowntimeTool, ITool, StampSource, StampTool, ToolsManager } from "./ToolsManager";
import { Utils } from "./Utils";

/** The lines a tool draws on the timeline, by their id. */
function fakePlanArea() {
  const markers = new Set<string>();
  return {
    markers,
    addBossCustomTime: (id: string) => { markers.add(id); },
    addPlayerCustomTime: () => undefined,
    removeBossCustomTime: (id: string) => { markers.delete(id); },
    removePlayerCustomTime: () => undefined,
  };
}

function createPlan() {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const controller = createController(holders);
  const planArea = fakePlanArea();
  const phases = new DowntimeTool(planArea, controller.downtimes);
  const copyPaste = new CopyPasteTool(controller.attacks);
  const tools = new ToolsManager();
  tools.register(phases);
  tools.register(copyPaste);
  return { holders, controller, planArea, phases, copyPaste, tools };
}

const doubleClick = (offset: string, source: "boss" | "player" = "boss") =>
  ({ name: "doubleClickEmpty" as const, source, payload: { time: Utils.getDateFromOffset(offset) } });

describe("ToolsManager", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("has no tool on at first, and lists the tools it was given", () => {
    const { tools } = createPlan();

    expect(tools.active).toBeNull();
    expect(tools.current).toBeNull();
    expect(tools.toolNames).toEqual(["Phases", "Copy & Paste"]);
    expect(tools.all.map(t => t.name)).toEqual(["Phases", "Copy & Paste"]);
  });

  it("turns a tool on and off", () => {
    const { tools, phases } = createPlan();

    tools.setActive("Phases");
    expect(tools.active).toBe("Phases");
    expect(tools.current).toBe(phases);

    tools.setActive(null);
    expect(tools.active).toBeNull();
  });

  it("has no tool on for a name it does not know", () => {
    const { tools } = createPlan();
    tools.setActive("Phases");

    tools.setActive("Nothing");

    expect(tools.active).toBeNull();
  });

  it("turns the tool that was on off when another is turned on", () => {
    const calls: string[] = [];
    const tool = (name: string): ITool => ({
      name,
      handleAction: () => false,
      activate: () => { calls.push(name + " on"); },
      deactivate: () => { calls.push(name + " off"); },
      refresh: () => undefined,
    });
    const tools = new ToolsManager();
    tools.register(tool("A"));
    tools.register(tool("B"));

    tools.setActive("A");
    tools.setActive("B");
    tools.setActive("B");
    tools.setActive(null);

    expect(calls).toEqual(["A on", "A off", "B on", "B off"]);
  });

  it("gives what happens on the timeline to the tool that is on only", () => {
    const { tools, holders } = createPlan();

    expect(tools.handleAction(doubleClick("0:10"))).toBe(false);

    tools.setActive("Phases");
    expect(tools.handleAction(doubleClick("0:10"))).toBe(true);
    expect(tools.handleAction(doubleClick("0:30"))).toBe(true);
    expect(holders.bossDownTime.getAll()).toHaveLength(1);
  });
});

describe("the Phases tool", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("waits for the start of a phase, then for its end", () => {
    const { tools, phases, holders } = createPlan();
    tools.setActive("Phases");
    expect(phases.state).toBe("start");

    tools.handleAction(doubleClick("1:00"));
    expect(phases.state).toBe("end");
    expect(holders.bossDownTime.getAll()).toHaveLength(0);

    tools.handleAction(doubleClick("1:30"));
    expect(phases.state).toBe("start");
    expect(holders.bossDownTime.getAll().map(d => [Utils.formatTime(d.start), Utils.formatTime(d.end)]))
      .toEqual([["01:00", "01:30"]]);
  });

  it("forgets a start without an end when it is turned off", () => {
    const { tools, phases, planArea, holders } = createPlan();
    tools.setActive("Phases");
    tools.handleAction(doubleClick("1:00"));
    expect(planArea.markers.size).toBe(1);

    tools.setActive(null);
    expect(planArea.markers.size).toBe(0);

    tools.setActive("Phases");
    expect(phases.state).toBe("start");
    tools.handleAction(doubleClick("2:00"));
    expect(holders.bossDownTime.getAll()).toHaveLength(0);
  });

  // Copy in the side panel turns Copy & Paste on. The marker of the phase being made stayed on
  // the timeline, and the next double click with Phases made a phase that started at it.
  it("puts its markers away when another tool takes over", () => {
    const { tools, phases, planArea, holders } = createPlan();
    tools.setActive("Phases");
    tools.handleAction(doubleClick("1:00"));

    tools.setActive("Copy & Paste");

    expect(planArea.markers.size).toBe(0);
    expect(phases.state).toBe("start");

    tools.setActive("Phases");
    tools.handleAction(doubleClick("2:00"));
    expect(holders.bossDownTime.getAll()).toHaveLength(0);
    expect(planArea.markers.size).toBe(1);
  });

  it("shows the markers of the phases the plan has while it is on", () => {
    const { tools, planArea } = createPlan();
    tools.setActive("Phases");
    tools.handleAction(doubleClick("1:00"));
    tools.handleAction(doubleClick("1:30"));
    tools.setActive(null);
    expect(planArea.markers.size).toBe(0);

    tools.setActive("Phases");

    expect(planArea.markers.size).toBe(2);
  });
});

describe("the Copy & Paste tool", () => {
  afterEach(() => {
    localStorage.clear();
  });

  const attack = (name: string, offset: string) => ({ name, offset, type: DamageType.Magical, tags: [] } as IBossAbility);
  const names = (plan: ReturnType<typeof createPlan>) =>
    plan.holders.bossAttacks.getAll().map(a => a.attack.name + "@" + Utils.formatTime(a.start)).sort();

  it("has nothing to paste until attacks are copied", () => {
    const plan = createPlan();
    plan.controller.attacks.addBossAttack("", attack("Raidwide", "0:10"));
    plan.controller.attacks.addBossAttack("", attack("Buster", "0:15"));

    expect(plan.copyPaste.count).toBe(0);
    expect(plan.copyPaste.state).toBe("empty");

    plan.controller.attacks.copy(plan.holders.bossAttacks.getAll().map(a => a.id));

    expect(plan.copyPaste.count).toBe(2);
    expect(plan.copyPaste.state).toBe("ready");
  });

  it("counts nothing for a clipboard it cannot read", () => {
    const plan = createPlan();

    localStorage.setItem("copypaste", "{not json");
    expect(plan.copyPaste.count).toBe(0);

    localStorage.setItem("copypaste", "\"text\"");
    expect(plan.copyPaste.count).toBe(0);
  });

  it("pastes the copied attacks where the boss row is double-clicked, keeping the time between them", () => {
    const plan = createPlan();
    plan.controller.attacks.addBossAttack("", attack("Raidwide", "0:10"));
    plan.controller.attacks.addBossAttack("", attack("Buster", "0:15"));
    plan.controller.attacks.copy(plan.holders.bossAttacks.getAll().map(a => a.id));
    plan.tools.setActive("Copy & Paste");

    expect(plan.tools.handleAction(doubleClick("1:00"))).toBe(true);

    expect(names(plan)).toEqual(["Buster@00:15", "Buster@01:05", "Raidwide@00:10", "Raidwide@01:00"]);
  });

  it("leaves a double click on the party's rows alone", () => {
    const plan = createPlan();
    plan.tools.setActive("Copy & Paste");

    expect(plan.tools.handleAction(doubleClick("1:00", "player"))).toBe(false);
  });
});

describe("the Stamp tool", () => {
  const attack = (name: string, offset: string) => ({ name, offset, type: DamageType.Magical, tags: [] } as IBossAbility);
  const names = (plan: ReturnType<typeof createPlan>) =>
    plan.holders.bossAttacks.getAll().map(a => a.attack.name + "@" + Utils.formatTime(a.start)).sort();

  /** What the attack palette keeps: the armed attack, let go when the tool is turned off. */
  function stampPlan() {
    const plan = createPlan();
    const source: StampSource & { armed: Stampable | null } = {
      armed: null,
      disarm() {
        this.armed = null;
      },
    };
    plan.tools.register(new StampTool(plan.controller.attacks, source));
    return { ...plan, source };
  }

  const known = (plan: ReturnType<typeof stampPlan>, name: string) =>
    knownAttacks(plan.holders.bossAttacks.getAll().map(a => a.attack)).find(k => k.name === name);

  it("adds the armed attack wherever the boss row is double-clicked, as often as it is", () => {
    const plan = stampPlan();
    plan.controller.attacks.addBossAttack("", attack("Raidwide", "0:10"));
    plan.source.armed = known(plan, "Raidwide");
    plan.tools.setActive("Stamp");

    expect(plan.tools.current.state).toBe("ready");
    expect(plan.tools.current.subject).toBe("Raidwide");
    expect(plan.tools.handleAction(doubleClick("1:00"))).toBe(true);
    expect(plan.tools.handleAction(doubleClick("2:30"))).toBe(true);

    expect(names(plan)).toEqual(["Raidwide@00:10", "Raidwide@01:00", "Raidwide@02:30"]);
  });

  it("adds the armed sequence whole, with its first attack where the boss row is double-clicked", () => {
    const plan = stampPlan();
    const [sequence] = knownSequences(
      [{ id: "s", name: "Opening", attacks: [{ at: 0, attack: { name: "Buster" } }, { at: 12, attack: { name: "Raidwide" } }] }],
      []
    );
    plan.source.armed = sequence;
    plan.tools.setActive("Stamp");

    expect(plan.tools.current.state).toBe("ready");
    expect(plan.tools.current.subject).toBe("Opening");
    expect(plan.tools.handleAction(doubleClick("1:00"))).toBe(true);
    expect(plan.tools.handleAction(doubleClick("3:00"))).toBe(true);

    expect(names(plan)).toEqual(["Buster@01:00", "Buster@03:00", "Raidwide@01:12", "Raidwide@03:12"]);
    // each place is one step to undo
    plan.controller.history.undo();
    expect(names(plan)).toEqual(["Buster@01:00", "Raidwide@01:12"]);
  });

  it("leaves the party's rows, and a double click with nothing armed, alone", () => {
    const plan = stampPlan();
    plan.controller.attacks.addBossAttack("", attack("Raidwide", "0:10"));
    plan.tools.setActive("Stamp");
    expect(plan.tools.current.state).toBe("empty");
    expect(plan.tools.handleAction(doubleClick("1:00"))).toBe(false);

    plan.source.armed = known(plan, "Raidwide");
    expect(plan.tools.handleAction(doubleClick("1:00", "player"))).toBe(false);

    expect(names(plan)).toEqual(["Raidwide@00:10"]);
  });

  it("lets go of the armed attack when it is turned off, or another tool is turned on", () => {
    const plan = stampPlan();
    plan.controller.attacks.addBossAttack("", attack("Raidwide", "0:10"));
    plan.source.armed = known(plan, "Raidwide");
    plan.tools.setActive("Stamp");

    plan.tools.setActive(null);
    expect(plan.source.armed).toBeNull();

    plan.source.armed = known(plan, "Raidwide");
    plan.tools.setActive("Stamp");
    plan.tools.setActive("Phases");
    expect(plan.source.armed).toBeNull();
  });
});
