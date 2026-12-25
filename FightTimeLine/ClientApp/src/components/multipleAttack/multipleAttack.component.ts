import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import * as M from "../../core/Models";
import { PlanClock, planClock } from "../../core/Checkpoints";
import { BossAttackMap } from "../../core/Maps/BossAttackMap";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { ATTACK_COLORS, formatGap, sharedColor } from "../sidepanel/sidepanel.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { AreaComponent } from "../area/area.component";
import { NgClass } from "@angular/common";
import { TranslatePipe } from "@ngx-translate/core";

@Component({
    selector: "multipleAttack",
    templateUrl: "./multipleAttack.component.html",
    styleUrls: ["./multipleAttack.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzTooltipDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, AreaComponent, NgClass, TranslatePipe]
})
export class MultipleAttackComponent implements OnDestroy, ISidePanelComponent {
  readonly colors = ATTACK_COLORS;
  items: BossAttackMap[];
  sorted: BossAttackMap[] = [];
  /** The time from the first selected attack to the last. */
  span = "";
  /** The colour all of them have: "" for none, undefined when they differ. */
  color: string | undefined;
  private sub: Subscription;

  constructor(
    @Inject("DispatcherPayloads")
    private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams
  ) {
    this.items = this.data.items as BossAttackMap[];
    this.sub = this.data.refresh.subscribe(() => this.refresh());
    this.refresh();
  }

  /** The clock the plan's times are shown by. */
  get clock(): PlanClock {
    return planClock(this.items[0]?.presenter);
  }

  get editable(): boolean {
    return this.data.mode === "default";
  }

  refresh() {
    // sorted apart: the panel keeps the items in the order they were selected
    this.sorted = [...this.items].sort((a, b) => a.startAsNumber - b.startAsNumber);
    const first = this.sorted[0];
    const last = this.sorted[this.sorted.length - 1];
    this.span = first && last ? formatGap(first.startAsNumber, last.startAsNumber) : "";
    this.color = sharedColor(this.items.map(i => i.attack.color));
  }

  typeClass(ab: BossAttackMap): string {
    return ab.attack.type === M.DamageType.Physical
      ? "physical"
      : ab.attack.type === M.DamageType.Magical ? "magical" : "";
  }

  select(ab: BossAttackMap) {
    this.dispatcher.dispatch("similarClick", ab.id);
  }

  remove() {
    this.dispatcher.dispatch("attacksRemove", this.items.map(p => p.id));
  }

  copy() {
    this.dispatcher.dispatch("attackCopy", this.sorted.map(t => t.id));
  }

  /** Opens the dialog that adds them again later in the fight, keeping the time between them. */
  repeat() {
    this.dispatcher.dispatch("attacksRepeat", this.sorted.map(t => t.id));
  }

  /** Opens the dialog that keeps them as a sequence of the plan, to place as one unit. */
  saveSequence() {
    this.dispatcher.dispatch("sequenceSave", this.sorted.map(t => t.id));
  }

  /** Colours them at once: it was chosen first and saved with a button of its own. */
  setColor(color: string) {
    this.dispatcher.dispatch("attacksSetColor", { ids: this.items.map(i => i.id), color: color || undefined });
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
