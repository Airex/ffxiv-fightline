import { IGameService } from "../../services/game.service-interface";
import { SettingsService } from "../../services/SettingsService";
import { IdGenerator } from "../Generators";
import { Holders } from "../Holders";
import * as M from "../Models";
import { PresenterManager } from "../PresentationManager";
import type { PlanHistory } from "./PlanHistory";

/** The dialogs the plan opens: the page that shows the plan gives them. */
export interface IDialogs {
  openBossAttackAddDialog: (
    bossAbility: M.IBossAbility | {},
    callBack: (b: {
      updateAllWithSameName: boolean;
      data: M.IBossAbility;
    }) => void
  ) => void;
}

/**
 * What every part of the plan's controller works with. FightTimeLineController makes one
 * and gives it to each part: the parts share it and do not make their own.
 */
export interface PlanContext {
  readonly idgen: IdGenerator;
  readonly holders: Holders;
  readonly gameService: IGameService;
  readonly settingsService: SettingsService;
  readonly presenter: PresenterManager;
  readonly dialogs: IDialogs;
  /** The plan's fight and boss: one object, changed in place and never replaced. */
  readonly data: M.IFightData;
  /** Undo, redo and the commands that change the plan. */
  readonly history: PlanHistory;
  /** True while a fight is loaded or imported: commands then redraw nothing and filters wait. */
  loading: boolean;
}

/** The id of the boss's row on the timeline, and the initial boss target when no tank has it. */
export const bossGroup = "boss";
