import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from "@angular/core";
import { Router } from "@angular/router";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { Observable, Subscription } from "rxjs";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { PLAN_TABLE_VIEWS, PlanNamesService } from "../../services/PlanNamesService";
import { ActivitySource, IRecentActivity, IRecentStorage, RecentActivityService } from "../../services/RecentActivitiesService";
import { DeviceGroup, FightLoadDialogData, PlanListTab, PlanRow, deviceGroups, filterPlans, firstOf, isPlainClick, planRows } from "./fightLoad.model";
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
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { DatePipe } from "@angular/common";
import { TranslatePipe } from "@ngx-translate/core";

type Activity = Partial<IRecentActivity>;

/**
 * All plans, in two lists. On this device: the plans this browser opened, to open, also as a
 * table, pin or take off the list. Saved to account: the user's saved plans, and those of others
 * the user is an editor of, to open, delete (the user's own) or leave (someone else's). The plans
 * are links, so one can also be opened in a new tab.
 */
@Component({
    selector: "fightLoadDialog",
    templateUrl: "./fightLoadDialog.component.html",
    styleUrls: ["./fightLoadDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzInputWrapperComponent, NzInputPrefixDirective, NzInputDirective, FormsModule, NzAlertComponent, CustomScrollDirective, NzSpinComponent, NzButtonComponent, NzWaveDirective, NzPopconfirmDirective, NzDropdownDirective, NzDropdownMenuComponent, NzMenuDirective, NzMenuItemComponent, NzModalFooterDirective, DatePipe, TranslatePipe]
})
export class FightLoadDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  tab: PlanListTab;

  /** On this device: how many plans the list has, and those that match the search. */
  deviceCount = 0;
  groups: DeviceGroup[] = [];
  /** The time the list was read: "3 hours ago" counts from it. */
  now = new Date();
  readonly tableViews = PLAN_TABLE_VIEWS;
  readonly ActivitySource = ActivitySource;
  /** The plan whose table menu or confirmation is open: its actions stay in sight. */
  menuFor: string | null = null;

  /** Saved to account. */
  plans: PlanRow[] = [];
  shown: PlanRow[] = [];
  query = "";
  loading = true;
  /** What failed last: loading the list, deleting a plan or leaving one. */
  failure: "load" | "remove" | "leave" | null = null;
  /** The id of the plan being deleted or left. */
  removing: string | null = null;
  private activities: Activity[] = [];
  /** The account's plans are asked for once, when their tab first shows. */
  private asked = false;
  private subs: Subscription[] = [];

  constructor(
    public dialogRef: NzModalRef,
    @Inject(fightServiceToken) private service: IFightService,
    private router: Router,
    // the modal container is OnPush: the answer of the server does not redraw the dialog by itself
    private cdr: ChangeDetectorRef,
    @Inject(authenticationServiceToken) private authentication: Pick<IAuthenticationService, "username" | "authenticated">,
    private dialogs: DialogService,
    private recent: RecentActivityService,
    public names: PlanNamesService,
    @Inject(NZ_MODAL_DATA) data: FightLoadDialogData | null
  ) {
    this.tab = data?.tab || "account";
  }

  get signedIn(): boolean {
    return this.authentication.authenticated;
  }

  ngOnInit(): void {
    this.readDevice();
    this.selectTab(this.tab);
  }

  ngAfterViewInit(): void {
    setTimeout(() => document.getElementById("fight-load-search")?.focus());
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  selectTab(tab: PlanListTab): void {
    this.tab = tab;
    if (tab === "account" && this.signedIn && !this.asked) {
      this.load();
    }
  }

  load(): void {
    this.asked = true;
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
    this.groups = deviceGroups(this.activities, this.query, this.now);
  }

  /** Enter in the search opens the first plan listed in the tab shown. */
  openFirst(event: Event): void {
    const url = this.firstUrl();
    if ((event as KeyboardEvent).isComposing || !url) {
      return;
    }
    event.preventDefault();
    this.go(url);
  }

  private firstUrl(): string | undefined {
    return this.tab === "device" ? firstOf(this.groups)?.url : this.shown[0] && this.urlOf(this.shown[0]);
  }

  /** A plain click opens the plan here; Ctrl, Shift or the middle button leave it to the browser. */
  open(event: MouseEvent, plan: PlanRow): void {
    this.follow(event, this.urlOf(plan));
  }

  /** The same for a plan of this device. */
  openActivity(event: MouseEvent, item: Activity): void {
    this.follow(event, item.url);
  }

  private follow(event: MouseEvent, url: string): void {
    if (!isPlainClick(event)) {
      return;
    }
    event.preventDefault();
    this.go(url);
  }

  openTable(item: Activity, view: string): void {
    window.open("/table/" + item.id + "/" + view, "_blank", "noopener");
  }

  togglePin(item: Activity): void {
    this.changeDevice((storage) => {
      const found = storage.activities.find((a) => a.id.toLowerCase() === item.id.toLowerCase());
      if (found) {
        found.pinned = !found.pinned;
      }
    });
  }

  /** Takes a plan off the list of this device; the plan itself stays. */
  forget(item: Activity): void {
    this.changeDevice((storage) => {
      storage.activities = storage.activities.filter((a) => a.id !== item.id);
    });
  }

  setMenuFor(item: Activity, open: boolean): void {
    if (open) {
      this.menuFor = item.id;
    } else if (this.menuFor === item.id) {
      this.menuFor = null;
    }
    this.cdr.markForCheck();
  }

  private changeDevice(change: (storage: IRecentStorage) => void): void {
    const storage = this.recent.load();
    change(storage);
    this.recent.save(storage);
    this.readDevice();
    this.cdr.markForCheck();
  }

  private readDevice(): void {
    this.activities = this.recent.load().activities;
    this.deviceCount = this.activities.length;
    this.now = new Date();
    this.filter();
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

  /** Saved plans need an account: the login takes the place of this dialog. */
  signIn(): void {
    this.dialogRef.afterClose.subscribe(() => this.dialogs.openLogin());
    this.dialogRef.destroy();
  }

  private urlOf(plan: PlanRow): string {
    return "/" + plan.id;
  }

  private go(url: string): void {
    this.dialogRef.afterClose.subscribe(() => this.router.navigateByUrl(url));
    this.dialogRef.destroy();
  }
}
