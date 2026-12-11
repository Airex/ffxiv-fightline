import { AfterViewInit, Directive, ElementRef, HostListener, Input, OnDestroy } from "@angular/core";

/** The most columns a panel takes, however much it holds. */
export const MAX_PANEL_COLUMNS = 3;
/** What the panel keeps clear of the window's edges, as its CSS max-width does. */
const EDGE = 16;

/**
 * How many columns a panel needs so that it does not scroll: one when it fits, else as few as
 * its height needs, no more than the window's width allows (and MAX_PANEL_COLUMNS).
 */
export function columnsFor(
  contentHeight: number,
  availableHeight: number,
  columnWidth: number,
  availableWidth: number,
  max = MAX_PANEL_COLUMNS
): number {
  if (contentHeight <= availableHeight + 1 || availableHeight <= 0 || columnWidth <= 0) {
    return 1;
  }
  const byWidth = Math.max(1, Math.floor(availableWidth / columnWidth));
  return Math.max(1, Math.min(max, byWidth, Math.ceil(contentHeight / availableHeight)));
}

/**
 * Lays a panel of the plan toolbar out in columns when one column would not fit the window's
 * height: a long menu is read side by side instead of scrolled. The groups of the panel are
 * never split between columns. Measured when the panel opens and when the window is resized;
 * `reposition` then lets the popover move the wider panel back into the window.
 */
@Directive({
  selector: "[tpColumns]",
})
export class PanelColumnsDirective implements AfterViewInit, OnDestroy {
  /** Moves the popover the panel is in, once its width changed. */
  @Input("tpColumns") reposition: (() => void) | "" | undefined;

  private frame = 0;

  constructor(private host: ElementRef<HTMLElement>) {}

  ngAfterViewInit(): void {
    this.schedule();
  }

  @HostListener("window:resize")
  schedule(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.fit());
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
  }

  /** Measures the panel as one column, then takes as many columns as it needs. */
  fit(): void {
    const panel = this.host.nativeElement;
    const before = panel.dataset.columns;
    setColumns(panel, 1, 0);
    const columnWidth = panel.offsetWidth;
    const available = panel.clientHeight;
    const maxColumns = Math.max(1, Math.min(MAX_PANEL_COLUMNS, Math.floor((window.innerWidth - EDGE) / columnWidth)));
    let columns = columnsFor(panel.scrollHeight, available, columnWidth, window.innerWidth - EDGE);
    setColumns(panel, columns, columnWidth);
    // a group is never split, so the columns can come out longer than the height alone says
    while (columns < maxColumns && panel.scrollHeight > panel.clientHeight + 1) {
      columns++;
      setColumns(panel, columns, columnWidth);
    }
    if ((panel.dataset.columns ?? undefined) !== before && typeof this.reposition === "function") {
      this.reposition();
    }
  }
}

function setColumns(panel: HTMLElement, columns: number, columnWidth: number): void {
  if (columns <= 1) {
    delete panel.dataset.columns;
    panel.style.removeProperty("column-count");
    panel.style.removeProperty("width");
    return;
  }
  panel.dataset.columns = String(columns);
  panel.style.columnCount = String(columns);
  panel.style.width = `${columns * columnWidth}px`;
}
