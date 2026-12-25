import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";

/** Turns "Checkpoint when this phase ends" of a phase on or off. */
export class ChangeDowntimeCheckpointCommand extends Command {
  private prevCheckpoint: boolean;

  constructor(private id: string, private checkpoint: boolean) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "changeDowntimeCheckpoint",
      params: {
        id: this.id,
        checkpoint: this.checkpoint,
      },
    };
  }

  reverse(context: ICommandExecutionContext): void {
    this.set(context, this.prevCheckpoint);
  }

  execute(context: ICommandExecutionContext): void {
    this.prevCheckpoint = context.holders.bossDownTime.get(this.id).checkpoint;
    this.set(context, this.checkpoint);
  }

  private set(context: ICommandExecutionContext, checkpoint: boolean): void {
    const value = context.holders.bossDownTime.get(this.id);
    value.applyData({ checkpoint });
    context.holders.bossDownTime.update([value]);
    context.update({ updateDowntimeMarkers: true });
  }
}
