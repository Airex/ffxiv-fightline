import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { ITool } from "../../../core/ToolsManager";

/** What the site says about a tool of the tools manager. */
export interface ToolInfo {
  /** The name the tool has in the tools manager, and is turned on by. */
  name: string;
  id: "phases" | "copyPaste" | "stamp";
  labelKey: string;
  /** What the tool is for, in the list of tools. */
  hintKey: string;
  /** Not in the list of tools: it is turned on from somewhere else, as Stamp from the attack palette. */
  unlisted?: boolean;
  /** What to do next while the tool is on, by the state the tool is in. */
  steps: Readonly<Record<string, string>>;
  /** The state in which the tool has nothing to work with: it cannot be turned on then. */
  idleState?: string;
  /** How to give it something to work with. */
  idleHintKey?: string;
}

export const TOOLS: readonly ToolInfo[] = [
  {
    name: "Phases",
    id: "phases",
    labelKey: marker("fightline.toolbar.tools.phases._"),
    hintKey: marker("fightline.toolbar.tools.phases.hint"),
    steps: {
      start: marker("fightline.toolbar.tools.phases.start"),
      end: marker("fightline.toolbar.tools.phases.end"),
    },
  },
  {
    name: "Copy & Paste",
    id: "copyPaste",
    labelKey: marker("fightline.toolbar.tools.copyPaste._"),
    hintKey: marker("fightline.toolbar.tools.copyPaste.hint"),
    steps: {
      ready: marker("fightline.toolbar.tools.copyPaste.ready"),
      empty: marker("fightline.toolbar.tools.copyPaste.empty"),
    },
    idleState: "empty",
    idleHintKey: marker("fightline.toolbar.tools.copyPaste.idle"),
  },
  {
    name: "Stamp",
    id: "stamp",
    labelKey: marker("fightline.toolbar.tools.stamp._"),
    hintKey: marker("fightline.toolbar.tools.stamp.hint"),
    steps: {
      ready: marker("fightline.toolbar.tools.stamp.ready"),
    },
    // an attack is armed in the attack palette: the list of tools opens the palette instead
    unlisted: true,
  },
];

const infoOf = (tool: ITool, infos: readonly ToolInfo[]): ToolInfo | undefined => infos.find(i => i.name === tool.name);

/** A tool in the list of tools. */
export interface ToolRow {
  name: string;
  /** Which picture the tool has. Null for a tool the site has nothing to say about. */
  id: ToolInfo["id"] | null;
  /** The key of its name. For a tool the site has no text for, its own name. */
  labelKey: string;
  /** The key of the line under the name, or null without one. */
  hintKey: string | null;
  /** It has nothing to work with now: the line says how to change that. */
  idle: boolean;
  count: number;
}

export function toolRows(tools: readonly ITool[], infos: readonly ToolInfo[] = TOOLS): ToolRow[] {
  return tools.filter(tool => !infoOf(tool, infos)?.unlisted).map(tool => {
    const info = infoOf(tool, infos);
    const idle = !!info?.idleState && tool.state === info.idleState;
    return {
      name: tool.name,
      id: info ? info.id : null,
      labelKey: info ? info.labelKey : tool.name,
      hintKey: info ? (idle && info.idleHintKey) || info.hintKey : null,
      idle,
      count: tool.count || 0,
    };
  });
}

/** The tool that is on, as the top bar shows it. */
export interface ActiveTool {
  name: string;
  id: ToolInfo["id"] | null;
  labelKey: string;
  /** The key of what to do next, or null when the site has no text for the state of the tool. */
  stepKey: string | null;
  count: number;
  /** The name of what the tool works with, for the text of what to do next: the attack that is stamped. */
  subject: string;
}

export function activeTool(tool: ITool | null | undefined, infos: readonly ToolInfo[] = TOOLS): ActiveTool | null {
  if (!tool) {
    return null;
  }
  const info = infoOf(tool, infos);
  return {
    name: tool.name,
    id: info ? info.id : null,
    labelKey: info ? info.labelKey : tool.name,
    stepKey: (info && tool.state && info.steps[tool.state]) || null,
    count: tool.count || 0,
    subject: tool.subject || "",
  };
}
