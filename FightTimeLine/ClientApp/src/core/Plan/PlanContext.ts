import { IGameService } from "../../services/game.service-interface";
import { SettingsService } from "../../services/SettingsService";
import { IdGenerator } from "../Generators";
import { Holders } from "../Holders";
import * as M from "../Models";
import { PresenterManager } from "../PresentationManager";
import type { RepeatRule } from "../AttackRepeat";
import type { AttackSequence, SequenceAttack } from "../AttackSequences";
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
  /**
   * The quick add box for a new boss attack at the time, opened at the point of the page
   * when there is one. The callback gets the attack to add, or nothing when it was dismissed;
   * when a sequence was chosen in the box, it gets no attack and the sequence to place.
   */
  newBossAttack: (
    offset: M.TimeOffset,
    point: PagePoint | undefined,
    callBack: (attack: M.IBossAbility | undefined, sequence?: PlacedSequence) => void
  ) => void;
  /**
   * The attack dialog on an attack that stands for all its copies in the plan: without a time,
   * as each copy keeps its own. The callback gets the attack as it was changed, or nothing when
   * the dialog was cancelled or saved unchanged.
   */
  editBossAttacks: (
    attack: M.IBossAbility,
    copies: number,
    callBack: (attack: M.IBossAbility | undefined) => void
  ) => void;
  /**
   * The dialog that asks how the attacks are repeated. `others` are the plan's other attacks:
   * the time between runs is suggested from them. The callback gets the rule, or nothing when
   * the dialog was dismissed.
   */
  repeatAttacks: (
    attacks: M.IBossAbility[],
    others: M.IBossAbility[],
    callBack: (rule: RepeatRule | undefined) => void
  ) => void;
  /**
   * The dialog of a sequence: its name, and its attacks with the time of each. `others` are
   * the plan's other sequences: a name one of them has replaces it. The callback gets the
   * sequence as it is to be kept, or nothing when the dialog was dismissed.
   */
  editSequence: (
    sequence: AttackSequence,
    options: { isNew: boolean; others: readonly AttackSequence[] },
    callBack: (sequence: AttackSequence | undefined) => void
  ) => void;
}

/** A sequence to place in the plan: its attacks, and the time of the first one. */
export interface PlacedSequence {
  attacks: readonly SequenceAttack[];
  offset: M.TimeOffset;
}

/** A place on the page as the browser shows it now: where the pointer was, for what opens there. */
export interface PagePoint {
  x: number;
  y: number;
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
