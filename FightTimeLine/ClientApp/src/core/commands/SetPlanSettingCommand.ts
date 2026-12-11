import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";

/**
 * The plan settings: stored with the plan, the same for everyone who follows it.
 * fromPrivateReport: something of the plan was imported from a report that is not public on
 * FFLogs, so sharing the plan asks first.
 */
export type PlanSetting = "shieldsCarryOver" | "fromPrivateReport";

/** Turns a plan setting on or off. */
export class SetPlanSettingCommand extends Command {
  // the value execute replaced: prev is what the client that made the command had
  private replaced: { value: boolean } = null;

  constructor(
    private setting: PlanSetting,
    private prev: boolean,
    private value: boolean,
    /** False for the defaults a new plan starts with: they are not something to undo. */
    private undoable = true
  ) {
    super();
  }

  get undoredo(): boolean {
    return this.undoable;
  }

  serialize(): ICommandData {
    return {
      name: "setPlanSetting",
      params: {
        setting: this.setting,
        prev: this.prev,
        value: this.value,
      },
    };
  }

  reverse(context: ICommandExecutionContext): void {
    context.holders[this.setting] = this.replaced ? this.replaced.value : this.prev;
  }

  execute(context: ICommandExecutionContext): void {
    this.replaced = { value: context.holders[this.setting] };
    context.holders[this.setting] = this.value;
  }
}
