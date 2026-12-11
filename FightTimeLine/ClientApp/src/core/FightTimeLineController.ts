import { EventEmitter } from "@angular/core";
import { DataItem, IdType } from "vis-timeline";
import * as Gameserviceinterface from "../services/game.service-interface";
import { IColorsSettings, SettingsService } from "../services/SettingsService";
import { AttachPresetCommand } from "./commands/AttachPresetCommand";
import { PlanSetting, SetPlanSettingCommand } from "./commands/SetPlanSettingCommand";
import { MitigationsResult } from "./Defensives/types";
import { Translate } from "./ExportModels";
import { IdGenerator } from "./Generators";
import { AttackHit } from "./HitPattern";
import { Holders } from "./Holders";
import { AbilityMap, BossDownTimeMap, JobMap } from "./Maps";
import * as M from "./Models";
import { JobToAdd, PartyReplacement } from "./Parties";
import { IPlanSummary, summarizePlan } from "./PlanSummary";
import * as Parser from "./Parser";
import * as PresentationManager from "./PresentationManager";
import { PullComparison, PullData } from "./PullComparison";
import * as SerializeController from "./SerializeController";
import { AutoPlanResult } from "./Survival/AutoPlan";
import { AutoPlanPlanData } from "./Survival/AutoPlanSettings";
import { Command, ICommandData, ILocalOp, IUpdateOptions } from "./UndoRedo";
import { AbilityUseEditor } from "./Plan/AbilityUseEditor";
import { BossAttackEditor } from "./Plan/BossAttackEditor";
import { DerivedRows } from "./Plan/DerivedRows";
import { DowntimeEditor } from "./Plan/DowntimeEditor";
import { PartyEditor } from "./Plan/PartyEditor";
import { IDialogs, PlanContext } from "./Plan/PlanContext";
import { PlanHistory } from "./Plan/PlanHistory";
import { PlanLoader } from "./Plan/PlanLoader";
import { PullComparisonInput, SurvivalOverlays } from "./Plan/SurvivalOverlays";
import { TimelineItemEditor } from "./Plan/TimelineItemEditor";
import { ViewApplier } from "./Plan/ViewApplier";

export { drawnAsPoint } from "./Plan/drawnAsPoint";
export type { IDialogs } from "./Plan/PlanContext";

/**
 * The plan a page shows and edits. It builds the parts in core/Plan/, which do the work, and
 * keeps what belongs to the plan as a whole: its fight and boss, its settings and saving it.
 *
 * The methods below the parts only pass a call on to one of them, so callers written before
 * the parts existed keep working. New code calls the part (`controller.party.addJob(...)`).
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

  private readonly ctx: PlanContext;

  constructor(
    idgen: IdGenerator,
    private holders: Holders,
    dialogs: IDialogs,
    private gameService: Gameserviceinterface.IGameService,
    settingsService: SettingsService,
    private presenterManager: PresentationManager.PresenterManager
  ) {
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

    this.colorSettings = settingsService.load().colors;
  }

  /** What a command asks to redraw, unless a fight is being built: that is drawn once at the end. */
  private afterCommand(options: IUpdateOptions): void {
    if (this.ctx.loading) {
      return;
    }
    if (options.updateDowntimeMarkers) {
      this.downtimeChanged.emit();
    }
    this.derived.afterCommand(options);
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

  // ---- passed on to the parts (see the class comment) ----

  get commandExecuted(): EventEmitter<ILocalOp> { return this.history.commandExecuted; }
  get canUndoChanged(): EventEmitter<void> { return this.history.canUndoChanged; }
  get canRedoChanged(): EventEmitter<void> { return this.history.canRedoChanged; }
  get planChanged(): EventEmitter<void> { return this.history.planChanged; }
  get canUndo(): boolean { return this.history.canUndo; }
  get canRedo(): boolean { return this.history.canRedo; }
  undo(): void { this.history.undo(); }
  redo(): void { this.history.redo(); }
  combineAndExecute(commands: Command[]): void { this.history.combineAndExecute(commands); }
  applyRemote(data: ICommandData): boolean { return this.history.applyRemote(data); }
  execute(data: ICommandData): void { this.history.replay(data); }

  loadPreset(preset: string, fightId?: string): void { this.loader.loadPreset(preset, fightId); }
  loadBoss(boss: M.IBoss): void { this.loader.loadBoss(boss); }
  loadFight(fight: M.IFight, loadedData: SerializeController.IFightSerializeData, commands?: ICommandData[]): void {
    this.loader.loadFight(fight, loadedData, commands);
  }
  importFromFFLogs(key: string, parser: Parser.Parser): void { this.loader.importFromFFLogs(key, parser); }
  importAttacksFromFFLogs(key: string, parser: Parser.Parser): void { this.loader.importAttacksFromFFLogs(key, parser); }

  get phoneLayout(): boolean { return this.overlays.phoneLayout; }
  set phoneLayout(value: boolean) { this.overlays.phoneLayout = value; }
  get hpBarHint(): string { return this.overlays.hpBarHint; }
  set hpBarHint(value: string) { this.overlays.hpBarHint = value; }
  get closeCallShare(): number { return this.overlays.closeCallShare; }
  set closeCallShare(value: number) { this.overlays.closeCallShare = value; }
  get translateText(): Translate { return this.overlays.translateText; }
  set translateText(value: Translate) { this.overlays.translateText = value; }
  get pullResult(): PullComparison | undefined { return this.overlays.pullResult; }
  get comparedPull(): PullData | undefined { return this.overlays.comparedPull; }
  setPullComparison(comparison: PullComparisonInput | undefined): void { this.overlays.setPullComparison(comparison); }
  comparePull(): void { this.overlays.comparePull(); }
  setSurvival(results: ReadonlyMap<string, MitigationsResult>): void { this.overlays.setSurvival(results); }
  clickHpBar(barId: string, wholeHit: boolean): void { this.overlays.clickHpBar(barId, wholeHit); }

  applyFilter(input?: M.IFilter, source?: string): void { this.view.applyFilter(input, source); }
  applyView(view: M.IView, force?: boolean): void { this.view.applyView(view, force); }
  toggleJobCompactView(jobId: string): void { this.view.toggleJobCompactView(jobId); }
  toggleCompactViewAbility(id: string): void { this.view.toggleCompactViewAbility(id); }
  toggleJobCollapsed(jobId: string): void { this.view.toggleJobCollapsed(jobId); }
  hideAbility(group: string): void { this.view.hideAbility(group); }
  showAbility(group: string): void { this.view.showAbility(group); }

  addJob(id: string, name: string, actorName?: string, pet?: string, collapsed = false, doUpdates = true): string {
    return this.party.addJob(id, name, actorName, pet, collapsed, doUpdates);
  }
  addJobs(jobs: readonly { name: string; actorName?: string; stats?: M.IJobStats }[]): string[] {
    return this.party.addJobs(jobs);
  }
  setJobStats(id: string, data: M.IJobStats): void { this.party.setJobStats(id, data); }
  removeJob(id: string): void { this.party.removeJob(id); }
  removeJobs(ids: string[]): void { this.party.removeJobs(ids); }
  replaceParty(members: readonly JobToAdd[]): PartyReplacement { return this.party.replaceParty(members); }
  switchInitialBossTarget(map: JobMap, addToUndoRedo: boolean): void {
    this.party.switchInitialBossTarget(map, addToUndoRedo);
  }

  addClassAbility(id: string, map: AbilityMap, rawTime: Date | M.TimeOffset, loaded: boolean, settings: string = null): void {
    this.uses.addClassAbility(id, map, rawTime, loaded, settings);
  }
  applyAutoPlan(result: AutoPlanResult, data: AutoPlanPlanData): number { return this.uses.applyAutoPlan(result, data); }
  updateAbilitySettings(id: string, settings: any): void { this.uses.updateAbilitySettings(id, settings); }
  getLatestAbilityUsageTime(): Date | null { return this.uses.getLatestAbilityUsageTime(); }
  fillJob(id: string): Command[] { return this.uses.fillJob(id); }
  fillAbility(id: string): Command[] { return this.uses.fillAbility(id); }

  addBossAttack(id: string, bossAbility: M.IBossAbility): void { this.attacks.addBossAttack(id, bossAbility); }
  newBossAttack(time?: Date, added?: (id: string) => void): void { this.attacks.newBossAttack(time, added); }
  updateBossAttack(itemid: string): void { this.attacks.updateBossAttack(itemid); }
  toggleBossAttackPin(id: string): void { this.attacks.toggleBossAttackPin(id); }
  setAttackHit(attackId: string, hit: AttackHit): void { this.attacks.setAttackHit(attackId, hit); }
  setNotHealed(attackId: string, jobIds: string[], notHealed: boolean): void {
    this.attacks.setNotHealed(attackId, jobIds, notHealed);
  }
  getLatestBossAttackTime(): Date | null { return this.attacks.getLatestBossAttackTime(); }
  copy(ids: string[]): void { this.attacks.copy(ids); }
  get copiedAttacks(): number { return this.attacks.copiedAttacks; }
  paste(time: any): void { this.attacks.paste(time); }

  addDownTime(window: { start: Date; startId: string; end: Date; endId: string }, color: string, comment = ""): void {
    this.downtimes.addDownTime(window, color, comment);
  }
  removeDownTime(id: string): void { this.downtimes.removeDownTime(id); }
  setDownTimeColor(id: string, color: string): void { this.downtimes.setDownTimeColor(id, color); }
  setDownTimeComment(id: string, comment: string): void { this.downtimes.setDownTimeComment(id, comment); }
  notifyTimeChanged(id: string, date: Date): void { this.downtimes.notifyTimeChanged(id, date); }
  getDowntimesAtTime(time: Date): BossDownTimeMap[] { return this.downtimes.getDowntimesAtTime(time); }
  getBossDownTimeMarkers(): { map: BossDownTimeMap; start: Date; end: Date }[] {
    return this.downtimes.getBossDownTimeMarkers();
  }

  handleDelete(selected: IdType[]): void { this.items.handleDelete(selected); }
  get abilityUseCount(): number { return this.items.abilityUseCount; }
  clearAbilityUses(): number { return this.items.clearAbilityUses(); }
  clearAbility(group: string): void { this.items.clearAbility(group); }
  notifyMove(items: DataItem[]): void { this.items.notifyMove(items); }
  moveSelection(delta: number, selection: string[]): void { this.items.moveSelection(delta, selection); }
  canMove(item: DataItem, selection: string[]): boolean { return this.items.canMove(item, selection); }
  moveBossAttack(item: DataItem): void { this.items.moveBossAttack(item); }
  notifyDoubleClick(itemId: string, group: string, time: Date): void { this.items.notifyDoubleClick(itemId, group, time); }
  tooltipOnItemUpdateTime(item: DataItem): string { return this.items.tooltipOnItemUpdateTime(item); }
  isJobGroup(group: string): boolean { return this.items.isJobGroup(group); }
  getItems(items: any[]): any[] { return this.items.getItems(items); }
}
