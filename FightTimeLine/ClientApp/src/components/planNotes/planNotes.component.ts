import { ChangeDetectionStrategy, Component, ElementRef, Inject, OnDestroy, ViewChild } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { Subscription } from "rxjs";
import { PLAN_NOTE_MAX, readPlanNote } from "../../core/PlanNotes";
import { localeFor } from "../../helpers/locale";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { PlanNotesService } from "../../services/PlanNotesService";
import { VisStorageService } from "../../services/VisStorageService";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { PlanNotesTextComponent } from "./planNotesText.component";

/**
 * The plan's notes in the side panel: read by everyone who opens the plan, written by who may
 * change it. While they are written the text is kept in PlanNotesService, which the page and the
 * panel ask before they are left.
 */
@Component({
  selector: "plan-notes",
  templateUrl: "./planNotes.component.html",
  styleUrls: ["./planNotes.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, NzButtonComponent, NzIconDirective, NzInputDirective, NzSwitchComponent, NzWaveDirective, PlanNotesTextComponent, TranslatePipe, ɵNzTransitionPatchDirective],
})
export class PlanNotesComponent implements OnDestroy, ISidePanelComponent {
  readonly max = PLAN_NOTE_MAX;
  /** The text being written is shown as it will be drawn. */
  preview = false;
  private started = false;
  private readonly sub: Subscription;

  constructor(
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) private data: SidepanelParams,
    private storage: VisStorageService,
    private notes: PlanNotesService,
    private translate: TranslateService
  ) {
    this.data.keeps?.(this.notes);
    this.sub = this.data.refresh.subscribe(() => this.refresh());
    this.refresh();
  }

  /** The field takes the cursor when the writing starts. */
  @ViewChild("field") set field(ref: ElementRef<HTMLTextAreaElement> | undefined) {
    if (ref && this.started) {
      this.started = false;
      ref.nativeElement.focus();
    }
  }

  /** The plan's notes as they are now: a change of somebody else's shows with the next drawing. */
  get note(): string {
    return this.storage.holders.note;
  }

  /** Not on a view-only plan, nor on a phone. */
  get editable(): boolean {
    return this.data.mode !== "view" && this.notes.canChange();
  }

  get editing(): boolean {
    return this.editable && !!this.notes.draft;
  }

  get text(): string {
    return this.notes.draft?.text ?? "";
  }

  get unsaved(): boolean {
    return this.notes.unsaved;
  }

  /** The notes are others than when the writing started, and than what is written. */
  get changedMeanwhile(): boolean {
    const draft = this.notes.draft;
    return !!draft && this.note !== draft.base && this.note !== readPlanNote(draft.text);
  }

  get count(): string {
    const format = new Intl.NumberFormat(localeFor(this.translate.getCurrentLang()));
    return `${format.format(this.text.length)} / ${format.format(this.max)}`;
  }

  edit(): void {
    this.preview = false;
    this.started = true;
    this.notes.draft = { text: this.note, base: this.note };
  }

  onText(text: string): void {
    this.notes.draft.text = text.slice(0, this.max);
  }

  save(): void {
    const text = readPlanNote(this.text);
    if (text !== this.note) {
      this.dispatcher.dispatch("planNote", text);
      if (this.note !== text) {
        // the plan did not take it: it became view-only. What was written stays
        return;
      }
    }
    this.stopWriting();
  }

  cancel(): void {
    this.stopWriting();
  }

  private stopWriting(): void {
    this.notes.draft = null;
    this.refresh();
  }

  /** The notes shown count as read on this device. */
  refresh(): void {
    // after the drawing that goes on: the Notes button of the page was drawn before the panel
    Promise.resolve().then(() => {
      if (this.note && !this.editing && !this.sub.closed) {
        this.notes.markRead(this.note);
      }
    });
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
