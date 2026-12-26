import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, NgZone, OnDestroy, OnInit, ViewChild } from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { firstValueFrom, Subscription } from "rxjs";
import { PlanNotesTextComponent } from "../../components/planNotes/planNotesText.component";
import { RotationMarkComponent } from "../../components/rotationMark/rotationMark.component";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { SupportedLanguages, Translation } from "../../core/Models";
import { gcdTime } from "../../core/Rotation/formulas";
import { loadRotationJob, ROTATION_JOBS } from "../../core/Rotation/jobs";
import { isObject, isPublishedId } from "../../core/Rotation/library";
import type { RotationDoc, RotationJob } from "../../core/Rotation/model";
import { abilityIcons } from "../../core/Rotation/notes";
import { defOf } from "../../core/Rotation/partyBuffs";
import { simulate, SimResult } from "../../core/Rotation/simulate";
import { cleanRotation } from "../../core/Rotation/storage";
import { PublishedRotation, PublishedRotationData, publishedRotationLink, ROTATION_GALLERY_PATH } from "../../core/RotationGallery";
import { confirmUnpublishRotation, moderateRotation, reportRotation } from "../../dialogs/publishRotationDialog/publishRotation.model";
import { OpenerChartComponent } from "../../dialogs/rotationImageDialog/openerChart.component";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { FadeEdgesDirective } from "../../helpers/fadeEdges.directive";
import { localeFor } from "../../helpers/locale";
import { isPhone, onPhoneChange } from "../../helpers/phone";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { FeedbackService } from "../../services/FeedbackService";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { LocalStorageService } from "../../services/LocalStorageService";
import { IRotationGalleryService } from "../../services/rotationGallery/rotationGallery.service-interface";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { jobTile } from "../fightline/addJob/addJob.model";
import { copyText } from "../fightline/planAccess";
import type { ChartStep, OpenerChart } from "../rotation/image/openerChart";
import {
  ChartFit, chartScale, DamageShare, damageShares, IconStep, madeWith, MadeWithRow, needsTight, orderChart, RotationOrder, rotationOrder,
} from "./publishedRotationPage.model";

/** The picture behind the top of the page, as on the page that lists the rotations. */
const STAGE_PICTURE = "/assets/images/home/rotation-planner.webp";
/** The rows of the damage shown at first. */
export const FIRST_SHARES = 10;
/** Where the browser keeps how the opener is shown on a phone. */
export const OPENER_VIEW_KEY = "publishedRotationOpener";

/** How the opener is shown on a phone: as rows of icons, or on one line as the chart draws it. */
export type OpenerView = "rows" | "line";

/** A part of the order whose abilities tell their names under it when tapped. */
export type OrderPart = "opener" | "after" | "loop";

/** The ability tapped last in a part. */
interface Tapped {
  icon: string;
  name: Translation;
  /** The number of the note on it. */
  mark?: number;
}

/**
 * What there is to show: the rotation, or why there is none. It is gone, it did not load, or this
 * version of the planner cannot read it.
 */
export type PublishedRotationState = "loading" | "loaded" | "gone" | "failed" | "unknown";

/** The rotation as the planner plays it. */
interface Played {
  job: RotationJob;
  doc: RotationDoc;
  result: SimResult;
  /** The icons of the job's abilities, for those its notes name. */
  icons: ReadonlyMap<string, string>;
}

/** A row of the damage as it is written. */
interface ShareRow {
  share: DamageShare;
  percent: string;
  /** The width of its bar, relative to the largest one. */
  width: number;
}

/** The numbers under the title, as they are written. */
interface Numbers {
  pps: string;
  dps: string;
  gcd: string;
  opener: { seconds: number; pps: string };
  loop: { seconds: number; pps: string; passes: number } | null;
  /** A party buff is counted in them. */
  buffs: boolean;
}

/**
 * The page of one published rotation, to look at and not to change: how its opener and loop go,
 * where its damage comes from and what it was made with. The planner opens it from here. The
 * numbers are worked out from the copy itself, not taken from what was published with it.
 */
@Component({
  selector: "published-rotation-page",
  templateUrl: "./publishedRotationPage.component.html",
  styleUrls: ["./publishedRotationPage.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ToolbarComponent, CustomScrollDirective, NgTemplateOutlet, RouterLink, TranslatePipe, RotationMarkComponent, OpenerChartComponent,
    PlanNotesTextComponent,
    NzButtonComponent, ɵNzTransitionPatchDirective, NzWaveDirective, NzDropdownDirective, NzDropdownMenuComponent, NzIconDirective,
    NzMenuDirective, NzMenuItemComponent, NzSpinComponent, FadeEdgesDirective,
  ],
})
export class PublishedRotationPageComponent implements OnInit, OnDestroy {
  readonly picture = `url("${STAGE_PICTURE}")`;
  readonly firstShares = FIRST_SHARES;

  state: PublishedRotationState = "loading";
  rotation: PublishedRotation | null = null;
  /** The site takes feedback, where the reports go too. */
  reportable = false;
  /** A change on the server is on its way. */
  busy = false;

  jobName = "";
  jobIcon = "";
  numbers: Numbers | null = null;
  order: RotationOrder | null = null;
  shares: ShareRow[] = [];
  /** All rows of the damage are shown. */
  allShares = false;
  settings: MadeWithRow[] = [];
  /** The window is as narrow as a phone's: the top of the page is lower there. */
  phone = isPhone();
  /** On a phone: all lines of the description are shown, not only the first three. */
  wholeDescription = false;
  /** On a phone: the description has more lines than are shown at first. So it is taken where the browser cannot measure. */
  descriptionCut = true;
  /** On a phone: how the opener is shown, as picked last in this browser. */
  openerView: OpenerView;
  readonly openerViews: { id: OpenerView; labelKey: string }[] = [
    { id: "rows", labelKey: marker("publishedRotation.openerAs.rows") },
    { id: "line", labelKey: marker("publishedRotation.openerAs.line") },
  ];
  /** On a phone, where an icon cannot be pointed at: what was tapped last. */
  tapped: Partial<Record<OrderPart, Tapped>> = {};
  /** The chart of the opener as it is drawn: tighter than the opener image where that does not fit. */
  chart: OpenerChart | null = null;
  /** How large the chart is drawn. */
  scale = 1;
  /** How far the chart is scrolled, in pixels. */
  scrolled = 0;

  /** The width the chart has, watched on a line of no height: what is drawn does not change it. */
  @ViewChild("room") set roomLine(line: ElementRef<HTMLElement> | undefined) {
    this.watchRoom(line?.nativeElement);
  }

  /** The description, watched for whether its first lines are all of it. */
  @ViewChild("description") set descriptionText(text: ElementRef<HTMLElement> | undefined) {
    this.watchDescription(text?.nativeElement);
  }

  private id = "";
  private data = "";
  private played: Played | null = null;
  private room = 0;
  /** The charts of the rotation worked out so far. */
  private readonly charts = new Map<ChartFit, OpenerChart | null>();
  private observer: ResizeObserver | null = null;
  private descriptionObserver: ResizeObserver | null = null;
  /** Every question to the server gets a number: only the answer to the last one counts. */
  private asked = 0;
  private destroyed = false;
  private readonly subs = new Subscription();
  /** Ends the drag of the chart that goes on. */
  private endPan: (() => void) | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    @Inject(rotationGalleryServiceToken) private service: IRotationGalleryService,
    @Inject(authenticationServiceToken) private auth: IAuthenticationService,
    @Inject(gameServiceToken) private gameService: IGameService,
    private dialogs: DialogService,
    private feedback: FeedbackService,
    private notification: ScreenNotificationsService,
    private language: LanguageService,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
    private storage: LocalStorageService
  ) {
    this.openerView = storage.getString(OPENER_VIEW_KEY) === "line" ? "line" : "rows";
  }

  ngOnInit(): void {
    this.feedback.enabled().then((enabled) => {
      this.reportable = enabled;
      this.draw();
    });
    this.subs.add(this.language.changed.subscribe(() => {
      this.describe();
      this.draw();
    }));
    this.subs.add(onPhoneChange((phone) => {
      this.phone = phone;
      this.fitChart();
      this.draw();
    }));
    // whether it is liked, bookmarked and the user's own is each account's
    this.subs.add(this.auth.authenticatedChanged.subscribe(() => (this.state === "loaded" ? this.read() : this.load())));
    this.subs.add(this.route.paramMap.subscribe((params) => {
      this.id = params.get("id") || "";
      this.load();
    }));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.asked++;
    this.observer?.disconnect();
    this.descriptionObserver?.disconnect();
    this.endPan?.();
    this.subs.unsubscribe();
  }

  // ---------------------------------------------------------------- the rotation

  /** The rotation of the address. Also what Try again does. */
  async load(): Promise<void> {
    this.rotation = null;
    this.played = null;
    this.allShares = false;
    this.scrolled = 0;
    this.wholeDescription = false;
    this.descriptionCut = true;
    if (!isPublishedId(this.id)) {
      this.asked++;
      this.state = "gone";
      return;
    }
    this.state = "loading";
    await this.read();
  }

  /**
   * Asks the server for the rotation. One on the page already is read again as it is for whoever
   * is signed in now: its parts stay as they are drawn, unless its owner updated it meanwhile.
   */
  private async read(): Promise<void> {
    const asked = ++this.asked;
    let found: PublishedRotationData;
    try {
      found = await firstValueFrom(this.service.get(this.id));
      if (asked !== this.asked) {
        return;
      }
      if (!this.played || found.data !== this.data || found.rotation.job !== this.played.job.job) {
        const played = await play(found);
        if (asked !== this.asked) {
          return;
        }
        this.played = played;
        this.data = found.data;
        this.tapped = {};
        this.rotation = found.rotation;
        this.state = played ? "loaded" : "unknown";
        this.describe();
      }
    } catch (error) {
      if (asked === this.asked) {
        console.error(error);
        if ((error as { status?: number } | null)?.status === 404) {
          this.state = "gone";
        } else if (this.state !== "loaded") {
          this.state = "failed";
        }
        this.draw();
      }
      return;
    }
    if (found.rotation.description !== this.rotation?.description) {
      // another text of the same size is not measured again
      this.descriptionCut = true;
    }
    this.rotation = found.rotation;
    this.draw();
    if (this.state === "loaded" && found.rotation.bookmarked && this.auth.authenticated) {
      // the list of bookmarks then says when it is updated after this
      this.service.seen(found.rotation.id).subscribe({ error: (error) => console.error(error) });
    }
  }

  /** Works out the parts of the page, in its language. */
  private describe(): void {
    const { rotation, played } = this;
    if (!rotation || !played) {
      return;
    }
    const { job, doc, result } = played;
    const locale = localeFor(this.language.current);
    const known = this.gameService.jobRegistry.getJob(rotation.job);
    const tile = known && jobTile(known, SupportedLanguages[this.lang as keyof typeof SupportedLanguages] || SupportedLanguages.en);
    this.jobName = tile?.fullName || rotation.job;
    this.jobIcon = tile?.icon || "";

    const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    const tenths = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const percent = new Intl.NumberFormat(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
    this.numbers = {
      pps: tenths.format(result.total.pps),
      dps: whole.format(result.total.dps),
      // to two digits, as the planner writes it
      gcd: gcdTime(2.5, doc.settings.stats.speed, job.def.haste || 0).toFixed(2),
      opener: { seconds: Math.round(result.opener.to), pps: tenths.format(result.opener.pps) },
      loop: result.loop && result.looped
        ? { seconds: Math.round(result.loop.period), pps: tenths.format(result.looped.pps), passes: result.loop.passes }
        : null,
      buffs: doc.settings.party.some((b) => !b.off),
    };
    this.order = rotationOrder(job, result, doc);
    this.charts.clear();
    this.charts.set("full", this.order.chart);
    this.fitChart();
    const shares = damageShares(result);
    this.shares = shares.map((share) => ({
      share, percent: percent.format(share.share), width: (share.damage / shares[0].damage) * 100,
    }));
    this.settings = madeWith(job, doc, {
      number: (value) => whole.format(value),
      name: (translation) => this.name(translation),
      buff: (key) => this.buffName(key, doc),
    });
  }

  /** What its owner wrote about the rotation, in Markdown; "" for nothing. */
  get notes(): string {
    return this.played?.doc.notes || "";
  }

  get icons(): ReadonlyMap<string, string> | undefined {
    return this.played?.icons;
  }

  /** The page's language, as the game texts have it. */
  get lang(): string {
    return this.language.current.replace("jp", "ja");
  }

  name(translation: Translation | undefined): string {
    return translation ? translation[this.lang as keyof Translation] || translation.en : "";
  }

  /** The name of a party buff, as the planner has it: the app's job data's, or the buff's own. */
  private buffName(key: string, doc: RotationDoc): string {
    const def = defOf(doc.settings.party.find((b) => b.buff === key));
    const ability = def && !def.name ? this.gameService.jobRegistry.getAbilityForJob(def.job, def.ability) : undefined;
    return this.name(def?.name ?? ability?.translation) || def?.ability || key;
  }

  date(value: string): string {
    const date = new Date(value);
    return isNaN(date.valueOf()) ? "" : new Intl.DateTimeFormat(localeFor(this.language.current), { dateStyle: "medium" }).format(date);
  }

  get shownShares(): ShareRow[] {
    return this.allShares ? this.shares : this.shares.slice(0, FIRST_SHARES);
  }

  /**
   * The chart that is drawn, and how large. On a wide screen it is the one of the opener image,
   * made smaller down to where its names can be read; one that is wider still is made tighter. A
   * phone has the tightest one, at its own size.
   */
  private fitChart(): void {
    const full = this.order?.chart;
    const fit: ChartFit = this.phone ? "phone" : full && needsTight(this.room, full.width) ? "tight" : "full";
    if (full && !this.charts.has(fit)) {
      const { job, result, doc } = this.played;
      this.charts.set(fit, orderChart(job, result, doc, fit));
    }
    this.chart = full ? this.charts.get(fit) : null;
    this.scale = this.phone ? 1 : chartScale(this.room, this.chart?.width || 0);
  }

  /** The chart fits the card: it is measured again when the window changes. */
  private watchRoom(line: HTMLElement | undefined): void {
    this.observer?.disconnect();
    this.observer = null;
    if (!line || typeof ResizeObserver !== "function") {
      return;
    }
    this.observer = new ResizeObserver(([entry]) => {
      this.room = entry.contentRect.width;
      this.fitChart();
      // before the frame is painted: the chart is never seen at another size first. In Angular's
      // zone, as for the description below
      this.zone.run(() => this.cdr.detectChanges());
    });
    this.observer.observe(line);
  }

  /** The first lines of the description are all of it, or not: measured again when its width changes. */
  private watchDescription(text: HTMLElement | undefined): void {
    this.descriptionObserver?.disconnect();
    this.descriptionObserver = null;
    if (!text || typeof ResizeObserver !== "function") {
      return;
    }
    this.descriptionObserver = new ResizeObserver(() => {
      // with all of it shown there is nothing to measure
      if (this.phone && !this.wholeDescription) {
        this.descriptionCut = text.scrollHeight > text.clientHeight + 1;
        // before the frame is painted: the button does not come and go. The browser calls this
        // outside Angular's zone, where a click on a button made here would change nothing
        this.zone.run(() => this.cdr.detectChanges());
      }
    });
    this.descriptionObserver.observe(text);
  }

  /** The part of the chart its card has no room for, in pixels; 0 when it fits or was not measured. */
  private get chartRest(): number {
    return this.room > 0 ? Math.max(0, (this.chart?.width || 0) * this.scale - this.room) : 0;
  }

  /** The chart goes on to the left, or to the right, of what is seen. */
  get moreLeft(): boolean {
    return this.chartRest > 1 && this.scrolled > 1;
  }

  get moreRight(): boolean {
    return this.chartRest > 1 && this.scrolled < this.chartRest - 1;
  }

  /** A drag of the chart scrolls it sideways, as one of the planner's track does; a finger does that by itself. */
  panChart(event: PointerEvent): void {
    if (event.button !== 0 || event.pointerType === "touch") {
      return;
    }
    const chart = event.currentTarget as HTMLElement;
    const from = event.clientX + chart.scrollLeft;
    const move = (e: PointerEvent) => (chart.scrollLeft = from - e.clientX);
    this.endPan?.();
    this.endPan = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", this.endPan);
      window.removeEventListener("pointercancel", this.endPan);
      this.endPan = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", this.endPan);
    window.addEventListener("pointercancel", this.endPan);
  }

  // ---------------------------------------------------------------- the opener on a phone

  selectOpenerView(view: OpenerView): void {
    this.openerView = view;
    // the line starts at its left end again
    this.scrolled = 0;
    this.storage.setString(OPENER_VIEW_KEY, view);
  }

  /** The arrow keys go through the choices of the switch, and choose. */
  stepRadio(event: KeyboardEvent): void {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const radios = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = radios.indexOf(event.target as HTMLElement);
    if (!step || at < 0) {
      return;
    }
    event.preventDefault();
    const next = radios[(at + step + radios.length) % radios.length];
    next.focus();
    next.click();
  }

  tapIcon(part: OrderPart, { action, mark }: IconStep): void {
    this.tapped[part] = { icon: action.icon, name: action.name, mark };
  }

  tapChart({ icon, name, mark }: ChartStep): void {
    this.tapped.opener = { icon, name, mark };
  }

  /** The text of a note on an ability, by its number. */
  noteText(mark: number | undefined): string {
    return (mark && this.order?.notes.find((note) => note.number === mark)?.text) || "";
  }

  // ---------------------------------------------------------------- what a visitor does with it

  /** What a visitor does with a rotation: not with one a moderator removed. */
  get open(): boolean {
    return !!this.rotation && !this.rotation.removed;
  }

  /** What the buttons are called as they are now. */
  get likeKey(): string {
    return this.rotation?.liked ? marker("rotationGallery.liked") : marker("gallery.like");
  }

  get bookmarkKey(): string {
    return this.rotation?.bookmarked ? marker("gallery.bookmarked") : marker("gallery.bookmark");
  }

  get canReport(): boolean {
    return this.open && !this.rotation.mine && this.reportable;
  }

  get canModerate(): boolean {
    return this.open && !this.rotation.mine && this.rotation.canRemove;
  }

  async like(): Promise<void> {
    await this.change(async (rotation) => {
      const { likes, liked } = await firstValueFrom(this.service.like(rotation.id, !rotation.liked));
      return { likes, liked };
    });
  }

  async bookmark(): Promise<void> {
    await this.change(async (rotation) => {
      const { bookmarked } = await firstValueFrom(this.service.bookmark(rotation.id, !rotation.bookmarked));
      return { bookmarked };
    });
  }

  async copyLink(): Promise<void> {
    const copied = await copyText(publishedRotationLink(this.rotation.id, globalThis.location?.origin ?? ""), navigator.clipboard);
    if (copied) {
      this.notification.success(this.translate.instant(marker("dialog.publish.linkCopied")));
    } else {
      this.notification.warn(this.translate.instant(marker("publishedRotation.linkCopyFailed")));
    }
  }

  /** Report this rotation: the reason goes to the moderators. */
  async report(): Promise<void> {
    if (await reportRotation(this.dialogs, this.service, this.rotation)) {
      this.notification.success(this.translate.instant(marker("gallery.complaint.sent")));
    }
  }

  /** The owner's own rotation, once they said so: its page is no more. */
  async unpublish(): Promise<void> {
    const { rotation } = this;
    if (this.busy || !(await confirmUnpublishRotation(this.dialogs))) {
      return;
    }
    await this.change(async () => {
      await firstValueFrom(this.service.unpublish(rotation.id));
      if (!this.destroyed && this.rotation?.id === rotation.id) {
        await this.router.navigate([ROTATION_GALLERY_PATH]);
      }
      return {};
    });
  }

  /** A moderator removes the rotation, with the reason its owner will see. */
  async moderate(): Promise<void> {
    const { rotation } = this;
    if (this.busy) {
      return;
    }
    const reason = await moderateRotation(this.dialogs, this.service, rotation);
    if (reason && this.rotation?.id === rotation.id) {
      this.rotation = { ...this.rotation, removed: { reason, date: new Date().toISOString() } };
      this.draw();
    }
  }

  /** One change on the server at a time, of an account: a visitor signs in first. */
  private async change(action: (rotation: PublishedRotation) => Promise<Partial<PublishedRotation>>): Promise<void> {
    if (!this.auth.authenticated) {
      this.dialogs.openLogin();
      return;
    }
    const { rotation } = this;
    if (this.busy || !rotation) {
      return;
    }
    this.busy = true;
    try {
      const changed = await action(rotation);
      if (this.rotation?.id === rotation.id) {
        this.rotation = { ...this.rotation, ...changed };
      }
    } catch (error) {
      console.error(error);
      this.notification.error(this.translate.instant(marker("gallery.failed")));
    } finally {
      this.busy = false;
      this.draw();
    }
  }

  private draw(): void {
    if (!this.destroyed) {
      this.cdr.markForCheck();
    }
  }
}

/** The published copy as the planner plays it; null for one it cannot read or of a job it does not know. */
async function play({ rotation, data }: PublishedRotationData): Promise<Played | null> {
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch (error) {
    console.error(error);
    return null;
  }
  if (!isObject(raw) || !Array.isArray(raw.steps) || !ROTATION_JOBS.includes(rotation.job)) {
    return null;
  }
  const job = await loadRotationJob(rotation.job);
  const doc = cleanRotation(raw, job);
  return { job, doc, result: simulate(job, doc), icons: abilityIcons(job) };
}
