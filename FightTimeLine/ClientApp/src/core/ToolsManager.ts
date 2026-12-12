import { Action, ICustomTimeActions } from "../pages/fightline/planArea/planArea.component";
import { isKnownSequence, Stampable } from "./AttackSequences";
import { BossAttackEditor } from "./Plan/BossAttackEditor";
import { DowntimeEditor } from "./Plan/DowntimeEditor";
import { v4 } from "uuid";

export interface ITool {
  /** The name the tool is turned on by. What the site shows for it is translated from this name. */
  name: string;
  /** Where the tool is in what it does. The top bar tells the next step by it. */
  readonly state?: string;
  /** How many things the tool has to work with, if it counts any: the copied attacks. */
  readonly count?: number;
  /** What the tool works with, if it has a name: the attack that is stamped. */
  readonly subject?: string;
  handleAction(action: Action): boolean;
  activate(): void;
  deactivate(): void;
  refresh(): void;
}

export class DowntimeTool implements ITool {

  constructor(
    private planArea: ICustomTimeActions,
    private downtimes: DowntimeEditor) {

  }
  private downTimeData = { start: null as Date, startId: null as string };
  private downtimeMarkers = new Array<string>();
  private isInBossDownTimeMode = false;

  name = "Phases";

  /** `start` until the start of a phase is set, then `end` until its end is. */
  get state(): "start" | "end" {
    return this.downTimeData.start == null ? "start" : "end";
  }

  registerPoint(date: Date) {
    const id = v4();
    this.downtimeMarkers.push(id);
    if (this.downTimeData.start == null) {
      this.downTimeData.start = date;
      this.downTimeData.startId = id;
      this.planArea.addBossCustomTime(id, date);
    } else {
      this.planArea.addBossCustomTime(id, date);
      this.downtimes.addDownTime({
        start: this.downTimeData.start,
        startId: this.downTimeData.startId,
        end: date,
        endId: id
      }, null);
      this.downTimeData = { start: null, startId: null };
    }
  }

  modeChanged(isInBossDownTimeMode: boolean): void {
    this.downtimeMarkers.forEach((it) => this.planArea.removeBossCustomTime(it));
    this.downtimeMarkers = [];
    const data = this.downtimes.getBossDownTimeMarkers();
    if (isInBossDownTimeMode) {
      for (const d of data) {
        this.downtimeMarkers.push(d.map.startId, d.map.endId);
        this.planArea.addBossCustomTime(d.map.startId, d.start);
        this.planArea.addBossCustomTime(d.map.endId, d.end);
      }
    }
  }

  toggle(isInBossDownTimeMode: boolean): void {
    const data = this.downtimes.getBossDownTimeMarkers();
    if (isInBossDownTimeMode) {
      for (const d of data) {
        this.downtimeMarkers.push(d.map.startId, d.map.endId);
        this.planArea.addBossCustomTime(d.map.startId, d.start);
        this.planArea.addBossCustomTime(d.map.endId, d.end);
      }
    } else {
      this.downtimeMarkers.forEach((it) => this.planArea.removeBossCustomTime(it));
      this.downTimeData = { start: null, startId: null };
      this.downtimeMarkers = [];
    }
  }


  handleAction(action: Action): boolean {
    if (action.name === "doubleClickEmpty") {
      if (this.isInBossDownTimeMode) {
        this.registerPoint(new Date(action.payload.time));
        return true;
      }
    }
    return false;
  }


  activate(): void {
    this.isInBossDownTimeMode = true;
    this.toggle(this.isInBossDownTimeMode);
  }

  deactivate(): void {
    this.isInBossDownTimeMode = false;
    this.toggle(this.isInBossDownTimeMode);
  }

  refresh(): void {
    this.modeChanged(this.isInBossDownTimeMode);
  }
}

export class CopyPasteTool implements ITool {

  constructor(
    private attacks: BossAttackEditor
  ) {

  }

  name = "Copy & Paste";

  /** How many boss attacks are copied. */
  get count(): number {
    return this.attacks.copiedAttacks;
  }

  /** `empty` while there is nothing to paste. */
  get state(): "empty" | "ready" {
    return this.count > 0 ? "ready" : "empty";
  }

  handleAction(action: Action): boolean {
    if (action.source === "boss" && action.name === "doubleClickEmpty") {
      this.attacks.paste(new Date(action.payload.time));
      return true;
    }
    return false;
  }

  activate(): void {

  }

  deactivate(): void {


  }

  refresh(): void {

  }
}

/**
 * The attack the Stamp tool adds. It is kept apart from the tool: the attack palette arms it
 * and shows which one is armed, and the tool lets go of it when it is turned off.
 */
export interface StampSource {
  readonly armed: Stampable | null;
  disarm(): void;
}

/**
 * Stamps a known attack on the boss row: while it is on, a double click on an empty spot adds
 * another one of the armed attack there, or the armed sequence with its first attack there. It
 * is turned on from the attack palette.
 */
export class StampTool implements ITool {
  constructor(
    private attacks: BossAttackEditor,
    private source: StampSource
  ) {}

  name = "Stamp";

  /** `empty` while no attack is armed. */
  get state(): "empty" | "ready" {
    return this.source.armed ? "ready" : "empty";
  }

  get subject(): string | undefined {
    return this.source.armed?.name;
  }

  handleAction(action: Action): boolean {
    const armed = this.source.armed;
    if (armed && action.source === "boss" && action.name === "doubleClickEmpty") {
      const time = new Date(action.payload.time);
      if (isKnownSequence(armed)) {
        this.attacks.stampSequence(armed.sequence, time);
      } else {
        this.attacks.stampAttack(armed, time);
      }
      return true;
    }
    return false;
  }

  activate(): void {}

  /** Done, Esc or another tool: no attack stays armed. */
  deactivate(): void {
    this.source.disarm();
  }

  refresh(): void {}
}

export class ToolsManager {
  private tools: ITool[] = [];
  private activeTool: ITool;

  register(tool: ITool) {
    this.tools.push(tool);
  }

  /** Turns the tool of the name on, and the one that was on off. Without a name no tool is on. */
  setActive(name: string | null) {
    const next = name ? this.tools.find(t => t.name === name) || null : null;
    if (next === this.activeTool) {
      return;
    }
    // the tool that was on puts away what it drew: copying an attack while phases were being
    // marked used to leave their markers on the timeline, and the next phase started at one
    if (this.activeTool) {
      this.activeTool.deactivate();
    }
    this.activeTool = next;
    if (next) {
      next.activate();
    }
  }

  get active(): string {
    return this.activeTool && this.activeTool.name || null;
  }

  /** The tool that is on, if any. */
  get current(): ITool | null {
    return this.activeTool || null;
  }

  get all(): readonly ITool[] {
    return this.tools;
  }

  get toolNames(): string[] {
    return this.tools.map(t => t.name);
  }

  handleAction(action: Action): boolean {
    return !!this.activeTool && this.activeTool.handleAction(action);

  }

  refresh(): void {
    if (this.activeTool) {
      this.activeTool.refresh();
    }
  }
}
