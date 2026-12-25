import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import { PlanClock, planClock } from "../../core/Checkpoints";
import { AbilityUsageMap } from "../../core/Maps/AbilityUsageMap";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { formatGap } from "../sidepanel/sidepanel.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { AreaComponent } from "../area/area.component";
import { TranslatePipe } from "@ngx-translate/core";

@Component({
    selector: "multipleAbility",
    templateUrl: "./multipleAbility.component.html",
    styleUrls: ["./multipleAbility.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, AreaComponent, TranslatePipe]
})
export class MultipleAbilityComponent implements OnDestroy, ISidePanelComponent {
  items: AbilityUsageMap[];
  sorted: AbilityUsageMap[] = [];
  span = "";
  private sub: Subscription;

  constructor(
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams
  ) {
    this.items = this.data.items as AbilityUsageMap[];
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
    this.sorted = [...this.items].sort((a, b) => a.startAsNumber - b.startAsNumber);
    const first = this.sorted[0];
    const last = this.sorted[this.sorted.length - 1];
    this.span = first && last ? formatGap(first.startAsNumber, last.startAsNumber) : "";
  }

  select(ab: AbilityUsageMap) {
    this.dispatcher.dispatch("abilityClick", ab.id);
  }

  remove() {
    this.dispatcher.dispatch("abilitiesRemove", this.items.map(p => p.id));
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
