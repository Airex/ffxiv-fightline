import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import {
  countStatuses,
  DEFAULT_ON_TIME_SECONDS,
  isToldShift,
  MAX_ON_TIME_SECONDS,
  PullComparison,
  PullData,
  toldShift,
  UseStatus,
} from "../../../core/PullComparison";
import { PullAlignment } from "../../../core/PullAlignment";
import { Utils } from "../../../core/Utils";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/** A count of the bar: how many planned uses went this way, or uses not in the plan. */
export interface PullCount {
  status: UseStatus | "extra";
  count: number;
  labelKey: string;
}

const ORDER: readonly (UseStatus | "extra")[] = ["onTime", "late", "early", "missed", "notReached", "extra"];

const COUNT_KEYS: Record<UseStatus | "extra", string> = {
  onTime: marker("pullComparison.count.onTime"),
  late: marker("pullComparison.count.late"),
  early: marker("pullComparison.count.early"),
  missed: marker("pullComparison.count.missed"),
  notReached: marker("pullComparison.count.notReached"),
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

/** What the bar says of the alignment: the stretches with a shift to tell, or a sentence without one. */
export interface AlignmentLine {
  messageKey?: string;
  stretches: { from: string; seconds: number; shiftKey: string }[];
}

const SHIFT_KEYS = {
  ahead: marker("pullComparison.shift.ahead"),
  behind: marker("pullComparison.shift.behind"),
} as const;

/** The bar's line on the alignment; none with following the boss's timeline switched off. */
export function alignmentLine(alignment: PullAlignment | undefined): AlignmentLine | undefined {
  if (!alignment) {
    return undefined;
  }
  if (!alignment.aligned) {
    return {
      messageKey:
        alignment.reason === "noPlanCasts"
          ? marker("pullComparison.bar.notAlignedPlan")
          : marker("pullComparison.bar.notAlignedPull"),
      stretches: [],
    };
  }
  const stretches = alignment.stretches
    .map((s) => ({ ...s, shift: toldShift(alignment, s.shift) }))
    .filter((s) => isToldShift(s.shift))
    .map((s) => ({
      from: stretchTime(s.begins),
      seconds: Math.round(Math.abs(s.shift) / 1000),
      shiftKey: s.shift < 0 ? SHIFT_KEYS.ahead : SHIFT_KEYS.behind,
    }));
  return stretches.length ? { stretches } : { messageKey: marker("pullComparison.bar.noShift"), stretches };
}

/** "5:18", as a time in a sentence. */
function stretchTime(at: number): string {
  return Utils.formatTime(new Date(at)).replace(/^0(?=\d:)/, "");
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
 * the planned uses went, the on-time window, whether the pull follows the boss's timeline and
 * where it runs ahead or behind, the comparison table and Close. The comparison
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
    this.alignment = alignmentLine(value?.alignment);
  }
  /** The names of the plan's jobs no player of the pull matches. */
  @Input() unmatchedJobs: string[] = [];
  /** The players of the pull no job of the plan matches. */
  @Input() unmatchedPlayers: string[] = [];
  /** The names of the plan's role slots, which are not compared. */
  @Input() slots: string[] = [];
  @Input() seconds = DEFAULT_ON_TIME_SECONDS;
  /** Follow the boss's timeline: the pull is aligned to the plan. */
  @Input() align = true;
  /** The page has no saved plan, so a table cannot open it. */
  @Input() tableDisabled = false;

  @Output() windowChange = new EventEmitter<number>();
  @Output() alignChange = new EventEmitter<boolean>();
  @Output() openTable = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  readonly max = MAX_ON_TIME_SECONDS;
  counts: PullCount[] = [];
  alignment: AlignmentLine | undefined;

  setWindow(value: string): void {
    const seconds = parseWindow(value);
    if (seconds !== undefined && seconds !== this.seconds) {
      this.windowChange.emit(seconds);
    }
  }
}
