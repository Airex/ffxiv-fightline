import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Inject, ViewChild } from "@angular/core";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { IChangeNote } from "../../services/changeNotes.service";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { NzTagComponent } from "ng-zorro-antd/tag";
import { MarkdownComponent, provideMarkdown } from "ngx-markdown";
import { HttpClient } from "@angular/common/http";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { DatePipe } from "@angular/common";
import { textAssetUrl } from "../../helpers/textAssets";

/** The latest update first; earlier ones on request, a few at a time. */
@Component({
    selector: "whatsNewDialog",
    templateUrl: "./whatsNewDialog.component.html",
    styleUrls: ["./whatsNewDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    // markdown is loaded with the dialogs that show it, not with every page
    providers: [provideMarkdown({ loader: HttpClient })],
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, CustomScrollDirective, NzTagComponent, MarkdownComponent, NzSpaceCompactItemDirective, NzButtonComponent, NzModalFooterDirective, NzWaveDirective, DatePipe, TranslatePipe]
})
export class WhatsNewDialogComponent implements AfterViewInit {
  static readonly STEP = 10;

  readonly notes: IChangeNote[];
  take = 1;
  /** The notes are written in English only: other languages are told so. */
  readonly englishOnly: boolean;

  @ViewChild("scroller") scroller: ElementRef<HTMLElement>;

  constructor(
    public dialogRef: NzModalRef,
    @Inject(NZ_MODAL_DATA) notes: IChangeNote[] | null,
    translate: TranslateService
  ) {
    this.notes = [...(notes || [])].sort((a, b) => b.date.getTime() - a.date.getTime());
    this.englishOnly = !(translate.getCurrentLang() || "en").startsWith("en");
  }

  get shown(): IChangeNote[] {
    return this.notes.slice(0, this.take);
  }

  get remaining(): number {
    return Math.max(0, this.notes.length - this.take);
  }

  ngAfterViewInit(): void {
    // the markdown arrives after the dialog opens: the latest update is read from its top
    setTimeout(() => this.scroller && (this.scroller.nativeElement.scrollTop = 0));
  }

  /** The notes of a release, as the browser is to ask for them. */
  noteUrl(key: string): string {
    return textAssetUrl("./assets/changelog/" + key + ".md");
  }

  more(): void {
    this.take += WhatsNewDialogComponent.STEP;
  }

  close(): void {
    this.dialogRef.destroy();
  }
}
