import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import { BossDownTimeMap } from "../../core/Maps/BossDownTimeMap";
import { planClock } from "../../core/Checkpoints";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { DEFAULT_PHASE_COLOR, formatGap, PHASE_COLORS, sameColor } from "../sidepanel/sidepanel.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzColorPickerComponent } from "ng-zorro-antd/color-picker";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { TranslatePipe } from "@ngx-translate/core";

@Component({
    selector: "downtime-area",
    templateUrl: "./downtime.component.html",
    styleUrls: ["./downtime.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzInputDirective, FormsModule, NzButtonComponent, NzWaveDirective, NzColorPickerComponent, NzTooltipDirective, NzSwitchComponent, TranslatePipe]
})
export class DownTimeComponent implements OnDestroy, ISidePanelComponent {
  readonly colors = PHASE_COLORS;
  items: BossDownTimeMap[];
  color: string;
  comment = "";
  from: string;
  to: string;
  length: string;
  /** "Checkpoint when this phase ends". */
  checkpoint = false;
  /** When the fight restarts with it: the end of the phase. */
  restartsAt: string;
  /** The comment was changed and not saved: a change of the plan does not put the saved one back over it. */
  modified = false;
  /** The colour picker is open. */
  customOpen = false;
  /** What the picker opens on for a phase that has no colour. */
  readonly defaultCustom = DEFAULT_PHASE_COLOR;
  /**
   * The colour being picked. The picker reports every step of a drag: the phase gets
   * the colour once, when the picker closes, as one change to undo.
   */
  draft: string | null = null;
  private sub: Subscription;

  constructor(
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams
  ) {
    this.items = this.data.items as BossDownTimeMap[];
    this.sub = this.data.refresh.subscribe(() => this.refresh());
    this.refresh();
  }

  get it(): BossDownTimeMap {
    return this.items[0];
  }

  get editable(): boolean {
    return this.data.mode === "default";
  }

  /** The colour shown: the one being picked, else the phase's. */
  get shown(): string {
    return this.draft || this.color;
  }

  get isPreset(): boolean {
    return !this.shown || this.colors.some(c => sameColor(c, this.shown));
  }

  pickColor(color: string): void {
    this.draft = color;
  }

  onPickerOpen(open: boolean): void {
    this.customOpen = open;
    if (open) {
      return;
    }
    const draft = this.draft;
    this.draft = null;
    if (draft && !sameColor(draft, this.color)) {
      this.setColor(draft);
    }
  }

  isColor(c: string): boolean {
    return sameColor(c, this.color);
  }

  setColor(color: string) {
    this.color = color;
    this.dispatcher.dispatch("downTimeColor", { id: this.it.id, color });
  }

  setCheckpoint(checkpoint: boolean) {
    this.checkpoint = checkpoint;
    this.dispatcher.dispatch("downtimeCheckpoint", { id: this.it.id, checkpoint });
  }

  onComment(value: string) {
    this.comment = value;
    this.modified = value !== (this.it.comment || "");
  }

  saveComment() {
    this.dispatcher.dispatch("downtimeComment", { id: this.it.id, comment: this.comment.trim() });
    this.modified = false;
  }

  revertComment() {
    this.comment = this.it.comment || "";
    this.modified = false;
  }

  remove() {
    this.dispatcher.dispatch("downtimeRemove", this.it.id);
  }

  refresh() {
    if (!this.it) {
      return;
    }
    this.color = this.it.color;
    this.checkpoint = !!this.it.checkpoint;
    const clock = planClock(this.it.presenter);
    this.from = clock.at(this.it.start);
    this.to = clock.end(this.it.end);
    // a phase can be drawn from its end to its start
    this.restartsAt = clock.end(Math.max(this.it.start.valueOf(), this.it.end.valueOf()));
    this.length = formatGap(this.it.start.valueOf() as number, this.it.end.valueOf() as number);
    if (!this.modified) {
      this.comment = this.it.comment || "";
    }
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
