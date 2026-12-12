import { Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { ToolsManager } from "../../../core/ToolsManager";
import { moveInList } from "../panel-keys";
import { ActiveTool, activeTool, ToolRow, toolRows } from "./tools.model";
import { NgTemplateOutlet } from "@angular/common";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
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
 * The Tools button of the plan toolbar and its panel. A tool puts the timeline into a mode of
 * its own: while one is on, the button gives way to its name, what to do next, and Done.
 */
@Component({
    selector: "toolsMenu",
    templateUrl: "./tools.component.html",
    styleUrls: ["../toolbar-panel.css", "../toolbar-commands.css", "./tools.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NgTemplateOutlet, NzTooltipDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzPopoverDirective, PopoverToggleDirective, NzIconDirective, TranslatePipe, PanelColumnsDirective]
})
export class ToolsComponent {
  @Input({ required: true }) manager: ToolsManager;
  /** Auto-plan, under the tools: it opens its dialog and puts the timeline into no mode. */
  @Output() autoPlan = new EventEmitter<void>();
  /** Whether the attack palette is shown in the side panel. */
  @Input() paletteOn = false;
  /** The attack palette, under the tools: it is shown or hidden. Stamp is turned on from it. */
  @Output() palette = new EventEmitter<void>();

  open = false;
  rows: ToolRow[] = [];

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;
  @ViewChild(NzPopoverDirective) private popover?: NzPopoverDirective;

  /** Moves the panel back into the window once it takes more columns (panel-columns.ts). */
  readonly repositionPanel = () => this.popover?.updatePosition();

  /**
   * A crowded top bar scrolls sideways: when a tool is turned on, what the bar shows of it is
   * brought into view, so Done is in reach.
   */
  @ViewChild("toolOn") set toolOn(shown: ElementRef<HTMLElement> | undefined) {
    this.toolOnElement = shown?.nativeElement;
    shown?.nativeElement.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  /**
   * A tool turned on from the panel takes the row that had the focus away with the panel, and
   * the Tools button with it: Done gets the focus once it is drawn. A tool the page turns on
   * (Copy in the side panel) leaves the focus where it is.
   */
  @ViewChild("done") set done(shown: ElementRef<HTMLElement> | undefined) {
    if (shown && this.focusDone) {
      this.focusDone = false;
      setTimeout(() => shown.nativeElement.focus());
    }
  }

  private toolOnElement?: HTMLElement;
  private focusDone = false;

  /** The tool that is on, with what it waits for now. */
  get active(): ActiveTool | null {
    return activeTool(this.manager?.current);
  }

  onOpenChange(open: boolean): void {
    if (open) {
      // what a tool has to work with can have changed since the panel was last open
      this.rows = toolRows(this.manager.all);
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

  use(row: ToolRow): void {
    if (row.idle) {
      return;
    }
    this.open = false;
    this.manager.setActive(row.name);
    this.focusDone = this.manager.active === row.name;
  }

  /** Closes the panel and asks the page to show the attack palette, or to hide it. */
  togglePalette(): void {
    this.open = false;
    this.palette.emit();
  }

  /** Closes the panel and asks the page for the auto-plan dialog. */
  openAutoPlan(): void {
    this.open = false;
    this.autoPlan.emit();
  }

  /** Turns the tool off. The Tools button is back then, and gets the focus the Done button had. */
  finish(): void {
    this.manager.setActive(null);
    setTimeout(() => this.trigger?.nativeElement.focus());
  }

  /**
   * Escape closes the panel, and leaves the tool that is on. It leaves the tool only when the
   * key is for the page itself: not while something is typed, and not while a dialog, a menu
   * or another panel is open, which Escape closes first. Pressed on Done, it is Done: the focus
   * goes to the Tools button that takes its place.
   */
  @HostListener("document:keydown.escape", ["$event"])
  onEscape(event: Event): void {
    if (this.open) {
      this.close();
      return;
    }
    if (!this.manager?.current || event.defaultPrevented || this.isBusy(event.target as HTMLElement | null)) {
      return;
    }
    if (this.toolOnElement?.contains(event.target as Node | null)) {
      this.finish();
      return;
    }
    this.manager.setActive(null);
  }

  /** The arrow keys, Home and End move between the tools. */
  onKey(event: KeyboardEvent): void {
    moveInList(this.panel?.nativeElement, event);
  }

  trackRow(_: number, row: ToolRow): string {
    return row.name;
  }

  private isBusy(target: HTMLElement | null): boolean {
    const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
    const inOverlay = !!target && typeof target.closest === "function" && !!target.closest(".cdk-overlay-container");
    return typing || inOverlay || !!document.querySelector(".ant-modal-wrap, .tp-panel");
  }
}
