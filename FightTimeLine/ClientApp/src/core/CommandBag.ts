import { Command, UndoRedoController } from "./UndoRedo";
import { CombinedCommand } from "./commands/CombinedCommand";

export class CommandBag {
  private commandsBag: Command[] = [];
  private commandStorage: UndoRedoController;

  constructor(commandStorage: UndoRedoController) {
    this.commandStorage = commandStorage;
  }

  push(command: Command): void {
    this.commandsBag.push(command);
  }

  evaluate(): void {
    // an empty command would still land on the undo stack, clear redo and be sent to the server
    if (!this.commandsBag.length) {
      return;
    }
    this.commandStorage.execute(new CombinedCommand(this.commandsBag));
    this.commandsBag = [];
  }

  clear(): void {
    this.commandsBag = [];
  }
}
