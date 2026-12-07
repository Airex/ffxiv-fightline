import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";


export class SwitchTargetCommand extends Command {
  // the target execute replaced: prevTarget is what the client that made the command had
  private replaced: { value: string } = null;

  constructor(private prevTarget: string, private newTarget: string) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "switchTarget",
      params: {
        prevTarget: this.prevTarget,
        newTarget: this.newTarget
      }
    };
  }

  reverse(context: ICommandExecutionContext): void {
    context.holders.bossTargets.initialBossTarget = this.replaced ? this.replaced.value : this.prevTarget;
    context.update({ updateBossTargets: true });
  }

  execute(context: ICommandExecutionContext): void {
    this.replaced = { value: context.holders.bossTargets.initialBossTarget };
    context.holders.bossTargets.initialBossTarget = this.newTarget;
    context.update({ updateBossTargets: true });
  }
}
