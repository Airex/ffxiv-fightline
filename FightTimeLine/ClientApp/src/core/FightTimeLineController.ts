import { EventEmitter } from "@angular/core";
import * as Gameserviceinterface from "../services/game.service-interface";
import { IColorsSettings, SettingsService } from "../services/SettingsService";
import { AttachPresetCommand } from "./commands/AttachPresetCommand";
import { SetPlanNoteCommand } from "./commands/SetPlanNoteCommand";
import { PlanSetting, SetPlanSettingCommand } from "./commands/SetPlanSettingCommand";
import { checkpointsOf } from "./Checkpoints";
import { IdGenerator } from "./Generators";
import { Holders } from "./Holders";
import * as M from "./Models";
import { readPlanNote } from "./PlanNotes";
import { IPlanSummary, summarizePlan } from "./PlanSummary";
import * as PresentationManager from "./PresentationManager";
import * as SerializeController from "./SerializeController";
import { IUpdateOptions } from "./UndoRedo";
import { AbilityUseEditor } from "./Plan/AbilityUseEditor";
import { BossAttackEditor } from "./Plan/BossAttackEditor";
import { DerivedRows } from "./Plan/DerivedRows";
import { DowntimeEditor } from "./Plan/DowntimeEditor";
import { PartyEditor } from "./Plan/PartyEditor";
import { IDialogs, PlanContext } from "./Plan/PlanContext";
import { PlanHistory } from "./Plan/PlanHistory";
import { PlanLoader } from "./Plan/PlanLoader";
import { PlanRestorer } from "./Plan/PlanRestorer";
import { SurvivalOverlays } from "./Plan/SurvivalOverlays";
import { TimelineItemEditor } from "./Plan/TimelineItemEditor";
import { ViewApplier } from "./Plan/ViewApplier";

export { drawnAsPoint } from "./Plan/drawnAsPoint";
export type { IDialogs } from "./Plan/PlanContext";

/**
 * The plan a page shows and edits. It builds the parts in core/Plan/, which do the work, and
 * keeps only what belongs to the plan as a whole: its fight and boss, its settings and saving
 * it. Callers use the parts (`controller.party.addJob(...)`); a new kind of change gets a
 * method in the part it belongs to, or a new part, not a method here.
 */
export class FightTimeLineController {
  /** The plan's fight and boss: one object for every part, changed in place. */
  readonly data: M.IFightData = {};
  fraction: M.IFraction;
  colorSettings: IColorsSettings;

  /** A command changed the phases: their markers on the timeline are drawn again. */
  readonly downtimeChanged = new EventEmitter<void>();

  readonly history: PlanHistory;
  readonly derived: DerivedRows;
  readonly overlays: SurvivalOverlays;
  readonly view: ViewApplier;
  readonly party: PartyEditor;
  readonly uses: AbilityUseEditor;
  readonly attacks: BossAttackEditor;
  readonly downtimes: DowntimeEditor;
  readonly items: TimelineItemEditor;
  readonly loader: PlanLoader;
  /** Puts a version of the plan in place of the plan. */
  readonly restorer: PlanRestorer;

  private readonly ctx: PlanContext;

  constructor(
    idgen: IdGenerator,
    private holders: Holders,
    dialogs: IDialogs,
    private gameService: Gameserviceinterface.IGameService,
    settingsService: SettingsService,
    private presenterManager: PresentationManager.PresenterManager
  ) {
    // what is drawn and shown of the plan goes by its checkpoints as they are at that moment
    presenterManager.checkpoints = () => checkpointsOf(holders);
    this.history = new PlanHistory({
      idgen,
      holders,
      gameService,
      presenter: presenterManager,
      data: this.data,
      update: (options) => this.afterCommand(options),
      refresh: () => this.view.applyFilter(),
    });
    this.ctx = {
      idgen,
      holders,
      gameService,
      settingsService,
      presenter: presenterManager,
      dialogs,
      data: this.data,
      history: this.history,
      loading: false,
    };
    this.derived = new DerivedRows(this.ctx);
    this.attacks = new BossAttackEditor(this.ctx);
    this.overlays = new SurvivalOverlays(this.ctx, (attackId, jobIds, notHealed) =>
      this.attacks.setNotHealed(attackId, jobIds, notHealed)
    );
    this.view = new ViewApplier(this.ctx, this.derived, this.overlays);
    this.party = new PartyEditor(this.ctx, () => this.view.applyFilter());
    this.uses = new AbilityUseEditor(this.ctx);
    this.downtimes = new DowntimeEditor(this.ctx);
    this.items = new TimelineItemEditor(this.ctx, this.uses, this.attacks, this.party, this.derived);
    this.loader = new PlanLoader(this.ctx, this.party, this.uses, this.derived, this.view, this.overlays);
    this.restorer = new PlanRestorer(this.ctx, this.derived, () => this.view.applyFilter());

    this.colorSettings = settingsService.load().colors;
  }

  /** What a command asks to redraw, unless a fight is being built: that is drawn once at the end. */
  private afterCommand(options: IUpdateOptions): void {
    if (this.ctx.loading) {
      if (options.updateDowntimeMarkers) {
        this.view.noteCheckpoints();
      }
      return;
    }
    if (options.updateDowntimeMarkers) {
      this.downtimeChanged.emit();
    }
    this.derived.afterCommand(options);
    if (options.updateDowntimeMarkers) {
      // a phase was added, changed or removed: its checkpoint with it
      this.view.redrawCheckpoints();
    }
    if (options.updateFilters) {
      this.view.applyFilter();
    }
  }

  // ---- the plan as a whole ----

  /** Changes nobody saved yet. */
  get hasChanges(): boolean {
    return this.history.hasChanges;
  }

  set hasChanges(value: boolean) {
    this.history.hasChanges = value;
  }

  /** Something of the plan came from a report that is not public on FFLogs: sharing it asks first. */
  get fromPrivateReport(): boolean {
    return !!this.holders.fromPrivateReport;
  }

  /** Turns a plan setting on or off, for everyone who follows the plan. */
  setPlanSetting(setting: PlanSetting, value: boolean): void {
    const prev = !!this.holders[setting];
    if (prev !== value) {
      this.history.execute(new SetPlanSettingCommand(setting, prev, value));
    }
  }

  /** Puts this text in place of the plan's notes, for everyone who follows the plan; an empty one removes them. */
  setPlanNote(text: string): void {
    const { note } = this.holders;
    const value = readPlanNote(text);
    if (note !== value) {
      this.history.execute(new SetPlanNoteCommand(note, value));
    }
  }

  /**
   * The settings a new plan starts with. They are stored as commands, so everyone who
   * opens the plan before it is saved gets them too. Plans saved before a setting
   * existed do not get it: they open with it off.
   */
  applyNewPlanDefaults(): void {
    this.history.execute(new SetPlanSettingCommand("shieldsCarryOver", !!this.holders.shieldsCarryOver, true, false));
  }

  attachPreset(name, preset): void {
    this.history.execute(new AttachPresetCommand(name, preset));
  }

  /** The boss, party and attacks of the plan, for its recent entry. */
  summary(): IPlanSummary {
    return summarizePlan({
      boss: this.data.boss,
      jobs: this.holders.jobs.getAll(),
      attacks: this.holders.bossAttacks.getAll(),
    });
  }

  updateBoss(boss: M.IBoss): void {
    this.data.boss = boss;
  }

  /** The plan was saved as this fight. */
  updateFight(fight: M.IFight): void {
    this.data.fight = fight;
    this.hasChanges = false;
  }

  createSerializer(): SerializeController.SerializeController {
    return new SerializeController.SerializeController(
      this.holders,
      this.gameService.name,
      this.fraction,
      this.data,
      this.presenterManager
    );
  }
}
