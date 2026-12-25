import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from "@angular/core";
import { Router } from "@angular/router";
import { NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { Observable, Subscription } from "rxjs";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { PlanRow, filterPlans, isPlainClick, planRows } from "./fightLoad.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputWrapperComponent, NzInputPrefixDirective, NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { DatePipe } from "@angular/common";
import { TranslatePipe } from "@ngx-translate/core";

/**
 * The user's saved plans, and those of others the user is an editor of: open one, delete one of
 * the user's own or leave one of someone else. The plans are links, so one can also be opened in
 * a new tab.
 */
@Component({
    selector: "fightLoadDialog",
    templateUrl: "./fightLoadDialog.component.html",
    styleUrls: ["./fightLoadDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzInputWrapperComponent, NzInputPrefixDirective, NzInputDirective, FormsModule, NzAlertComponent, CustomScrollDirective, NzSpinComponent, NzButtonComponent, NzWaveDirective, NzPopconfirmDirective, NzModalFooterDirective, DatePipe, TranslatePipe]
})
export class FightLoadDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  plans: PlanRow[] = [];
  shown: PlanRow[] = [];
  query = "";
  loading = true;
  /** What failed last: loading the list, deleting a plan or leaving one. */
  failure: "load" | "remove" | "leave" | null = null;
  /** The id of the plan being deleted or left. */
  removing: string | null = null;
  private subs: Subscription[] = [];

  constructor(
    public dialogRef: NzModalRef,
    @Inject(fightServiceToken) private service: IFightService,
    private router: Router,
    // the modal container is OnPush: the answer of the server does not redraw the dialog by itself
    private cdr: ChangeDetectorRef,
    @Inject(authenticationServiceToken) private authentication: Pick<IAuthenticationService, "username">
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
    this.takeAway(plan, "remove", () => this.service.removeFights([plan.id]));
  }

  /** The user is no longer an editor of someone else's plan: it leaves their list, and stays the owner's. */
  leave(plan: PlanRow): void {
    this.takeAway(plan, "leave", () => this.service.removeEditor(plan.id, this.authentication.username));
  }

  private takeAway(plan: PlanRow, how: "remove" | "leave", ask: () => Observable<unknown>): void {
    if (this.removing) {
      return;
    }
    this.removing = plan.id;
    this.failure = null;
    this.subs.push(ask().subscribe({
      next: () => {
        this.plans = this.plans.filter((p) => p.id !== plan.id);
        this.filter();
      },
      error: (error) => {
        console.error(error);
        this.failure = how;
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
