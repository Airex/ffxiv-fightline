import { EventEmitter } from "@angular/core";
import { IdGenerator } from "./Generators";
import { IAbility, IBoss, IPresenterData } from "./Models";
import * as Jobregistryserviceinterface from "../services/jobregistry.service-interface";
import * as Holders from "./Holders";
import * as Index from "./Maps/index";
import { CombinedCommand } from "./commands/CombinedCommand";
import { Command, ICommandData } from "./Command";

// Command lives in its own file: CombinedCommand extends it and is imported here, and with both
// in this file whichever loaded first found the other undefined ("Class extends value undefined").
export { Command };
export type { ICommandData };
import { captureSyncState, diffSyncState, jobOrder } from "./Collab/SyncState";

export interface ICommandExecutionContext {
  idGen: IdGenerator;
  holders: Holders.Holders;
  jobRegistry: Jobregistryserviceinterface.IJobRegistryService;
  presenter: IPresenterData;
  update: (options: IUpdateOptions) => void;
  ogcdAttacksAsPoints: (ability: IAbility) => boolean;
  verticalBossAttacks: () => boolean;
  isCompactView: () => boolean;
  highlightLoaded: () => boolean;
  addTags: (t: string[]) => void;
  addSources: (s: string) => void;
  /** The boss template the plan was loaded from, if any. */
  boss: () => IBoss | null;
  setBoss: (boss: IBoss | null) => void;
}

export interface IUpdateOptions {
  abilityChanged?: Index.AbilityMap;
  updateIntersectedWithBossAttackAtDate?: Date | null;
  updateBossAttacks?: string[] | boolean;
  updateBossTargets?: boolean;
  updateDowntimeMarkers?: boolean;
  updateFilters?: boolean;
}

/**
 * A change made on this client that the other clients of the fight have to get.
 *
 * The others apply `data`, in the order the server stored the changes of all clients.
 * This client has applied its change before the server gave it a place in that order.
 * When a change of another client turns out to come first, the changes made here
 * are taken back, that one is applied, and they are applied again on top of it:
 * every client then went through the same changes in the same order.
 */
export interface ILocalOp {
  /** What the other clients execute. */
  readonly data: ICommandData;
  /** Takes the change back. Called when it is the last change applied here. */
  rollback(): void;
  /** Applies `data` as another client does. Called after a rollback. */
  reapply(): void;
}

/** A command on the undo or redo stack. */
interface IStackEntry {
  /** Null when the command had no effect any more as it was applied again. */
  command: Command | null;
}

/** Whether the command, or one it combines, sets the order of the jobs. */
function setsJobOrder(data: ICommandData | null | undefined): boolean {
  if (!data) {
    return false;
  }
  if (data.name === "setJobOrder") {
    return true;
  }
  return data.name === "combined" && Array.isArray(data.params?.commands) && data.params.commands.some(setsJobOrder);
}

export class UndoRedoController {
  private undoCommands = new Array<IStackEntry>();
  private redoCommands = new Array<IStackEntry>();
  private context: ICommandExecutionContext;

  public changed = new EventEmitter<void>();
  public executed = new EventEmitter<ILocalOp>();
  private fireExecuted = true;

  public turnOnFireExecuted() {
    this.fireExecuted = true;
  }

  public turnOffFireExecuted() {
    this.fireExecuted = false;
  }

  /**
   * @param createCommand builds a command from what `serialize` gave, the way
   * a client that receives the command does
   */
  constructor(
    context: ICommandExecutionContext,
    private createCommand: (data: ICommandData) => Command | null
  ) {
    this.context = context;
  }

  /**
   * Executes a command made on this client: it can be undone here.
   */
  public execute(cmd: Command | Command[], fireExecuted: boolean = true) {
    const command = Array.isArray(cmd) ? new CombinedCommand(cmd) : cmd;

    try {
      command.execute(this.getContext());
    } catch (error) {
      console.error(error);
      return;
    }

    let entry: IStackEntry = null;
    if (command.undoredo) {
      entry = { command };
      this.undoCommands.push(entry);
      this.redoCommands = new Array<IStackEntry>();
      this.changed.emit();
    }

    if (fireExecuted && this.fireExecuted) {
      this.fire(() =>
        this.createOp(
          command.serialize(),
          () => command.reverse(this.getContext()),
          entry
        )
      );
    }
  }

  /**
   * Executes a command another client made. It is not for this client to undo.
   * Returns false when the command failed.
   */
  public executeRemote(command: Command): boolean {
    try {
      command.execute(this.getContext());
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  public clear() {
    this.undoCommands = new Array<IStackEntry>();
    this.redoCommands = new Array<IStackEntry>();
    this.changed.emit();
  }

  /**
   * Takes back the last command made on this client that is not taken back yet.
   *
   * The other clients are not told "undo": their history is another one. They get
   * the commands that make the same change to the fight as the undo made here.
   */
  public undo(): void {
    const entry = this.take(this.undoCommands);
    if (!entry) { return; }

    const context = this.getContext();
    const fire = this.fireExecuted;
    const before = fire ? captureSyncState(context.holders, context.boss()) : null;
    // Each client keeps its own order of the rows; an undo puts the others' rows back only when
    // what it takes back set the order (a restore of a version), so that they have it as before
    const orderBefore = fire && setsJobOrder(entry.command?.serialize()) ? jobOrder(context.holders) : null;

    let reversed = true;
    try {
      entry.command.reverse(context);
    } catch (error) {
      // e.g. what the command changed was removed by another client
      console.error(error);
      reversed = false;
    }
    if (reversed) {
      this.redoCommands.push(entry);
    }
    this.changed.emit();

    if (!fire) { return; }

    this.fire(() => {
      const after = captureSyncState(context.holders, context.boss());
      const forward = diffSyncState(before, after);
      const backward = diffSyncState(after, before);
      // last, once every job is there
      const orderAfter = orderBefore ? jobOrder(context.holders) : null;
      // a job put in another's place (Change job) comes last for the others, though the order here is the same
      const added = forward.some((c) => c.name === "addJob");
      if (orderBefore && (added || orderAfter.join() !== orderBefore.join())) {
        forward.push({ name: "setJobOrder", params: { ids: orderAfter } });
        backward.push({ name: "setJobOrder", params: { ids: orderBefore } });
      }
      if (!forward.length) { return null; }
      return this.createOp(
        { name: "combined", params: { commands: forward } },
        () => this.run({ name: "combined", params: { commands: backward } }),
        null
      );
    });
  }

  /**
   * Executes again the last command taken back on this client.
   */
  public redo(): void {
    const entry = this.take(this.redoCommands);
    if (!entry) { return; }

    const command = entry.command;
    try {
      command.execute(this.getContext());
    } catch (error) {
      console.error(error);
      this.changed.emit();
      return;
    }
    this.undoCommands.push(entry);
    this.changed.emit();

    if (this.fireExecuted) {
      this.fire(() =>
        this.createOp(
          command.serialize(),
          () => command.reverse(this.getContext()),
          entry
        )
      );
    }
  }

  /**
   * An "undo" as fights stored it before undo became a matter of each client:
   * takes back the last command executed, whoever made it. Only for loading such a fight.
   */
  public replayUndo(): void {
    const entry = this.take(this.undoCommands);
    if (!entry) { return; }
    try {
      entry.command.reverse(this.getContext());
      this.redoCommands.push(entry);
    } catch (error) {
      console.error(error);
    }
    this.changed.emit();
  }

  /** A "redo" as fights stored it. See replayUndo. */
  public replayRedo(): void {
    const entry = this.take(this.redoCommands);
    if (!entry) { return; }
    try {
      entry.command.execute(this.getContext());
      this.undoCommands.push(entry);
    } catch (error) {
      console.error(error);
    }
    this.changed.emit();
  }

  private getContext(): ICommandExecutionContext {
    return this.context;
  }

  public canUndo(): boolean {
    return this.undoCommands.some((entry) => !!entry.command);
  }

  public canRedo(): boolean {
    return this.redoCommands.some((entry) => !!entry.command);
  }

  /** The last command of the stack that still has an effect. */
  private take(stack: IStackEntry[]): IStackEntry | null {
    while (stack.length) {
      const entry = stack.pop();
      if (entry.command) {
        return entry;
      }
    }
    return null;
  }

  private run(data: ICommandData): void {
    const command = this.createCommand(data);
    if (command) {
      command.execute(this.getContext());
    }
  }

  private createOp(
    data: ICommandData,
    rollback: () => void,
    entry: IStackEntry | null
  ): ILocalOp {
    const op = {
      data,
      rollback,
      reapply: () => {
        // until it is executed again the change is not there
        op.rollback = () => {};
        if (entry) {
          entry.command = null;
        }
        const command = this.createCommand(data);
        if (!command) { return; }
        // When this throws the command does not fit the fight any more. It fails
        // the same way on the other clients.
        command.execute(this.getContext());
        op.rollback = () => command.reverse(this.getContext());
        if (entry) {
          entry.command = command;
        }
      },
    };
    return op;
  }

  /** The command is executed here whatever happens to telling the others about it. */
  private fire(create: () => ILocalOp | null): void {
    try {
      const op = create();
      if (op) {
        this.executed.emit(op);
      }
    } catch (error) {
      console.error(error);
    }
  }
}
