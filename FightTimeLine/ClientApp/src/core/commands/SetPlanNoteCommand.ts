import { readPlanNote } from "../PlanNotes";
import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";

/** Puts this text in place of the plan's notes; an empty one removes them. */
export class SetPlanNoteCommand extends Command {
  // the text execute replaced: prev is what the client that made the command had
  private replaced: { value: string } = null;

  constructor(
    private prev: string,
    private value: string
  ) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "setPlanNote",
      params: { prev: this.prev, value: this.value },
    };
  }

  reverse(context: ICommandExecutionContext): void {
    context.holders.note = this.replaced ? this.replaced.value : readPlanNote(this.prev);
  }

  execute(context: ICommandExecutionContext): void {
    this.replaced = { value: context.holders.note };
    context.holders.note = readPlanNote(this.value);
  }
}
