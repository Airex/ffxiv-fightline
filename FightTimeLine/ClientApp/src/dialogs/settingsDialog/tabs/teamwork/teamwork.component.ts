import { Component, Inject, Input, ChangeDetectionStrategy } from "@angular/core";
import { authenticationServiceToken, IAuthenticationService } from "src/services";
import { ITeamworkSettings } from "src/services/SettingsService";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";

/** The name others see when they work on a plan together with this browser. */
@Component({
    selector: "settingsDialogTeamworkTab",
    templateUrl: "./teamwork.component.html",
    styleUrls: ["../settings-section.css", "./teamwork.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzInputDirective, FormsModule, TranslatePipe]
})
export class SettingsDialogTeamworkTabComponent {
  @Input({ required: true }) teamwork: ITeamworkSettings;

  constructor(@Inject(authenticationServiceToken) private authenticationService: IAuthenticationService) {
  }

  /** The name used while the display name is empty, as fightline.component chooses it. */
  get fallbackName(): string {
    return this.authenticationService.username || "Anonymous";
  }

  trimName(): void {
    this.teamwork.displayName = (this.teamwork.displayName || "").trim();
  }
}
