import { AfterViewInit, ChangeDetectionStrategy, Component, Inject, ViewChild } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NotesAbility, NotesEditorComponent } from "../../components/notesEditor/notesEditor.component";
import type { Translation } from "../../core/Models";
import type { RotationJob } from "../../core/Rotation/model";
import { abilityIcons } from "../../core/Rotation/notes";
import { ROTATION_NOTES_MAX } from "../../core/Rotation/storage";
import { DialogService } from "../../services/DialogService";

export interface RotationNotesData {
  job: RotationJob;
  /** The rotation's notes as they are, in Markdown. */
  text: string;
  /** The page's language, as the game texts have it. */
  lang: string;
}

/** The headings of the outline an empty text is offered. */
const OUTLINE = [
  marker("rotation.notes.outline.why"), marker("rotation.notes.outline.abilities"), marker("rotation.notes.outline.fight"),
  marker("rotation.notes.outline.alternatives"),
];

/**
 * The notes of a rotation, written in a rich text editor. It closes with the text on Save, and with
 * nothing otherwise; what was written and not saved is asked about first.
 */
@Component({
  selector: "rotationNotesDialog",
  templateUrl: "./rotationNotesDialog.component.html",
  styleUrls: ["./rotationNotesDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NotesEditorComponent, TranslatePipe, NzModalFooterDirective, NzButtonComponent, ɵNzTransitionPatchDirective, NzWaveDirective],
})
export class RotationNotesDialogComponent implements AfterViewInit {
  @ViewChild(NotesEditorComponent) editor: NotesEditorComponent;

  readonly max = ROTATION_NOTES_MAX;
  readonly icons: ReadonlyMap<string, string>;
  readonly abilities: NotesAbility[];
  /** The text as it is written now. */
  text: string;
  private asking = false;

  constructor(
    private dialogRef: NzModalRef<RotationNotesDialogComponent, string | undefined>,
    @Inject(NZ_MODAL_DATA) public data: RotationNotesData,
    private dialogs: DialogService,
    private translate: TranslateService
  ) {
    this.text = data.text;
    this.icons = abilityIcons(data.job);
    const listed = new Map<string, NotesAbility>();
    for (const action of data.job.actions) {
      const name = action.name[data.lang as keyof Translation] || action.name.en;
      if (!listed.has(name)) {
        listed.set(name, { name, icon: action.icon });
      }
    }
    this.abilities = [...listed.values()];
    // the X, Esc and a click beside the dialog: it closes itself, once it may
    dialogRef.updateConfig({
      nzOnCancel: () => {
        this.cancel();
        return false;
      },
    });
  }

  ngAfterViewInit(): void {
    // the modal is opened without autofocus: the cursor goes to the end of the text
    setTimeout(() => !this.editor.editor.isDestroyed && this.editor.focus());
  }

  get isEmpty(): boolean {
    return !this.text.trim();
  }

  get unsaved(): boolean {
    return this.text !== this.data.text;
  }

  get tooLong(): boolean {
    return this.text.length > this.max;
  }

  /** Four headings to fill in, each with an empty line under it. */
  insertOutline(): void {
    this.editor.insertMarkdown(OUTLINE.map((key) => `## ${this.translate.instant(key)}\n\n`).join("\n\n"));
  }

  save(): void {
    if (!this.tooLong) {
      this.dialogRef.close(this.text);
    }
  }

  /** Closes without the text; one that is not saved goes only when the user says so. */
  async cancel(): Promise<void> {
    if (this.asking) {
      return;
    }
    if (this.unsaved) {
      this.asking = true;
      const leave = await this.dialogs.confirm(marker("notes.leave.title"), marker("notes.leave.content"), marker("notes.leave.ok"));
      this.asking = false;
      if (!leave) {
        return;
      }
    }
    this.dialogRef.close();
  }
}
