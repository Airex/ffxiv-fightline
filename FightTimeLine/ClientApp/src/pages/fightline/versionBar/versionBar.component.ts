import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from "@angular/core";
import { DatePipe } from "@angular/common";
import { TranslatePipe } from "@ngx-translate/core";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { VersionDiff, VersionDiffCounts } from "../../../core/PlanVersionDiff";
import { IPlanVersion } from "../../../core/PlanVersions";

/**
 * The bar over the timeline while a version is compared with the plan: which version, how many
 * uses were moved, added and removed since, how many attack changes and other changes, the list
 * of all of them and Close. The comparison is the page's: the bar only shows it. It looks as the
 * pull comparison's bar, whose styles it takes.
 */
@Component({
  selector: "versionBar",
  templateUrl: "./versionBar.component.html",
  styleUrls: ["../pullBar/pullBar.component.css", "./versionBar.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, NzIconDirective, ɵNzTransitionPatchDirective, DatePipe],
})
export class VersionBarComponent {
  @Input() version: IPlanVersion | undefined;
  @Input() set diff(value: VersionDiff | undefined) {
    this.counts = value?.counts;
  }
  /** The page has no saved plan, so a table cannot open it. */
  @Input() tableDisabled = false;

  @Output() openTable = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();

  counts: VersionDiffCounts | undefined;
}
