import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from "@angular/core";
import { Router } from "@angular/router";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subscription } from "rxjs";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { PlanRow, filterPlans, isPlainClick, planRows } from "./fightLoad.model";

/**
 * The user's saved plans: open one, or delete one. The plans are links, so one can also be
 * opened in a new tab.
 */
@Component({
    selector: "fightLoadDialog",
    templateUrl: "./fightLoadDialog.component.html",
    styleUrls: ["./fightLoadDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class FightLoadDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  plans: PlanRow[] = [];
  shown: PlanRow[] = [];
  query = "";
  loading = true;
  /** What failed last: loading the list, or deleting a plan. */
  failure: "load" | "remove" | null = null;
  /** The id of the plan being deleted. */
  removing: string | null = null;
  private subs: Subscription[] = [];

  constructor(
    public dialogRef: NzModalRef,
    @Inject(fightServiceToken) private service: IFightService,
    private router: Router,
    // the modal container is OnPush: the answer of the server does not redraw the dialog by itself
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.load();
  }

  ngAfterViewInit(): void {
    setTimeout(() => document.getElementById("fight-load-search")?.focus());
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  load(): void {
    this.loading = true;
    this.failure = null;
    this.subs.push(this.service.getFightsForUser().subscribe({
      next: (fights) => {
        this.plans = planRows(fights);
        this.filter();
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.failure = "load";
        this.loading = false;
        this.cdr.markForCheck();
      },
    }));
  }

  filter(): void {
    this.shown = filterPlans(this.plans, this.query);
  }

  /** Enter in the search opens the first plan listed. */
  openFirst(event: Event): void {
    if ((event as KeyboardEvent).isComposing || !this.shown.length) {
      return;
    }
    event.preventDefault();
    this.go(this.shown[0]);
  }

  /** A plain click opens the plan here; Ctrl, Shift or the middle button leave it to the browser. */
  open(event: MouseEvent, plan: PlanRow): void {
    if (!isPlainClick(event)) {
      return;
    }
    event.preventDefault();
    this.go(plan);
  }

  remove(plan: PlanRow): void {
    if (this.removing) {
      return;
    }
    this.removing = plan.id;
    this.failure = null;
    this.subs.push(this.service.removeFights([plan.id]).subscribe({
      next: () => {
        this.plans = this.plans.filter((p) => p.id !== plan.id);
        this.filter();
      },
      error: (error) => {
        console.error(error);
        this.failure = "remove";
        this.removing = null;
        this.cdr.markForCheck();
      },
      complete: () => {
        this.removing = null;
        this.cdr.markForCheck();
      },
    }));
  }

  close(): void {
    this.dialogRef.destroy();
  }

  private go(plan: PlanRow): void {
    this.dialogRef.afterClose.subscribe(() => this.router.navigateByUrl("/" + plan.id));
    this.dialogRef.destroy();
  }
}
