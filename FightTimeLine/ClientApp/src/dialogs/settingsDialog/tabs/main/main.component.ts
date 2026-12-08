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

/** The filter and the view that new and imported plans start with. */
@Component({
    selector: "settingsMainTab",
    templateUrl: "./main.component.html",
    styleUrls: ["../settings-section.css", "./main.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SettingsDialogMainTabComponent {
  @Input({ required: true }) main: IMainSettings;

  readonly abilityGroups = ABILITY_FILTER_GROUPS;
  readonly damageTypes = DAMAGE_TYPES;
  readonly viewOptions = VIEW_OPTIONS;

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
