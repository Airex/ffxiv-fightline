import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, OnInit, Optional, ViewChild,
} from "@angular/core";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { forkJoin, of, Subscription } from "rxjs";
import { catchError, map, switchMap } from "rxjs/operators";
import {
  adjacentHelpSection,
  DEFAULT_HELP_SECTION,
  findHelpSection,
  groupHelpSections,
  HELP_LANGUAGES,
  HELP_SECTIONS,
  HelpSection,
  helpLanguage,
  helpSectionUrl,
  searchHelpSections,
  sectionFromHref,
} from "./help.sections";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputWrapperComponent, NzInputPrefixDirective, NzInputDirective, NzInputSuffixDirective } from "ng-zorro-antd/input";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { FormsModule } from "@angular/forms";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { MarkdownComponent, provideMarkdown } from "ngx-markdown";
import { HttpClient } from "@angular/common/http";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { buildMitigationReference, MITIGATION_REFERENCE_SECTION, REFERENCE_LEVEL } from "./mitigationReference";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";

export interface IHelpDialogData {
  /** The section to open with, one of HELP_SECTIONS. */
  section?: string;
}

@Component({
    selector: "helpDialog",
    templateUrl: "./helpDialog.component.html",
    styleUrls: ["./helpDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    // markdown is loaded with the dialogs that show it, not with every page
    providers: [provideMarkdown({ loader: HttpClient })],
    imports: [NzSpaceCompactItemDirective, NzInputWrapperComponent, NzInputPrefixDirective, ɵNzTransitionPatchDirective, NzIconDirective, NzInputDirective, FormsModule, NzInputSuffixDirective, CustomScrollDirective, MarkdownComponent, NzButtonComponent, NzWaveDirective, NzModalFooterDirective, TranslatePipe]
})
export class HelpDialogComponent implements OnInit, OnDestroy {

  @ViewChild("content", { static: true }) content: ElementRef<HTMLElement>;

  section: string;
  readonly referenceSection = MITIGATION_REFERENCE_SECTION;
  query = "";
  groups = groupHelpSections(HELP_SECTIONS);
  matches = HELP_SECTIONS.length;
  /** The language the shown section is in: English when it has no translation. */
  shownLanguage: string;

  private language: string;
  /** The title and text of every section, for the search. */
  private texts: Record<string, string> = {};
  private subs: Subscription[] = [];

  constructor(
    public dialogRef: NzModalRef,
    private http: HttpClient,
    private translate: TranslateService,
    // The modal container of ng-zorro 22 is OnPush: what changes after an answer arrives
    // is drawn only once this view is marked.
    private cdr: ChangeDetectorRef,
    @Optional() @Inject(NZ_MODAL_DATA) data: IHelpDialogData | null
  ) {
    this.section = findHelpSection(data && data.section) ? data.section : DEFAULT_HELP_SECTION;
    this.language = helpLanguage(this.translate.getCurrentLang());
    this.shownLanguage = this.language;
  }

  ngOnInit(): void {
    this.loadTexts();
    this.subs.push(this.translate.onLangChange.subscribe(() => {
      this.language = helpLanguage(this.translate.getCurrentLang());
      this.shownLanguage = this.language;
      this.loadTexts();
      this.cdr.markForCheck();
    }));
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  get current(): HelpSection {
    return findHelpSection(this.section);
  }

  get previous(): HelpSection | undefined {
    return adjacentHelpSection(this.section, -1);
  }

  get next(): HelpSection | undefined {
    return adjacentHelpSection(this.section, 1);
  }

  private referenceCache?: { language: string; text: string };

  /** The tables of the mitigation reference, built from the job data in the help's language. */
  get reference(): string {
    if (this.referenceCache?.language !== this.language) {
      const registry = new FFXIVJobRegistryService();
      registry.setLevel(REFERENCE_LEVEL);
      const text = buildMitigationReference(registry.getJobs(), this.language, (key, params) =>
        this.translate.instant(key, params)
      );
      this.referenceCache = { language: this.language, text };
    }
    return this.referenceCache.text;
  }

  get url(): string {
    return helpSectionUrl(this.section, this.shownLanguage);
  }

  /** A section that has no translation is shown in English. */
  onMarkdownError(): void {
    if (this.shownLanguage !== HELP_LANGUAGES[0]) {
      this.shownLanguage = HELP_LANGUAGES[0];
      this.cdr.markForCheck();
    }
  }

  search(query: string): void {
    this.query = query;
    const found = searchHelpSections(query, this.texts);
    this.matches = found.length;
    this.groups = groupHelpSections(found);
  }

  clearSearch(): void {
    this.search("");
  }

  /** Esc clears the search first; only an empty search lets it close the dialog. */
  onSearchEscape(event: Event): void {
    if (this.query) {
      event.stopPropagation();
      this.clearSearch();
    }
  }

  showSection(id: string): void {
    if (!findHelpSection(id)) {
      return;
    }
    this.section = id;
    this.shownLanguage = this.language;
    if (this.content) {
      this.content.nativeElement.scrollTop = 0;
    }
  }

  /** Links between sections open the section; links to other sites open in a new tab. */
  onContentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    const link = target && target.closest ? target.closest("a") : null;
    if (!link) {
      return;
    }
    const href = link.getAttribute("href");
    const id = sectionFromHref(href);
    if (id) {
      event.preventDefault();
      this.showSection(id);
      return;
    }
    if (href && /^https?:\/\//i.test(href)) {
      event.preventDefault();
      window.open(href, "_blank", "noopener,noreferrer");
    }
  }

  /** The texts in the current language, English where a section has no translation. */
  private loadTexts(): void {
    const language = this.language;
    const fetch = (id: string, lang: string) =>
      this.http.get(helpSectionUrl(id, lang), { responseType: "text" });

    this.subs.push(forkJoin(
      HELP_SECTIONS.map((s) =>
        fetch(s.id, language).pipe(
          catchError(() => (language === HELP_LANGUAGES[0] ? of("") : fetch(s.id, HELP_LANGUAGES[0]))),
          // a section that does not load at all is only left out of the search
          catchError(() => of("")),
          switchMap((text) =>
            this.translate.get(s.titleKey).pipe(
              // the reference is searched in its tables too
              map((title: string) => [s.id, title + "\n" + text + (s.id === MITIGATION_REFERENCE_SECTION ? "\n" + this.reference : "")] as const)
            )
          )
        )
      )
    ).subscribe((entries) => {
      if (language !== this.language) {
        return;
      }
      this.texts = Object.fromEntries(entries);
      this.search(this.query);
      this.cdr.markForCheck();
    }));
  }
}
