import { AfterViewChecked, ChangeDetectionStrategy, Component, ElementRef, Inject, OnDestroy, OnInit, ViewChild } from "@angular/core";
import { Location } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { firstValueFrom, Subscription } from "rxjs";
import { PublishedRotationComponent, RotationView } from "../../components/publishedRotation/publishedRotation.component";
import { RotationMarkComponent } from "../../components/rotationMark/rotationMark.component";
import { RotationRailComponent } from "../../components/rotationRail/rotationRail.component";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { SupportedLanguages } from "../../core/Models";
import { ROTATION_JOB_NAMES } from "../../core/Rotation/jobNames";
import {
  DEFAULT_ROTATION_QUERY,
  formatRotationQuery,
  hasRotationFilters,
  parsePreview,
  parseRotationQuery,
  PublishedRotation,
  ROTATION_GALLERY_LIMITS,
  ROTATION_GALLERY_PATH,
  RotationGalleryList,
  RotationGalleryQuery,
  RotationGallerySort,
  RotationPreview,
} from "../../core/RotationGallery";
import { confirmUnpublishRotation } from "../../dialogs/publishRotationDialog/publishRotation.model";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { FadeEdgesDirective } from "../../helpers/fadeEdges.directive";
import { isPhone, onPhoneChange } from "../../helpers/phone";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { LocalStorageService } from "../../services/LocalStorageService";
import { IRotationGalleryService } from "../../services/rotationGallery/rotationGallery.service-interface";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { JobColumn, jobColumns } from "../fightline/addJob/addJob.model";

/** How long the typing in the search has to stop before the list is asked for. */
const SEARCH_DELAY_MS = 400;
/** Where this browser keeps whether the rotations are shown as rows or as cards. */
export const VIEW_KEY = "rotationGalleryView";

/** How much of the row of jobs stays in sight beside the one picked, on a phone: its neighbour, and the faded edge. */
const JOB_MARGIN = 48;

/** The picture behind the top of the page. */
const STAGE_PICTURE = "/assets/images/home/rotation-planner.webp";

/** The list the most liked rotation is the first of. */
const TOP_QUERY = formatRotationQuery(DEFAULT_ROTATION_QUERY);

export type RotationGalleryState = "loading" | "loaded" | "failed" | "signIn";

/**
 * The page of published rotations: all of them, the user's bookmarks and the user's own, by job
 * and text, as rows or as cards. At its top, the stage, the most liked one is drawn large over
 * the jobs to pick from; it folds once a job is picked, and on a phone it always is. The filters
 * are in the page's address, so a filtered list can be linked and the browser's Back goes through
 * them. The planner is not loaded here: a rotation is shown by the preview it was published with.
 */
@Component({
  selector: "rotation-gallery",
  templateUrl: "./rotationGallery.component.html",
  styleUrls: ["./rotationGallery.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ToolbarComponent, CustomScrollDirective, FormsModule, RouterLink, TranslatePipe, PublishedRotationComponent, RotationMarkComponent,
    RotationRailComponent, NzButtonComponent, ɵNzTransitionPatchDirective, NzWaveDirective, NzIconDirective, NzInputDirective,
    NzSpinComponent, NzTooltipDirective, FadeEdgesDirective,
  ],
})
export class RotationGalleryComponent implements OnInit, AfterViewChecked, OnDestroy {
  readonly lists: readonly { id: RotationGalleryList; labelKey: string }[] = [
    { id: "all", labelKey: marker("rotationGallery.list.all") },
    { id: "bookmarked", labelKey: marker("gallery.list.bookmarked") },
    { id: "mine", labelKey: marker("rotationGallery.list.mine") },
  ];
  readonly sorts: readonly { id: RotationGallerySort; labelKey: string }[] = [
    { id: "top", labelKey: marker("gallery.sort.top") },
    { id: "new", labelKey: marker("rotationGallery.sort.new") },
  ];
  readonly views: readonly { id: RotationView; labelKey: string; icon: string }[] = [
    { id: "rows", labelKey: marker("rotationGallery.view.rows"), icon: "unordered-list" },
    { id: "cards", labelKey: marker("rotationGallery.view.cards"), icon: "appstore" },
  ];
  readonly maxSearch = ROTATION_GALLERY_LIMITS.title;
  readonly picture = `url("${STAGE_PICTURE}")`;

  query: RotationGalleryQuery;
  /** The search as it is typed: it is asked for a moment after the typing stops. */
  search = "";
  view: RotationView = "rows";
  state: RotationGalleryState = "loading";
  items: PublishedRotation[] = [];
  total = 0;
  loadingMore = false;
  moreFailed = false;
  /** The jobs to pick from, by role. */
  columns: JobColumn[] = [];
  /** How many published rotations each job has; null while it is not known. */
  counts: ReadonlyMap<string, number> | null = null;
  /** The rotation whose like, bookmark or removal is on its way. */
  busyId: string | null = null;

  /** The most liked rotation, on the stage; null for none, undefined while it is not known. */
  featured: PublishedRotation | null | undefined;
  featuredPreview: RotationPreview | null = null;
  /** It is on its way: the stage keeps its room. */
  featuredWaiting = false;
  /** The window is as narrow as a phone's: the top is its title and one row of jobs. */
  phone = isPhone();

  @ViewChild("jobsRow") private jobsRow?: ElementRef<HTMLElement>;
  /** The job the row of a phone was last scrolled to; "" for its start. */
  private scrolledTo = "";

  /** The page of the list shown last. */
  private page = 0;
  /** Every question to the server gets a number: only the answer to the last one counts. */
  private asked = 0;
  private featuredAsked = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  /** An arrow key moves through a radio group: its steps are not steps of the browser's Back. */
  private stepping = false;
  private readonly subs = new Subscription();

  constructor(
    @Inject(rotationGalleryServiceToken) private service: IRotationGalleryService,
    @Inject(authenticationServiceToken) public auth: IAuthenticationService,
    @Inject(gameServiceToken) private gameService: IGameService,
    private dialogs: DialogService,
    private location: Location,
    private notification: ScreenNotificationsService,
    private language: LanguageService,
    private storage: LocalStorageService,
    private translate: TranslateService
  ) {
    this.query = this.readAddress();
    this.search = this.query.q;
    this.view = storage.getString(VIEW_KEY) === "cards" ? "cards" : "rows";
  }

  ngOnInit(): void {
    this.nameJobs();
    this.subs.add(onPhoneChange((phone) => {
      this.phone = phone;
      // the top of a wide window has the most liked rotation, which a phone did not ask for; the list on its way may be the one that has it
      if (this.state !== "loading" || formatRotationQuery(this.query) !== TOP_QUERY) {
        this.loadFeatured();
      }
    }));
    this.subs.add(this.language.changed.subscribe(() => this.nameJobs()));
    // Back and Forward: the filters of that address. Another page's address is not this page's
    this.subs.add(this.location.subscribe(() => {
      if (this.location.path().split("?")[0] === ROTATION_GALLERY_PATH) {
        this.show(this.readAddress());
      }
    }));
    // likes, bookmarks and the user's own rotations are each account's
    this.subs.add(this.auth.authenticatedChanged.subscribe(() => this.load()));
    this.load();
    this.loadJobs();
  }

  ngAfterViewChecked(): void {
    this.showPickedJob();
  }

  ngOnDestroy(): void {
    this.asked++;
    this.featuredAsked++;
    clearTimeout(this.searchTimer);
    this.subs.unsubscribe();
  }

  // ---------------------------------------------------------------- the stage

  /** With a job picked, and on a phone, the stage is its title and the jobs. */
  get folded(): boolean {
    return this.phone || !!this.query.job;
  }

  /** There is nothing to pick a job for. */
  get nothingPublished(): boolean {
    return !this.query.job && this.counts?.size === 0 && (this.phone || this.featured === null);
  }

  /** The row of jobs on a phone is longer than the window: the job picked, here or in the address, is brought into sight. */
  private showPickedJob(): void {
    const row = this.jobsRow?.nativeElement;
    const job = this.phone ? this.query.job : "";
    if (!row || job === this.scrolledTo) {
      return;
    }
    this.scrolledTo = job;
    const picked = row.querySelector<HTMLElement>(".job.on");
    if (picked) {
      const room = row.getBoundingClientRect();
      const box = picked.getBoundingClientRect();
      const before = room.left + JOB_MARGIN - box.left;
      const after = box.right - (room.right - JOB_MARGIN);
      if (before > 0) {
        row.scrollLeft -= before;
      } else if (after > 0) {
        row.scrollLeft += after;
      }
    }
  }

  selectJob(job: string): void {
    this.filter({ job });
  }

  countOf(job: string): number {
    return this.counts?.get(job) || 0;
  }

  /** The full name of the job picked, or its three letters for one the site does not know. */
  get jobName(): string {
    const { job } = this.query;
    return this.columns.flatMap((c) => c.jobs).find((j) => j.name === job)?.fullName || job;
  }

  featuredJob(rotation: PublishedRotation): string {
    return this.columns.flatMap((c) => c.jobs).find((j) => j.name === rotation.job)?.fullName || rotation.job;
  }

  /** The arrow keys go through the choices of a radio group, and choose. */
  stepRadio(event: KeyboardEvent): void {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const radios = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = radios.indexOf((event.target as HTMLElement).closest<HTMLElement>('[role="radio"]'));
    if (!step || at < 0) {
      return;
    }
    event.preventDefault();
    const next = radios[(at + step + radios.length) % radios.length];
    next.focus();
    this.stepping = true;
    next.click();
    this.stepping = false;
  }

  // ---------------------------------------------------------------- the filters

  selectList(list: RotationGalleryList): void {
    this.filter({ list });
  }

  selectSort(sort: RotationGallerySort): void {
    this.filter({ sort });
  }

  selectView(view: RotationView): void {
    this.view = view;
    this.storage.setString(VIEW_KEY, view);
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
      this.location.replaceState(ROTATION_GALLERY_PATH, formatRotationQuery(this.query));
      this.load();
    }
  }

  private filter(change: Partial<RotationGalleryQuery>): void {
    // what is typed and not asked for yet counts too
    clearTimeout(this.searchTimer);
    const query = { ...this.query, q: this.search.trim(), ...change };
    const address = formatRotationQuery(query);
    if (address === formatRotationQuery(this.query)) {
      return;
    }
    this.query = query;
    if (this.stepping) {
      this.location.replaceState(ROTATION_GALLERY_PATH, address);
    } else {
      this.location.go(ROTATION_GALLERY_PATH, address);
    }
    this.load();
  }

  private readAddress(): RotationGalleryQuery {
    const [, search = ""] = this.location.path().split("?");
    return parseRotationQuery(search);
  }

  private show(query: RotationGalleryQuery): void {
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
    // the list of the most liked has the one of the stage first: it is not asked for twice
    const top = formatRotationQuery(this.query) === TOP_QUERY;
    if (top) {
      this.featuredWaiting = this.featured === undefined;
    } else {
      this.loadFeatured();
    }
    if (this.query.list !== "all" && !this.auth.authenticated) {
      this.state = "signIn";
      return;
    }
    this.state = "loading";
    this.service.list(this.query, 0).subscribe({
      next: (page) => {
        if (asked === this.asked) {
          this.items = page.items;
          this.total = page.total;
          this.state = "loaded";
          if (top) {
            this.feature(page.items[0]);
          }
        }
      },
      error: (error) => {
        if (asked === this.asked) {
          console.error(error);
          // the sign-in has ended on the server
          this.state = error?.status === 401 ? "signIn" : "failed";
          if (top) {
            this.featuredWaiting = false;
          }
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
    this.service.list(this.query, this.page + 1).subscribe({
      next: (page) => {
        if (asked !== this.asked) {
          return;
        }
        this.loadingMore = false;
        this.page++;
        // a rotation published meanwhile moves the others down: one can come a second time
        const shown = new Set(this.items.map((r) => r.id));
        this.items = [...this.items, ...page.items.filter((r) => !shown.has(r.id))];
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
    const { list, q } = this.query;
    if (hasRotationFilters(this.query)) {
      return list === "all" && !q ? marker("rotationGallery.empty.job") : marker("rotationGallery.empty.filtered");
    }
    switch (list) {
      case "bookmarked":
        return marker("rotationGallery.empty.bookmarked");
      case "mine":
        return marker("rotationGallery.empty.mine");
      default:
        return marker("rotationGallery.empty.all");
    }
  }

  private loadJobs(): void {
    this.service.jobs().subscribe({
      next: (jobs) => (this.counts = new Map((jobs || []).map((j) => [j.job, j.count]))),
      // without them every job can still be picked
      error: (error) => console.error(error),
    });
  }

  /** The most liked rotation, when the list on screen does not have it: only a stage that is not folded shows it. */
  private loadFeatured(): void {
    if (this.folded || this.featured !== undefined) {
      return;
    }
    const asked = ++this.featuredAsked;
    this.featuredWaiting = true;
    this.service.list(DEFAULT_ROTATION_QUERY, 0).subscribe({
      next: (page) => {
        if (asked === this.featuredAsked) {
          this.feature(page.items[0]);
        }
      },
      error: (error) => {
        console.error(error);
        if (asked === this.featuredAsked) {
          // the stage does without it, until the next list is asked for
          this.featuredWaiting = false;
        }
      },
    });
  }

  private feature(rotation: PublishedRotation | undefined): void {
    this.featuredAsked++;
    this.featuredWaiting = false;
    // the same one again does not play again
    if (rotation?.id !== this.featured?.id || rotation?.preview !== this.featured?.preview) {
      this.featuredPreview = rotation ? parsePreview(rotation.preview) : null;
    }
    this.featured = rotation || null;
  }

  // ---------------------------------------------------------------- the rotations

  signIn(): void {
    this.dialogs.openLogin();
  }

  async like(rotation: PublishedRotation): Promise<void> {
    await this.mark(rotation, async () => {
      const { likes, liked } = await firstValueFrom(this.service.like(rotation.id, !rotation.liked));
      this.change(rotation.id, { likes, liked });
    });
  }

  /** A rotation no longer bookmarked stays in the list until it is loaded again: a slip is put right with a click. */
  async bookmark(rotation: PublishedRotation): Promise<void> {
    await this.mark(rotation, async () => {
      const { bookmarked } = await firstValueFrom(this.service.bookmark(rotation.id, !rotation.bookmarked));
      this.change(rotation.id, { bookmarked, updatedSince: false });
    });
  }

  /** The owner's own rotation, once they said so: it leaves the list. */
  async unpublish(rotation: PublishedRotation): Promise<void> {
    if (this.busyId || !(await confirmUnpublishRotation(this.dialogs))) {
      return;
    }
    await this.mark(rotation, async () => {
      await firstValueFrom(this.service.unpublish(rotation.id));
      this.items = this.items.filter((r) => r.id !== rotation.id);
      this.total = Math.max(0, this.total - 1);
      this.loadJobs();
      if (this.featured?.id === rotation.id) {
        // another one is the most liked now
        this.featured = undefined;
        this.featuredPreview = null;
        this.loadFeatured();
      }
    });
  }

  private change(id: string, change: Partial<PublishedRotation>): void {
    this.items = this.items.map((r) => (r.id === id ? { ...r, ...change } : r));
    if (this.featured?.id === id) {
      this.featured = { ...this.featured, ...change };
    }
  }

  /** One change on the server at a time, of an account: a visitor signs in first. */
  private async mark(rotation: PublishedRotation, action: () => Promise<void>): Promise<void> {
    if (!this.auth.authenticated) {
      this.signIn();
      return;
    }
    if (this.busyId) {
      return;
    }
    this.busyId = rotation.id;
    try {
      await action();
    } catch (error) {
      console.error(error);
      this.notification.error(this.translate.instant(marker("gallery.failed")));
    } finally {
      this.busyId = null;
    }
  }

  private nameJobs(): void {
    const language = SupportedLanguages[this.language.current.replace("jp", "ja") as keyof typeof SupportedLanguages] || SupportedLanguages.en;
    // the planner's jobs, in its order
    const jobs = this.gameService.jobRegistry.getJobs();
    this.columns = jobColumns(ROTATION_JOB_NAMES.map((name) => jobs.find((j) => j.name === name)).filter((j) => !!j), language);
  }
}
