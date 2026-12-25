import { checkpointsOf } from "../Checkpoints";
import * as M from "../Models";
import { showsLethalAttacks } from "../Survival/Lethal";
import { DerivedRows } from "./DerivedRows";
import { drawnAsPoint } from "./drawnAsPoint";
import { PlanContext } from "./PlanContext";
import { SurvivalOverlays } from "./SurvivalOverlays";

/**
 * Draws the plan as the View options and the filter say: what each option changes is redrawn
 * when the option changes; rows can be compact, collapsed or hidden one by one.
 */
export class ViewApplier {
  /** The view as it was last drawn, to redraw only what changed since. */
  private viewCopy: M.IView;
  /** The checkpoints the plan was last drawn with. */
  private drawnCheckpoints: readonly number[] = [];
  /** The plan being loaded had a checkpoint at some point: its uses may be drawn with one it no longer has. */
  private checkpointsStale = false;

  constructor(
    private readonly ctx: PlanContext,
    private readonly derived: DerivedRows,
    private readonly overlays: SurvivalOverlays
  ) {}

  applyFilter(input?: M.IFilter, source?: string): void {
    if (this.ctx.loading) {
      return;
    }
    const { presenter, holders, gameService } = this.ctx;

    if (input) {
      presenter.filter = input;
    }

    if (source === "level") {
      // the calculation takes the stats and the formula of the same level: the tables only tell
      // the presenter
      holders.level = presenter.fightLevel;
      gameService.jobRegistry.setLevel(presenter.fightLevel);
      holders.jobs.getAll().forEach((j) => {
        j.job = gameService.jobRegistry.getJob(j.job.name);
      });
    }

    if (!source || source === "ability" || source === "level") {
      if (presenter.filter?.abilities) {
        holders.abilities.applyFilter((val) => holders.itemUsages.getAll().some((item) => item.ability.id === val));
      }
    }

    if (!source || source === "boss" || source === "level") {
      if (presenter.filter?.attacks) {
        holders.bossAttacks.applyFilter(presenter.filter.attacks);
      }
    }

    if (source === "level") {
      holders.itemUsages.refresh();
    }

    this.derived.updateBuffHeatmap(presenter.view.buffmap, null);
  }

  /** Redraws what changed in the view since it was last drawn; with `force`, everything. */
  applyView(view: M.IView, force?: boolean): void {
    const { presenter, holders } = this.ctx;
    if (!this.viewCopy) {
      // nothing was drawn for a view yet, as in a new plan: there is nothing to compare
      // the view with, so every option is drawn
      this.viewCopy = presenter.view;
      force = true;
    }

    view = view || this.viewCopy;
    const changed = (key: keyof M.IView) => force || presenter.view[key] !== this.viewCopy[key];

    if (changed("ogcdAsPoints")) {
      // the same rule as for a use added later: most damage abilities have no statuses at all
      const items = holders.itemUsages.getAll();
      items.forEach((x) => {
        x.applyData({ ogcdAsPoints: drawnAsPoint(x.ability.ability, view.ogcdAsPoints) });
      });
      holders.itemUsages.update(items);
    }
    if (changed("buffmap")) {
      this.derived.updateBuffHeatmap(view.buffmap, null);
    }
    if (changed("showDowntimesInPartyArea")) {
      holders.bossDownTime.setShowInPartyArea(view.showDowntimesInPartyArea);
    }
    if (changed("verticalBossAttacks")) {
      holders.bossAttacks.setVertical(view.verticalBossAttacks);
    }
    if (changed("attackColorBy")) {
      holders.bossAttacks.redraw();
    }
    if (changed("compactView")) {
      this.refreshCompactView();
    }
    if (changed("highlightLoaded")) {
      this.setHighLightLoadedView(view.highlightLoaded);
    }
    if (changed("showAbilityAvailablity")) {
      this.derived.showAvailability(view.showAbilityAvailablity);
    }
    if (changed("hpBars") || changed("closeCalls")) {
      this.overlays.drawHpBars(!!view.hpBars);
    }
    if (changed("mitigationCurve")) {
      this.overlays.drawMitigationCurve(!!view.mitigationCurve);
    }
    if (changed("pullComparison")) {
      this.overlays.drawPullMarks(!!view.pullComparison);
    }
    if (changed("reportStats")) {
      this.overlays.drawReportStatsMarks(!!view.reportStats);
    }
    if (changed("versionDiff")) {
      this.overlays.drawVersionMarks(!!view.versionDiff);
    }
    // with `force` too only for a plan that has a checkpoint: the clock changes nothing in any other
    if (!(force && this.redrawCheckpoints()) && changed("checkpointClock") && this.drawnCheckpoints.length) {
      this.redrawTimes();
    }
    if (force || showsLethalAttacks(presenter.view) !== showsLethalAttacks(this.viewCopy)) {
      this.overlays.markLethalAttacks(showsLethalAttacks(view));
    }

    this.viewCopy = Object.assign({}, presenter.view);
  }

  /**
   * Draws again what the checkpoints decide, when they are not those the plan was drawn with: how
   * far each use reaches, when abilities are available, the damage buffs, and every time shown.
   * @returns whether they had changed
   */
  redrawCheckpoints(): boolean {
    const { presenter, holders } = this.ctx;
    const now = checkpointsOf(holders);
    if (!this.checkpointsStale && now.join() === this.drawnCheckpoints.join()) {
      return false;
    }
    this.checkpointsStale = false;
    this.drawnCheckpoints = now;
    this.overlays.drawCheckpoints();
    this.redrawTimes();
    this.derived.showAvailability(!!presenter.view?.showAbilityAvailablity);
    this.derived.updateBuffHeatmap(!!presenter.view?.buffmap, null);
    return true;
  }

  /** A phase changed while the plan is loaded: it is drawn once at the end. */
  noteCheckpoints(): void {
    this.checkpointsStale ||= checkpointsOf(this.ctx.holders).length > 0;
  }

  /** Writes the times the items have in their tooltips again, by the clock as it is now. */
  private redrawTimes(): void {
    const { presenter, holders } = this.ctx;
    holders.itemUsages.refresh();
    holders.stances.refresh();
    holders.bossAttacks.redraw();
    this.overlays.drawPullMarks(!!presenter.view?.pullComparison);
    this.overlays.drawReportStatsMarks(!!presenter.view?.reportStats);
    this.overlays.drawVersionMarks(!!presenter.view?.versionDiff);
    this.overlays.drawMitigationCurve(!!presenter.view?.mitigationCurve);
  }

  refreshCompactView(): void {
    this.ctx.holders.jobs.getAll().forEach((it) => this.setJobCompactView(it.id));
  }

  toggleJobCompactView(jobId: string): void {
    const job = this.ctx.holders.jobs.get(jobId);
    if (!job) {
      return;
    }
    this.setJobCompactView(jobId, !job.isCompact);
  }

  /** Makes the job's rows compact or not (`value`); without `value`, redraws them as they are. */
  setJobCompactView(jobId: string, value?: boolean): void {
    const { holders, presenter } = this.ctx;
    const job = holders.jobs.get(jobId);
    if (!job) {
      return;
    }
    if (value !== undefined) {
      presenter.setJobCompact(job.id, value);
    }
    job.applyData();
    holders.jobs.update([job]);
    const abs = holders.abilities.getByParentId(jobId);
    abs.forEach((ab) => {
      ab.applyData();
      const its = holders.itemUsages.getByAbility(ab.id);
      its.forEach((it) => it.applyData());
      holders.itemUsages.update(its);
    });
    holders.abilities.update(abs);
  }

  toggleCompactViewAbility(id: string): void {
    const { holders, presenter } = this.ctx;
    const it = holders.abilities.get(id);
    if (it) {
      presenter.setAbilityCompact(it.job.id, it.ability.name, !it.isCompact);
      it.applyData();
      holders.abilities.update([it]);
      const abs = holders.itemUsages.getByAbility(id);
      abs.forEach((ab) => ab.applyData());
      holders.itemUsages.update(abs);
    }
  }

  toggleJobCollapsed(jobId: string): void {
    const { holders, presenter } = this.ctx;
    const j = holders.jobs.get(jobId);
    presenter.setJobCollapsed(jobId, !j.collapsed);
    j.applyData();
    holders.jobs.update([j]);
    const abs = holders.abilities.getByParentId(jobId);
    abs.forEach((ab) => ab.applyData());
    holders.abilities.update(abs);
  }

  hideAbility(group: string): void {
    this.setAbilityHidden(group, true);
  }

  showAbility(group: string): void {
    this.setAbilityHidden(group, false);
  }

  setHighLightLoadedView(highlightLoaded: boolean): void {
    this.ctx.holders.setHighLightLoadedView(highlightLoaded);
  }

  private setAbilityHidden(group: string, hidden: boolean): void {
    const map = this.ctx.holders.abilities.get(group);
    if (map) {
      this.ctx.presenter.setHiddenAbility(map.job.id, map.ability.name, hidden);
      this.derived.updateBuffHeatmap(this.ctx.presenter.view.buffmap, map.ability);
      map.applyData();
      this.ctx.holders.abilities.update([map]);
    }
  }
}
