import { ChangeDetectionStrategy, Component, EventEmitter, Output } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { PlanNotesService } from "../../services/PlanNotesService";
import { VisStorageService } from "../../services/VisStorageService";

/**
 * The Notes button of the top bar, on the timeline and on a table. A dot says that the plan has
 * notes, a marked one that this device has not read them as they are. Who can only read a plan
 * without notes has no button.
 */
@Component({
  selector: "notesButton",
  templateUrl: "./notesButton.component.html",
  styleUrls: ["./notesButton.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NzButtonComponent, NzIconDirective, NzWaveDirective, TranslatePipe, ɵNzTransitionPatchDirective],
})
export class NotesButtonComponent {
  /** The button was used: the page shows the notes in its side panel. */
  @Output() opened = new EventEmitter<void>();

  constructor(private storage: VisStorageService, private notes: PlanNotesService) {}

  get hasNotes(): boolean {
    return !!this.storage.holders.note;
  }

  get shown(): boolean {
    return this.hasNotes || this.notes.canChange();
  }

  get changed(): boolean {
    return this.hasNotes && !this.notes.isRead(this.storage.holders.note);
  }
}
