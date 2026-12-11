import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import {
  countStatuses,
  DEFAULT_ON_TIME_SECONDS,
  MAX_ON_TIME_SECONDS,
  PullComparison,
  PullData,
  UseStatus,
} from "../../../core/PullComparison";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/** A count of the bar: how many planned uses went this way, or uses not in the plan. */
export interface PullCount {
  status: UseStatus | "extra";
  count: number;
  labelKey: string;
}

const ORDER: readonly (UseStatus | "extra")[] = ["onTime", "late", "early", "missed", "extra"];

const COUNT_KEYS: Record<UseStatus | "extra", string> = {
  onTime: marker("pullComparison.count.onTime"),
  late: marker("pullComparison.count.late"),
  early: marker("pullComparison.count.early"),
  missed: marker("pullComparison.count.missed"),
  extra: marker("pullComparison.count.extra"),
};

/** The counts of the bar, in its order. */
export function pullCounts(result: PullComparison | undefined): PullCount[] {
  if (!result) {
    return [];
  }
  const counts = countStatuses(result);
  return ORDER.map((status) => ({ status, count: counts[status], labelKey: COUNT_KEYS[status] }));
}

/** The window the user typed, kept to 0..30 s; undefined for something that is not a number. */
export function parseWindow(value: string): number | undefined {
  const n = Number(String(value).replace(",", "."));
  if (String(value).trim() === "" || !Number.isFinite(n)) {
    return undefined;
  }
  return Math.min(Math.max(Math.round(n), 0), MAX_ON_TIME_SECONDS);
}

/**
 * The bar over the timeline while the plan is compared with an FFLogs pull: which pull, how
 * the planned uses went, the on-time window, the comparison table and Close. The comparison
 * is the page's: the bar only shows it and asks for changes.
 */
@Component({
  selector: "pullBar",
  templateUrl: "./pullBar.component.html",
  styleUrls: ["./pullBar.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, NzIconDirective, ɵNzTransitionPatchDirective],
})
export class PullBarComponent {
  @Input() pull: PullData | undefined;
  @Input() set result(value: PullComparison | undefined) {
    this.counts = pullCounts(value);
  }
  /** The names of the plan's jobs no player of the pull matches. */
  @Input() unmatchedJobs: string[] = [];
  /** The players of the pull no job of the plan matches. */
  @Input() unmatchedPlayers: string[] = [];
  @Input() seconds = DEFAULT_ON_TIME_SECONDS;
  /** The page has no saved plan, so a table cannot open it. */
  @Input() tableDisabled = false;

  @Output() windowChange = new EventEmitter<number>();
  @Output() openTable = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  readonly max = MAX_ON_TIME_SECONDS;
  counts: PullCount[] = [];

  setWindow(value: string): void {
    const seconds = parseWindow(value);
    if (seconds !== undefined && seconds !== this.seconds) {
      this.windowChange.emit(seconds);
    }
  }
}
