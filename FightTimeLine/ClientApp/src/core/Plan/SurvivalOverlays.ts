import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { checkpointsOf, clockCheckpoints, clockWith, planClock } from "../Checkpoints";
import { MitigationsResult } from "../Defensives/types";
import { noTranslation, Translate } from "../ExportModels";
import { checkpointItems } from "./checkpointItems";
import { diffPlans, planCheckpoints, VersionDiff, versionMarkItems } from "../PlanVersionDiff";
import { IPlanVersion } from "../PlanVersions";
import { comparePull, PullComparison, PullData, pullMarkItems } from "../PullComparison";
import { PullSummary, ReportStats, reportStats, reportStatsMarkItems } from "../ReportStats";
import { IFightSerializeData } from "../SerializeController";
import { buildHpBars, HpBar, hpBarItem } from "../Survival/HpBars";
import { lethalPlayerNames, showsLethalAttacks } from "../Survival/Lethal";
import { curveScale, mitigationCurve, mitigationCurveItem, mitigationCurveLabel } from "../Survival/MitigationCurve";
import { PlanContext } from "./PlanContext";

/** A pull compared with the plan (not saved, not shared), with its window and tooltip texts. */
export interface PullComparisonInput {
  pull: PullData;
  onTimeMs: number;
  /** Whether the pull follows the boss's timeline of the plan; on when missing. */
  align?: boolean;
  translate: Translate;
}

/** The pulls of a report against the plan (not saved, not shared), with the window and tooltip texts. */
export interface ReportStatsInput {
  /** The report's code. */
  code: string;
  pulls: PullSummary[];
  onTimeMs: number;
  /** Whether each pull follows the boss's timeline of the plan; on when missing. */
  align?: boolean;
  translate: Translate;
}

/** A version of the plan compared with the plan as it is now (not saved, not shared), with the tooltip texts. */
export interface VersionComparisonInput {
  version: IPlanVersion;
  /** The plan the version keeps. */
  data: IFightSerializeData;
  /** The plan as it is now, as Save would write it. */
  current: () => IFightSerializeData;
  translate: Translate;
}

/**
 * What the timeline draws over the plan from what is worked out of it, never stored with it:
 * HP bars, attacks that kill, the mitigation curve, the marks of a compared pull and those of
 * the report statistics. Each is drawn only with its View option on.
 */
export class SurvivalOverlays {
  /** Set by the page: on a phone the HP bars are drawn as dots. */
  phoneLayout = false;
  /** Set by the page: the line of an HP bar's tooltip that says what a click does, in the UI language. */
  hpBarHint = "";
  /** Set by the page: the user's close-call setting as a share of max HP, marked with View → Close calls. */
  closeCallShare = 0;
  /** Set by the page: the texts of what the timeline draws, in the UI language. */
  translateText: Translate = noTranslation;
  /** The plan against the pull, worked out again with the warnings; undefined without a pull. */
  pullResult?: PullComparison;
  /** The plan against the report's pulls, worked out again with the warnings; undefined without them. */
  reportStatsResult?: ReportStats;
  /** The version against the plan, worked out again with the warnings; undefined without a version. */
  versionDiffResult?: VersionDiff;

  private survival?: ReadonlyMap<string, MitigationsResult>;
  private hpBarsById = new Map<string, HpBar>();
  private pullComparison?: PullComparisonInput;
  private reportStatsInput?: ReportStatsInput;
  private versionInput?: VersionComparisonInput;

  constructor(
    private readonly ctx: PlanContext,
    /** Marks players as not healed before an attack, as one undoable change: what a click on a bar does. */
    private readonly setNotHealed: (attackId: string, jobIds: string[], notHealed: boolean) => void
  ) {}

  /** The pull the plan is compared with, or none; draws its marks with View → Pull comparison. */
  get comparedPull(): PullData | undefined {
    return this.pullComparison?.pull;
  }

  /** Compares the plan with this pull, or stops comparing; works the comparison out at once. */
  setPullComparison(comparison: PullComparisonInput | undefined): void {
    this.pullComparison = comparison;
    this.comparePull();
  }

  /** Works the comparison out again, as after a change of the plan, and draws its marks. */
  comparePull(): void {
    const c = this.pullComparison;
    this.pullResult = c ? comparePull(this.ctx.holders, c.pull, c.onTimeMs, c.align) : undefined;
    this.drawPullMarks(!!this.ctx.presenter.view?.pullComparison);
  }

  /** A line through every row at each checkpoint, and its label on the boss's rows. */
  drawCheckpoints(): void {
    const { holders } = this.ctx;
    const checkpoints = checkpointsOf(holders);
    const label = this.translateText(marker("checkpoint.label"));
    holders.checkpointMarks.set(checkpointItems(checkpoints));
    holders.checkpointBossMarks.set(checkpointItems(checkpoints, label));
  }

  drawPullMarks(on: boolean): void {
    const c = this.pullComparison;
    if (!on || !c || !this.pullResult) {
      this.ctx.holders.pullMarks.clear();
      return;
    }
    this.ctx.holders.pullMarks.set(pullMarkItems(this.ctx.holders, this.pullResult, c.translate, planClock(this.ctx.presenter)));
  }

  /** The pulls of the report statistics, or none; draws their marks with View → Report statistics. */
  get statsReport(): ReportStatsInput | undefined {
    return this.reportStatsInput;
  }

  /** Sums up these pulls against the plan, or stops; works the statistics out at once. */
  setReportStats(input: ReportStatsInput | undefined): void {
    this.reportStatsInput = input;
    this.computeReportStats();
  }

  /** Works the statistics out again, as after a change of the plan, and draws their marks. */
  computeReportStats(): void {
    const s = this.reportStatsInput;
    this.reportStatsResult = s ? reportStats(this.ctx.holders, s.pulls, s.onTimeMs, s.align) : undefined;
    this.drawReportStatsMarks(!!this.ctx.presenter.view?.reportStats);
  }

  drawReportStatsMarks(on: boolean): void {
    const s = this.reportStatsInput;
    if (!on || !s || !this.reportStatsResult) {
      this.ctx.holders.reportStatsMarks.clear();
      this.ctx.holders.deathMarks.clear();
      return;
    }
    const marks = reportStatsMarkItems(this.ctx.holders, this.reportStatsResult, s.translate, planClock(this.ctx.presenter));
    this.ctx.holders.reportStatsMarks.set(marks.uses);
    this.ctx.holders.deathMarks.set(marks.deaths);
  }

  /** The version the plan is compared with, or none; draws its marks with View → Version differences. */
  get comparedVersion(): VersionComparisonInput | undefined {
    return this.versionInput;
  }

  /** Compares the plan with this version, or stops comparing; works the differences out at once. */
  setVersionComparison(input: VersionComparisonInput | undefined): void {
    this.versionInput = input;
    this.computeVersionDiff();
  }

  /** Works the differences out again, as after a change of the plan, and draws their marks. */
  computeVersionDiff(): void {
    const v = this.versionInput;
    this.versionDiffResult = v ? diffPlans(v.data, v.current()) : undefined;
    this.drawVersionMarks(!!this.ctx.presenter.view?.versionDiff);
  }

  drawVersionMarks(on: boolean): void {
    const v = this.versionInput;
    const holders = this.ctx.holders;
    if (!on || !v || !this.versionDiffResult) {
      holders.versionMarks.clear();
      holders.versionAttackMarks.clear();
      return;
    }
    // a time of the version is told by the version's own checkpoints
    const clock = clockWith(clockCheckpoints(this.ctx.presenter, planCheckpoints(v.data)));
    const marks = versionMarkItems(holders, this.versionDiffResult, v.version.name, v.translate, clock);
    holders.versionMarks.set(marks.uses);
    holders.versionAttackMarks.set(marks.attacks);
  }

  /**
   * The results of the whole plan, worked out with the warnings once the plan stops changing.
   * The HP bars are drawn from them: the timeline works nothing out itself.
   */
  setSurvival(results: ReadonlyMap<string, MitigationsResult>): void {
    const view = this.ctx.presenter.view;
    this.survival = results;
    this.drawHpBars(!!view?.hpBars);
    this.markLethalAttacks(showsLethalAttacks(view));
    this.drawMitigationCurve(!!view?.mitigationCurve);
  }

  /** Forgets the results and the compared pull of the plan that was open, as a new one loads. */
  reset(): void {
    // the bars of the plan that was here: the new one's are drawn once it is worked out
    this.survival = undefined;
    this.ctx.holders.hpBars.clear();
    this.ctx.holders.mitigationCurve.clear();
    // a comparison, and the statistics, are with the plan they were opened on
    this.setPullComparison(undefined);
    this.setReportStats(undefined);
    this.setVersionComparison(undefined);
  }

  /** View → Mitigation Curve: worked out from the plan as it is now; with `on` false, the row goes. */
  drawMitigationCurve(on: boolean): void {
    const holders = this.ctx.holders;
    if (!on) {
      holders.mitigationCurve.clear();
      return;
    }
    const curve = mitigationCurve(holders);
    const item = mitigationCurveItem(curve, this.translateText, planClock(this.ctx.presenter));
    holders.mitigationCurve.set(item, mitigationCurveLabel(curveScale(curve.steps), this.translateText));
  }

  /** Outlines the attacks that kill, as the warnings panel lists the deaths; with `on` false, none. */
  markLethalAttacks(on: boolean): void {
    const holders = this.ctx.holders;
    const changed = holders.bossAttacks
      .getAll()
      .filter((attack) =>
        attack.setLethal(on && this.survival ? lethalPlayerNames(holders, this.survival.get(attack.id)) : [])
      );
    if (changed.length) {
      holders.bossAttacks.update(changed);
    }
  }

  drawHpBars(on: boolean): void {
    const holders = this.ctx.holders;
    if (!on || !this.survival) {
      this.hpBarsById.clear();
      holders.hpBars.clear();
      return;
    }
    const bars = buildHpBars(holders, this.survival);
    const closeShare = this.ctx.presenter.view?.closeCalls ? this.closeCallShare : 0;
    this.hpBarsById = new Map(bars.map((bar) => [bar.id, bar]));
    const items = bars
      .map((bar) => {
        // a job removed since the results were worked out has no row any more
        const job = holders.jobs.get(bar.jobId);
        return job && hpBarItem(bar, job.actorName || job.translated, this.phoneLayout, this.hpBarHint, closeShare);
      })
      .filter(Boolean);
    holders.hpBars.set(items);
  }

  /**
   * A click on an HP bar: marks its player as not healed before the bar's first hit, or
   * takes the mark away. With `wholeHit` (Ctrl+click) every player the hit reaches is
   * marked the same way.
   */
  clickHpBar(barId: string, wholeHit: boolean): void {
    const bar = this.hpBarsById.get(barId);
    if (!bar) {
      return;
    }
    const attackId = bar.attackIds[0];
    const reached = this.survival?.get(attackId)?.mitigations.map((m) => m.id);
    const jobIds = wholeHit && reached?.length ? reached : [bar.jobId];
    this.setNotHealed(attackId, jobIds, !bar.notHealed);
  }
}
