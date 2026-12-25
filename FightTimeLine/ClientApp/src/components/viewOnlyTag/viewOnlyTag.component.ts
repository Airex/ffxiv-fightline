import { ChangeDetectionStrategy, Component, Input } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";

/** The View only tag of the top bar, on the timeline and on a table: its hint says who can change the plan. */
@Component({
  selector: "viewOnlyTag",
  template: `
    <span class="view-only" tabindex="0" nz-tooltip [nzTooltipTitle]="hint" nzTooltipPlacement="bottom" [attr.aria-description]="hint">
      <i nz-icon nzType="eye" aria-hidden="true"></i>{{ "fightline.viewOnly.tag" | translate }}
    </span>
  `,
  styleUrls: ["./viewOnlyTag.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzTooltipDirective, TranslatePipe],
})
export class ViewOnlyTagComponent {
  @Input() hint = "";
}
