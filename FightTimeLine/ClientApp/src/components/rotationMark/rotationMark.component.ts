import { ChangeDetectionStrategy, Component } from "@angular/core";

/**
 * The rotation planner's mark: three weaponskills in a row and an arrow that comes back from the
 * last to the first, as a loop does. In the planner's own accent; a user of the mark sizes it
 * with a class of its own on the element.
 */
@Component({
  selector: "rotation-mark",
  template: `
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path class="loop" d="M15.7 9.6A5.7 5.7 0 0 0 4.3 9.6" />
      <path class="loop" d="M1.9 7.3 4.3 9.9 6.9 7.5" />
      <rect x="1.9" y="12.6" width="4.6" height="4.6" rx="1.2" />
      <rect x="7.7" y="12.6" width="4.6" height="4.6" rx="1.2" />
      <rect x="13.5" y="12.6" width="4.6" height="4.6" rx="1.2" />
    </svg>
  `,
  styles: [`
    :host { display: inline-flex; flex: none; width: 20px; height: 20px; color: var(--rotation-accent); }
    svg { width: 100%; height: 100%; fill: currentColor; }
    .loop { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RotationMarkComponent {}
