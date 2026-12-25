import { ChangeDetectionStrategy, Component, Inject, OnDestroy, OnInit } from "@angular/core";
import { Location } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { NzOptionComponent, NzSelectComponent } from "ng-zorro-antd/select";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { firstValueFrom, Subscription } from "rxjs";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import {
  cycleJobFilter,
  formatGalleryQuery,
  GALLERY_LIMITS,
  GALLERY_PATH,
  GalleryFight,
  GalleryList,
  GalleryQuery,
  GallerySort,
  hasGalleryFilters,
  JobFilterState,
  jobFilterState,
  parseGalleryQuery,
  PublishedPlan,
} from "../../core/Gallery";
import { SupportedLanguages } from "../../core/Models";
import { formatPlanLength } from "../../core/PlanSummary";
import { bossIconUrl } from "../../dialogs/ffLogsImportDialog/ffLogsImport.model";
import { confirmUnpublish } from "../../dialogs/publishDialog/publish.model";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { localeFor } from "../../helpers/locale";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { JobColumn, jobColumns, JobTile, jobTile } from "../fightline/addJob/addJob.model";

/** How long the typing in the search has to stop before the list is asked for. */
const SEARCH_DELAY_MS = 400;
/** Job icons a card shows before it counts the rest. */
const CARD_JOBS = 12;

export type GalleryState = "loading" | "loaded" | "failed" | "signIn";

/**
 * The page of published plans: all of them, the user's bookmarks and the user's own, by fight,
 * jobs and text. The filters are in the page's address, so a filtered list can be linked and the
 * browser's Back goes through them.
 */
@Component({
  selector: "gallery",
  templateUrl: "./gallery.component.html",
  styleUrls: ["./gallery.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ToolbarComponent, CustomScrollDirective, FormsModule, RouterLink, TranslatePipe, NzButtonComponent, ɵNzTransitionPatchDirective,
    NzWaveDirective, NzDropdownDirective, NzDropdownMenuComponent, NzIconDirective, NzInputDirective, NzMenuDirective, NzMenuItemComponent,
    NzOptionComponent, NzSelectComponent, NzSpinComponent,
  ],
})
export class GalleryComponent implements OnInit, OnDestroy {
  readonly lists: readonly { id: GalleryList; labelKey: string }[] = [
    { id: "all", labelKey: marker("gallery.list.all") },
    { id: "bookmarked", labelKey: marker("gallery.list.bookmarked") },
    { id: "mine", labelKey: marker("gallery.list.mine") },
  ];
  readonly sorts: readonly { id: GallerySort; labelKey: string }[] = [
    { id: "top", labelKey: marker("gallery.sort.top") },
    { id: "new", labelKey: marker("gallery.sort.new") },
  ];
  readonly maxSearch = GALLERY_LIMITS.title;
  readonly bossIcon = bossIconUrl;

  /** A fight FFLogs has no picture of: its place stays empty, without the browser's broken picture. */
  hideImage(event: Event): void {
    (event.target as HTMLElement).style.visibility = "hidden";
  }
  readonly length = formatPlanLength;

  query: GalleryQuery;
  /** The search as it is typed: it is asked for a moment after the typing stops. */
  search = "";
  state: GalleryState = "loading";
  items: PublishedPlan[] = [];
  total = 0;
  loadingMore = false;
  moreFailed = false;
  /** The fights there are plans of, for the filter. */
  fights: GalleryFight[] = [];
  /** The jobs and role slots to filter by, by role. */
  columns: JobColumn[] = [];
  /** On a phone the filters are folded away until they are asked for. */
  filtersOpen = false;
  /** The plan whose like, bookmark or removal is on its way. */
  busyId: string | null = null;

  private readonly jobNames: string[];
  /** The page of the list shown last. */
  private page = 0;
  /** Every question to the server gets a number: only the answer to the last one counts. */
  private asked = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private readonly subs = new Subscription();

  constructor(
    @Inject(fightServiceToken) private fightService: IFightService,
    @Inject(authenticationServiceToken) public auth: IAuthenticationService,
    @Inject(gameServiceToken) private gameService: IGameService,
    private dialogs: DialogService,
    private location: Location,
    private notification: ScreenNotificationsService,
    private language: LanguageService,
    private translate: TranslateService
  ) {
    const { jobRegistry } = gameService;
    this.jobNames = [...jobRegistry.getSlots(), ...jobRegistry.getJobs()].map((j) => j.name);
    this.query = this.readAddress();
    this.search = this.query.q;
  }

  ngOnInit(): void {
    this.nameJobs();
    this.subs.add(this.language.changed.subscribe(() => this.nameJobs()));
    // Back and Forward: the filters of that address. Another page's address is not this page's
    this.subs.add(this.location.subscribe(() => {
      if (this.location.path().split("?")[0] === GALLERY_PATH) {
        this.show(this.readAddress());
      }
    }));
    // likes, bookmarks and the user's own plans are each account's
    this.subs.add(this.auth.authenticatedChanged.subscribe(() => this.load()));
    this.load();
    this.loadFights();
  }

  ngOnDestroy(): void {
    this.asked++;
    clearTimeout(this.searchTimer);
    this.subs.unsubscribe();
  }

  // ---------------------------------------------------------------- the filters

  selectList(list: GalleryList): void {
    this.filter({ list });
  }

  selectFight(fight: number | null): void {
    this.filter({ fight: fight || 0 });
  }

  selectSort(sort: GallerySort): void {
    this.filter({ sort });
  }

  /** A click on a job: the plan has it, then has it not, then either. */
  cycleJob(job: string): void {
    this.filter(cycleJobFilter(this.query, job));
  }

  jobState(job: string): JobFilterState {
    return jobFilterState(this.query, job);
  }

  onSearch(text: string): void {
    this.search = text;
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.takeSearch(), SEARCH_DELAY_MS);
  }

  /** Enter, or the typing stopped. The address is replaced: Back does not go through what was typed. */
  takeSearch(): void {
    clearTimeout(this.searchTimer);
    const q = this.search.trim();
    if (q !== this.query.q) {
      this.query = { ...this.query, q };
      this.location.replaceState(GALLERY_PATH, formatGalleryQuery(this.query));
      this.load();
    }
  }

  clearFilters(): void {
    this.search = "";
    clearTimeout(this.searchTimer);
    this.filter({ fight: 0, with: [], without: [], q: "" });
  }

  get hasFilters(): boolean {
    return hasGalleryFilters(this.query);
  }

  /** How many filters are set: told on the button that unfolds them on a phone. */
  get filterCount(): number {
    const { fight, q } = this.query;
    return (fight ? 1 : 0) + this.query.with.length + this.query.without.length + (q ? 1 : 0);
  }

  /** The fight of the address when the list of fights does not have it, as one whose plans are gone. */
  get unlistedFight(): number {
    const { fight } = this.query;
    return fight && !this.fights.some((f) => f.reference === fight) ? fight : 0;
  }

  private filter(change: Partial<GalleryQuery>): void {
    // what is typed and not asked for yet counts too
    clearTimeout(this.searchTimer);
    const query = { ...this.query, q: this.search.trim(), ...change };
    const address = formatGalleryQuery(query);
    if (address === formatGalleryQuery(this.query)) {
      return;
    }
    this.query = query;
    this.location.go(GALLERY_PATH, address);
    this.load();
  }

  private readAddress(): GalleryQuery {
    const [, search = ""] = this.location.path().split("?");
    return parseGalleryQuery(search, this.jobNames);
  }

  private show(query: GalleryQuery): void {
    clearTimeout(this.searchTimer);
    this.query = query;
    this.search = query.q;
    this.load();
  }

  // ---------------------------------------------------------------- the list

  /** The first page of the list. Also what Try again does. */
  load(): void {
    const asked = ++this.asked;
    this.items = [];
    this.total = 0;
    this.page = 0;
    this.loadingMore = false;
    this.moreFailed = false;
    if (this.query.list !== "all" && !this.auth.authenticated) {
      this.state = "signIn";
      return;
    }
    this.state = "loading";
    this.fightService.getPublishedPlans(this.query, 0).subscribe({
      next: (page) => {
        if (asked === this.asked) {
          this.items = page.items;
          this.total = page.total;
          this.state = "loaded";
        }
      },
      error: (error) => {
        if (asked === this.asked) {
          console.error(error);
          // the sign-in has ended on the server
          this.state = error?.status === 401 ? "signIn" : "failed";
        }
      },
    });
  }

  get hasMore(): boolean {
    return this.state === "loaded" && this.items.length < this.total;
  }

  loadMore(): void {
    if (this.loadingMore || !this.hasMore) {
      return;
    }
    const { asked } = this;
    this.loadingMore = true;
    this.moreFailed = false;
    this.fightService.getPublishedPlans(this.query, this.page + 1).subscribe({
      next: (page) => {
        if (asked !== this.asked) {
          return;
        }
        this.loadingMore = false;
        this.page++;
        // a plan published meanwhile moves the others down: one can come a second time
        const shown = new Set(this.items.map((p) => p.id));
        this.items = [...this.items, ...page.items.filter((p) => !shown.has(p.id))];
        // an empty page is the end, whatever the number said
        this.total = page.items.length ? page.total : this.items.length;
      },
      error: (error) => {
        if (asked === this.asked) {
          console.error(error);
          this.loadingMore = false;
          this.moreFailed = true;
        }
      },
    });
  }

  /** What an empty list says, by the tab and whether it is filtered. */
  get emptyKey(): string {
    if (this.hasFilters) {
      return marker("gallery.empty.filtered");
    }
    switch (this.query.list) {
      case "bookmarked":
        return marker("gallery.empty.bookmarked");
      case "mine":
        return marker("gallery.empty.mine");
      default:
        return marker("gallery.empty.all");
    }
  }

  private loadFights(): void {
    this.fightService.getPublishedFights().subscribe({
      next: (fights) => (this.fights = fights || []),
      // without them the list still works, for all fights
      error: (error) => console.error(error),
    });
  }

  // ---------------------------------------------------------------- the cards

  signIn(): void {
    this.dialogs.openLogin();
  }

  async like(plan: PublishedPlan): Promise<void> {
    await this.mark(plan, async () => {
      const { likes, liked } = await firstValueFrom(this.fightService.likePlan(plan.id, !plan.liked));
      this.change(plan.id, { likes, liked });
    });
  }

  /** A plan no longer bookmarked stays in the list until it is loaded again: a slip is put right with a click. */
  async bookmark(plan: PublishedPlan): Promise<void> {
    await this.mark(plan, async () => {
      const { bookmarked } = await firstValueFrom(this.fightService.bookmarkPlan(plan.id, !plan.bookmarked));
      this.change(plan.id, { bookmarked, updatedSince: false });
    });
  }

  /** The owner's own plan, once they said so: it leaves the list. */
  async unpublish(plan: PublishedPlan): Promise<void> {
    if (this.busyId || !(await confirmUnpublish(this.dialogs))) {
      return;
    }
    await this.mark(plan, async () => {
      await firstValueFrom(this.fightService.unpublishPlan(plan.id));
      this.items = this.items.filter((p) => p.id !== plan.id);
      this.total = Math.max(0, this.total - 1);
      this.loadFights();
    });
  }

  /** The jobs of the plan as icons, the first few of them. */
  jobs(plan: PublishedPlan): JobTile[] {
    return plan.jobs.slice(0, CARD_JOBS).map((name) => {
      const job = this.gameService.jobRegistry.getJob(name);
      return job
        ? jobTile(job, this.languageCode)
        // a job added to the site after this page was loaded
        : ({ name, abbr: name, fullName: name } as JobTile);
    });
  }

  moreJobs(plan: PublishedPlan): number {
    return Math.max(0, plan.jobs.length - CARD_JOBS);
  }

  date(value: string): string {
    const date = new Date(value);
    return isNaN(date.valueOf())
      ? ""
      : new Intl.DateTimeFormat(localeFor(this.language.current), { dateStyle: "medium" }).format(date);
  }

  private change(id: string, change: Partial<PublishedPlan>): void {
    this.items = this.items.map((p) => (p.id === id ? { ...p, ...change } : p));
  }

  /** One change on the server at a time, of an account: a visitor signs in first. */
  private async mark(plan: PublishedPlan, action: () => Promise<void>): Promise<void> {
    if (!this.auth.authenticated) {
      this.signIn();
      return;
    }
    if (this.busyId) {
      return;
    }
    this.busyId = plan.id;
    try {
      await action();
    } catch (error) {
      console.error(error);
      this.notification.error(this.translate.instant(marker("gallery.failed")));
    } finally {
      this.busyId = null;
    }
  }

  private get languageCode(): SupportedLanguages {
    return SupportedLanguages[this.language.current.replace("jp", "ja")] || SupportedLanguages.en;
  }

  private nameJobs(): void {
    const { jobRegistry } = this.gameService;
    this.columns = jobColumns(jobRegistry.getJobs(), this.languageCode, jobRegistry.getSlots());
  }
}
