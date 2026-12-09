import { Command, ICommandData } from "../Command";
import type { ICommandExecutionContext } from "../UndoRedo";


export class CombinedCommand extends Command {
  serialize(): ICommandData {
    return {
      name: "combined",
      params: {
        commands: this.actions.map((it) => it.serialize())
      }
    };
  }

  private actions: Command[];
  // which of the actions were executed: only those are there to take back
  private done: boolean[] = [];

  constructor(actions: Command[]) {
    super();
    // callers pass "condition && command"; a command of a newer version is not known here
    this.actions = actions.filter((it) => !!it);
  }

  reverse(context: ICommandExecutionContext): void {
    for (let i = this.actions.length - 1; i >= 0; i--) {
      if (this.done[i] === false) {
        continue;
      }
      try {
        this.actions[i].reverse(context);
      } catch (error) {
        console.error(error);
      }
    }
  }

  /**
   * An action that fails does not stop the others. Clients that share a fight execute
   * the same commands on the same fight: an action fails for all or for none of them,
   * for example removing what somebody else removed a moment before. Stopping there
   * would lose the rest of what was asked for.
   */
  execute(context: ICommandExecutionContext): void {
    this.done = this.actions.map((it: Command) => {
      try {
        it.execute(context);
        return true;
      } catch (error) {
        console.error(error);
        return false;
      }
    });
  }

}
