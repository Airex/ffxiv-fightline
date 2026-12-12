import { Directive, HostListener, OnDestroy, Self } from "@angular/core";
import { NzPopoverDirective } from "ng-zorro-antd/popover";

/**
 * A click on the button of a popover that is open closes it. The click trigger of ng-zorro
 * only ever opens the popover: it closes on a click anywhere else, but not on its own button,
 * which a toolbar button is expected to do.
 */
@Directive({ selector: "[nz-popover][popoverToggle]" })
export class PopoverToggleDirective implements OnDestroy {
  /** Whether the popover was open when the pointer, or the key, went down on the button. */
  private wasOpen = false;
  private closing?: ReturnType<typeof setTimeout>;

  constructor(@Self() private popover: NzPopoverDirective) {}

  ngOnDestroy(): void {
    clearTimeout(this.closing);
  }

  /** Before the click: a click itself cannot tell a popover it has just opened from one that was open. */
  @HostListener("pointerdown")
  @HostListener("keydown.enter")
  @HostListener("keydown.space")
  remember(): void {
    this.wasOpen = !!this.popover.component?.nzVisible;
  }

  @HostListener("click")
  toggle(): void {
    const wasOpen = this.wasOpen;
    this.wasOpen = false;
    if (!wasOpen) {
      return;
    }
    // After the popover's own listener of this click, whichever of the two the browser calls
    // first: it shows the popover, and would show it again right after it was hidden here.
    clearTimeout(this.closing);
    this.closing = setTimeout(() => this.popover.hide());
  }
}
