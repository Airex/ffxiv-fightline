import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";
import { IBoss } from "../Models";
import { bossInfo } from "../Collab/SyncState";

/**
 * Sets the boss template of the plan. It goes with the commands that load the template's
 * attacks, so an undo takes back both: saving the template after the undo would otherwise
 * write the old attacks over the template that was loaded.
 */
export class SetBossCommand extends Command {
  private previous: IBoss | null = null;

  constructor(private boss: IBoss | null) {
    super();
  }

  reverse(context: ICommandExecutionContext): void {
    context.setBoss(this.previous);
  }

  execute(context: ICommandExecutionContext): void {
    this.previous = context.boss();
    context.setBoss(this.boss);
  }

  serialize(): ICommandData {
    return {
      name: "setBoss",
      params: {
        boss: bossInfo(this.boss)
      }
    };
  }
}
