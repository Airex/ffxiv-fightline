import { Component, ElementRef, EventEmitter, HostListener, Output, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import type { PlanSetting } from "../../../core/commands/SetPlanSettingCommand";
import { Holders } from "../../../core/Holders";
import { VisStorageService } from "../../../services/VisStorageService";
import { PLAN_SETTINGS, PlanSettingOption } from "./calculation.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { PopoverToggleDirective } from "../../../helpers/popoverToggle.directive";
import { PanelColumnsDirective } from "../panel-columns";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { TranslatePipe } from "@ngx-translate/core";

/** A plan setting turned on or off. */
export interface PlanSettingChange {
  setting: PlanSetting;
  value: boolean;
}

/**
 * The Calculation button of the plan toolbar and its panel: how the plan is worked out.
 * Its settings are kept with the plan, so they are the same for everyone who opens it.
 * The page makes the change, as a command everyone gets and that can be undone.
 */
@Component({
    selector: "calculationMenu",
    templateUrl: "./calculation.component.html",
    styleUrls: ["../toolbar-panel.css", "./calculation.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzPopoverDirective, PopoverToggleDirective, NzIconDirective, TranslatePipe, PanelColumnsDirective]
})
export class CalculationComponent {
  readonly options = PLAN_SETTINGS;
  open = false;
  private holders: Holders;

  @Output() changed: EventEmitter<PlanSettingChange> = new EventEmitter();

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;
  @ViewChild(NzPopoverDirective) private popover?: NzPopoverDirective;

  /** Moves the panel back into the window once it takes more columns (panel-columns.ts). */
  readonly repositionPanel = () => this.popover?.updatePosition();

  constructor(visStorage: VisStorageService) {
    this.holders = visStorage.holders;
  }

  isOn(option: PlanSettingOption): boolean {
    return !!this.holders[option.key];
  }

  toggle(option: PlanSettingOption): void {
    this.changed.emit({ setting: option.key, value: !this.isOn(option) });
  }

  onOpenChange(open: boolean): void {
    if (open) {
      // keyboard users land in the panel, which is drawn outside the toolbar
      setTimeout(() => this.panel?.nativeElement.focus());
    } else if (this.open && this.panel?.nativeElement.contains(document.activeElement)) {
      // closed with the keyboard: the focus would be lost with the panel. After a click
      // somewhere else on the page it is where the click put it, and stays there
      this.trigger?.nativeElement.focus();
    }
    this.open = open;
  }

  close(): void {
    this.open = false;
    this.trigger?.nativeElement.focus();
  }

  /** Escape closes the panel. The panel does so itself while the focus is in it: this is for when it is not. */
  @HostListener("document:keydown.escape")
  onEscape(): void {
    if (this.open) {
      this.close();
    }
  }

  trackOption(_: number, option: PlanSettingOption): string {
    return option.key;
  }
}
