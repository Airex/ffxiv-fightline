import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, Inject, OnDestroy, OnInit, ViewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { firstValueFrom, Subscription } from "rxjs";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { NzSpaceCompactComponent, NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { editedGear } from "../../core/GearSet";
import type { Translation } from "../../core/Models";
import {
  clearPart, dropOnto, hasHolds, hasNotes, History, insertStep, releaseHold, releaseHolds, removePick, RotationPart, setLoopStart, setNotes,
  setPrepullTime, setSettings, setStepNote, setStepOption, StepPick,
} from "../../core/Rotation/edit";
import { gcdTime, speedForGcd } from "../../core/Rotation/formulas";
import { loadRotationJob, ROTATION_JOBS } from "../../core/Rotation/jobs";
import { emptyRotation, LATE_WEAVE, Opener, PartyBuffSetting, POTION, RotationAction, RotationDoc, RotationJob, RotationSettings, StepOptionDef } from "../../core/Rotation/model";
import { Change, fill, improve, ImproveResult } from "../../core/Rotation/optimize";
import { defOf, moveBuffUse, partyBuff, partyBuffsFor, withBuff, withoutBuff } from "../../core/Rotation/partyBuffs";
import { PlacedStep, simulate, SimResult } from "../../core/Rotation/simulate";
import { isObject } from "../../core/Rotation/library";
import { partyStatusIcon } from "../../core/Rotation/statusIcons";
import {
  cleanRotation, loadLibrary, MAX_NAME, newId, packedJob, packRotation, RotationLibrary, saveLibrary, SavedRotation, STEP_NOTE_MAX, unpackRotation,
  withoutSaved, withPublished, withSaved,
} from "../../core/Rotation/storage";
import { publishedIdOf, PublishedRotation, PublishedRotationData } from "../../core/RotationGallery";
import { RotationMarkComponent } from "../../components/rotationMark/rotationMark.component";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { localeFor } from "../../helpers/locale";
import { PopoverToggleDirective } from "../../helpers/popoverToggle.directive";
import * as Gameserviceinterface from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { LocalStorageService } from "../../services/LocalStorageService";
import { IRotationGalleryService } from "../../services/rotationGallery/rotationGallery.service-interface";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { DialogService } from "../../services/DialogService";
import { importNote } from "../../dialogs/rotationImportDialog/rotationImport.model";
import { confirmPrivateShare, PrivateShareTexts } from "../../helpers/privateShare";
import {
  clock, clockTenths, DEFAULT_VIEW, DEFAULT_ZOOM, errorText, makeScale, MAX_ZOOM, MIN_ZOOM, readView, RotationView, RotationWarning, Scale, seconds,
  shownEnd, toX, VIEW_KEY, VIEW_OPTIONS, warningsOf,
} from "./rotation.view";
import { BarFitDirective } from "./barFit.directive";
import { PublishedRotationBarComponent } from "./publishedBar/publishedBar.component";
import { PartyJob, RotationSettingsComponent } from "./settings/settings.component";
import { DropTarget, noteKey, RotationTrackComponent } from "./track/track.component";
import { gcdsPlaced } from "./image/openerChart";

/** The rotation the page opens on: the one that was open last. */
export const CURRENT_KEY = "rotationCurrent";

/** The ask before the link of a rotation imported from a private report is shared. */
const ROTATION_SHARE_TEXTS: PrivateShareTexts = {
  title: "rotation.privateReport.shareTitle",
  text: "rotation.privateReport.shareText",
  ok: "rotation.privateReport.shareOk",
};

/** The ask before a rotation imported from a private report is published: everyone sees it then. */
const ROTATION_PUBLISH_TEXTS: PrivateShareTexts = {
  title: marker("rotation.privateReport.publishTitle"),
  text: marker("rotation.privateReport.publishText"),
  ok: marker("rotation.privateReport.publishOk"),
};

/** How long the note after an import from FFLogs stays, in ms. */
const IMPORT_NOTE_TIME = 12000;

/** Two rotations with the same steps, before the pull and after, and the same loop. */
function sameSteps(a: RotationDoc, b: RotationDoc): boolean {
  return a === b || (a.loopStart === b.loopStart && JSON.stringify(a.steps) === JSON.stringify(b.steps) && JSON.stringify(a.prepull) === JSON.stringify(b.prepull));
}

/** A group of the action bar. */
interface BarGroup {
  key: string;
  title: string;
  actions: RotationAction[];
}

/** What is being dragged: an action from the bar, a step of the track, or the loop's flag. */
interface Drag {
  action: RotationAction | null;
  from: "bar" | "loop" | StepPick;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
}

/** A drop after the pull. */
type MainDrop = Extract<DropTarget, { part: "main" }>;

/** A warning with its text in the page's language. */
interface WarningLine extends RotationWarning {
  text: string;
}

/** A card about an action of the bar. */
interface Tip {
  x: number;
  y: number;
  action: RotationAction;
  lines: string[];
}

/**
 * The rotation planner: a job's rotation built by dragging actions onto a track, played by the
 * simulation on every change, with its damage, statuses, gauges and warnings.
 * A rotation is kept in this browser and shared as a link; the server is not involved, unless its
 * owner publishes it, or a published one is opened.
 */
@Component({
  selector: "rotation",
  templateUrl: "./rotation.component.html",
  styleUrls: ["../fightline/toolbar-panel.css", "./rotation.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ToolbarComponent, RotationTrackComponent, RotationSettingsComponent, TranslatePipe, NzButtonComponent, NzWaveDirective,
    ɵNzTransitionPatchDirective, NzIconDirective, NzPopoverDirective, PopoverToggleDirective, NzSpaceCompactComponent,
    NzSpaceCompactItemDirective, NzTooltipDirective, CustomScrollDirective, RotationMarkComponent,
    PublishedRotationBarComponent, RouterLink, BarFitDirective,
  ],
})
export class RotationComponent implements OnInit, OnDestroy {
  @ViewChild(RotationTrackComponent) track?: RotationTrackComponent;

  readonly jobs = ROTATION_JOBS;
  readonly viewOptions = VIEW_OPTIONS;
  readonly maxName = MAX_NAME;
  readonly maxStepNote = STEP_NOTE_MAX;

  loading = true;
  failed = false;
  job: RotationJob | null = null;
  doc: RotationDoc | null = null;
  result: SimResult | null = null;
  scale: Scale | null = null;
  warnings: WarningLine[] = [];
  groups: BarGroup[] = [];
  partyJobs: PartyJob[] = [];
  /** The steps held to their time in an FFLogs log, by their index. */
  heldSteps: ReadonlySet<number> = new Set();
  /** The notes on the abilities, by `noteKey`. */
  stepNotes: ReadonlyMap<string, string> = new Map();

  view: RotationView = { ...DEFAULT_VIEW };
  zoom = DEFAULT_ZOOM;
  lang = "en";
  selected: StepPick | null = null;
  drag: Drag | null = null;
  drop: DropTarget | null = null;
  /** The drop being dragged, played: which target (`key`) and the step where it lands. */
  private preview: { key: string; landed: PlacedStep | null } | null = null;
  tip: Tip | null = null;

  /** The id the rotation is saved under; null for one from a link that was not changed yet. */
  id: string | null = null;
  library: RotationLibrary = { version: 1, items: [] };
  fromLink = false;
  /** The published rotation that is shown as it was published; none once it is changed or kept. */
  published: PublishedRotation | null = null;
  /** The rotation a click on Delete asks about again. */
  deleting: string | null = null;

  /** Panels of the toolbar that are open. */
  open: Record<string, boolean> = {};
  /** The link could not be copied: the Share panel shows it, to copy by hand. */
  shareFailed = false;

  // Optimize
  working: "improve" | "fill" | null = null;
  improved: { gain: number; changes: Change[]; finished: boolean; errors: number } | null = null;
  fillPart: "opener" | "loop" = "opener";
  fillLength = 30;
  private stopImprove = false;

  private readonly history = new History<RotationDoc>();
  private numbers = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
  private decimals = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private languageSubscription?: Subscription;

  constructor(
    private storage: LocalStorageService,
    private language: LanguageService,
    private translate: TranslateService,
    private notification: ScreenNotificationsService,
    private dialogs: DialogService,
    private cdr: ChangeDetectorRef,
    @Inject(gameServiceToken) private gameService: Gameserviceinterface.IGameService,
    @Inject(rotationGalleryServiceToken) private gallery: IRotationGalleryService
  ) {}

  // ---------------------------------------------------------------- start and end

  async ngOnInit(): Promise<void> {
    this.setLanguage(this.language.current);
    this.languageSubscription = this.language.changed.subscribe((lang) => {
      this.setLanguage(lang);
      this.refresh();
      this.cdr.markForCheck();
    });
    this.view = readView(this.storage.getObject<unknown>(VIEW_KEY));
    this.library = loadLibrary(this.storage);
    this.partyJobs = this.gameService.jobRegistry.getJobs().map((j) => ({ job: j.name, icon: j.icon }));

    try {
      const link = this.linkText();
      const linkJob = link ? packedJob(link) : null;
      if (link && linkJob && ROTATION_JOBS.includes(linkJob)) {
        const job = await loadRotationJob(linkJob);
        const doc = unpackRotation(link, job);
        if (doc) {
          this.show(job, doc, null);
          this.fromLink = true;
        }
      }
      // a published rotation
      const published = this.doc ? null : publishedIdOf(globalThis.location?.hash || "");
      if (published) {
        await this.openPublished(published);
      }
      // from the home page: a saved rotation to open, or a job to start a new one for
      const open = this.doc ? null : this.addressValue("open");
      const start = this.doc ? null : this.addressValue("job");
      if (open !== null || start !== null) {
        this.clearAddress();
      }
      if (open !== null) {
        const item = this.library.items.find((i) => i.id === open);
        if (item && ROTATION_JOBS.includes(item.job)) {
          const job = await loadRotationJob(item.job);
          this.show(job, cleanRotation(item.doc, job), item.id);
        }
      }
      if (!this.doc && start !== null && ROTATION_JOBS.includes(start)) {
        // not saved until it is changed
        const job = await loadRotationJob(start);
        this.show(job, emptyRotation(job), null);
      }
      if (!this.doc) {
        const current = this.library.items.find((i) => i.id === this.storage.getString(CURRENT_KEY)) ?? this.library.items[0];
        if (current && ROTATION_JOBS.includes(current.job)) {
          const job = await loadRotationJob(current.job);
          this.show(job, cleanRotation(current.doc, job), current.id);
        } else {
          const job = await loadRotationJob(ROTATION_JOBS[0]);
          this.show(job, emptyRotation(job), null);
        }
      }
    } catch (error) {
      console.error(error);
      this.failed = true;
    }
    this.loading = false;
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.languageSubscription?.unsubscribe();
    this.endDrag();
    this.stopImprove = true;
    // the address is the next page's by now
    this.published = null;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveNow();
    }
  }

  /** The rotation in the address, after "#r=". */
  private linkText(): string | null {
    const match = /[#&]r=([A-Za-z0-9_-]+)/.exec(globalThis.location?.hash || "");
    return match ? match[1] : null;
  }

  /** A value of the address after "#", as the home page writes it: "#open=<id>" or "#job=<JOB>". */
  private addressValue(key: "open" | "job"): string | null {
    const match = new RegExp(`[#&]${key}=([A-Za-z0-9_-]+)`).exec(globalThis.location?.hash || "");
    return match ? match[1] : null;
  }

  /**
   * Takes what the home page asked for out of the address, so a reload opens the rotation in work
   * and not the same one again. A link's "#r=" stays: it is what the page shares.
   */
  private clearAddress(): void {
    // (the browser's history: "History" in this file is the undo history)
    const browser = globalThis as {
      history?: { replaceState?: (data: unknown, unused: string, url: string) => void };
      location?: { pathname: string; search: string };
    };
    if (browser.history?.replaceState && browser.location) {
      browser.history.replaceState(null, "", browser.location.pathname + browser.location.search);
    }
  }

  /**
   * Opens a published rotation, with the bar that says whose it is. The address keeps its link
   * while it is shown as it was published. One that cannot be opened is told of, and the page
   * goes on as without a link.
   */
  private async openPublished(id: string): Promise<void> {
    let found: PublishedRotationData | null = null;
    let doc: unknown = null;
    let problem = "";
    try {
      found = await firstValueFrom(this.gallery.get(id));
      doc = JSON.parse(found.data);
    } catch (error) {
      console.error(error);
      if (!found) {
        problem = (error as { status?: number } | null)?.status === 404 ? marker("rotation.published.gone") : marker("gallery.failed");
      }
    }
    if (!problem && (!isObject(doc) || !Array.isArray(doc.steps) || !ROTATION_JOBS.includes(found.rotation.job))) {
      problem = marker("rotation.published.unknown");
    }
    if (problem) {
      this.notification.warn(this.translate.instant(problem));
      this.clearAddress();
      return;
    }
    const { rotation } = found;
    const job = await loadRotationJob(rotation.job);
    this.show(job, cleanRotation(doc, job), null);
    this.fromLink = true;
    this.published = rotation;
    if (rotation.bookmarked) {
      // the list of bookmarks then says when it is updated after this
      this.gallery.seen(id).subscribe({ error: (error) => console.error(error) });
    }
  }

  /** The rotation shown is no longer the published one: its bar goes, and its link leaves the address. */
  private leavePublished(): void {
    if (this.published) {
      this.published = null;
      this.clearAddress();
    }
  }

  private setLanguage(lang: string): void {
    this.lang = lang === "jp" ? "ja" : lang;
    const locale = localeFor(lang);
    this.numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    this.decimals = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  /** Opens a rotation on the page, with nothing to undo. */
  private show(job: RotationJob, doc: RotationDoc, id: string | null): void {
    this.job = job;
    this.doc = doc;
    this.id = id;
    this.fromLink = false;
    this.leavePublished();
    this.selected = null;
    this.improved = null;
    this.fillPart = "opener";
    this.fillLength = 30;
    this.history.clear();
    this.groups = [
      { key: "gcd", title: "rotation.bar.weaponskills", actions: job.actions.filter((a) => a.gcd && !a.utility) },
      { key: "ogcd", title: "rotation.bar.abilities", actions: job.actions.filter((a) => !a.gcd && !a.utility) },
      { key: "other", title: "rotation.bar.other", actions: job.actions.filter((a) => a.utility) },
    ].filter((g) => g.actions.length);
    if (id) {
      this.storage.setString(CURRENT_KEY, id);
    }
    this.refresh();
  }

  // ---------------------------------------------------------------- what is shown

  /** Plays the rotation again and works out everything the page shows from it. */
  private refresh(): void {
    if (!this.job || !this.doc) {
      return;
    }
    this.result = simulate(this.job, this.doc);
    this.heldSteps = new Set(this.doc.steps.flatMap((s, i) => (s.t !== undefined ? [i] : [])));
    this.stepNotes = new Map([
      ...this.doc.prepull.map((s, i) => [noteKey("prepull", i), s.n] as const),
      ...this.doc.steps.map((s, i) => [noteKey("main", i), s.n] as const),
    ].filter(([, note]) => note));
    this.rescale();
    // the warnings cover the whole fight, the repeats of the loop shown or not; none on the log's steps
    this.warnings = warningsOf(this.result, this.job, this.doc).map((w) => ({ ...w, text: this.warningText(w) }));
  }

  /** The scale of the track, which ends where the track ends: earlier when the repeats of the loop are hidden. */
  private rescale(): void {
    if (!this.result || !this.doc) {
      return;
    }
    const earliest = Math.min(0, ...this.doc.prepull.map((s) => s.at));
    this.scale = makeScale(this.zoom, earliest, shownEnd(this.result, this.view.repeats), this.doc.settings.lock);
  }

  private warningText(warning: RotationWarning): string {
    const text = this.translate.instant(warning.key, {
      ...warning.params,
      name: warning.action ? this.name(warning.action.name) : "",
      other: warning.other ? this.name(warning.other) : "",
    });
    return warning.pass > 0 ? this.translate.instant("rotation.warning.inPass", { pass: warning.pass + 1, text }) : text;
  }

  name(translation: Translation | undefined): string {
    return translation ? translation[this.lang as keyof Translation] || translation.en : "";
  }

  readonly format = (value: number): string => this.numbers.format(value);

  decimal(value: number): string {
    return this.decimals.format(value);
  }

  clock(time: number): string {
    return clock(time);
  }

  get gcd(): string {
    return this.doc ? gcdTime(2.5, this.doc.settings.stats.speed, this.job?.def.haste || 0).toFixed(2) : "";
  }

  get errorCount(): number {
    return this.warnings.filter((w) => w.level === "error").length;
  }

  get jobIcon(): string | undefined {
    return this.partyJobs.find((j) => j.job === this.job?.job)?.icon;
  }

  get hasLoop(): boolean {
    return !!this.doc && this.doc.loopStart < this.doc.steps.length;
  }

  get isEmpty(): boolean {
    return !!this.doc && !this.doc.steps.length && !this.doc.prepull.length;
  }

  /**
   * Names and icons of the party's buffs. The name is from the app's job data, or the buff's own;
   * the icon is the game's for the status it puts on the player, and the ability's where there is none.
   */
  readonly buffName = (key: string): { name: Translation; icon?: string } => {
    // a buff of the user's own has the name they gave it
    const own = this.doc?.settings.party.find((b) => b.buff === key);
    const def = partyBuff(key) ?? (own ? defOf(own) : undefined);
    if (def?.name) {
      return { name: def.name, icon: partyStatusIcon(def.status) ?? def.icon };
    }
    const ability = def ? this.gameService.jobRegistry.getAbilityForJob(def.job, def.ability) : undefined;
    const fallback = def?.ability ?? key;
    return {
      name: ability?.translation ?? { en: fallback, de: fallback, fr: fallback, ja: fallback, cn: fallback },
      icon: (def && partyStatusIcon(def.status)) ?? ability?.icon,
    };
  };

  // ---------------------------------------------------------------- changing the rotation

  /** Replaces the rotation with a changed one, as a step that can be undone. */
  private apply(next: RotationDoc, select?: StepPick | null): void {
    if (!this.doc || next === this.doc) {
      return;
    }
    this.history.record(this.doc);
    this.doc = next;
    if (select !== undefined) {
      this.selected = select;
    }
    this.improved = null;
    this.refresh();
    this.scheduleSave();
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  undo(): void {
    if (this.doc && this.history.canUndo) {
      this.doc = this.history.undo(this.doc);
      this.afterHistory();
    }
  }

  redo(): void {
    if (this.doc && this.history.canRedo) {
      this.doc = this.history.redo(this.doc);
      this.afterHistory();
    }
  }

  private afterHistory(): void {
    this.selected = null;
    this.improved = null;
    this.refresh();
    this.scheduleSave();
  }

  rename(event: Event): void {
    const name = (event.target as HTMLInputElement).value.trim().slice(0, MAX_NAME);
    if (this.doc && name !== this.doc.name) {
      this.apply({ ...this.doc, name });
    }
  }

  onSettings(change: Partial<RotationSettings>): void {
    this.apply(setSettings(this.doc, change));
  }

  // ---- the party's buffs, changed on the track

  onBuffChanged(buff: PartyBuffSetting): void {
    this.apply(setSettings(this.doc, { party: withBuff(this.doc.settings.party, buff) }));
  }

  onBuffRemoved(key: string): void {
    this.apply(setSettings(this.doc, { party: withoutBuff(this.doc.settings.party, key) }));
  }

  onBuffMoved(move: { key: string; index: number; seconds: number }): void {
    this.apply(setSettings(this.doc, { party: moveBuffUse(this.doc.settings.party, move.key, move.index, move.seconds) }));
  }

  clear(part: RotationPart): void {
    this.apply(clearPart(this.doc, part), null);
    this.open.rotations = false;
  }

  /** The openers the job's data has: one for most jobs, several for some. */
  get openers(): Opener[] {
    return this.job?.def.openers || [];
  }

  /**
   * Starts from one of the job's usual openers. One made for a global cooldown sets the speed to
   * the lowest that gives it, in the same step, and says so.
   */
  loadExample(index = 0): void {
    const example = this.openers[index];
    if (!example || !this.doc) {
      return;
    }
    const steps = example.steps.map((a) => ({ a }));
    this.open.openers = false;
    let next: RotationDoc = { ...this.doc, prepull: example.prepull.map((s) => ({ ...s })), steps, loopStart: steps.length };
    const haste = this.job?.def.haste || 0;
    const stats = this.doc.settings.stats;
    const speed = example.gcd && gcdTime(2.5, stats.speed, haste) !== example.gcd ? speedForGcd(example.gcd, haste) : null;
    if (speed !== null) {
      const gear = editedGear(this.doc.settings.gear);
      next = setSettings(next, { stats: { ...stats, speed }, ...(gear ? { gear } : {}) });
    }
    this.apply(next, null);
    if (speed !== null) {
      const stat = this.translate.instant(this.job?.def.speed === "sps" ? "rotation.settings.spellSpeed" : "rotation.settings.skillSpeed");
      this.notification.info(this.translate.instant("rotation.examples.speedSet", { stat, speed, gcd: example.gcd.toFixed(2) }), 4000);
    }
  }

  /** The global cooldown an opener is made for, as the list shows it; empty for none. */
  openerGcd(opener: Opener): string {
    return opener.gcd ? this.translate.instant("rotation.examples.gcd", { gcd: opener.gcd.toFixed(2) }) : "";
  }

  // ---- the selected step

  get selectedPlaced(): PlacedStep | null {
    const s = this.selected;
    if (!s || !this.result) {
      return null;
    }
    return this.result.placed.find((p) => p.pass === 0 && (p.part === "prepull") === (s.part === "prepull") && p.index === s.index) ?? null;
  }

  get selectedWarnings(): WarningLine[] {
    const placed = this.selectedPlaced;
    const id = placed && this.result ? this.result.placed.indexOf(placed) : -1;
    return id < 0 ? [] : this.warnings.filter((w) => w.id === id);
  }

  /**
   * For a step of the log used where the job's model says it cannot be: what the model would say,
   * as a plain line, no warning. Null for any other step.
   */
  get selectedOverruled(): string | null {
    const placed = this.selectedPlaced;
    if (!placed?.overruled || !this.job) {
      return null;
    }
    const text = this.warningText({ ...errorText(placed.overruled, this.job), level: "error", action: placed.action, at: placed.at, id: -1, pass: 0 });
    return this.translate.instant("rotation.picked.overruled", { text });
  }

  optionOn(option: StepOptionDef): boolean {
    const s = this.selected;
    if (!s || !this.doc) {
      return option.default;
    }
    const step = s.part === "prepull" ? this.doc.prepull[s.index] : this.doc.steps[s.index];
    return step?.o?.[option.key] ?? option.default;
  }

  toggleOption(option: StepOptionDef): void {
    const value = !this.optionOn(option);
    this.apply(setStepOption(this.doc, this.selected, option.key, value, value === option.default));
  }

  /** The selected step asks to be woven late (`LATE_WEAVE`), as a drag into the right half of its gap sets it. */
  get lateWeaveOn(): boolean {
    const s = this.selected;
    return s?.part === "main" && this.doc?.steps[s.index]?.o?.[LATE_WEAVE] === true;
  }

  setSelectedTime(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (this.selected?.part === "prepull" && Number.isFinite(value)) {
      this.apply(setPrepullTime(this.doc, this.selected.index, -Math.abs(value)));
    }
  }

  /** Which ability is selected, as `noteKey` has it. */
  get selectedAt(): string {
    return this.selected ? noteKey(this.selected.part, this.selected.index) : "";
  }

  /** The note on the selected ability; "" for none. */
  get selectedNote(): string {
    const s = this.selected;
    return (s && this.doc && (s.part === "prepull" ? this.doc.prepull : this.doc.steps)[s.index]?.n) || "";
  }

  setSelectedNote(event: Event): void {
    const field = event.target as HTMLTextAreaElement;
    if (this.selected && this.doc) {
      this.apply(setStepNote(this.doc, this.selected, field.value));
      // as it is kept: on one line, without spaces around it
      field.value = this.selectedNote;
    }
  }

  /**
   * A press on the track or the bar does not take the cursor out of a field of the side panel, as it
   * starts a drag: what was typed there is taken first, while its ability is still the selected one.
   */
  private leaveField(): void {
    const field = globalThis.document?.activeElement as HTMLElement | null;
    if (field?.closest?.(".rp-side")) {
      field.blur();
    }
  }

  removeSelected(): void {
    if (this.selected && this.doc) {
      this.apply(removePick(this.doc, this.selected), null);
    }
  }

  /** The time the selected step is held to, from an FFLogs log; null for a step without a hold. */
  get selectedHold(): string | null {
    const s = this.selected;
    const t = s?.part === "main" ? this.doc?.steps[s.index]?.t : undefined;
    return t !== undefined ? clockTenths(t) : null;
  }

  /** The selected step plays as early as it can. */
  releaseSelectedHold(): void {
    if (this.selected?.part === "main" && this.doc) {
      this.apply(releaseHold(this.doc, this.selected.index));
    }
  }

  get hasHolds(): boolean {
    return !!this.doc && hasHolds(this.doc);
  }

  /** Every step plays as early as it can, in the order the rotation has. */
  releaseAllHolds(): void {
    if (this.doc) {
      this.apply(releaseHolds(this.doc));
    }
  }

  /** The loop starts at the selected step; on the step it starts at already, there is no loop any more. */
  toggleLoopHere(): void {
    const s = this.selected;
    if (s?.part === "main" && this.doc) {
      this.apply(setLoopStart(this.doc, this.doc.loopStart === s.index && this.hasLoop ? this.doc.steps.length : s.index));
    }
  }

  get loopStartsAtSelected(): boolean {
    return this.selected?.part === "main" && this.hasLoop && this.doc.loopStart === this.selected.index;
  }

  pickWarning(warning: WarningLine): void {
    const placed = warning.id >= 0 ? this.result?.placed[warning.id] : null;
    if (!placed) {
      return;
    }
    this.selected = placed.pass === 0 ? { part: placed.part === "prepull" ? "prepull" : "main", index: placed.index } : null;
    this.track?.reveal(placed.at);
  }

  // ---------------------------------------------------------------- dragging

  /** A press on an action of the bar: a click adds it, a drag places it. */
  barDown(event: PointerEvent, action: RotationAction): void {
    this.beginDrag(event, action, "bar");
  }

  stepDown(press: { event: PointerEvent; placed: PlacedStep }): void {
    const placed = press.placed;
    if (placed.pass > 0) {
      this.leaveField();
      // a repeat of the loop shows the step it repeats
      this.selected = { part: "main", index: placed.index };
      return;
    }
    this.beginDrag(press.event, placed.action, { part: placed.part === "prepull" ? "prepull" : "main", index: placed.index });
  }

  loopDown(event: PointerEvent): void {
    this.beginDrag(event, null, "loop");
  }

  private beginDrag(event: PointerEvent, action: RotationAction | null, from: Drag["from"]): void {
    if (event.button !== 0 || !this.doc) {
      return;
    }
    event.preventDefault();
    this.leaveField();
    this.tip = null;
    this.drag = { action, from, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, moved: false };
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onCancel);
  }

  private endDrag(): void {
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onCancel);
    this.drag = null;
    this.drop = null;
    this.preview = null;
  }

  private readonly onMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || !this.doc) {
      return;
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.moved = drag.moved || Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 4;
    if (drag.moved && this.track) {
      this.track.nudge(drag.x);
      // a step of the track dragged does not count among the abilities of its gap
      const dragged = typeof drag.from === "object" && drag.from.part === "main" ? drag.from : null;
      const target = this.track.dropAt(drag.x, drag.y, this.doc.steps.length, this.doc.loopStart, dragged);
      // the loop's flag goes among the steps after the pull only
      const drop = drag.from === "loop" && target?.part === "prepull" ? null : target;
      this.drop = drop?.part === "main" && drag.from !== "loop" ? this.previewed(drag.from, drag.action, drop) : drop;
    }
    this.cdr.markForCheck();
  };

  private readonly onCancel = (): void => {
    this.endDrag();
    this.cdr.markForCheck();
  };

  private readonly onUp = (event: PointerEvent): void => {
    const drag = this.drag;
    const drop = this.drop;
    const overBar = !!(event.target as HTMLElement | null)?.closest?.(".rp-bar");
    this.endDrag();
    if (!drag || !this.doc) {
      return;
    }
    if (!drag.moved) {
      this.clicked(drag);
    } else if (drag.from === "loop") {
      if (drop?.part === "main") {
        this.apply(setLoopStart(this.doc, drop.index));
      }
    } else if (drop) {
      this.dropped(drag, drop);
    } else if (drag.from !== "bar" && overBar) {
      // dragged back onto the bar: taken out of the rotation
      this.apply(removePick(this.doc, drag.from), null);
    }
    this.cdr.markForCheck();
  };

  private clicked(drag: Drag): void {
    if (drag.from === "loop") {
      return;
    }
    if (drag.from !== "bar") {
      this.selected = drag.from;
      return;
    }
    // a click on the bar adds the action after the selected step, or at the end
    const after = this.selected?.part === "main" ? this.selected.index + 1 : this.doc.steps.length;
    const intoLoop = this.hasLoop && after >= this.doc.loopStart && !(this.selected?.part === "main" && this.selected.index < this.doc.loopStart);
    this.apply(insertStep(this.doc, after, { a: drag.action.id }, intoLoop), { part: "main", index: after });
    if (this.result) {
      const placed = this.result.placed.find((p) => p.part !== "prepull" && p.pass === 0 && p.index === after);
      setTimeout(() => placed && this.track?.reveal(placed.at));
    }
  }

  private dropped(drag: Drag, drop: DropTarget): void {
    const { doc, select } = dropOnto(this.doc, this.job, drag.from as "bar" | StepPick, drag.action, drop);
    this.applyDrop(doc, select);
  }

  /**
   * The caret of a drop after the pull, moved to where the dropped step really lands as the
   * simulation plays the rotation with it, with what the simulation says of it there: woven late,
   * or not usable. Played again only when the target changes, not on every move of the pointer.
   */
  private previewed(from: "bar" | StepPick, action: RotationAction | null, target: MainDrop): MainDrop {
    const key = JSON.stringify([from, target.index, target.intoLoop, target.wantsLate]);
    if (this.preview?.key !== key) {
      this.preview = { key, landed: this.landing(from, action, target) };
    }
    const landed = this.preview.landed;
    if (!landed || !this.scale) {
      return target;
    }
    return { ...target, x: toX(this.scale, landed.at), late: !!landed.late, bad: !landed.ok && !landed.skipped };
  }

  /** The step where a drop lands, first pass; null when the rotation would not take it. */
  private landing(from: "bar" | StepPick, action: RotationAction | null, target: MainDrop): PlacedStep | null {
    if (!this.job) {
      return null;
    }
    const { doc, select } = dropOnto(this.doc, this.job, from, action, target);
    // a drop that changes nothing shows the step where it is: the rotation is played already
    const result = sameSteps(doc, this.doc) ? this.result : simulate(this.job, doc);
    const landed = result?.placed.find((p) => p.part !== "prepull" && p.pass === 0 && p.index === select.index);
    // a full rotation takes no more steps: what stands there is another one
    return landed && landed.action?.id === action?.id ? landed : null;
  }

  /** A drop that changes nothing (the same order, times and options) is no step to undo: it only selects. */
  private applyDrop(next: RotationDoc, select: StepPick): void {
    if (sameSteps(next, this.doc)) {
      this.selected = select;
    } else {
      this.apply(next, select);
    }
  }

  // ---- the card of an action on the bar

  showTip(event: PointerEvent, action: RotationAction): void {
    if (this.drag) {
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.tip = { x: Math.min(rect.left, window.innerWidth - 270), y: rect.top - 8, action, lines: this.describe(action) };
  }

  /** What an action does, from the job's model: potency, recast, what it needs and gives. */
  private describe(action: RotationAction): string[] {
    const t = (key: string, params?: object) => this.translate.instant(key, params);
    const lines: string[] = [];
    if (action.id === POTION && this.job && this.doc) {
      const potion = this.job.potions.find((p) => p.id === this.doc.settings.potion) ?? this.job.potions[0];
      lines.push(`${this.name(potion.name)}: +${potion.max}, ${potion.duration} s`);
    }
    const status = (index: number) => this.name(this.job.statuses[index].name);
    // a mark the model keeps (which summon comes next) is not named
    const shown = (index: number) => !this.job.statuses[index].hidden;
    const gauge = (index: number) => this.name(this.job.resources[index].name);
    const list = (names: string[]) => names.join(", ");
    if (action.potency) {
      lines.push(action.comboFrom && action.comboPotency !== action.potency
        ? t("rotation.tip.comboPotency", { potency: action.potency, combo: action.comboPotency, from: this.name(this.job.byId.get(action.comboFrom)?.name) })
        : t("rotation.tip.potency", { potency: action.potency }));
    }
    const side = action.spec.positional;
    if (side && action.positional) {
      lines.push(t(`rotation.tip.${side.side}`, { potency: action.comboFrom ? action.positional.combo : action.positional.potency }));
    }
    if (action.dot) {
      lines.push(t("rotation.tip.dot", { potency: action.dot.potency, seconds: action.dot.duration }));
    }
    if (action.hits.length) {
      lines.push(t("rotation.tip.hits", { potency: action.hits.reduce((sum, h) => sum + h.potency, 0), count: action.hits.length }));
    }
    // what it is under a status: several statuses with the same effect (a Monk's forms) are one line
    const critical = action.when.filter((v) => v.critical && !v.potency && shown(v.status)).map((v) => status(v.status));
    if (critical.length) {
      lines.push(t("rotation.tip.variantCritical", { name: list(critical) }));
    }
    for (const v of action.when.filter((w) => shown(w.status))) {
      if (v.potency) {
        lines.push(t("rotation.tip.variant", { potency: v.potency, name: status(v.status) }));
      }
      if (v.damage) {
        lines.push(t("rotation.tip.variantDamage", { percent: Math.round((v.damage - 1) * 100), name: status(v.status) }));
      }
    }
    if (action.critical || action.direct) {
      lines.push(t(action.critical && action.direct ? "rotation.tip.sure" : "rotation.tip.sureCritical"));
    }
    if (action.gcd) {
      // a weaponskill of another length than the usual: a ninjutsu with its mudras, a Reaper's reaping
      lines.push(action.fixed || action.global !== 2.5 ? t("rotation.tip.takes", { seconds: action.global }) : t("rotation.tip.gcd"));
    }
    if (action.cd >= 0) {
      lines.push(action.charges > 1 ? t("rotation.tip.charges", { seconds: action.recast, charges: action.charges }) : t("rotation.tip.recast", { seconds: action.recast }));
    }
    if (action.mustCombo) {
      lines.push(t("rotation.tip.after", { name: this.name(this.job.byId.get(action.comboFrom)?.name) }));
    }
    if (action.needsReady >= 0) {
      lines.push(t("rotation.tip.after", { name: this.name(this.job.byId.get(this.job.ready[action.needsReady].by)?.name) }));
    }
    for (const c of action.cost) {
      if (c.bonus) {
        lines.push(t(c.all ? "rotation.tip.bonusEach" : "rotation.tip.bonus", { potency: c.bonus, amount: this.format(c.amount), name: gauge(c.resource) }));
      } else {
        lines.push(t("rotation.tip.cost", { amount: this.format(c.amount), name: gauge(c.resource) }));
      }
    }
    if (action.spend) {
      const names = list(action.spend.of.map(gauge));
      lines.push(action.spend.exactly ? t("rotation.tip.spend", { count: action.spend.exactly, name: names }) : t("rotation.tip.spendAll", { name: names }));
    }
    for (const r of action.requires) {
      const visible = r.statuses.filter(shown);
      if (!visible.length) {
        continue;
      }
      const names = list(visible.map(status));
      lines.push(t(r.not ? "rotation.tip.notWith" : r.statuses.length > 1 && !r.all ? "rotation.tip.needsAny" : "rotation.tip.needs", { name: names }));
    }
    if (action.gauges?.empty.length) {
      lines.push(t("rotation.tip.gaugeEmpty", { name: list(action.gauges.empty.map(gauge)) }));
    }
    if (action.gauges?.notAllFull.length) {
      lines.push(t("rotation.tip.gaugeFull", { name: list(action.gauges.notAllFull.map(gauge)) }));
    }
    // what it always gives: not what comes only under a status or on a critical hit
    for (const g of [...action.gain, ...action.comboGain]) {
      if (!g.when.length && !g.onCritical) {
        lines.push(t("rotation.tip.gain", { amount: this.format(g.amount), name: gauge(g.resource) }));
      }
    }
    for (const g of [...action.grant, ...action.comboGrant]) {
      if (!g.extend && g.whenStatus < 0 && g.unlessStatus < 0 && shown(g.status)) {
        lines.push(t("rotation.tip.grants", { name: status(g.status) }));
      }
    }
    return lines;
  }

  // ---------------------------------------------------------------- keys

  @HostListener("window:keydown", ["$event"])
  onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (!this.doc || target?.closest?.("input, textarea, select, [contenteditable], .cdk-overlay-container")) {
      return;
    }
    const control = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (control && key === "z") {
      event.preventDefault();
      event.shiftKey ? this.redo() : this.undo();
    } else if (control && key === "y") {
      event.preventDefault();
      this.redo();
    } else if ((event.key === "Delete" || event.key === "Backspace") && this.selected) {
      event.preventDefault();
      this.removeSelected();
    } else if (event.key === "Escape") {
      this.selected = null;
    } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && this.selected?.part === "main") {
      event.preventDefault();
      const index = Math.min(this.doc.steps.length - 1, Math.max(0, this.selected.index + (event.key === "ArrowLeft" ? -1 : 1)));
      this.selected = { part: "main", index };
      const placed = this.selectedPlaced;
      if (placed) {
        this.track?.reveal(placed.at);
      }
    } else if (event.key === "+" || event.key === "=") {
      this.setZoom(this.zoom + 6);
    } else if (event.key === "-") {
      this.setZoom(this.zoom - 6);
    }
  }

  setZoom(zoom: number): void {
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom)));
    this.refresh();
  }

  get canZoomIn(): boolean {
    return this.zoom < MAX_ZOOM;
  }

  get canZoomOut(): boolean {
    return this.zoom > MIN_ZOOM;
  }

  toggleView(key: keyof RotationView): void {
    this.view = { ...this.view, [key]: !this.view[key] };
    this.storage.setObject(VIEW_KEY, this.view);
    if (key === "repeats") {
      this.rescale();
    }
  }

  // ---------------------------------------------------------------- optimize

  /** Tries small changes for a few seconds, a little at a time so the page stays alive. */
  runImprove(): void {
    if (this.working || !this.job || !this.doc) {
      return;
    }
    this.working = "improve";
    this.improved = null;
    this.stopImprove = false;
    const start = this.doc;
    const steps = improve(this.job, start, { budget: 6000 });
    const finish = (result: ImproveResult) => {
      this.working = null;
      if (result.changes.length && this.doc === start) {
        this.apply(result.doc, null);
      }
      this.improved = {
        gain: result.before.damage > 0 ? result.after.damage / result.before.damage - 1 : 0,
        changes: result.changes,
        finished: result.finished,
        errors: result.before.errors - result.after.errors,
      };
      this.cdr.markForCheck();
    };
    let latest: ImproveResult | null = null;
    const turn = () => {
      const next = steps.next();
      latest = next.value ?? latest;
      if (next.done || this.stopImprove) {
        finish(next.done ? next.value : { ...latest, finished: false });
      } else {
        setTimeout(turn);
      }
    };
    setTimeout(turn);
  }

  cancelImprove(): void {
    this.stopImprove = true;
  }

  changeText(change: Change): string {
    const action = this.name(this.job.byId.get(change.action)?.name);
    if (change.kind === "replace") {
      return this.translate.instant("rotation.optimize.replaced", { name: action, by: this.name(this.job.byId.get(change.by)?.name) });
    }
    return this.translate.instant(`rotation.optimize.${change.kind === "move" ? "moved" : change.kind === "add" ? "added" : "removed"}`, { name: action });
  }

  setFillPart(part: "opener" | "loop"): void {
    this.fillPart = part;
    this.fillLength = part === "loop" ? 120 : Math.max(30, Math.ceil(((this.result?.loop?.at ?? this.result?.end ?? 0) + 10) / 10) * 10);
  }

  setFillLength(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) {
      this.fillLength = Math.min(600, Math.max(5, Math.round(value)));
    }
  }

  runFill(): void {
    if (this.working || !this.job || !this.doc) {
      return;
    }
    this.working = "fill";
    // after the page has drawn that it is working
    setTimeout(() => {
      const result = fill(this.job, this.doc, { part: this.fillPart, length: this.fillLength });
      this.working = null;
      if (result.added) {
        this.apply(result.doc, null);
        this.notification.success(this.translate.instant("rotation.optimize.filled", { count: result.added }));
      } else {
        this.notification.info(this.translate.instant("rotation.optimize.nothingToFill"));
      }
      this.cdr.markForCheck();
    }, 30);
  }

  // ---------------------------------------------------------------- saving and sharing

  private scheduleSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => this.saveNow(), 400);
  }

  private saveNow(): void {
    this.saveTimer = null;
    if (!this.doc) {
      return;
    }
    // a rotation gets its place in the list with its first change
    this.id = this.id ?? newId();
    this.fromLink = false;
    this.leavePublished();
    this.library = withSaved(loadLibrary(this.storage), this.id, this.doc);
    saveLibrary(this.storage, this.library);
    this.storage.setString(CURRENT_KEY, this.id);
  }

  /** Keeps a rotation opened from a link, as it is. */
  keep(): void {
    this.saveNow();
    this.notification.success(this.translate.instant("rotation.saved.kept"));
  }

  async openSaved(item: SavedRotation): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveNow();
    }
    this.open.rotations = false;
    if (!ROTATION_JOBS.includes(item.job)) {
      return;
    }
    const job = await loadRotationJob(item.job);
    this.show(job, cleanRotation(item.doc, job), item.id);
    this.cdr.markForCheck();
  }

  /** A new, empty rotation for a job: the one that is open, or another the planner knows. */
  async newRotation(job: string = this.job.job): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveNow();
    }
    this.open.rotations = false;
    this.open.job = false;
    const loaded = await loadRotationJob(job);
    this.show(loaded, emptyRotation(loaded), null);
    this.cdr.markForCheck();
  }

  /** The jobs a rotation can be made for, with their icons. */
  get jobChoices(): PartyJob[] {
    return this.jobs.map((job) => ({ job, icon: this.jobIconOf(job) }));
  }

  duplicate(): void {
    if (!this.doc) {
      return;
    }
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveNow();
    }
    const name = this.translate.instant("rotation.saved.copyOf", { name: this.doc.name || this.translate.instant("rotation.untitled") }).slice(0, MAX_NAME);
    this.show(this.job, { ...this.doc, name }, null);
    this.saveNow();
    this.open.rotations = false;
  }

  /** The first click asks, the second deletes. */
  deleteSaved(item: SavedRotation): void {
    if (this.deleting !== item.id) {
      this.deleting = item.id;
      return;
    }
    this.deleting = null;
    this.library = withoutSaved(loadLibrary(this.storage), item.id);
    saveLibrary(this.storage, this.library);
    if (item.id === this.id) {
      if (this.saveTimer) {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
      }
      this.show(this.job, emptyRotation(this.job), null);
    }
  }

  savedName(item: SavedRotation): string {
    return item.name || this.translate.instant("rotation.untitled");
  }

  savedDate(item: SavedRotation): string {
    return item.modified ? new Date(item.modified).toLocaleDateString(localeFor(this.lang), { month: "short", day: "numeric" }) : "";
  }

  jobIconOf(job: string): string | undefined {
    return this.partyJobs.find((j) => j.job === job)?.icon;
  }

  /** The job's full name in the page's language, as the app's job data has it; its abbreviation without. */
  get jobName(): string {
    const job = this.job ? this.gameService.jobRegistry.getJobs().find((j) => j.name === this.job.job) : undefined;
    return job?.fullNameTranslation?.[this.lang as keyof Translation] || job?.fullName || this.job?.job || "";
  }

  /** Opens the notes of the rotation, to write; Save is one step to undo. */
  async editNotes(): Promise<void> {
    const { job, doc } = this;
    if (!job || !doc) {
      return;
    }
    const text = await this.dialogs.openRotationNotes({ job, text: doc.notes || "", lang: this.lang });
    if (text !== undefined && this.doc) {
      this.apply(setNotes(this.doc, text));
    }
    this.cdr.markForCheck();
  }

  /** The rotation has notes, or an ability of it has one: they are published with it, and a link does not carry them. */
  get hasNotes(): boolean {
    return !!this.doc && hasNotes(this.doc);
  }

  /** The link that carries the whole rotation. */
  get link(): string {
    return this.job && this.doc ? `${globalThis.location?.origin ?? ""}/rotation#r=${packRotation(this.doc, this.job)}` : "";
  }

  /**
   * Before a rotation from a report that is not public on FFLogs is shared, as a link or as an
   * image: asked once per rotation in this browser, whichever comes first.
   */
  private mayShare(): Promise<boolean> {
    const id = this.id ? `rotation:${this.id}` : "";
    return confirmPrivateShare(!!this.doc?.fromPrivateReport, id, this.dialogs, localStorage, ROTATION_SHARE_TEXTS);
  }

  /** The Share panel opened or closed: the link shown after a copy that failed goes with it. */
  shareOpenChange(open: boolean): void {
    this.open.share = open;
    this.shareFailed = false;
  }

  /** Copy link: puts the link on the clipboard; when that fails, the panel shows it to copy by hand. */
  async share(): Promise<void> {
    if (!(await this.mayShare())) {
      return;
    }
    try {
      await navigator.clipboard.writeText(this.link);
      this.notification.success(this.translate.instant("rotation.share.copied"));
      this.open.share = false;
      this.shareFailed = false;
    } catch {
      this.notification.warn(this.translate.instant("rotation.share.failed"));
      this.open.share = true;
      this.shareFailed = true;
      // selected, ready to copy, once it is drawn
      setTimeout(() => {
        const input = globalThis.document?.querySelector<HTMLInputElement>(".rp-share-link");
        input?.focus();
        input?.select();
      });
    }
    this.cdr.markForCheck();
  }

  /** An opener image can be made: the rotation has a GCD after the pull. */
  get canMakeImage(): boolean {
    return !!this.result && !this.isEmpty && gcdsPlaced(this.result) > 0;
  }

  /** Opens the opener image of the rotation, after the same ask as a link of it. */
  async openerImage(): Promise<void> {
    this.shareOpenChange(false);
    if (!this.job || !this.doc || !this.result || !this.canMakeImage) {
      return;
    }
    if (!(await this.mayShare())) {
      this.cdr.markForCheck();
      return;
    }
    await this.dialogs.openRotationImage({
      job: this.job,
      doc: this.doc,
      result: this.result,
      lang: this.lang,
      jobIcon: this.jobIcon,
      jobName: this.jobName,
    });
    this.cdr.markForCheck();
  }

  /** The published rotation made from the one that is open, as this browser remembers it. */
  get publishedId(): string | null {
    return this.library.items.find((i) => i.id === this.id)?.published ?? null;
  }

  /** Publish…: a copy everyone can open. It needs a GCD after the pull, as an opener image does. */
  async publish(): Promise<void> {
    this.shareOpenChange(false);
    if (!this.job || !this.doc || !this.result || !this.canMakeImage) {
      return;
    }
    // asked once per rotation, as a link is, but apart from it: a link goes to whom the user sends
    // it, a published rotation is listed for everyone
    const asked = this.id ? `rotation-publish:${this.id}` : "";
    if (!(await confirmPrivateShare(!!this.doc.fromPrivateReport, asked, this.dialogs, localStorage, ROTATION_PUBLISH_TEXTS))) {
      this.cdr.markForCheck();
      return;
    }
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveNow();
    } else if (!this.id) {
      this.saveNow();
    }
    // the rotation published, whatever is open when the dialog is done
    const { id } = this;
    await this.dialogs.openPublishRotation({
      job: this.job,
      doc: this.doc,
      result: this.result,
      errors: this.errorCount,
      published: this.publishedId,
      mark: (published) => {
        this.library = withPublished(loadLibrary(this.storage), id, published);
        saveLibrary(this.storage, this.library);
      },
    });
    this.cdr.markForCheck();
  }

  /** Saves the rotation as a file, to keep or to send. */
  exportFile(): void {
    if (!this.doc) {
      return;
    }
    const blob = new Blob([JSON.stringify(this.doc, null, 2)], { type: "application/json" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = `${(this.doc.name || "rotation").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "rotation"}.${this.doc.job}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
  }

  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) {
      return;
    }
    try {
      const raw = JSON.parse(await file.text());
      const jobName = typeof raw?.job === "string" && ROTATION_JOBS.includes(raw.job) ? raw.job : null;
      if (!jobName) {
        throw new Error("job");
      }
      const job = await loadRotationJob(jobName);
      if (this.saveTimer) {
        clearTimeout(this.saveTimer);
        this.saveNow();
      }
      this.show(job, cleanRotation(raw, job), null);
      this.saveNow();
      this.open.rotations = false;
    } catch {
      this.notification.error(this.translate.instant("rotation.saved.importFailed"));
    }
    this.cdr.markForCheck();
  }

  /**
   * A rotation made from a player's casts in an FFLogs pull: it opens as a new saved rotation,
   * with a note on what came in and what did not.
   */
  async importFromFFLogs(): Promise<void> {
    this.open.rotations = false;
    const answer = await this.dialogs.openRotationImport();
    const imported = answer?.result;
    if (!imported || !ROTATION_JOBS.includes(imported.doc.job)) {
      this.cdr.markForCheck();
      return;
    }
    const job = await loadRotationJob(imported.doc.job);
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveNow();
    }
    this.show(job, cleanRotation(imported.doc, job), null);
    this.saveNow();
    const note = importNote(imported, (key) => this.name(this.buffName(key).name))
      .map((part) => this.translate.instant(part.key, part.params))
      .join(" · ");
    this.notification.info(note, IMPORT_NOTE_TIME);
    this.cdr.markForCheck();
  }

  seconds(time: number): string {
    return seconds(time);
  }

  /** Jobs whose buffs the party can have. */
  get buffJobs(): PartyJob[] {
    return this.partyJobs.filter((j) => partyBuffsFor(this.job).some((b) => b.job === j.job));
  }
}
