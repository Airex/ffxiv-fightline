import { Component, ElementRef, EventEmitter, HostListener, Input, OnInit, Output, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { IAbilityFilter, IBossAttackFilter, IPresetStorage, IPresetTemplate } from "../../../core/Models";
import { PresenterManager } from "../../../core/PresentationManager";
import {
  AbilityFilterGroup,
  DAMAGE_TYPES,
  DamageTypeKey,
  LabeledKey,
  PresetNameError
} from "../../../dialogs/settingsDialog/settings.model";
import { LocalStorageService } from "../../../services/LocalStorageService";
import { VisStorageService } from "../../../services/VisStorageService";
import {
  ABILITY_TYPE_GROUPS,
  ABILITY_TYPE_KEYS,
  Chip,
  chips,
  FIGHT_LEVELS,
  groupState,
  hiddenCount,
  newPresetNameError,
  OTHER,
  presetNames,
  selectedPreset,
  setTypes,
  showAll,
  sourcesMatter,
  toggleValue,
  withAttacks
} from "./filter.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { PopoverToggleDirective } from "../../../helpers/popoverToggle.directive";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { FormsModule } from "@angular/forms";
import { NgClass } from "@angular/common";
import { NzSelectComponent, NzOptionComponent } from "ng-zorro-antd/select";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzInputDirective } from "ng-zorro-antd/input";
import { TranslatePipe } from "@ngx-translate/core";

const PRESETS_KEY = "presets";

/** What the plan last did with a preset, told below the preset actions. */
export interface PresetStatus {
  kind: "saved" | "updated" | "attached";
  name: string;
}

/**
 * The Filter button of the plan toolbar and its panel: which ability rows and boss attacks are
 * shown, the level the fight is planned at, and the presets that keep how a plan looks.
 */
@Component({
    selector: "abilityFilter",
    templateUrl: "./filter.component.html",
    styleUrls: ["../toolbar-panel.css", "./filter.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzPopoverDirective, PopoverToggleDirective, NzIconDirective, NzCheckboxComponent, FormsModule, NgClass, NzSelectComponent, NzOptionComponent, NzTooltipDirective, NzInputDirective, TranslatePipe]
})
export class FilterComponent implements OnInit {
  public presenterManager: PresenterManager;

  readonly abilityGroups = ABILITY_TYPE_GROUPS;
  readonly damageTypes = DAMAGE_TYPES;
  readonly levels = FIGHT_LEVELS;
  readonly other = OTHER;

  open = false;
  /** The name typed for a new preset, while one is being named. */
  newName: string | null = null;
  status: PresetStatus | null = null;

  /** `ability`, `boss` or `level`: what the page has to draw again. Nothing stands for all of it. */
  @Output() public filterChanged: EventEmitter<string | undefined> = new EventEmitter();
  @Output() public attachPresetEvent: EventEmitter<{ name: string, preset: IPresetTemplate }> = new EventEmitter();
  /** The preset to apply. Without a name, no preset is chosen any more. */
  @Output() public presetChanged: EventEmitter<string | undefined> = new EventEmitter();
  /** Presets are renamed and deleted in the settings: the page is asked to open them there. */
  @Output() public managePresetsEvent: EventEmitter<void> = new EventEmitter();
  /** The plan was opened from an FFLogs report. */
  @Input() public fromFFlogs = false;
  @Input() public fightId: string;
  /** The plan is view-only for the user: a preset is not attached to it, everything else here is the user's own. */
  @Input() public viewOnly = false;

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;
  @ViewChild("nameInput") nameInput?: ElementRef<HTMLInputElement>;
  @ViewChild("newButton", { read: ElementRef }) newButton?: ElementRef<HTMLElement>;

  /** The list of presets is open: Escape closes the list, not the panel. */
  private presetListOpen = false;

  constructor(
    private visStorage: VisStorageService,
    private storage: LocalStorageService
  ) {
    this.presenterManager = this.visStorage.presenter;
  }

  ngOnInit(): void {
    const stored = this.storage.getObject<IPresetStorage>(PRESETS_KEY);
    // older versions kept the presets as a list
    this.presenterManager.presets = stored && !Array.isArray(stored) ? stored : {};
  }

  get abilities(): IAbilityFilter {
    return this.presenterManager.filter?.abilities || {};
  }

  get attacks(): IBossAttackFilter {
    return withAttacks(this.presenterManager.filter, this.presenterManager.tags, this.presenterManager.sources).attacks!;
  }

  get tagChips(): Chip[] {
    return chips(this.presenterManager.tags, this.attacks.tags);
  }

  get sourceChips(): Chip[] {
    return chips(this.presenterManager.sources, this.attacks.sources);
  }

  get showSources(): boolean {
    return sourcesMatter(this.sourceChips);
  }

  /** How many things the filter switches off. The button shows it, so a filtered plan is not taken for a whole one. */
  get hidden(): number {
    return hiddenCount(this.presenterManager.filter, this.presenterManager.tags, this.presenterManager.sources);
  }

  /** Where the times of imported attacks come from matters only for a plan that has such attacks. */
  get showFflogsSource(): boolean {
    return this.fromFFlogs
      || this.visStorage.holders.bossAttacks.getAll().some(a => a.attack.fflogsAttackSource !== undefined);
  }

  get fflogsSource(): "cast" | "damage" {
    return this.attacks.fflogsSource === "cast" ? "cast" : "damage";
  }

  get level(): number {
    return this.presenterManager.fightLevel;
  }

  get presets(): string[] {
    return presetNames(this.presenterManager.presets);
  }

  get selected(): string | undefined {
    return selectedPreset(this.presenterManager.selectedPreset, this.presenterManager.presets);
  }

  get nameError(): PresetNameError {
    return newPresetNameError(this.newName || "", this.presenterManager.presets);
  }

  onOpenChange(open: boolean): void {
    if (open) {
      this.newName = null;
      this.status = null;
      // keyboard users land in the panel, which is drawn outside the toolbar
      setTimeout(() => this.panel?.nativeElement.focus());
    } else if (this.open && this.panel?.nativeElement.contains(document.activeElement)) {
      // closed with the keyboard: the focus would be lost with the panel. After a click
      // somewhere else on the page it is where the click put it, and stays there
      this.trigger?.nativeElement.focus();
    }
    this.open = open;
  }

  close(): void {
    this.open = false;
    this.trigger?.nativeElement.focus();
  }

  /**
   * Escape closes the panel. The panel does so itself while the focus is in it: this is for
   * when the focus is not, as after the name box of a new preset is gone.
   */
  @HostListener("document:keydown.escape")
  onEscape(): void {
    if (this.open && !this.presetListOpen) {
      this.close();
    }
  }

  onPresetListOpen(open: boolean): void {
    if (open) {
      this.presetListOpen = true;
    } else {
      // the key that closes the list is still on its way to the page
      setTimeout(() => this.presetListOpen = false);
    }
  }

  groupState(group: AbilityFilterGroup): "all" | "none" | "some" {
    return groupState(this.abilities, group);
  }

  setGroup(group: AbilityFilterGroup, value: boolean): void {
    this.setAbilities(group.options.map(o => o.key), value);
  }

  setAllTypes(value: boolean): void {
    this.setAbilities(ABILITY_TYPE_KEYS, value);
  }

  setAbilities(keys: readonly (keyof IAbilityFilter)[], value: boolean): void {
    const filter = this.presenterManager.filter;
    this.presenterManager.filter = { ...filter, abilities: setTypes(filter?.abilities, keys, value) };
    this.emit("ability");
  }

  toggleTag(value: string): void {
    this.setAttacks({ tags: toggleValue(this.presenterManager.tags, this.attacks.tags, value) });
  }

  toggleSource(value: string): void {
    this.setAttacks({ sources: toggleValue(this.presenterManager.sources, this.attacks.sources, value) });
  }

  toggleDamageType(key: DamageTypeKey): void {
    this.setAttacks({ [key]: !this.attacks[key] });
  }

  setFflogsSource(value: "cast" | "damage"): void {
    if (value === this.fflogsSource) {
      return;
    }
    this.setAttacks({ fflogsSource: value });
    this.presenterManager.fflogsSource = value === "cast";
  }

  setLevel(level: number): void {
    if (level === this.level) {
      return;
    }
    this.presenterManager.setFightLevel(level);
    this.emit("level");
  }

  /** Moves the level with the arrow keys, as in a group of radio buttons. */
  onLevelKey(event: KeyboardEvent): void {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    const index = this.levels.indexOf(this.level);
    const next = this.levels[index + step];
    if (!step || next === undefined) {
      return;
    }
    event.preventDefault();
    this.setLevel(next);
    const group = event.currentTarget as HTMLElement;
    setTimeout(() => group.querySelector<HTMLElement>("[aria-checked='true']")?.focus());
  }

  showAll(): void {
    this.presenterManager.filter =
      showAll(this.presenterManager.filter, this.presenterManager.tags, this.presenterManager.sources);
    this.emit();
  }

  // ---- presets ----

  selectPreset(name: string | null): void {
    this.status = null;
    this.presetChanged.emit(name || undefined);
  }

  startNaming(): void {
    this.newName = "";
    this.status = null;
    setTimeout(() => this.nameInput?.nativeElement.focus());
  }

  cancelNaming(): void {
    this.newName = null;
    this.focusNewButton();
  }

  /** Keeps how the plan looks now as a new preset and chooses it. */
  saveNew(): void {
    if (this.newName === null || this.nameError) {
      return;
    }
    const name = this.newName.trim();
    this.store(name);
    this.newName = null;
    this.status = { kind: "saved", name };
    this.focusNewButton();
  }

  /** Makes the chosen preset keep how the plan looks now. */
  updatePreset(): void {
    const name = this.selected;
    if (name) {
      this.store(name);
      this.status = { kind: "updated", name };
    }
  }

  attachPreset(): void {
    const name = this.selected;
    if (name && !this.viewOnly) {
      this.attachPresetEvent.emit({ name, preset: this.presenterManager.generatePresetTemplate(this.visStorage.holders) });
      this.status = { kind: "attached", name };
    }
  }

  managePresets(): void {
    this.open = false;
    this.managePresetsEvent.emit();
  }

  trackKey(_: number, item: LabeledKey<string>): string {
    return item.key;
  }

  trackChip(_: number, chip: Chip): string {
    return chip.value;
  }

  // the name box is gone: the focus goes back to where naming started
  private focusNewButton(): void {
    setTimeout(() => this.newButton?.nativeElement.focus());
  }

  private store(name: string): void {
    const presenter = this.presenterManager;
    presenter.presets = { ...presenter.presets, [name]: presenter.generatePresetTemplate(this.visStorage.holders) };
    this.storage.setObject(PRESETS_KEY, presenter.presets);
    presenter.selectedPreset = name;
    if (this.fightId) {
      presenter.save(this.fightId);
    }
  }

  private setAttacks(change: Partial<IBossAttackFilter>): void {
    const presenter = this.presenterManager;
    const filter = withAttacks(presenter.filter, presenter.tags, presenter.sources);
    presenter.filter = { ...filter, attacks: { ...filter.attacks!, ...change } };
    this.emit("boss");
  }

  private emit(source?: string): void {
    this.filterChanged.emit(source);
  }
}
