import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import type { PlanSetting } from "../../../core/commands/SetPlanSettingCommand";

/** A plan setting the Calculation panel offers as a switch. */
export interface PlanSettingOption {
  key: PlanSetting;
  labelKey: string;
  /** One line on what the setting changes. */
  hintKey: string;
}

/**
 * Every plan setting, in the order of the panel. They change how the plan is worked out,
 * not how it is drawn, and are kept with the plan: the same for everyone who opens it.
 */
export const PLAN_SETTINGS: readonly PlanSettingOption[] = [
  {
    key: "shieldsCarryOver",
    labelKey: marker("fightline.toolbar.calculation.shieldsCarryOver"),
    hintKey: marker("fightline.toolbar.calculation.hint.shieldsCarryOver"),
  },
];

