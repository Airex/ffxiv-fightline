import { ITool } from "../../../core/ToolsManager";
import { activeTool, toolRows, TOOLS } from "./tools.model";

const tool = (name: string, state?: string, count?: number): ITool => ({
  name,
  state,
  count,
  handleAction: () => false,
  activate: () => undefined,
  deactivate: () => undefined,
  refresh: () => undefined,
});

describe("the tools of a plan", () => {
  it("has a name, a line and a next step of its own for each tool", () => {
    const keys = TOOLS.flatMap(t => [t.labelKey, t.hintKey, ...Object.values(t.steps), ...(t.idleHintKey ? [t.idleHintKey] : [])]);

    expect(new Set(keys).size).toBe(keys.length);
    expect(TOOLS.map(t => t.name)).toEqual(["Phases", "Copy & Paste", "Stamp"]);
  });

  // Stamp is turned on from the attack palette: a row of it could arm nothing
  it("does not list a tool that is turned on from somewhere else", () => {
    const rows = toolRows([tool("Phases", "start"), tool("Stamp", "empty")]);

    expect(rows.map(r => r.name)).toEqual(["Phases"]);
  });

  it("lists the tools with what they are for", () => {
    const rows = toolRows([tool("Phases", "start"), tool("Copy & Paste", "ready", 3)]);

    expect(rows).toEqual([
      {
        name: "Phases", id: "phases", idle: false, count: 0,
        labelKey: "fightline.toolbar.tools.phases._", hintKey: "fightline.toolbar.tools.phases.hint"
      },
      {
        name: "Copy & Paste", id: "copyPaste", idle: false, count: 3,
        labelKey: "fightline.toolbar.tools.copyPaste._", hintKey: "fightline.toolbar.tools.copyPaste.hint"
      },
    ]);
  });

  // with nothing copied the tool only swallowed the double clicks on the boss row
  it("says how to copy when Copy & Paste has nothing to paste", () => {
    const [row] = toolRows([tool("Copy & Paste", "empty", 0)]);

    expect(row.idle).toBe(true);
    expect(row.hintKey).toBe("fightline.toolbar.tools.copyPaste.idle");
  });

  it("shows a tool the site has no text for by its own name", () => {
    expect(toolRows([tool("Sticky Attacks")])).toEqual([
      { name: "Sticky Attacks", id: null, labelKey: "Sticky Attacks", hintKey: null, idle: false, count: 0 },
    ]);
  });
});

describe("the tool that is on", () => {
  it("is none when no tool is on", () => {
    expect(activeTool(null)).toBeNull();
    expect(activeTool(undefined)).toBeNull();
  });

  it("says the next step by the state of the tool", () => {
    expect(activeTool(tool("Phases", "start"))).toMatchObject({
      id: "phases", labelKey: "fightline.toolbar.tools.phases._", stepKey: "fightline.toolbar.tools.phases.start"
    });
    expect(activeTool(tool("Phases", "end"))!.stepKey).toBe("fightline.toolbar.tools.phases.end");
  });

  it("tells how many attacks are copied, or that none is", () => {
    expect(activeTool(tool("Copy & Paste", "ready", 2))).toMatchObject({
      id: "copyPaste", stepKey: "fightline.toolbar.tools.copyPaste.ready", count: 2
    });
    expect(activeTool(tool("Copy & Paste", "empty", 0))!.stepKey).toBe("fightline.toolbar.tools.copyPaste.empty");
  });

  it("has no next step for a state or a tool the site has no text for", () => {
    expect(activeTool(tool("Phases", "elsewhere"))!.stepKey).toBeNull();
    expect(activeTool(tool("Phases"))!.stepKey).toBeNull();
    expect(activeTool(tool("Sticky Attacks", "start"))).toEqual({
      name: "Sticky Attacks", id: null, labelKey: "Sticky Attacks", stepKey: null, count: 0, subject: ""
    });
  });

  it("names the attack that Stamp adds", () => {
    expect(activeTool({ ...tool("Stamp", "ready"), subject: "Akh Morn" })).toMatchObject({
      id: "stamp", stepKey: "fightline.toolbar.tools.stamp.ready", subject: "Akh Morn"
    });
    expect(activeTool(tool("Stamp", "empty"))!.stepKey).toBeNull();
  });
});
