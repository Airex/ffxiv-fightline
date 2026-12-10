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
import { NzInputNumberComponent } from "ng-zorro-antd/input-number";
import { DEFAULT_CLOSE_CALL_PERCENT, MAX_CLOSE_CALL_PERCENT } from "src/core/Survival/CloseCalls";

/** The filter and the view that new and imported plans start with. */
@Component({
    selector: "settingsMainTab",
    templateUrl: "./main.component.html",
    styleUrls: ["../settings-section.css", "./main.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, ɵNzTransitionPatchDirective, NzCheckboxComponent, NzRadioGroupComponent, NzRadioComponent, NzInputNumberComponent, FormsModule, TranslatePipe]
})
export class SettingsDialogMainTabComponent {
  @Input({ required: true }) main: IMainSettings;

  readonly abilityGroups = ABILITY_FILTER_GROUPS;
  readonly damageTypes = DAMAGE_TYPES;
  readonly viewOptions = VIEW_OPTIONS;
  readonly attackColorChoices = ATTACK_COLOR_CHOICES;
  readonly maxCloseCall = MAX_CLOSE_CALL_PERCENT;

  /** The close-call setting, with its default when it was never set; an emptied field is 0, none. */
  get closeCallPercent(): number {
    return this.main.closeCallPercent ?? DEFAULT_CLOSE_CALL_PERCENT;
  }

  set closeCallPercent(value: number | null) {
    this.main.closeCallPercent = value ?? 0;
  }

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
