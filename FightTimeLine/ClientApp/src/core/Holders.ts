import { ITimelineContainer } from "./Holders/BaseHolder";
import { Warning } from "./Defensives/types";
import { AbilitiesMapHolder } from "./Holders/AbilitiesMapHolder";
import { AbilityAvailablityHolder } from "./Holders/AbilityAvailablityHolder";
import { AbilityUsageHolder } from "./Holders/AbilityUsageHolder";
import { BossAttacksHolder } from "./Holders/BossAttacksHolder";
import { BossDownTimeHolder } from "./Holders/BossDownTimeHolder";
import { BossTargetHolder } from "./Holders/BossTargetHolder";
import { BuffHeatmapHolder } from "./Holders/BuffHeatmapHolder";
import { MitigationCurveHolder } from "./Holders/MitigationCurveHolder";
import { JobsMapHolder } from "./Holders/JobsMapHolder";
import { StancesHolder } from "./Holders/StancesHolder";
import { HpBarsHolder } from "./Holders/HpBarsHolder";
import { PullMarksHolder } from "./Holders/PullMarksHolder";
import type { PlanHealth } from "./Survival/PlanHealth";
import type { AutoPlanPlanData } from "./Survival/AutoPlanSettings";
import type { AttackSequence } from "./AttackSequences";
import { noUnreadJobs, UnreadJobs } from "./Plan/UnreadJobs";

export class Holders {
  itemUsages: AbilityUsageHolder;
  abilities: AbilitiesMapHolder;
  jobs: JobsMapHolder;
  bossAttacks: BossAttacksHolder;
  bossDownTime: BossDownTimeHolder;
  heatMaps: BuffHeatmapHolder;
  /** View → Mitigation Curve: a row of the boss timeline. */
  mitigationCurve: MitigationCurveHolder;
  bossTargets: BossTargetHolder;
  stances: StancesHolder;
  abilityAvailability: AbilityAvailablityHolder;
  hpBars: HpBarsHolder;
  /** The marks of a pull compared with the plan; empty without a comparison. */
  pullMarks: PullMarksHolder;
  /** The marks of the report statistics on the ability rows, kept as the pull's. */
  reportStatsMarks: PullMarksHolder;
  /** The marks of the report statistics' death groups, on the boss row. */
  deathMarks: PullMarksHolder;
  /** The marks of a version compared with the plan, on the ability rows. */
  versionMarks: PullMarksHolder;
  /** The marks of a version compared with the plan, on the boss row. */
  versionAttackMarks: PullMarksHolder;
  /** The line of each checkpoint across the party's rows. */
  checkpointMarks: PullMarksHolder;
  /** The line of each checkpoint across the boss's rows, with its label. */
  checkpointBossMarks: PullMarksHolder;
  warnings: Warning[] = [];
  /** The summary at the top of the warnings panel, worked out with the warnings. */
  health?: PlanHealth;
  level: number = 100;
  /**
   * Plan setting: a shield is drained by each hit and only what is left of it counts for
   * the next. Off for a plan saved before the setting existed; a new plan turns it on.
   */
  shieldsCarryOver = false;
  /** Something of the plan came from a report that is not public on FFLogs. */
  fromPrivateReport = false;
  /** The settings the plan was last auto-planned with, for the dialog to start from; null for none. */
  autoPlan: AutoPlanPlanData | null = null;
  /**
   * The plan's sequences of boss attacks: named runs that are placed as one unit. Stored with
   * the plan; never changed in place, a command puts a new list here.
   */
  sequences: AttackSequence[] = [];
  /** The plan's notes, as Markdown (see PlanNotes.ts); empty for none. */
  note = "";
  /**
   * The jobs of the saved plan this version does not know, with their uses, as they were read.
   * They are not shown; Save writes them back so that they stay in the plan.
   */
  unreadJobs: UnreadJobs = noUnreadJobs();

  constructor(
    mainTimeLine: ITimelineContainer,
    bossTimeLine: ITimelineContainer
  ) {
    this.itemUsages = new AbilityUsageHolder(mainTimeLine.items);
    this.abilities = new AbilitiesMapHolder(mainTimeLine.groups);
    this.jobs = new JobsMapHolder(mainTimeLine.groups);
    this.bossAttacks = new BossAttacksHolder(
      bossTimeLine.items,
      mainTimeLine.items
    );
    this.bossDownTime = new BossDownTimeHolder(
      bossTimeLine.items,
      mainTimeLine.items
    );
    this.heatMaps = new BuffHeatmapHolder(mainTimeLine.items);
    this.bossTargets = new BossTargetHolder(mainTimeLine.items, "boss");
    this.stances = new StancesHolder(mainTimeLine.items);
    this.abilityAvailability = new AbilityAvailablityHolder(mainTimeLine.items);
    this.hpBars = new HpBarsHolder(mainTimeLine.items);
    this.pullMarks = new PullMarksHolder(mainTimeLine.items);
    this.reportStatsMarks = new PullMarksHolder(mainTimeLine.items);
    this.deathMarks = new PullMarksHolder(bossTimeLine.items);
    this.versionMarks = new PullMarksHolder(mainTimeLine.items);
    this.versionAttackMarks = new PullMarksHolder(bossTimeLine.items);
    this.checkpointMarks = new PullMarksHolder(mainTimeLine.items);
    this.checkpointBossMarks = new PullMarksHolder(bossTimeLine.items);
    this.mitigationCurve = new MitigationCurveHolder(bossTimeLine.items, bossTimeLine.groups);
  }

  clear() {
    this.itemUsages.clear();
    this.abilities.clear();
    this.jobs.clear();
    this.bossAttacks.clear();
    this.bossDownTime.clear();
    this.heatMaps.clear();
    this.bossTargets.clear();
    this.stances.clear();
    this.abilityAvailability.clear();
    this.hpBars.clear();
    this.pullMarks.clear();
    this.reportStatsMarks.clear();
    this.deathMarks.clear();
    this.versionMarks.clear();
    this.versionAttackMarks.clear();
    this.checkpointMarks.clear();
    this.checkpointBossMarks.clear();
    this.mitigationCurve.clear();
    // the holders outlive a fight: do not carry its boss target and level into the next one
    this.bossTargets.resetInitialBossTarget();
    this.level = 100;
    this.shieldsCarryOver = false;
    this.fromPrivateReport = false;
    this.autoPlan = null;
    this.sequences = [];
    this.note = "";
    this.unreadJobs = noUnreadJobs();
  }

  isIn(ids: string[]) {
    return [
      this.itemUsages,
      this.abilities,
      this.jobs,
      this.bossAttacks,
      this.bossDownTime,
    ].some((x) => x.getByIds(ids).length > 0);
  }

  setHighLightLoadedView(highlightLoaded: boolean): void {
    this.itemUsages.setHighlightLoaded(highlightLoaded);
    this.stances.setHighlightLoaded(highlightLoaded);
  }
}
