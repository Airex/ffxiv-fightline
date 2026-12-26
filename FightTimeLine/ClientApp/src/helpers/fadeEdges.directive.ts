import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy } from "@angular/core";

/**
 * Tells a row that scrolls sideways where it goes on: `more-left` and `more-right` on the element,
 * for its style sheet to fade that edge. Such a row draws no scrollbar, so this is what says that
 * there is more.
 */
@Directive({ selector: "[fadeEdges]" })
export class FadeEdgesDirective implements AfterViewInit, OnDestroy {
  private readonly element: HTMLElement;
  private room: ResizeObserver | null = null;
  private content: MutationObserver | null = null;
  private readonly measure = () => {
    const { scrollLeft, scrollWidth, clientWidth, classList } = this.element;
    classList.toggle("more-left", scrollLeft > 1);
    classList.toggle("more-right", scrollWidth - clientWidth - scrollLeft > 1);
  };

  constructor(host: ElementRef<HTMLElement>, private zone: NgZone) {
    this.element = host.nativeElement;
  }

  ngAfterViewInit(): void {
    if (typeof ResizeObserver !== "function") {
      return;
    }
    // nothing of the app changes with it
    this.zone.runOutsideAngular(() => {
      this.element.addEventListener("scroll", this.measure, { passive: true });
      this.room = new ResizeObserver(this.measure);
      this.room.observe(this.element);
      // another language, or other things in the row
      this.content = new MutationObserver(this.measure);
      this.content.observe(this.element, { childList: true, characterData: true, subtree: true });
    });
  }

  ngOnDestroy(): void {
    this.element.removeEventListener("scroll", this.measure);
    this.room?.disconnect();
    this.content?.disconnect();
  }
}
