import { ChangeDetectionStrategy, Component, EventEmitter, Inject, Output } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { authenticationServiceToken, IAuthenticationService } from "src/services";
import { DialogService } from "src/services/DialogService";

/**
 * The account signed in, and deleting it. Nothing here is a setting of the browser: the section
 * has nothing to save or restore, and deleting asks in a dialog of its own.
 */
@Component({
  selector: "settingsDialogAccountTab",
  templateUrl: "./account.component.html",
  styleUrls: ["../settings-section.css", "./account.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NzButtonComponent, NzIconDirective, NzWaveDirective, ɵNzTransitionPatchDirective, TranslatePipe]
})
export class SettingsDialogAccountTabComponent {
  /** The account was deleted: the settings dialog closes. */
  @Output() deleted = new EventEmitter<void>();

  constructor(
    @Inject(authenticationServiceToken) private authenticationService: IAuthenticationService,
    private dialogService: DialogService) {
  }

  get username(): string {
    return this.authenticationService.username;
  }

  async deleteAccount(): Promise<void> {
    if (await this.dialogService.openDeleteAccount()) {
      this.deleted.emit();
    }
  }
}
