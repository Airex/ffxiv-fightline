import { Action, ICustomTimeActions } from "../pages/fightline/planArea/planArea.component";
import { FightTimeLineController } from "./FightTimeLineController";
import { v4 } from "uuid";

export interface ITool {
  /** The name the tool is turned on by. What the site shows for it is translated from this name. */
  name: string;
  /** Where the tool is in what it does. The top bar tells the next step by it. */
  readonly state?: string;
  /** How many things the tool has to work with, if it counts any: the copied attacks. */
  readonly count?: number;
  handleAction(action: Action): boolean;
  activate(): void;
  deactivate(): void;
  refresh(): void;
}

export class DowntimeTool implements ITool {

  constructor(
    private planArea: ICustomTimeActions,
    private fightLineController: FightTimeLineController) {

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
      this.fightLineController.downtimes.addDownTime({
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
    const data = this.fightLineController.downtimes.getBossDownTimeMarkers();
    if (isInBossDownTimeMode) {
      for (const d of data) {
        this.downtimeMarkers.push(d.map.startId, d.map.endId);
        this.planArea.addBossCustomTime(d.map.startId, d.start);
        this.planArea.addBossCustomTime(d.map.endId, d.end);
      }
    }
  }

  toggle(isInBossDownTimeMode: boolean): void {
    const data = this.fightLineController.downtimes.getBossDownTimeMarkers();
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

export class StickyAttacksTool implements ITool {

  constructor(
    private fightLineController: FightTimeLineController
  ) {

  }

  name = "Sticky Attacks";

  handleAction(action: Action): boolean {
    return false;
  }

  activate(): void {
    //    this.fightLineController.updateTools({
    //      copypaste: false,
    //      downtime: false,
    //      stickyAttacks: true
    //    });
  }

  deactivate(): void {
    //    this.fightLineController.updateTools({
    //      copypaste: false,
    //      downtime: false,
    //      stickyAttacks: false
    //    });
  }

  refresh(): void {

  }
}

export class CopyPasteTool implements ITool {

  constructor(
    private fightLineController: FightTimeLineController
  ) {

  }

  name = "Copy & Paste";

  /** How many boss attacks are copied. */
  get count(): number {
    return this.fightLineController.attacks.copiedAttacks;
  }

  /** `empty` while there is nothing to paste. */
  get state(): "empty" | "ready" {
    return this.count > 0 ? "ready" : "empty";
  }

  handleAction(action: Action): boolean {
    if (action.source === "boss" && action.name === "doubleClickEmpty") {
      this.fightLineController.attacks.paste(new Date(action.payload.time));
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
