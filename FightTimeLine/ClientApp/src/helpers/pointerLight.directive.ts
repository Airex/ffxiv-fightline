import { Directive, ElementRef, NgZone, OnDestroy, OnInit } from "@angular/core";

/**
 * Tells the style sheet where the pointer is over the element: `--mx` and `--my` in px from its top
 * left corner. The styles of whoever uses it draw the light there, as in a radial gradient
 * `at var(--mx) var(--my)` of an `::after` shown on hover.
 */
@Directive({ selector: "[pointerLight]" })
export class PointerLightDirective implements OnInit, OnDestroy {
  private readonly element: HTMLElement;
  private readonly follow = (event: PointerEvent) => {
    const box = this.element.getBoundingClientRect();
    this.element.style.setProperty("--mx", event.clientX - box.left + "px");
    this.element.style.setProperty("--my", event.clientY - box.top + "px");
  };

  constructor(host: ElementRef<HTMLElement>, private zone: NgZone) {
    this.element = host.nativeElement;
  }

  ngOnInit(): void {
    // nothing of the app changes with it
    this.zone.runOutsideAngular(() => this.element.addEventListener("pointermove", this.follow, { passive: true }));
  }

  ngOnDestroy(): void {
    this.element.removeEventListener("pointermove", this.follow);
  }
}
