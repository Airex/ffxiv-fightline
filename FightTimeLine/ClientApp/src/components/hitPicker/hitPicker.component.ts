import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { AttackHit, HIT_GROUPS, HIT_PATTERNS, HitGroup, HitPattern } from "../../core/HitPattern";

/** A player the picker offers. */
export interface HitPickerPlayer {
  id: string;
  name: string;
  icon: string;
}

/**
 * Who a boss attack hits: the pattern, and for a targeted or stack attack the groups and
 * players picked. Used by the boss attack dialog and the attack's side panel.
 */
@Component({
  selector: "hitPicker",
  templateUrl: "./hitPicker.component.html",
  styleUrls: ["./hitPicker.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe],
})
export class HitPickerComponent {
  readonly patterns = HIT_PATTERNS;
  readonly groups = HIT_GROUPS;

  @Input() hit: AttackHit = { pattern: "raidwide", targets: [] };
  @Input() players: HitPickerPlayer[] = [];
  /** Off where the plan cannot be changed: the choice is shown, not offered. */
  @Input() editable = true;
  /** Names the picker for screen readers and tells its pieces apart on one page. */
  @Input() idPrefix = "hit";
  @Output() hitChange = new EventEmitter<AttackHit>();

  get picksShown(): boolean {
    return this.hit.pattern !== "raidwide";
  }

  /** Nobody is picked: the attack hits no one (and its damage counts for no one). */
  get nobody(): boolean {
    return this.picksShown && !this.hit.targets.some((t) => this.groups.includes(t as HitGroup) || this.players.some((p) => p.id === t));
  }

  get hintKey(): string {
    return this.nobody ? "hitPicker.nobody" : "hitPicker.hint." + this.hit.pattern;
  }

  groupKey(group: HitGroup): string {
    return "hitPicker.group." + group.slice(1);
  }

  isPicked(target: string): boolean {
    return this.hit.targets.includes(target);
  }

  setPattern(pattern: HitPattern): void {
    if (this.editable && pattern !== this.hit.pattern) {
      // the picks stay, so going back to targeted from raidwide finds them again
      this.emit({ pattern, targets: this.hit.targets });
    }
  }

  toggle(target: string): void {
    if (!this.editable) {
      return;
    }
    const targets = this.isPicked(target) ? this.hit.targets.filter((t) => t !== target) : [...this.hit.targets, target];
    this.emit({ pattern: this.hit.pattern, targets });
  }

  /** Left and right arrows move between the patterns, as in a radio group. */
  onPatternKey(event: KeyboardEvent, index: number): void {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const next = (index + step + this.patterns.length) % this.patterns.length;
    this.setPattern(this.patterns[next]);
    const buttons = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>("[role=radio]");
    buttons?.[next]?.focus();
  }

  private emit(hit: AttackHit): void {
    this.hit = hit;
    this.hitChange.emit(hit);
  }
}
