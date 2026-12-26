import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy } from "@angular/core";

/**
 * How the planner's top bar gets shorter, step by step, when its items have no room: the
 * rotation's name gets a shorter field, then the planner's name goes, then the buttons keep only
 * their icons. Each is a class on the bar, kept by the steps after it; the style sheet of the page
 * says what it does.
 */
export const BAR_STEPS = ["short-name", "no-brand", "icons-only"] as const;

/**
 * Shows as much of the planner's top bar as fits beside what stands at its right end. It is
 * measured, not worked out from the width of the window: the texts are longer in some languages.
 * All of it is shown where the browser cannot measure.
 */
@Directive({ selector: "toolbar[barFit]" })
export class BarFitDirective implements AfterViewInit, OnDestroy {
  private readonly bar: HTMLElement;
  private room: ResizeObserver | null = null;
  private items: MutationObserver | null = null;

  constructor(host: ElementRef<HTMLElement>, private zone: NgZone) {
    this.bar = host.nativeElement;
  }

  ngAfterViewInit(): void {
    // the part of the shared toolbar the page's items are in: it has the width the right end leaves
    const content = this.bar.querySelector<HTMLElement>(".content");
    if (!content || typeof ResizeObserver !== "function") {
      return;
    }
    const fit = () => this.fit(content);
    // nothing of the app changes with it
    this.zone.runOutsideAngular(() => {
      this.room = new ResizeObserver(fit);
      this.room.observe(content);
      // a rotation loaded, another language, an icon that came: both observers tell before the frame is painted
      this.items = new MutationObserver(fit);
      this.items.observe(content, { childList: true, characterData: true, subtree: true });
    });
  }

  ngOnDestroy(): void {
    this.room?.disconnect();
    this.items?.disconnect();
  }

  /** From everything on, a step more while the items are wider than their room. */
  private fit(content: HTMLElement): void {
    this.bar.classList.remove(...BAR_STEPS);
    for (const step of BAR_STEPS) {
      if (content.scrollWidth <= content.clientWidth) {
        return;
      }
      this.bar.classList.add(step);
    }
  }
}
