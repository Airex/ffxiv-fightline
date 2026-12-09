import type { ICommandExecutionContext } from "./UndoRedo";

export interface ICommandData {
  name: string;
  params?: {
    [name: string]: any;
  };
  /** The editing session the command comes from. Set when the command is sent. */
  o?: string;
  /** Number of the command among those of its editing session. */
  n?: number;
}

export abstract class Command {
  abstract reverse(context: ICommandExecutionContext): void;
  abstract execute(context: ICommandExecutionContext): void;
  abstract serialize(): ICommandData;
  get undoredo(): boolean {
    return true;
  }
}
