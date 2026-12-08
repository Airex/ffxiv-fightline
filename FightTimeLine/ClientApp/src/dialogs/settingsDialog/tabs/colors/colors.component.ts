import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { IColorsSettings } from "src/services/SettingsService";
import { COLOR_TYPES, LabeledKey } from "../../settings.model";

/** The colours of effect durations, used when View → Colorful Durations is on. */
@Component({
    selector: "settingsColorsTab",
    templateUrl: "./colors.component.html",
    styleUrls: ["../settings-section.css", "./colors.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SettingsDialogColorTabComponent {
  @Input({ required: true }) colors: IColorsSettings;
  @Input({ required: true }) defaults: IColorsSettings;

  readonly types = COLOR_TYPES;

  // the default colours, offered as presets in the picker
  get presetColors(): string[] {
    return Array.from(new Set(Object.values(this.defaults).filter((c): c is string => !!c)));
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
