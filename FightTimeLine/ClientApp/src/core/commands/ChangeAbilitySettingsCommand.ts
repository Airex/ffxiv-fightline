import { calculateDuration } from "../Durations/functions";
import { ISettingData } from "../Models";
import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";

export class ChangeAbilitySettingsCommand extends Command {
  private prevSettings: string;

  serialize(): ICommandData {
    return {
      name: "changeAbilitySettings",
      params: {
        id: this.id,
        newSettings: this.newSettings
      }
    };
  }

  constructor(private id: string, private newSettings: any) {
    super();
    this.newSettings = JSON.stringify(newSettings);
  }

  reverse(context: ICommandExecutionContext): void {
    this.apply(context, JSON.parse(this.prevSettings));
  }

  execute(context: ICommandExecutionContext): void {
    const item = context.holders.itemUsages.get(this.id);
    this.prevSettings = JSON.stringify(item.settings);
    let settings = JSON.parse(this.newSettings);
    if (typeof settings === "string") {
      settings = JSON.parse(settings);
    }
    this.apply(context, settings);
  }

  private apply(context: ICommandExecutionContext, settings: ISettingData[]): void {
    const item = context.holders.itemUsages.get(this.id);
    item.settings = settings;
    // the tooltip tells the note and when the effect ends
    item.applyData({});
    context.holders.itemUsages.update([item]);

    context.update({
      abilityChanged: item.ability,
      // of the full duration: a use ended by hand may run its full time again
      updateBossAttacks: context.holders.bossAttacks.getAffectedAttacks(item.start, calculateDuration(item.ability.ability)),
      updateBossTargets: true,
    });
  }
}
