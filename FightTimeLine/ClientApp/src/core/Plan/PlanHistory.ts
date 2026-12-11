import { EventEmitter } from "@angular/core";
import { IGameService } from "../../services/game.service-interface";
import { CommandBag } from "../CommandBag";
import { CommandFactory } from "../CommandFactory";
import { CombinedCommand } from "../commands/CombinedCommand";
import { IdGenerator } from "../Generators";
import { Holders } from "../Holders";
import * as M from "../Models";
import { PresenterManager } from "../PresentationManager";
import { Command, ICommandData, ILocalOp, IUpdateOptions, UndoRedoController } from "../UndoRedo";
import { drawnAsPoint } from "./drawnAsPoint";

export interface PlanHistoryDeps {
  idgen: IdGenerator;
  holders: Holders;
  gameService: IGameService;
  presenter: PresenterManager;
  data: M.IFightData;
  /** What a command asks to redraw once it ran. */
  update: (options: IUpdateOptions) => void;
  /** Redraws what depends on the whole plan, after undo and redo. */
  refresh: () => void;
}

/**
 * The commands that change the plan: run here, undone and redone here, sent to and received
 * from the other clients that follow the plan, and replayed when a saved plan is loaded.
 */
export class PlanHistory {
  /** A change made here, for the other clients that follow the fight. */
  readonly commandExecuted = new EventEmitter<ILocalOp>();
  readonly canUndoChanged = new EventEmitter<void>();
  readonly canRedoChanged = new EventEmitter<void>();
  /**
   * Something in the plan may have changed: a command here, undo, redo, a change of
   * another client, a load. For what is worked out from the whole plan, like warnings.
   */
  readonly planChanged = new EventEmitter<void>();
  /** Changes nobody saved yet. */
  hasChanges = false;

  private readonly storage: UndoRedoController;
  private readonly bag: CommandBag;
  private readonly factory = new CommandFactory();
  private readonly presenter: PresenterManager;
  private readonly refresh: () => void;

  constructor(deps: PlanHistoryDeps) {
    const { presenter, data } = deps;
    this.presenter = presenter;
    this.refresh = deps.refresh;
    this.storage = new UndoRedoController({
      idGen: deps.idgen,
      holders: deps.holders,
      jobRegistry: deps.gameService.jobRegistry,
      update: deps.update,
      presenter,
      ogcdAttacksAsPoints: (ability: M.IAbility) => drawnAsPoint(ability, presenter.view.ogcdAsPoints),
      verticalBossAttacks: () => presenter.view.verticalBossAttacks,
      isCompactView: () => presenter.view.compactView,
      highlightLoaded: () => presenter.view.highlightLoaded,
      addTags: (t: string[]) => presenter.addTags(t),
      addSources: (s: string) => presenter.addSource(s),
      boss: () => data.boss || null,
      setBoss: (boss: M.IBoss | null) => { data.boss = boss || undefined; },
    }, (d: ICommandData) => this.factory.createFromData(d, presenter.view));
    this.storage.changed.subscribe(() => {
      this.canRedoChanged.emit();
      this.canUndoChanged.emit();
      this.hasChanges = true;
      this.planChanged.emit();
    });
    this.storage.executed.subscribe((op: ILocalOp) => this.commandExecuted.emit(op));
    this.bag = new CommandBag(this.storage);
  }

  get canUndo(): boolean {
    return this.storage.canUndo();
  }

  get canRedo(): boolean {
    return this.storage.canRedo();
  }

  /** Runs the commands as one step to undo; `fireExecuted` false keeps it from the other clients. */
  execute(command: Command | Command[], fireExecuted: boolean = true): void {
    this.storage.execute(command, fireExecuted);
  }

  /** Runs the commands wrapped in one combined command. */
  combineAndExecute(commands: Command[]): void {
    this.storage.execute(new CombinedCommand(commands));
  }

  /** Keeps a command for the next `evaluate`, which runs all kept ones as one step to undo. */
  push(command: Command): void {
    this.bag.push(command);
  }

  evaluate(): void {
    this.bag.evaluate();
  }

  undo(): void {
    this.storage.undo();
    this.refresh();
  }

  redo(): void {
    this.storage.redo();
    this.refresh();
  }

  /** Forgets every step to undo and redo. */
  clear(): void {
    this.storage.clear();
  }

  /** While a fight is built, its commands are not sent to the other clients. */
  pauseSending(): void {
    this.storage.turnOffFireExecuted();
  }

  resumeSending(): void {
    this.storage.turnOnFireExecuted();
  }

  /**
   * Executes a command another client made while this one follows the fight.
   * Returns false for a command that cannot be executed here: "undo" and "redo"
   * of a client from before undo became a matter of each client. They mean
   * "take back the last command", and the last command is not the same one here.
   */
  applyRemote(data: ICommandData): boolean {
    if (!data) {
      return true;
    }
    if (data.name === "undo" || data.name === "redo") {
      return false;
    }
    const command = this.factory.createFromData(data, this.presenter.view);
    if (command) {
      this.storage.executeRemote(command);
      this.hasChanges = true;
      this.planChanged.emit();
    }
    return true;
  }

  /** Executes a command stored with the fight, as part of loading it. */
  replay(data: ICommandData): void {
    if (!data) {
      return;
    }
    if (data.name === "undo") {
      this.storage.replayUndo();
    } else if (data.name === "redo") {
      this.storage.replayRedo();
    } else {
      const command = this.factory.createFromData(data, this.presenter.view);
      if (command) {
        this.storage.execute(command, false);
        this.hasChanges = true;
      }
    }
  }
}
