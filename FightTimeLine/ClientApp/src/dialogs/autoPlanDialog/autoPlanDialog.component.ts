import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzInputNumberComponent } from "ng-zorro-antd/input-number";
import { NzRadioComponent, NzRadioGroupComponent } from "ng-zorro-antd/radio";
import { NzSelectComponent, NzOptionComponent, NzOptionGroupComponent } from "ng-zorro-antd/select";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import {
  abilityAllowed,
  AUTO_PLAN_EXISTING,
  AUTO_PLAN_ORDERS,
  AUTO_PLAN_PREFERENCES,
  AutoPlanPreset,
  AutoPlanScope,
  AutoPlanSettings,
  CAP_MAX,
  CAP_MIN,
  copySettings,
  FLOOR_MAX,
  MARGIN_MAX,
  normalizeSettings,
  runFor,
  savePreset,
} from "../../core/Survival/AutoPlanSettings";
import { offsetOf } from "../../core/AttackSequences";
import {
  allowedCount,
  allPresets,
  AutoPlanAbilityItem,
  AutoPlanDialogData,
  AutoPlanOutcome,
  formatTime,
  parseTime,
  presetFor,
  startingPoint,
  withAbility,
} from "./autoPlan.model";

type ScopeKind = AutoPlanScope["kind"];

/**
 * Auto-plan: the settings, a Plan button that plans and applies at once (one step to undo),
 * and what it did. It stays open after a run, so the settings can be changed and run again.
 */
@Component({
  selector: "autoPlanDialog",
  templateUrl: "./autoPlanDialog.component.html",
  styleUrls: ["./autoPlanDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    ɵNzTransitionPatchDirective,
    NzIconDirective,
    NzButtonComponent,
    NzWaveDirective,
    NzInputDirective,
    NzInputNumberComponent,
    NzRadioComponent,
    NzRadioGroupComponent,
    NzSelectComponent,
    NzOptionComponent,
    NzOptionGroupComponent,
    NzSwitchComponent,
    NzCheckboxComponent,
    NzAlertComponent,
    NzTooltipDirective,
    NzSpaceCompactItemDirective,
    NzModalFooterDirective,
    FormsModule,
    TranslatePipe,
  ],
})
export class AutoPlanDialogComponent {
  readonly floorMax = FLOOR_MAX;
  readonly marginMax = MARGIN_MAX;
  readonly capMin = CAP_MIN;
  readonly capMax = CAP_MAX;
  readonly orders = AUTO_PLAN_ORDERS;
  readonly existingChoices = AUTO_PLAN_EXISTING;
  readonly preferences = AUTO_PLAN_PREFERENCES;
  /** Built once: the template lists them, and a new list on every check would rebuild the options. */
  readonly builtIn: AutoPlanPreset[] = allPresets([]);

  settings: AutoPlanSettings;
  excluded: Set<string>;
  /** The preset picked; undefined once the settings no longer match one. */
  preset: string | undefined;
  /** The preset picked last, to say which one the settings were changed from. */
  private rememberedPreset: string | undefined;
  userPresets: AutoPlanPreset[];
  presetName = "";
  savingPreset = false;

  scopeKind: ScopeKind;
  rangeFrom: string;
  rangeTo: string;

  planning = false;
  outcome: AutoPlanOutcome | null = null;
  failed = false;
  undone = false;

  constructor(
    private dialogRef: NzModalRef<AutoPlanDialogComponent, void>,
    @Inject(NZ_MODAL_DATA) public data: AutoPlanDialogData,
    // the modal container is OnPush: a run that ends later does not redraw the dialog by itself
    private cdr: ChangeDetectorRef
  ) {
    const start = startingPoint(data);
    this.settings = start.settings;
    this.excluded = new Set(start.excluded);
    this.userPresets = [...data.userPresets];
    this.rememberedPreset = start.preset;
    this.preset = presetFor(this.settings, this.presets, start.preset);
    this.scopeKind = data.selectedAttackIds.length ? "selected" : "all";
    this.rangeFrom = formatTime(0);
    this.rangeTo = formatTime(data.lastSecond);
  }

  get presets(): AutoPlanPreset[] {
    return allPresets(this.userPresets);
  }

  get userPreset(): AutoPlanPreset | undefined {
    return this.userPresets.find((p) => p.id === this.preset);
  }

  get abilitiesCount(): { on: number; all: number } {
    return allowedCount(this.settings, this.data.jobs);
  }

  get range(): { from: number; to: number } | null {
    const from = parseTime(this.rangeFrom);
    const to = parseTime(this.rangeTo);
    return from === null || to === null || to < from ? null : { from, to };
  }

  /** The ends of the range that are after a checkpoint, each with the time since it. */
  get rangeSince(): { typed: string; time: string }[] {
    return [this.rangeFrom, this.rangeTo].flatMap((typed) => {
      const seconds = parseTime(typed);
      const time = seconds === null ? undefined : this.data.sinceCheckpoint?.(offsetOf(seconds));
      return time ? [{ typed, time }] : [];
    });
  }

  get rangeInvalid(): boolean {
    return this.scopeKind === "range" && !this.range;
  }

  get playersLeft(): number {
    return this.data.players.length - this.excluded.size;
  }

  get canPlan(): boolean {
    return !this.planning && !this.rangeInvalid && this.playersLeft > 0;
  }

  /** Picks a preset: its settings replace the goal, abilities and how it runs. */
  pickPreset(id: string): void {
    const preset = this.presets.find((p) => p.id === id);
    if (!preset) {
      return;
    }
    this.settings = copySettings(preset.settings);
    this.preset = id;
    this.rememberedPreset = id;
    this.presetName = preset.name ?? "";
  }

  /** After any change of a setting: the settings are checked, and the preset kept only if they still are it. */
  changed(): void {
    this.settings = normalizeSettings(this.settings);
    this.preset = presetFor(this.settings, this.presets, this.rememberedPreset);
  }

  setCap(on: boolean): void {
    this.settings = { ...this.settings, cap: on ? 60 : null };
    this.changed();
  }

  isAllowed(item: AutoPlanAbilityItem): boolean {
    return abilityAllowed(this.settings, item.key, item.invuln);
  }

  setAbility(item: AutoPlanAbilityItem, on: boolean): void {
    this.settings = withAbility(this.settings, item, on);
    this.changed();
  }

  /** Switches every ability of a job on or off; invulnerabilities only by hand. */
  setJob(job: AutoPlanDialogData["jobs"][number], on: boolean): void {
    let s = this.settings;
    for (const item of job.abilities) {
      s = withAbility(s, item, on && !item.invuln);
    }
    this.settings = s;
    this.changed();
  }

  jobAllOn(job: AutoPlanDialogData["jobs"][number]): boolean {
    return job.abilities.every((a) => a.invuln || this.isAllowed(a));
  }

  isIncluded(id: string): boolean {
    return !this.excluded.has(id);
  }

  setIncluded(id: string, on: boolean): void {
    const next = new Set(this.excluded);
    if (on) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.excluded = next;
  }

  savePreset(): void {
    const name = this.presetName.trim();
    if (!name) {
      return;
    }
    const saved = savePreset(this.userPresets, name, this.settings, () => `user-${Date.now().toString(36)}`);
    this.userPresets = saved.presets;
    this.data.savePresets(this.userPresets);
    this.preset = saved.id;
    this.rememberedPreset = saved.id;
    this.savingPreset = false;
  }

  deletePreset(): void {
    const id = this.preset;
    if (!this.userPreset) {
      return;
    }
    this.userPresets = this.userPresets.filter((p) => p.id !== id);
    this.data.savePresets(this.userPresets);
    this.rememberedPreset = undefined;
    this.preset = presetFor(this.settings, this.presets);
  }

  private scope(): AutoPlanScope {
    switch (this.scopeKind) {
      case "range":
        return { kind: "range", ...this.range };
      case "selected":
        return { kind: "selected", attackIds: [...this.data.selectedAttackIds] };
      default:
        return { kind: "all" };
    }
  }

  async plan(): Promise<void> {
    if (!this.canPlan) {
      return;
    }
    // a run again replaces the one before: try other settings, see the new plan in its place
    if (this.outcome && !this.undone) {
      this.data.undo();
    }
    this.planning = true;
    this.failed = false;
    this.undone = false;
    this.outcome = null;
    // let the button show it is working before the planning takes the page
    await new Promise((resolve) => setTimeout(resolve));
    try {
      const run = runFor(
        this.settings,
        this.scope(),
        [...this.excluded],
        this.data.players.map((p) => p.id)
      );
      this.outcome = await this.data.plan(run, this.preset);
    } catch (e) {
      console.error(e);
      this.failed = true;
    } finally {
      this.planning = false;
      this.cdr.markForCheck();
      // the dialog is taller than most windows: bring what it did into view
      setTimeout(() => document.querySelector(".auto-plan .result")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    }
  }

  undo(): void {
    if (this.outcome && !this.undone) {
      this.data.undo();
      this.undone = true;
    }
  }

  showAttack(id: string): void {
    this.data.showAttack(id);
  }

  close(): void {
    if (!this.planning) {
      this.dialogRef.destroy();
    }
  }
}
