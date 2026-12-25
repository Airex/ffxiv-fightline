import { AfterViewInit, ChangeDetectionStrategy, Component, Inject } from "@angular/core";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { DamageType, SyncOperation } from "../../core/Models";
import {
  AttackForm,
  BossAttackDialogData,
  BossAttackDialogResult,
  changeType,
  COMPARERS,
  CONDITION_TYPES,
  ConditionProblem,
  conditionProblem,
  ConditionType,
  DAMAGE_TYPES,
  describeRule,
  filledFrom,
  formProblems,
  fromForm,
  newCondition,
  newGroup,
  parseTime,
  PhaseOption,
  phaseOptions,
  removeNode,
  RuleCondition,
  RuleGroup,
  RuleNode,
  ruleProblems,
  sameAttack,
  SyncRule,
  toForm,
  toRule,
  toSyncSettings,
} from "./bossAttack.model";
import { ATTACK_COLORS } from "../../components/sidepanel/sidepanel.model";
import { NgClass, NgTemplateOutlet } from "@angular/common";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzTabsComponent, NzTabComponent } from "ng-zorro-antd/tabs";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputDirective, NzInputSuffixDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { OffsetWheelDirective } from "../../helpers/OffsetWheelDirective";
import { NzRadioGroupComponent, NzRadioComponent } from "ng-zorro-antd/radio";
import { NzSelectComponent, NzOptionComponent } from "ng-zorro-antd/select";
import { NzInputNumberComponent } from "ng-zorro-antd/input-number";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { CdkTextareaAutosize } from "@angular/cdk/text-field";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { AmountInputComponent } from "../../components/amountInput/amountInput.component";
import { NzAutocompleteTriggerDirective, NzAutocompleteComponent, NzAutocompleteOptionComponent } from "ng-zorro-antd/auto-complete";
import { HitPickerComponent } from "../../components/hitPicker/hitPicker.component";
import { KnownAttackComponent } from "../../components/knownAttack/knownAttack.component";
import { withCatalogs } from "../../core/AttackCatalogs";
import { KnownAttack, knownAttacks, suggestAttacks, withName } from "../../core/AttackLibrary";
import { AttackHit } from "../../core/HitPattern";

/** The tabs of the dialog, in order. */
export type BossAttackTab = "attack" | "sync" | "phases";

/**
 * Adds or edits a boss attack. Closes with the attack, or with nothing when it was cancelled or an
 * attack was saved unchanged, so an unchanged Save adds no undo step.
 */
@Component({
    selector: "bossAttackDialog",
    templateUrl: "./bossAttackDialog.component.html",
    styleUrls: ["./bossAttackDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [AmountInputComponent, NgClass, ɵNzTransitionPatchDirective, NzIconDirective, NzTabsComponent, NzTabComponent, NgTemplateOutlet, NzSpaceCompactItemDirective, NzInputDirective, FormsModule, OffsetWheelDirective, NzRadioGroupComponent, NzRadioComponent, NzSelectComponent, NzOptionComponent, NzInputNumberComponent, NzTooltipDirective, CdkTextareaAutosize, NzButtonComponent, NzWaveDirective, NzPopconfirmDirective, NzInputSuffixDirective, NzAutocompleteTriggerDirective, NzAutocompleteComponent, NzAutocompleteOptionComponent, NzModalFooterDirective, NzCheckboxComponent, HitPickerComponent, KnownAttackComponent, TranslatePipe]
})
export class BossAttackDialogComponent implements AfterViewInit {
  readonly damageTypes = DAMAGE_TYPES;
  readonly colors = ATTACK_COLORS;
  readonly comparers = COMPARERS;
  readonly conditionTypes = CONDITION_TYPES;
  readonly isNew: boolean;
  readonly tabs: BossAttackTab[];
  readonly phases: PhaseOption[];

  form: AttackForm;
  rule: SyncRule;
  tab = 0;
  /** Set by the first Save, so problems are shown only once there was a try. */
  submitted = false;
  /** The attack of the plan the form was filled in from, until that is undone. */
  filled: KnownAttack | null = null;

  private readonly initialRule: string | null;
  /** The form as it was before it was filled in, for Undo. */
  private beforeFill: AttackForm | null = null;
  private known: KnownAttack[] = [];
  /** The time the known attacks were listed for: they are listed again when it changes. */
  private knownTime: string | null | undefined;

  constructor(
    private dialogRef: NzModalRef<BossAttackDialogComponent, BossAttackDialogResult>,
    @Inject(NZ_MODAL_DATA) public data: BossAttackDialogData,
    private translate: TranslateService
  ) {
    this.isNew = data.isNew ?? !data.attack.name;
    this.form = toForm(data.attack);
    this.rule = toRule(data.attack.syncSettings);
    this.initialRule = toSyncSettings(this.rule);
    this.tabs = data.sync ? ["attack", "sync", "phases"] : ["attack"];
    this.phases = phaseOptions(data.phases, [this.form.syncDowntime, this.form.syncPreDowntime]);
  }

  /** The name is where typing starts: a new attack needs one, and an edit most often renames. */
  ngAfterViewInit(): void {
    this.focus("boss-attack-name", !this.isNew);
  }

  // ---------------------------------------------------------------- the attack

  get problems() {
    return formProblems(this.form);
  }

  get damageType() {
    return this.damageTypes.find((d) => d.value === this.form.type) || this.damageTypes[2];
  }

  /** The tags offered: the plan's and the ones the attack has, without those it has. */
  get tagOptions(): string[] {
    return [...new Set([...this.data.tags, ...this.form.tags])];
  }

  /** "Save to all" makes sense when there is another attack with the name. */
  get canSaveAll(): boolean {
    return !this.isNew && this.data.sameName > 1;
  }

  /** Who the attack hits, as the form has it: the picks stay while it is a raidwide. */
  get hit(): AttackHit {
    return { pattern: this.form.hitPattern, targets: this.form.hitTargets };
  }

  setHit(hit: AttackHit): void {
    this.form.hitPattern = hit.pattern;
    this.form.hitTargets = hit.targets;
  }

  setColor(color: string | null): void {
    this.form.color = color;
  }

  // ---------------------------------------------------------------- an attack the plan has

  /**
   * The plan's attacks, each once, as they are at the time of the form, then those of the
   * catalogs picked for the boss. Only a new attack is filled in from them: an attack that is
   * edited keeps what it has.
   */
  private get knownNow(): KnownAttack[] {
    const time = parseTime(this.form.time);
    if (time !== this.knownTime) {
      this.knownTime = time;
      this.known = this.isNew
        // an attack of a catalog has no time: the plan's attacks are offered as their last one is
        ? withCatalogs(knownAttacks(this.data.planAttacks || [], this.data.noTime ? undefined : time || undefined), this.data.catalogs || [])
        : [];
    }
    return this.known;
  }

  /** The plan's attacks the name offers for what is typed. */
  get nameOptions(): KnownAttack[] {
    return suggestAttacks(this.knownNow, this.form.name);
  }

  /**
   * The plan's attack with the name typed, to fill the form in from; none once it was filled
   * in. Of several with the name, the first as the list has them.
   */
  get sameNamed(): KnownAttack | null {
    // an attack handed over by the quick add box with its name was chosen there, as it is
    const handedOver = !!this.data.attack.name && this.form.name.trim() === this.data.attack.name;
    return this.filled || handedOver ? null : withName(this.knownNow, this.form.name)[0] || null;
  }

  /** Takes all but the time from the plan's attack. Undo gives back what the form had. */
  fill(known: KnownAttack): void {
    this.beforeFill = this.beforeFill || { ...this.form, tags: [...this.form.tags], hitTargets: [...this.form.hitTargets] };
    this.form = filledFrom(this.form, known.attack);
    this.filled = known;
  }

  /** What the form had before it was filled in, with the name and the time it has now. */
  undoFill(): void {
    if (this.beforeFill) {
      this.form = { ...this.beforeFill, name: this.form.name, time: this.form.time };
    }
    this.beforeFill = null;
    this.filled = null;
  }

  /** Beside a typed time after a checkpoint: the time since it. */
  get sinceCheckpoint(): string | undefined {
    return this.data.sinceCheckpoint?.(parseTime(this.form.time));
  }

  /** Writes the time as mm:ss once the field is left, when it is one. */
  tidyTime(): void {
    this.form.time = parseTime(this.form.time) || this.form.time;
  }

  // ---------------------------------------------------------------- the FFLogs sync rule

  get hasRule(): boolean {
    return this.rule.root.children.length > 0;
  }

  get ruleSummary(): string {
    return describeRule(this.rule.root, (k, p) => this.translate.instant(k, p));
  }

  get ruleProblemCount(): number {
    return this.data.sync ? ruleProblems(this.rule).length : 0;
  }

  get offsetValid(): boolean {
    return !!parseTime(this.rule.offset, true);
  }

  problemOf(c: RuleCondition): ConditionProblem | null {
    return conditionProblem(c);
  }

  /** A new condition: the first one looks for the attack's name, as most rules start there. */
  addCondition(group: RuleGroup): void {
    const first = !this.hasRule;
    group.children.push(first && this.form.name.trim() ? newCondition("name", this.form.name.trim()) : newCondition("name"));
  }

  addGroup(group: RuleGroup): void {
    const other = group.operation === SyncOperation.And ? SyncOperation.Or : SyncOperation.And;
    group.children.push(newGroup(other, [newCondition("name")]));
  }

  remove(node: RuleNode): void {
    removeNode(this.rule.root, node);
  }

  clearRule(): void {
    this.rule = { root: newGroup(), offset: "00:00" };
  }

  setOperation(group: RuleGroup, operation: SyncOperation): void {
    group.operation = operation;
  }

  setType(c: RuleCondition, type: ConditionType): void {
    changeType(c, type);
  }

  tidyOffset(): void {
    this.rule.offset = parseTime(this.rule.offset, true) || this.rule.offset;
  }

  tidyConditionTime(c: RuleCondition): void {
    c.payload.offset = parseTime(c.payload.offset) || c.payload.offset;
  }

  /** The plan's attack names that contain what is typed. */
  namesLike(text: string | undefined): string[] {
    const t = (text || "").toLowerCase().trim();
    return this.data.attackNames.filter((n) => !t || (n.toLowerCase().includes(t) && n.toLowerCase() !== t)).slice(0, 30);
  }

  // ---------------------------------------------------------------- phases

  get linkedPhases(): number {
    return [this.form.syncDowntime, this.form.syncPreDowntime].filter(Boolean).length;
  }

  phaseLabel(p: PhaseOption): string {
    return p.missing ? this.translate.instant("dialog.bossAttack.phases.missing") : p.start + "–" + p.end;
  }

  // ---------------------------------------------------------------- saving

  get result() {
    const sync = this.data.sync ? toSyncSettings(this.rule) : undefined;
    return fromForm(this.form, this.data.attack, sync);
  }

  /** Whether Save would change the attack; always true for a new one. */
  get changed(): boolean {
    if (this.isNew) {
      return true;
    }
    return !sameAttack(this.result, this.data.attack) || (this.data.sync && toSyncSettings(this.rule) !== this.initialRule);
  }

  save(all = false): void {
    this.submitted = true;
    const problems = this.problems;
    if (problems.name || problems.time) {
      this.tab = 0;
      this.focus(problems.name ? "boss-attack-name" : "boss-attack-time");
      return;
    }
    if (this.ruleProblemCount > 0) {
      this.tab = this.tabs.indexOf("sync");
      return;
    }
    // saving to all is worth it even when this one is unchanged: the others may differ
    if (!this.changed && !all) {
      this.dialogRef.close(undefined);
      return;
    }
    this.dialogRef.close({ updateAllWithSameName: all, data: this.result });
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  /** Enter in a field saves, as in a form; not in the description, a list or a choice that is open. */
  onEnter(event: Event): void {
    const target = event.target as HTMLElement;
    // an open list of names takes the Enter to pick one (and prevents its default)
    if (event.defaultPrevented || (event as KeyboardEvent).isComposing) {
      return;
    }
    if (target?.closest?.("textarea, nz-select, .ant-select, button")) {
      return;
    }
    event.preventDefault();
    // a number field takes its typed value on blur: give it the value before reading the form
    target?.blur?.();
    setTimeout(() => this.save());
  }

  private focus(id: string, select = false): void {
    setTimeout(() => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      el?.focus?.();
      if (select) {
        el?.select?.();
      }
    });
  }

  trackNode(_: number, n: RuleNode): number {
    return n.key;
  }

  readonly operations = [SyncOperation.And, SyncOperation.Or];
  readonly physical = DamageType.Physical;
  readonly magical = DamageType.Magical;
}
