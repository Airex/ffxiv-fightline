import {
  Directive,
  EventEmitter,
  HostListener,
  OnDestroy,
  Output
} from "@angular/core";


import { DialogService } from "../services/DialogService";

/** The names of the commands the keys give. */
export const KEY_COMMANDS = ["delete", "undo", "redo", "keyMove"] as const;

/** What a key pressed on the timeline asks for. `delta` is how far the arrows move what is selected. */
export type KeyCommand =
  | { name: Exclude<(typeof KEY_COMMANDS)[number], "keyMove"> }
  | { name: "keyMove"; data: { delta: number } };

@Directive({ selector: "[keyHandler]" })
export class KeyHandlerDirective implements OnDestroy {

  @Output() command = new EventEmitter<KeyCommand>();

  code = null;
  private timer: ReturnType<typeof setTimeout>;

  @HostListener("window:keydown", ["$event"])
  onKeyDown(event) {
    // Delete, the arrows and Ctrl+Z belong to the field being typed in
    // (a note in the side panel, a preset name), not to the timeline
    if (this.isEditable(event.target)) {
      return;
    }
    // Delete and the arrows also belong to the menu or panel the focus is in (the jobs of
    // Add Job, the levels of the filter). Undo and redo are for the plan from there too.
    if (this.isInOverlay(event.target) && !this.isUndoOrRedo(event)) {
      return;
    }
    this.code = event.code;
    this.handleKey(event);
  }

  private isEditable(target: any): boolean {
    if (!target || !target.tagName) {
      return false;
    }
    return !!target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].indexOf(target.tagName) >= 0;
  }

  /** Menus, popovers and panels are all drawn in the overlay container of the page. */
  private isInOverlay(target: any): boolean {
    return !!target && typeof target.closest === "function" && !!target.closest(".cdk-overlay-container");
  }

  private isUndoOrRedo(event: any): boolean {
    return !!event.ctrlKey && (event.code === "KeyZ" || event.code === "KeyY");
  }

  private handleKey(event: any) {
    if (this.code !== event.code || this.dialogService.isAnyDialogOpened) {
      return;
    }

    if (event.key === "Delete") {
      this.command.next({ name: "delete" });
    } else
      if (event.code === "KeyZ" && event.ctrlKey) {
        this.command.next({ name: "undo" });
      } else
        if (event.code === "KeyY" && event.ctrlKey) {
          this.command.next({ name: "redo" });
        } else

          if (event.code === "ArrowLeft") {
            this.command.next({ name: "keyMove", data: { delta: -1 * (event.ctrlKey ? 10 : 1) } });
          } else
            if (event.code === "ArrowRight") {
              this.command.next({ name: "keyMove", data: { delta: 1 * (event.ctrlKey ? 10 : 1) } });
            }
    // one repeat timer at a time: the browser sends keydown again and again
    // while a key is held, and each of them used to start a timer of its own
    this.stopRepeat();
    this.timer = setTimeout(() => this.handleKey(event), 500);
  }

  private stopRepeat() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  @HostListener("window:keyup", ["$event"])
  onKeyUp(event) {
    this.code = null;
    this.stopRepeat();
  }

  // keyup does not arrive when the window loses focus with a key held
  @HostListener("window:blur")
  onBlur() {
    this.code = null;
    this.stopRepeat();
  }

  ngOnDestroy(): void {
    this.stopRepeat();
  }

  constructor(private dialogService: DialogService) {
  }
}
