import { Component, OnInit, OnDestroy, Inject, HostListener, ViewChild, ElementRef, HostBinding, ChangeDetectionStrategy } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { Subscription } from "rxjs";
import * as S from "../../services/index";
import * as M from "../../core/Models";
import * as Gameserviceprovider from "../../services/game.service-provider";
import * as Gameserviceinterface from "../../services/game.service-interface";
import { DispatcherPayloads } from "../../services/dispatcher.service";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { ActivitySource, IRecentActivity } from "../../services/RecentActivitiesService";
import { isCompactScreen } from "../fightline/planArea/planArea.model";
import { formatPlanLength, isPlaceholderName } from "../../core/PlanSummary";
import { localeFor } from "../../helpers/locale";
import {
  FFLogsReference, PlanTitle, RecencyGroup, activityBoss, activitySearchText, activityTitle, groupByRecency,
  isWinterHoliday, matchesQuery, parseFFLogsInput, planTitle, relativeTime, timeOf,
} from "./home.utils";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { FormsModule } from "@angular/forms";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { JobDanceComponent } from "./jobDance/jobDance.component";
import { RotationPanelComponent } from "./rotationPanel/rotationPanel.component";
import { NgClass, NgTemplateOutlet, DatePipe } from "@angular/common";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { LegalFooterComponent } from "../../components/legalFooter/legalFooter.component";

type Activity = Partial<IRecentActivity>;
type Tab = "device" | "account";

interface Lane { role: "tank" | "healer" | "dps"; bars: { start: number; length: number }[] }

/** Decorative fight drawn in the hero: 10 minutes, positions in percent of the ruler. */
const HERO_LANES: Lane[] = [
  { role: "tank", bars: [{ start: 3, length: 7 }, { start: 21, length: 5 }, { start: 44, length: 9 }, { start: 71, length: 6 }, { start: 88, length: 8 }] },
  { role: "healer", bars: [{ start: 9, length: 10 }, { start: 33, length: 6 }, { start: 52, length: 12 }, { start: 79, length: 7 }] },
  { role: "dps", bars: [{ start: 0, length: 4 }, { start: 15, length: 8 }, { start: 39, length: 5 }, { start: 61, length: 9 }, { start: 92, length: 5 }] },
];
const HERO_CASTS = [11, 24, 46, 54, 73, 90];
const HERO_MINUTES = 10;
/** The table a new plan started as a table opens in. */
const NEW_TABLE_TEMPLATE = "mitWithAbilities";
/** Job icons a row shows before it counts the rest. */
const ROW_JOBS = 8;
/** The page of published plans: GALLERY_PATH of core/Gallery, which home does not load. */
const GALLERY_PATH = "/gallery";

@Component({
    selector: "home",
    templateUrl: "./home.component.html",
    styleUrls: ["./home.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ToolbarComponent, CustomScrollDirective, FormsModule, ɵNzTransitionPatchDirective, NzIconDirective, JobDanceComponent, RotationPanelComponent, LegalFooterComponent, NgClass, NgTemplateOutlet, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, NzSpinComponent, RouterLink, NzDropdownDirective, NzTooltipDirective, NzDropdownMenuComponent, NzMenuDirective, NzMenuItemComponent, NzPopconfirmDirective, DatePipe, TranslatePipe]
})
export class HomeComponent implements OnInit, OnDestroy {

  @ViewChild("search", { static: true }) searchInput: ElementRef<HTMLInputElement>;
  @HostBinding("class.dragging") dragging = false;
  /** Swaps the home pictures for the winter ones; see isWinterHoliday. */
  @HostBinding("class.winter") readonly winter = isWinterHoliday(new Date());

  readonly lanes = HERO_LANES;
  readonly casts = HERO_CASTS;
  readonly ticks = Array.from({ length: HERO_MINUTES + 1 }, (_, i) => ({ at: (i / HERO_MINUTES) * 100, label: `${i}:00` }));
  /** A phone reads a table but does not edit it. */
  readonly canEditTables = !isCompactScreen(window);

  readonly tableViews = [
    { name: "defence", label: "tables.defensive" },
    { name: "descriptive", label: "tables.timeline" },
    { name: "mitigations", label: "tables.mitigations" },
    { name: "mitWithAbilities", label: "tables.mitWithAbilities" },
    { name: "damageTaken", label: "tables.damageTaken" },
    { name: "cooldownUse", label: "tables.cooldownUse" },
    { name: "cheatSheet", label: "tables.cheatSheet" },
  ];
  readonly ActivitySource = ActivitySource;

  query = "";
  reference: FFLogsReference | null = null;
  tab: Tab = "device";

  pinned: Activity[] = [];
  groups: RecencyGroup<Activity>[] = [];
  hasActivities = false;

  saved: M.IFight[] | null = null;
  savedLoading = false;
  savedError = false;

  playhead: number | null = null;
  fflogsExtraPath = "";

  private activities: Activity[] = [];
  private now = new Date();
  private subs: Subscription[] = [];

  public constructor(
    @Inject(S.authenticationServiceToken) public authenticationService: S.IAuthenticationService,
    @Inject("DispatcherPayloads") private dispatcher: S.DispatcherService<DispatcherPayloads>,
    @Inject(Gameserviceprovider.gameServiceToken) public gameService: Gameserviceinterface.IGameService,
    @Inject(fightServiceToken) private fightService: IFightService,
    private dialogService: S.DialogService,
    private router: Router,
    private recentService: S.RecentActivityService,
    private settingsService: S.SettingsService,
    private translate: TranslateService,
  ) {
    this.subs.push(
      this.dispatcher.on("bossTemplatesLoad").subscribe(value => {
        value.close();
        this.router.navigateByUrl("/boss/" + value.boss.id);
      }),
      this.authenticationService.authenticatedChanged.subscribe(() => {
        this.saved = null;
        if (this.tab === "account" && this.authenticationService.authenticated) {
          this.loadSaved();
        }
      }));
  }

  ngOnInit(): void {
    this.reload();
    const settings = this.settingsService.load();
    const fflogs = settings.fflogsImport;
    if (fflogs?.characterId && fflogs.characterRegion && fflogs.characterName && fflogs.characterServer) {
      this.fflogsExtraPath = `character/${fflogs.characterRegion}/${fflogs.characterServer}/${encodeURIComponent(fflogs.characterName)}`;
    }
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
  }

  // ---- recent activity ----------------------------------------------------

  private reload(): void {
    this.activities = this.recentService.load().activities;
    this.hasActivities = this.activities.length > 0;
    this.now = new Date();
    this.applyFilter();
  }

  private applyFilter(): void {
    const q = this.reference ? "" : this.query;
    const visible = this.activities.filter(a => matchesQuery(activitySearchText(a), q));
    this.pinned = visible.filter(a => a.pinned).sort((a, b) => timeOf(b.timestamp) - timeOf(a.timestamp));
    this.groups = groupByRecency(visible.filter(a => !a.pinned), this.now);
  }

  get visibleSaved(): M.IFight[] {
    return (this.saved || []).filter(f => matchesQuery(this.savedTitle(f), this.reference ? "" : this.query));
  }

  get hasVisibleItems(): boolean {
    return this.tab === "device"
      ? this.pinned.length > 0 || this.groups.length > 0
      : this.visibleSaved.length > 0;
  }

  /** The plan Enter opens when the query is a search, not an FFLogs link. */
  get firstMatch(): { name: string; url: string } | null {
    if (!this.query.trim() || this.reference) {
      return null;
    }
    if (this.tab === "account") {
      const fight = this.visibleSaved[0];
      return fight ? { name: this.savedTitle(fight), url: "/" + fight.id.toLowerCase() } : null;
    }
    const activity = this.pinned[0] || (this.groups[0] && this.groups[0].items[0]);
    return activity ? { name: this.title(activity), url: activity.url } : null;
  }

  togglePin(item: Activity): void {
    this.updateStorage(storage => {
      const found = storage.activities.find(t => t.id.toLowerCase() === item.id.toLowerCase());
      if (found) {
        found.pinned = !found.pinned;
      }
    });
  }

  remove(item: Activity): void {
    this.updateStorage(storage => {
      storage.activities = storage.activities.filter(t => t.id !== item.id);
    });
  }

  private updateStorage(change: (storage: ReturnType<S.RecentActivityService["load"]>) => void): void {
    const storage = this.recentService.load();
    change(storage);
    this.recentService.save(storage);
    this.reload();
  }

  ago(timestamp: Date | string | undefined): string {
    return relativeTime(timestamp, this.now, this.translate.getCurrentLang());
  }

  title(item: Activity): string {
    return this.titleText(activityTitle(item));
  }

  /** The plan is called after its party: its job icons would say it twice. */
  titledByParty(item: Activity): boolean {
    return activityTitle(item).from === "party";
  }

  /**
   * A plan saved to the account: its name, else what this device knows of it, else when it
   * was made. A plan opened once has its "new" from the server until it is saved.
   */
  savedTitle(fight: M.IFight): string {
    if (!isPlaceholderName(fight.name)) {
      return fight.name.trim();
    }
    const id = (fight.id || "").toLowerCase();
    const known = this.activities.find(a => (a.id || "").toLowerCase() === id);
    return this.titleText(known
      ? activityTitle(known)
      : planTitle(undefined, undefined, fight.dateCreated || fight.dateModified));
  }

  private titleText(title: PlanTitle): string {
    switch (title.from) {
      case "party":
        return title.jobs.map(name => this.jobShortName(name)).join(" · ");
      case "date": {
        const time = timeOf(title.date);
        return time
          ? this.translate.instant("home.planFrom", { date: this.dateFormat().format(time) })
          : this.translate.instant("home.untitled");
      }
      default:
        return title.text;
    }
  }

  private dateFormats = new Map<string, Intl.DateTimeFormat>();

  private dateFormat(): Intl.DateTimeFormat {
    const locale = localeFor(this.translate.getCurrentLang());
    let format = this.dateFormats.get(locale);
    if (!format) {
      format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      this.dateFormats.set(locale, format);
    }
    return format;
  }

  private jobShortName(name: string): string {
    const job = this.gameService.jobRegistry.getJob(name);
    const lang = this.translate.getCurrentLang();
    return (job?.translation as Record<string, string> | undefined)?.[lang] || name;
  }

  /** The boss of the plan when the title does not say it. */
  boss(item: Activity): string {
    return activityBoss(item);
  }

  /** The icon of the boss: of the fight for an FFLogs import, of the template for a plan. */
  avatarBoss(item: Activity): number | null {
    return item.source === ActivitySource.FFLogs ? item.boss || null : item.summary?.encounter || null;
  }

  /** The party of the plan as icons, the first few of it. */
  jobs(item: Activity): { name: string; icon: string }[] {
    return (item.summary?.jobs || []).slice(0, ROW_JOBS).map(name => {
      const job = this.gameService.jobRegistry.getJob(name);
      const lang = this.translate.getCurrentLang();
      return { name: (job?.fullNameTranslation as Record<string, string> | undefined)?.[lang] || job?.fullName || name, icon: job?.icon || "" };
    });
  }

  /** How many jobs of the party the row has no room for. */
  moreJobs(item: Activity): number {
    return Math.max(0, (item.summary?.jobs || []).length - ROW_JOBS);
  }

  planLength(item: Activity): string {
    const length = item.summary?.length;
    return length ? formatPlanLength(length) : "";
  }

  bossIcon(id: number): string {
    return "https://assets.rpglogs.com/img/ff/bosses/" + id + "-icon.jpg";
  }

  monogram(name: string): string {
    // words only: a party title has dots between its jobs
    const words = (name || "?").trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
    return ((words[0] || "?")[0] + (words.length > 1 ? words[1][0] : "")).toUpperCase();
  }

  /** Keeps a row's actions visible while its table menu or remove confirmation is open. */
  menuFor: string | null = null;

  setMenuFor(item: Activity, open: boolean): void {
    if (open) {
      this.menuFor = item.id;
    } else if (this.menuFor === item.id) {
      this.menuFor = null;
    }
  }

  openTable(item: Activity, view: string): void {
    window.open("/table/" + item.id + "/" + view, "_blank", "noopener");
  }

  trackById(_: number, item: { id?: string }): string {
    return item.id;
  }

  // ---- saved to account ---------------------------------------------------

  selectTab(tab: Tab): void {
    this.tab = tab;
    if (tab === "account" && this.authenticationService.authenticated && this.saved === null && !this.savedLoading) {
      this.loadSaved();
    }
  }

  loadSaved(): void {
    this.savedLoading = true;
    this.savedError = false;
    this.fightService.getFightsForUser().subscribe({
      next: fights => {
        this.saved = [...(fights || [])].sort((a, b) =>
          timeOf(b.dateModified || b.dateCreated) - timeOf(a.dateModified || a.dateCreated));
        this.savedLoading = false;
      },
      error: () => {
        this.savedError = true;
        this.savedLoading = false;
      },
    });
  }

  signIn(): void {
    this.dialogService.openLogin();
  }

  // ---- command bar --------------------------------------------------------

  onQueryChange(value: string): void {
    this.query = value;
    this.reference = this.gameService.showImport ? parseFFLogsInput(value) : null;
    this.applyFilter();
  }

  submit(): void {
    if (this.reference) {
      this.openReference(this.reference);
      return;
    }
    const match = this.firstMatch;
    if (match) {
      this.router.navigateByUrl(match.url);
    }
  }

  clearQuery(): void {
    this.onQueryChange("");
  }

  private openReference(reference: FFLogsReference): void {
    if (reference.fight && reference.fight !== "last") {
      this.router.navigateByUrl("fflogs/" + reference.code + "/" + reference.fight);
    } else {
      this.importFromFFLogs(reference.code);
    }
  }

  // ---- page-wide paste, drop and shortcuts --------------------------------

  @HostListener("document:paste", ["$event"])
  onPaste(event: ClipboardEvent): void {
    if (isTypingTarget(event.target) || this.dialogService.isAnyDialogOpened || !this.gameService.showImport) {
      return;
    }
    const text = event.clipboardData ? event.clipboardData.getData("text") : "";
    const reference = parseFFLogsInput(text);
    if (reference) {
      event.preventDefault();
      this.onQueryChange(text.trim());
      this.openReference(reference);
    }
  }

  @HostListener("dragover", ["$event"])
  onDragOver(event: DragEvent): void {
    if (!this.gameService.showImport || !event.dataTransfer) {
      return;
    }
    const types = Array.from(event.dataTransfer.types || []);
    if (types.includes("text/uri-list") || types.includes("text/plain")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      this.dragging = true;
    }
  }

  @HostListener("dragleave", ["$event"])
  onDragLeave(event: DragEvent): void {
    if (!event.relatedTarget || !(event.currentTarget as Node).contains(event.relatedTarget as Node)) {
      this.dragging = false;
    }
  }

  @HostListener("drop", ["$event"])
  onDrop(event: DragEvent): void {
    this.dragging = false;
    if (!event.dataTransfer) {
      return;
    }
    const text = event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text/plain");
    const reference = parseFFLogsInput(text);
    if (reference) {
      event.preventDefault();
      this.onQueryChange(text.trim());
      this.openReference(reference);
    }
  }

  @HostListener("document:keydown", ["$event"])
  onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) {
      return;
    }
    if (event.target === this.searchInput.nativeElement && event.key === "Escape") {
      this.clearQuery();
      this.searchInput.nativeElement.blur();
      return;
    }
    if (isTypingTarget(event.target) || this.dialogService.isAnyDialogOpened) {
      return;
    }
    const actions: Record<string, () => void> = {
      "/": () => this.searchInput.nativeElement.focus(),
      "n": () => this.new(),
      "t": () => this.bossTemplates(),
      "o": () => this.load(),
      "p": () => this.publishedPlans(),
      "?": () => this.showHelp(),
    };
    if (this.gameService.showImport) {
      actions["i"] = () => this.importFromFFLogs();
    }
    if (this.canEditTables) {
      actions["g"] = () => this.newTable();
      actions["r"] = () => this.rotation();
    }
    const action = actions[event.key.toLowerCase()];
    if (action) {
      event.preventDefault();
      action();
    }
  }

  // ---- hero ---------------------------------------------------------------

  onHeroMove(event: MouseEvent, ruler: HTMLElement): void {
    const box = ruler.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    this.playhead = ratio >= 0 && ratio <= 1 ? ratio * 100 : null;
  }

  get playheadLabel(): string {
    if (this.playhead === null) {
      return "";
    }
    const total = Math.round((this.playhead / 100) * HERO_MINUTES * 60);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  // ---- actions ------------------------------------------------------------

  new(): void {
    this.router.navigateByUrl("/new");
  }

  /** A new plan, built in the table of mitigations with abilities. */
  newTable(): void {
    this.router.navigateByUrl("/table/new/" + NEW_TABLE_TEMPLATE);
  }

  /** Opens the rotation planner: a page of its own, with no plan behind it. */
  rotation(): void {
    this.router.navigateByUrl("/rotation");
  }

  /** Opens the page of published plans. */
  publishedPlans(): void {
    this.router.navigateByUrl(GALLERY_PATH);
  }

  bossTemplates(): void {
    this.dialogService.openBossTemplates(false);
  }

  load(): void {
    if (!this.authenticationService.authenticated) {
      // plans are saved to an account: this is where to sign in
      this.signIn();
      return;
    }
    this.dialogService.openLoad();
  }

  importFromFFLogs(code: string = null): void {
    this.dialogService.openImportFromFFLogs(code)
      .then((result) => {
        if (!result) { return; }
        this.router.navigateByUrl("fflogs/" + result.reportId + "/" + result.fightId);
      });
  }

  showHelp(): Promise<void> {
    return this.dialogService.openHelp();
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) {
    return false;
  }
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}
