import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { IAbilityFilter, IBossAttackFilter, IView } from "src/core/Models";
import { IMainSettings } from "src/services/SettingsService";
import {
  ABILITY_FILTER_GROUPS,
  AbilityFilterGroup,
  checkState,
  DAMAGE_TYPES,
  LabeledKey,
  VIEW_OPTIONS
} from "../../settings.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NzRadioComponent, NzRadioGroupComponent } from "ng-zorro-antd/radio";
import { ATTACK_COLOR_CHOICES } from "../../../../pages/fightline/view/view.model";

/** The filter and the view that new and imported plans start with. */
@Component({
    selector: "settingsMainTab",
    templateUrl: "./main.component.html",
    styleUrls: ["../settings-section.css", "./main.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, ɵNzTransitionPatchDirective, NzCheckboxComponent, NzRadioGroupComponent, NzRadioComponent, FormsModule, TranslatePipe]
})
export class SettingsDialogMainTabComponent {
  @Input({ required: true }) main: IMainSettings;

  readonly abilityGroups = ABILITY_FILTER_GROUPS;
  readonly damageTypes = DAMAGE_TYPES;
  readonly viewOptions = VIEW_OPTIONS;
  readonly attackColorChoices = ATTACK_COLOR_CHOICES;

  // the settings service fills these from the defaults, so they are always there
  get abilities(): IAbilityFilter {
    return this.main.defaultFilter!.abilities;
  }

  get attacks(): IBossAttackFilter {
    return this.main.defaultFilter!.attacks!;
  }

  get view(): IView {
    return this.main.defaultView!;
  }

  groupState(group: AbilityFilterGroup): "all" | "none" | "some" {
    return checkState(group.options.map(o => this.abilities[o.key]));
  }

  setGroup(group: AbilityFilterGroup, value: boolean): void {
    group.options.forEach(o => this.abilities[o.key] = value);
  }

  setAllAbilities(value: boolean): void {
    this.abilityGroups.forEach(g => this.setGroup(g, value));
  }

  trackKey(_: number, item: LabeledKey<string>): string {
    return item.key;
  }
}
