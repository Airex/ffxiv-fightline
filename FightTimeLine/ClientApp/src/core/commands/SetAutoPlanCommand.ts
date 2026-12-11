import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";
import { AutoPlanPlanData, normalizePlanData } from "../Survival/AutoPlanSettings";

/**
 * Sets the settings the plan was last auto-planned with (null for none). It goes in the same
 * step as the uses auto-plan adds, so undoing that step puts back the settings too.
 */
export class SetAutoPlanCommand extends Command {
  // the value execute replaced: prev is what the client that made the command had
  private replaced: { value: AutoPlanPlanData | null } = null;

  constructor(
    private prev: AutoPlanPlanData | null,
    private value: AutoPlanPlanData | null
  ) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "setAutoPlan",
      params: { prev: this.prev, value: this.value },
    };
  }

  reverse(context: ICommandExecutionContext): void {
    context.holders.autoPlan = this.replaced ? this.replaced.value : normalizePlanData(this.prev);
  }

  execute(context: ICommandExecutionContext): void {
    this.replaced = { value: context.holders.autoPlan ?? null };
    context.holders.autoPlan = normalizePlanData(this.value);
  }
}
