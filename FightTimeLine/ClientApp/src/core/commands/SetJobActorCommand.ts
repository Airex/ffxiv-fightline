import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";

/** Gives a job of the plan another player's name, as a saved party does when it replaces the party. */
export class SetJobActorCommand extends Command {
  private prevName: string;

  constructor(private id: string, private actorName: string) {
    super();
  }

  reverse(context: ICommandExecutionContext): void {
    context.holders.jobs.get(this.id)?.setActorName(this.prevName);
    context.update({ updateFilters: true });
  }

  execute(context: ICommandExecutionContext): void {
    const map = context.holders.jobs.get(this.id);
    if (!map) {
      return;
    }
    this.prevName = map.actorName;
    map.setActorName(this.actorName);
    context.update({ updateFilters: true });
  }

  serialize(): ICommandData {
    return {
      name: "setJobActor",
      params: {
        id: this.id,
        actorName: this.actorName,
      },
    };
  }
}
