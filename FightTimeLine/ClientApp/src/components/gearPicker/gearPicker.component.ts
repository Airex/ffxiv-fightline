import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { bisPage, cleanGear, findSet, GearSet, GearSheet, GearSource, gearUrl, parseGearLink, setsFor } from "../../core/GearSet";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { localeFor } from "../../helpers/locale";
import { GearError, XivGearService } from "../../services/XivGearService";

/** A text to translate. */
export interface GearText {
  key: string;
  params?: Record<string, string | number>;
}

/** What a place shows of a set in the list, beside its name. */
export type GearLine = (set: GearSet, locale: string) => GearText;

export interface PickedGear {
  set: GearSet;
  source: GearSource;
}

/** A set in the list. */
interface Row {
  set: GearSet;
  line: GearText;
  /** Its level, when it is not the one the place works at. */
  level: number | null;
  disabled: boolean;
}

/** The line of a set for a plan: its HP. */
export const hpLine: GearLine = (set, locale) => ({ key: marker("gear.hp"), params: { hp: new Intl.NumberFormat(locale).format(set.stats.hp) } });

let nextId = 0;

/**
 * Takes a player's stats from a gear set of xivgear.app: by a link, or from the job's current
 * best-in-slot sheet. It opens in its place, and shows the set the stats came from, with a link to it.
 * It changes nothing itself: the place it is in decides what the set picked does.
 */
@Component({
  selector: "gear-picker",
  templateUrl: "./gearPicker.component.html",
  styleUrls: ["./gearPicker.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, CustomScrollDirective],
})
export class GearPickerComponent implements OnChanges, OnDestroy {
  /** The job's abbreviation. */
  @Input({ required: true }) job: string;
  /** The level the place works at; null for none. */
  @Input() level: number | null = null;
  /** Whether a set of another level cannot be chosen. */
  @Input() strictLevel = false;
  /** With the 5% of a full party in the main stat and HP. */
  @Input() party = false;
  /** The set the stats came from. */
  @Input() source?: GearSource;
  /** The page's language; the one in use when left out. */
  @Input() lang?: string;
  /** The same function every time: the list is made with it once. */
  @Input() line: GearLine = hpLine;
  @Output() picked = new EventEmitter<PickedGear>();

  readonly inputId = `gear-link-${nextId++}`;
  open = false;
  text = "";
  rows: Row[] | null = null;
  message: GearText | null = null;
  /** The source, once checked: a plan or a link can come from anyone. */
  gear?: GearSource;
  url: string | null = null;
  /** The sheet the list is of. */
  private page = "";
  /** The latest call: an answer to an earlier one is dropped. */
  private call = 0;

  constructor(
    private xivGear: XivGearService,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef,
    private element: ElementRef<HTMLElement>
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes.source) {
      this.gear = cleanGear(this.source);
      this.url = gearUrl(this.gear);
    }
    if ((changes.job && !changes.job.firstChange) || (changes.party && !changes.party.firstChange)) {
      this.call++;
      this.close();
      this.message = null;
    }
  }

  ngOnDestroy(): void {
    this.call++;
  }

  toggle(): void {
    // what was on its way was for the chooser as it was
    this.call++;
    this.message = null;
    if (this.open) {
      this.close();
    } else {
      this.open = true;
      this.focus("input");
    }
  }

  private close(): void {
    this.open = false;
    this.rows = null;
    this.text = "";
  }

  // ---------------------------------------------------------------- choosing

  /** Enter in the field loads; it must not reach the form or the dialog around it, which would save. */
  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    void this.loadLink();
  }

  /** A whole link pasted is loaded at once; anything else is pasted as text. */
  onPaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData("text") ?? "";
    if (parseGearLink(pasted)) {
      event.preventDefault();
      this.text = pasted.trim();
      void this.loadLink();
    }
  }

  async loadLink(): Promise<void> {
    const link = parseGearLink(this.text);
    if (!link) {
      this.call++;
      this.rows = null;
      this.message = { key: marker("gear.notLink") };
      return;
    }
    await this.choose(link.page, link.set);
  }

  async loadBis(): Promise<void> {
    await this.choose(bisPage(this.job));
  }

  /** Loads a sheet and picks the set the link names, or the only one that fits; else lists those that do. */
  private async choose(page: string, named?: number): Promise<void> {
    const sets = await this.load(page);
    if (!sets) {
      return;
    }
    const usable = sets.filter((s) => this.fits(s));
    const set = usable.find((s) => s.index === named) ?? (usable.length === 1 ? usable[0] : undefined);
    if (set) {
      this.pick(set);
    } else {
      this.list(sets);
    }
  }

  /** Takes the source's set again, as it is in its sheet now. */
  async refresh(): Promise<void> {
    const source = this.gear;
    if (!source) {
      return;
    }
    const sets = await this.load(source.page);
    if (!sets) {
      return;
    }
    const set = findSet(sets.filter((s) => this.fits(s)), source);
    if (set) {
      this.pick(set);
    } else {
      this.open = true;
      this.message = { key: marker("gear.gone"), params: { name: this.nameOf(source.name, source.set) } };
      this.list(sets);
    }
  }

  pick(set: GearSet): void {
    const source = cleanGear({ page: this.page, set: set.index, name: set.name });
    if (!source) {
      return;
    }
    const inside = this.element.nativeElement.contains(document.activeElement);
    this.call++;
    this.close();
    this.message =
      this.level !== null && set.level !== this.level
        ? { key: marker("gear.otherLevel"), params: { level: set.level, wanted: this.level } }
        : null;
    this.picked.emit({ set, source });
    if (inside) {
      // the button that was pressed is gone
      this.focus(".gp-toggle");
    }
  }

  // ---------------------------------------------------------------- loading

  /** The job's sets of a sheet; null when there are none to choose, which is said, or the answer came too late. */
  private async load(page: string): Promise<GearSet[] | null> {
    const call = ++this.call;
    this.rows = null;
    this.message = { key: marker("gear.loading") };
    let sheet: GearSheet;
    try {
      sheet = await this.xivGear.sheet(page, this.party);
    } catch (error) {
      if (call === this.call) {
        this.message = this.failure(page, error);
        this.cdr.markForCheck();
      }
      return null;
    }
    if (call !== this.call) {
      return null;
    }
    this.cdr.markForCheck();
    this.page = page;
    const sets = setsFor(sheet, this.job);
    this.message = this.refusal(sheet, sets);
    return this.message ? null : sets;
  }

  private failure(page: string, error: unknown): GearText {
    const reason = error instanceof GearError ? error.reason : "unavailable";
    if (reason === "rateLimited") {
      return { key: marker("gear.rateLimited") };
    }
    // (our server out of reach says nothing about the sheet)
    return reason === "notFound" && page === bisPage(this.job) ? { key: marker("gear.noBis"), params: { job: this.job } } : { key: marker("gear.notFound") };
  }

  /** Why none of a sheet's sets can be chosen here; null when one can. */
  private refusal(sheet: GearSheet, sets: GearSet[]): GearText | null {
    if (!sets.length) {
      const jobs = [...new Set(sheet.sets.map((s) => s.job))];
      return jobs.length
        ? { key: marker("gear.otherJob"), params: { jobs: this.join(jobs), job: this.job } }
        : { key: marker("gear.notFound") };
    }
    if (!sets.some((s) => this.fits(s))) {
      const levels = [...new Set(sets.map((s) => String(s.level)))];
      return { key: marker("gear.onlyLevel"), params: { level: this.join(levels), wanted: this.level } };
    }
    return null;
  }

  private fits(set: GearSet): boolean {
    return !this.strictLevel || this.level === null || set.level === this.level;
  }

  private list(sets: GearSet[]): void {
    this.rows = sets.map((set) => ({
      set,
      line: this.line(set, this.locale),
      level: this.level !== null && set.level !== this.level ? set.level : null,
      disabled: !this.fits(set),
    }));
  }

  // ---------------------------------------------------------------- texts

  /** A set's name; by its place in the sheet when it has none. */
  nameOf(name: string, index: number): string {
    return name || this.translate.instant(marker("gear.set"), { number: index + 1 });
  }

  private get locale(): string {
    return localeFor(this.lang ?? this.translate.getCurrentLang());
  }

  private join(words: string[]): string {
    return new Intl.ListFormat(this.locale, { type: "conjunction" }).format(words);
  }

  /** Once the part is drawn. */
  private focus(selector: string): void {
    setTimeout(() => this.element.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }
}
