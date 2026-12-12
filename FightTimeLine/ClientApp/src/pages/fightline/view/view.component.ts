import { Component, ElementRef, EventEmitter, HostListener, Output, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { defaultView, IView } from "../../../core/Models";
import { PresenterManager } from "../../../core/PresentationManager";
import { VisStorageService } from "../../../services/VisStorageService";
import { setViewOption, VIEW_GROUPS, ViewOption } from "./view.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { PopoverToggleDirective } from "../../../helpers/popoverToggle.directive";
import { PanelColumnsDirective } from "../panel-columns";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { TranslatePipe } from "@ngx-translate/core";

/**
 * The View button of the plan toolbar and its panel: how the timeline is drawn. Each option says
 * in a line and a small picture what it draws.
 */
@Component({
    selector: "viewMenu",
    templateUrl: "./view.component.html",
    styleUrls: ["../toolbar-panel.css", "./view.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzPopoverDirective, PopoverToggleDirective, NzIconDirective, TranslatePipe, PanelColumnsDirective]
})
export class ViewComponent {
  public presenterManager: PresenterManager;
  readonly groups = VIEW_GROUPS;
  open = false;

  @Output() public changed: EventEmitter<IView> = new EventEmitter();

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;
  @ViewChild(NzPopoverDirective) private popover?: NzPopoverDirective;

  /** Moves the panel back into the window once it takes more columns (panel-columns.ts). */
  readonly repositionPanel = () => this.popover?.updatePosition();

  constructor(visStorage: VisStorageService) {
    this.presenterManager = visStorage.presenter;
  }

  get view(): IView {
    return this.presenterManager.view;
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

  toggle(key: keyof IView): void {
    this.presenterManager.view = setViewOption(this.view, key, !this.view?.[key] as never);
    this.changed.emit(this.presenterManager.view);
  }

  /** The value of an option that is a choice; an older view has none and takes the default. */
  valueOf(key: keyof IView): unknown {
    return this.view?.[key] ?? defaultView()[key];
  }

  choose(key: keyof IView, value: string): void {
    if (this.valueOf(key) === value) {
      return;
    }
    this.presenterManager.view = setViewOption(this.view, key, value as never);
    this.changed.emit(this.presenterManager.view);
  }

  /** Left and right arrows move between the values of a choice, as in a radio group. */
  onChoiceKey(event: KeyboardEvent, option: ViewOption, index: number): void {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    const choices = option.choices;
    if (!step || !choices) {
      return;
    }
    // the timeline would move what is selected with the arrows
    event.preventDefault();
    event.stopPropagation();
    const next = (index + step + choices.length) % choices.length;
    this.choose(option.key, choices[next].value);
    const buttons = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>("[role=radio]");
    buttons?.[next]?.focus();
  }

  trackOption(_: number, option: ViewOption): string {
    return option.key;
  }
}
