import { Component, ElementRef, Input, QueryList, ViewChildren, ChangeDetectionStrategy } from "@angular/core";
import { PresetEdit, presetNameError, PresetNameError } from "../../settings.model";
import { NzEmptyComponent } from "ng-zorro-antd/empty";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";

/**
 * The presets saved in this browser. Renaming and deleting change the edits the dialog holds;
 * the dialog stores them when the settings are saved.
 */
@Component({
    selector: "settingsDialogPresetsTab",
    templateUrl: "./presets.component.html",
    styleUrls: ["../settings-section.css", "./presets.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzEmptyComponent, ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzTooltipDirective, NzWaveDirective, NzInputDirective, FormsModule, TranslatePipe]
})
export class SettingsDialogPresetsTabComponent {
  @Input({ required: true }) presets: PresetEdit[];

  @ViewChildren("nameInput") nameInputs: QueryList<ElementRef<HTMLInputElement>>;

  /** The preset being renamed, by its stored name, and the name typed so far. */
  editing: string | null = null;
  editName = "";

  get error(): PresetNameError {
    return this.editing === null ? null : presetNameError(this.editName, this.editing, this.presets);
  }

  startRename(preset: PresetEdit): void {
    this.editing = preset.original;
    this.editName = preset.name;
    // the input appears with the next change detection
    setTimeout(() => this.nameInputs.first?.nativeElement.select());
  }

  confirmRename(preset: PresetEdit): void {
    if (this.error) {
      return;
    }
    preset.name = this.editName.trim();
    this.editing = null;
  }

  cancelRename(): void {
    this.editing = null;
  }

  toggleRemoved(preset: PresetEdit): void {
    preset.removed = !preset.removed;
    if (this.editing === preset.original) {
      this.editing = null;
    }
  }

  trackPreset(_: number, preset: PresetEdit): string {
    return preset.original;
  }
}
