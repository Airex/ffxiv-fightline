import { calculateDuration } from "../../../core/Durations/functions";
import { AbilityUsageMap } from "../../../core/Maps/AbilityUsageMap";
import { DRAG_THRESHOLD_PX, draggedSeconds } from "./useEndDrag";

/** What the dragger needs of the plan area. */
export interface UseEndHost {
  /** The use with this id; undefined where uses cannot be moved. */
  use(id: string): Pick<AbilityUsageMap, "ability" | "calculatedDuration" | "startAsNumber" | "endAsNumber"> | undefined;
  /** The seconds as the label beside the handle shows them. */
  label(seconds: number): string;
  /** The handle was let go: the use is ended after these seconds, or runs its full time (undefined). */
  ended(usageId: string, seconds: number | undefined): void;
}

interface Drag {
  usageId: string;
  pointerId: number;
  /** Where the pointer was pressed. */
  x: number;
  handle: HTMLElement;
  /** Where the handle stood, in percent of the bar, and as its style says it. */
  left: number;
  style: string;
  /** The bar on the page, and how many seconds it is long. */
  bar: DOMRect;
  barSeconds: number;
  from: number;
  full: number;
  seconds: number | undefined;
  /** Beside the handle, from the first move on. */
  label?: HTMLElement;
}

/**
 * Drags the handle at the end of a use's effect (core/Frame). It listens on an element above the
 * timeline and in the capture phase: the timeline never hears of the press, so it neither
 * selects or moves the use nor pans.
 */
export class UseEndDragger {
  private drag?: Drag;

  constructor(private readonly root: HTMLElement, private readonly host: UseEndHost) {
    root.addEventListener("pointerdown", this.onDown, true);
  }

  destroy(): void {
    this.finish();
    this.root.removeEventListener("pointerdown", this.onDown, true);
  }

  private readonly onDown = (event: PointerEvent): void => {
    const target = event.target as Element | null;
    const handle = target?.closest?.<HTMLElement>(".use-end-handle");
    if (!handle || event.button !== 0 || this.drag) {
      return;
    }
    const usageId = handle.getAttribute("data-use");
    const use = this.host.use(usageId);
    const bar = handle.closest(".vis-item")?.getBoundingClientRect();
    if (!use || !bar?.width) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    this.drag = {
      usageId,
      pointerId: event.pointerId,
      x: event.clientX,
      handle,
      left: parseFloat(handle.style.left),
      style: handle.style.left,
      bar,
      barSeconds: (use.endAsNumber - use.startAsNumber) / 1000,
      from: use.calculatedDuration,
      full: calculateDuration(use.ability.ability),
      seconds: undefined,
    };
    // the element above keeps the pointer: the bar may be drawn again while it is held
    this.root.setPointerCapture?.(event.pointerId);
    window.addEventListener("pointermove", this.onMove, true);
    window.addEventListener("pointerup", this.onUp, true);
    window.addEventListener("pointercancel", this.onCancel, true);
    window.addEventListener("keydown", this.onKey, true);
  };

  private readonly onMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (event.pointerId !== drag.pointerId) {
      return;
    }
    event.stopPropagation();
    const moved = event.clientX - drag.x;
    if (!drag.label && Math.abs(moved) < DRAG_THRESHOLD_PX) {
      return;
    }
    if (!drag.label) {
      drag.label = document.createElement("div");
      drag.label.className = "use-end-label";
      this.root.appendChild(drag.label);
      this.root.classList.add("use-end-dragging");
      drag.handle.classList.add("dragging");
    }
    drag.seconds = draggedSeconds(drag.from, moved, drag.barSeconds / drag.bar.width, drag.full);
    const lasts = drag.seconds ?? drag.full;
    const left = drag.left + ((lasts - drag.from) / drag.barSeconds) * 100;
    drag.handle.style.left = `${left}%`;
    drag.label.textContent = this.host.label(lasts);
    drag.label.style.left = `${drag.bar.left + (drag.bar.width * left) / 100}px`;
    drag.label.style.top = `${drag.bar.top}px`;
  };

  private readonly onUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.drag.pointerId) {
      return;
    }
    event.stopPropagation();
    const { usageId, seconds, label } = this.drag;
    this.finish();
    if (label) {
      this.host.ended(usageId, seconds);
    }
  };

  private readonly onCancel = (event: PointerEvent): void => {
    if (event.pointerId === this.drag.pointerId) {
      this.finish();
    }
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      // it ends the drag only: the side panel stays open
      event.stopPropagation();
      this.finish();
    }
  };

  /** Ends the drag and puts the handle back: a use that changed is drawn again by the plan. */
  private finish(): void {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    this.drag = undefined;
    window.removeEventListener("pointermove", this.onMove, true);
    window.removeEventListener("pointerup", this.onUp, true);
    window.removeEventListener("pointercancel", this.onCancel, true);
    window.removeEventListener("keydown", this.onKey, true);
    if (this.root.hasPointerCapture?.(drag.pointerId)) {
      this.root.releasePointerCapture(drag.pointerId);
    }
    drag.handle.style.left = drag.style;
    drag.handle.classList.remove("dragging");
    drag.label?.remove();
    this.root.classList.remove("use-end-dragging");
  }
}
