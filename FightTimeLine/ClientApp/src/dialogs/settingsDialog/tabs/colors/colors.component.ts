import { Component, Input, ChangeDetectionStrategy, TemplateRef } from "@angular/core";
import type { NzPresetColor } from "ng-zorro-antd/color-picker";
import { IColorsSettings } from "src/services/SettingsService";
import { ATTACK_COLOR_TYPES, COLOR_PRESETS_KEY, COLOR_TYPES, LabeledKey, presetColors } from "../../settings.model";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { NzColorPickerComponent } from "ng-zorro-antd/color-picker";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { TranslatePipe } from "@ngx-translate/core";

/**
 * The colours of effect durations, used when View → Colorful Durations is on, and of the dot
 * before a boss attack's name (View → Attack colors).
 */
@Component({
    selector: "settingsColorsTab",
    templateUrl: "./colors.component.html",
    styleUrls: ["../settings-section.css", "./colors.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzColorPickerComponent, NzSpaceCompactItemDirective, NzButtonComponent, ɵNzTransitionPatchDirective, NzTooltipDirective, NzIconDirective, TranslatePipe]
})
export class SettingsDialogColorTabComponent {
  @Input({ required: true }) colors: IColorsSettings;
  @Input({ required: true }) defaults: IColorsSettings;

  readonly groups = [
    { id: "effects", titleKey: marker("dialog.settings.tabs.colors.group.effects"), types: COLOR_TYPES, dot: false },
    { id: "attacks", titleKey: marker("dialog.settings.tabs.colors.group.attacks"), types: ATTACK_COLOR_TYPES, dot: true },
  ];
  readonly presetsKey = COLOR_PRESETS_KEY;

  private presetCache?: { defaults: IColorsSettings; label: TemplateRef<void>; presets: NzPresetColor[] };

  /**
   * The default colours, offered as presets in the picker. Kept while the defaults are the
   * same: a new list at every check would draw the picker's presets again each time.
   */
  presets(label: TemplateRef<void>): NzPresetColor[] {
    const cache = this.presetCache;
    if (cache && cache.defaults === this.defaults && cache.label === label) {
      return cache.presets;
    }
    const colors = presetColors(this.defaults);
    const presets = colors.length ? [{ label, colors, defaultOpen: true }] : [];
    this.presetCache = { defaults: this.defaults, label, presets };
    return presets;
  }

  isDefault(key: keyof IColorsSettings): boolean {
    return (this.colors[key] || "") === (this.defaults[key] || "");
  }

  reset(key: keyof IColorsSettings): void {
    this.colors[key] = this.defaults[key] || "";
  }

  clear(key: keyof IColorsSettings): void {
    this.colors[key] = "";
  }

  trackKey(_: number, item: LabeledKey<string>): string {
    return item.key;
  }
}
