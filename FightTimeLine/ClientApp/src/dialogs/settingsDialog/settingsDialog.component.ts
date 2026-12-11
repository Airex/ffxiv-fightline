import { Component, Inject, Optional, ChangeDetectionStrategy } from "@angular/core";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { IPresetStorage, SupportedLanguages } from "../../core/Models";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { LocalStorageService } from "../../services/LocalStorageService";
import { defaultSettings, ISettings, SettingsService } from "../../services/SettingsService";
import { VisStorageService } from "../../services/VisStorageService";
import { cloneParties, loadParties, PartyStorage, saveParties, sameParties } from "../../core/Parties";
import {
  applyPresetEdits,
  cloneSettings,
  PresetEdit,
  presetEdits,
  presetsChanged,
  renamedPreset,
  sameSettings,
  SETTINGS_SECTIONS,
  SettingsDialogData,
  SettingsSection,
  SettingsSectionId
} from "./settings.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { SettingsDialogMainTabComponent } from "./tabs/main/main.component";
import { SettingsDialogFflogsTabComponent } from "./tabs/fflogs/fflogs.component";
import { SettingsDialogColorTabComponent } from "./tabs/colors/colors.component";
import { SettingsDialogPresetsTabComponent } from "./tabs/presets/presets.component";
import { SettingsDialogPartiesTabComponent } from "./tabs/parties/parties.component";
import { SettingsDialogTeamworkTabComponent } from "./tabs/teamwork/teamwork.component";
import { SettingsDialogAccountTabComponent } from "./tabs/account/account.component";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { TranslatePipe } from "@ngx-translate/core";

const PRESETS_KEY = "presets";

/**
 * The settings of this browser. Every section edits one working copy; Save stores it, along with
 * the renamed and deleted presets and the parties, and Cancel forgets it.
 */
@Component({
    selector: "settingsDialog",
    templateUrl: "./settingsDialog.component.html",
    styleUrls: ["./settingsDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, CustomScrollDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzPopconfirmDirective, SettingsDialogMainTabComponent, SettingsDialogFflogsTabComponent, SettingsDialogColorTabComponent, SettingsDialogPresetsTabComponent, SettingsDialogPartiesTabComponent, SettingsDialogTeamworkTabComponent, SettingsDialogAccountTabComponent, NzModalFooterDirective, NzWaveDirective, TranslatePipe]
})
export class SettingsDialogComponent {
  readonly sections: SettingsSection[];
  active: SettingsSection;

  /** The settings as they were stored when the dialog opened. */
  private readonly original: ISettings;
  /** The settings the sections edit. */
  draft: ISettings;
  readonly defaults = defaultSettings();
  presets: PresetEdit[];
  /** The parties the Parties section edits. */
  parties: PartyStorage;
  private readonly originalParties: PartyStorage;

  constructor(
    private dialogRef: NzModalRef,
    private settingsService: SettingsService,
    private storage: LocalStorageService,
    private visStorage: VisStorageService,
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(gameServiceToken) public gameService: IGameService,
    @Optional() @Inject(NZ_MODAL_DATA) data?: SettingsDialogData | null,
    @Optional() @Inject(authenticationServiceToken) authenticationService?: IAuthenticationService | null) {

    const signedIn = !!authenticationService?.authenticated;
    this.sections = SETTINGS_SECTIONS.filter(s =>
      (s.id !== "fflogs" || gameService.showImport) && (s.id !== "account" || signedIn));
    this.active = this.sections.find(s => s.id === data?.section) || this.sections[0];
    this.original = settingsService.load();
    this.draft = cloneSettings(this.original);
    this.presets = presetEdits(storage.getObject<IPresetStorage>(PRESETS_KEY));
    this.originalParties = loadParties(storage);
    this.parties = cloneParties(this.originalParties);
  }

  /** The language of the site, for the names of jobs. */
  get language(): SupportedLanguages | undefined {
    return this.visStorage.presenter?.language || SupportedLanguages[localStorage.getItem("lang") || "en"];
  }

  get dirty(): boolean {
    return this.sections.some(s => this.sectionDirty(s));
  }

  sectionDirty(section: SettingsSection): boolean {
    if (section.id === "account") {
      return false;
    }
    if (section.id === "presets") {
      return presetsChanged(this.presets);
    }
    if (section.id === "parties") {
      return !sameParties(this.parties, this.originalParties);
    }
    return !sameSettings(this.draft, this.original, section.part);
  }

  /** Whether the active section differs from the defaults, so Restore defaults would change it. */
  get canRestore(): boolean {
    const part = this.active.part;
    return !!part && !sameSettings(this.draft, this.defaults, part);
  }

  select(id: SettingsSectionId): void {
    this.active = this.sections.find(s => s.id === id) || this.active;
  }

  /** Moves through the menu with the arrow keys, as in a tab list. */
  onMenuKey(event: KeyboardEvent): void {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) {
      return;
    }
    event.preventDefault();
    const index = this.sections.indexOf(this.active);
    const next = this.sections[(index + step + this.sections.length) % this.sections.length];
    this.active = next;
    const button = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-section="${next.id}"]`);
    button?.focus();
  }

  restoreDefaults(): void {
    const part = this.active.part;
    if (part) {
      this.draft = { ...this.draft, [part]: cloneSettings(this.defaults)[part] };
    }
  }

  save(): void {
    this.settingsService.save(this.draft);
    if (presetsChanged(this.presets)) {
      this.savePresets();
    }
    if (!sameParties(this.parties, this.originalParties)) {
      saveParties(this.storage, this.parties);
    }
    this.dispatcher.dispatch("updateSettings");
    this.dialogRef.destroy();
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  /** The account is gone: the settings close, unsaved changes with them, as the page goes home. */
  accountDeleted(): void {
    this.dialogRef.destroy();
  }

  private savePresets(): void {
    const stored = applyPresetEdits(this.storage.getObject<IPresetStorage>(PRESETS_KEY), this.presets);
    this.storage.setObject(PRESETS_KEY, stored);

    const presenter = this.visStorage.presenter;
    if (presenter) {
      presenter.presets = stored;
      presenter.selectedPreset = renamedPreset(presenter.selectedPreset, this.presets);
    }
  }
}
