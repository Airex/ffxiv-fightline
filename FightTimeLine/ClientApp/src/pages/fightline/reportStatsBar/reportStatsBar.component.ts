import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { DEFAULT_ON_TIME_SECONDS, MAX_ON_TIME_SECONDS } from "../../../core/PullComparison";
import { ReportStats, useStatsLevel } from "../../../core/ReportStats";
import { parseWindow } from "../pullBar/pullBar.component";

/** What the bar says of the statistics: the pulls, and how many uses and death groups they found. */
export interface ReportStatsSummary {
  pulls: number;
  kills: number;
  /** The planned uses not on time in more than half the pulls that reached them. */
  mostlyOff: number;
  /** The planned uses not on time in some of them. */
  sometimesOff: number;
  deathGroups: number;
  /** How many of the pulls follow the boss's timeline of the plan; undefined with that switched off. */
  aligned?: number;
}

export function statsSummary(stats: ReportStats | undefined): ReportStatsSummary | undefined {
  if (!stats) {
    return undefined;
  }
  const levels = stats.uses.filter((u) => u.reached > 0).map(useStatsLevel);
  return {
    pulls: stats.pulls,
    kills: stats.kills,
    mostlyOff: levels.filter((l) => l === "most").length,
    sometimesOff: levels.filter((l) => l === "some").length,
    deathGroups: stats.deaths.length,
    ...(stats.aligned !== undefined ? { aligned: stats.aligned } : {}),
  };
}

/**
 * The bar over the timeline while the plan is summed up against the pulls of a report: which
 * report and how many pulls, what the marks found, the on-time window, whether the pulls follow
 * the boss's timeline and how many of them could be aligned, the table and Close. The
 * statistics are the page's: the bar only shows them and asks for changes. It looks as the pull
 * comparison's bar, whose styles it takes.
 */
@Component({
  selector: "reportStatsBar",
  templateUrl: "./reportStatsBar.component.html",
  styleUrls: ["../pullBar/pullBar.component.css", "./reportStatsBar.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, NzIconDirective, ɵNzTransitionPatchDirective],
})
export class ReportStatsBarComponent {
  /** The report's code. */
  @Input() code = "";
  @Input() set stats(value: ReportStats | undefined) {
    this.summary = statsSummary(value);
  }
  /** The names of the plan's role slots, which are not compared. */
  @Input() slots: string[] = [];
  @Input() seconds = DEFAULT_ON_TIME_SECONDS;
  /** Follow the boss's timeline: each pull is aligned to the plan. */
  @Input() align = true;
  /** The page has no saved plan, so a table cannot open it. */
  @Input() tableDisabled = false;

  @Output() windowChange = new EventEmitter<number>();
  @Output() alignChange = new EventEmitter<boolean>();
  @Output() openTable = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  readonly max = MAX_ON_TIME_SECONDS;
  summary: ReportStatsSummary | undefined;

  setWindow(value: string): void {
    const seconds = parseWindow(value);
    if (seconds !== undefined && seconds !== this.seconds) {
      this.windowChange.emit(seconds);
    }
  }
}
