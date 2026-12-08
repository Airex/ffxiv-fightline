import { Component, ElementRef, HostListener, Input, ViewChild } from "@angular/core";
import { ToolsManager } from "../../../core/ToolsManager";
import { moveInList } from "../panel-keys";
import { ActiveTool, activeTool, ToolRow, toolRows } from "./tools.model";

/**
 * The Tools button of the plan toolbar and its panel. A tool puts the timeline into a mode of
 * its own: while one is on, the button gives way to its name, what to do next, and Done.
 */
@Component({
  selector: "toolsMenu",
  templateUrl: "./tools.component.html",
  styleUrls: ["../toolbar-panel.css", "../toolbar-commands.css", "./tools.component.css"]
})
export class ToolsComponent {
  @Input({ required: true }) manager: ToolsManager;

  open = false;
  rows: ToolRow[] = [];

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;

  /**
   * A crowded top bar scrolls sideways: when a tool is turned on, what the bar shows of it is
   * brought into view, so Done is in reach.
   */
  @ViewChild("toolOn") set toolOn(shown: ElementRef<HTMLElement> | undefined) {
    shown?.nativeElement.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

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
  }

  /** Turns the tool off. The Tools button is back then, and gets the focus the Done button had. */
  finish(): void {
    this.manager.setActive(null);
    setTimeout(() => this.trigger?.nativeElement.focus());
  }

  /**
   * Escape closes the panel, and leaves the tool that is on. It leaves the tool only when the
   * key is for the page itself: not while something is typed, and not while a dialog, a menu
   * or another panel is open, which Escape closes first.
   */
  @HostListener("document:keydown.escape", ["$event"])
  onEscape(event: KeyboardEvent): void {
    if (this.open) {
      this.close();
      return;
    }
    if (!this.manager?.current || event.defaultPrevented || this.isBusy(event.target as HTMLElement | null)) {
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
