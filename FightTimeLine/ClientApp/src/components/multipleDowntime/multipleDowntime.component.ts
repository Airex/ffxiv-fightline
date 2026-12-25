import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import { BossDownTimeMap } from "../../core/Maps/BossDownTimeMap";
import { planClock } from "../../core/Checkpoints";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { TranslatePipe } from "@ngx-translate/core";

/** The phases at the time clicked, when they overlap there. */
@Component({
    selector: "multipleDowntime-area",
    templateUrl: "./multipleDowntime.component.html",
    styleUrls: ["./multipleDowntime.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [TranslatePipe]
})
export class MultipleDownTimeComponent implements OnDestroy, ISidePanelComponent {
  items: BossDownTimeMap[];
  rows: { id: string; comment: string; color: string; from: string; to: string }[] = [];
  private sub: Subscription;

  constructor(
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams
  ) {
    this.items = this.data.items as BossDownTimeMap[];
    this.sub = this.data.refresh.subscribe(() => this.refresh());
    this.refresh();
  }

  refresh() {
    this.rows = [...this.items]
      .sort((a, b) => (a.start.valueOf() as number) - (b.start.valueOf() as number))
      .map(d => ({
        id: d.id,
        comment: d.comment,
        color: d.color,
        from: planClock(d.presenter).at(d.start),
        to: planClock(d.presenter).end(d.end),
      }));
  }

  select(id: string) {
    this.dispatcher.dispatch("selectDowntimes", id);
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
