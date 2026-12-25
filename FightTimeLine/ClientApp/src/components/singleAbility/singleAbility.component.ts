import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { UntypedFormControl, UntypedFormGroup, FormsModule, ReactiveFormsModule } from "@angular/forms";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { Subscription } from "rxjs";
import * as M from "../../core/Models";
import { Utils } from "../../core/Utils";
import { PlanClock, planClock } from "../../core/Checkpoints";
import { calculateDuration } from "../../core/Durations/functions";
import { guaranteedCriticalBy } from "../../core/Defensives/critical";
import { AbilityUsageMap } from "../../core/Maps/AbilityUsageMap";
import { BossAttackMap } from "../../core/Maps/BossAttackMap";
import { JobMap } from "../../core/Maps/JobMap";
import { FFXIVApiService } from "../../services/FFxivApiService";
import { VisStorageService } from "../../services/VisStorageService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { descriptionField, descriptionLines, settingKeys } from "../sidepanel/sidepanel.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { AreaComponent } from "../area/area.component";
import { StandInComponent } from "../standIn/standIn.component";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputDirective } from "ng-zorro-antd/input";
import { CdkTextareaAutosize } from "@angular/cdk/text-field";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { NzInputNumberComponent } from "ng-zorro-antd/input-number";
import { NzSelectComponent, NzOptionComponent } from "ng-zorro-antd/select";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";

type Use = { id: string; offset: string; icon?: string; target: string; current: boolean };
type Field = M.IAbilitySetting & { label?: string; hint?: string };

@Component({
    selector: "singleAbility",
    templateUrl: "./singleAbility.component.html",
    styleUrls: ["./singleAbility.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzTooltipDirective, AreaComponent, StandInComponent, FormsModule, ReactiveFormsModule, NzSpaceCompactItemDirective, NzInputDirective, CdkTextareaAutosize, NzSwitchComponent, NzInputNumberComponent, NzSelectComponent, NzOptionComponent, NzButtonComponent, NzWaveDirective, TranslatePipe]
})
export class SingleAbilityComponent implements OnDestroy, ISidePanelComponent {
  form: UntypedFormGroup;
  fields: Field[] = [];
  description: SafeHtml | undefined;
  uses: Use[] | undefined;
  jobs: JobMap[] = [];
  /** Something was changed and not saved yet: what the plan has is not put back over it. */
  modified = false;
  covered: BossAttackMap[] = [];
  /** The use that makes this one critical whatever its setting says (Recitation): its name and time. */
  criticalBy: { ability: string; time: string } | undefined;
  coveredOgcds: { jobName: string; jobIcon: string; abilities: AbilityUsageMap[] }[] = [];
  items: AbilityUsageMap[];
  private subs = new Subscription();
  private descriptionFor: string | undefined;

  constructor(
    private visStorage: VisStorageService,
    private xivapi: FFXIVApiService,
    private sanitizer: DomSanitizer,
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams,
    trans: TranslateService
  ) {
    this.items = this.data.items as AbilityUsageMap[];

    this.fields = (this.it.ability.ability.settings || []).map(s => ({ ...s, ...settingKeys(s.name) }));
    const controls: Record<string, UntypedFormControl> = {};
    for (const f of this.fields) {
      controls[f.name] = new UntypedFormControl(this.valueOf(f));
    }
    this.form = new UntypedFormGroup(controls);
    if (!this.editable) {
      this.form.disable({ emitEvent: false });
    }

    this.subs.add(this.form.valueChanges.subscribe(() => (this.modified = true)));
    this.subs.add(this.data.refresh.subscribe(() => this.refresh()));
    // it was never let go: every view shown since loaded the description again on a change of language
    this.subs.add(trans.onLangChange.subscribe(() => this.refresh()));
    this.refresh();
  }

  get it(): AbilityUsageMap {
    return this.items[0];
  }

  /** The fight level and the language of the site, for what a stand-in says. */
  get presenter(): Pick<M.IPresenterData, "fightLevel" | "language"> {
    return this.visStorage.presenter;
  }

  /** The clock the plan's times are shown by. */
  get clock(): PlanClock {
    return planClock(this.visStorage.presenter);
  }

  get editable(): boolean {
    return this.data.mode === "default";
  }

  get ability(): M.IAbility {
    return this.it.ability.ability;
  }

  get duration(): number {
    return this.it.calculatedDuration;
  }

  /** How long the effect lasts when it is not ended by hand. */
  get fullDuration(): number {
    return calculateDuration(this.ability);
  }

  select(id: string) {
    this.dispatcher.dispatch("abilityClick", id);
  }

  /** A covered attack is an attack: it was selected as if it were an ability. */
  selectAttack(id: string) {
    this.dispatcher.dispatch("similarClick", id);
  }

  saveSettings() {
    // a setting locked by another ability (Critical under Recitation) keeps what the use had
    const settings: M.ISettingData[] = Object.keys(this.form.controls).map(name => ({
      name,
      value: this.form.controls[name].disabled
        ? this.it.getSettingData(name)?.value
        : this.form.controls[name].value,
    }));
    this.dispatcher.dispatch("abilitySaveSettings", { id: this.it.id, settings });
    this.modified = false;
  }

  revert() {
    this.modified = false;
    this.fillForm();
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  refresh() {
    if (!this.it) {
      return;
    }
    this.loadDescription();
    this.jobs = this.visStorage.holders.jobs.getAll();
    this.lockCritical();
    if (!this.modified) {
      // a change anywhere in the plan put back what the plan has over what was being typed
      this.fillForm();
    }

    const ab = this.it.ability;
    const target = !ab.isStance && this.it.getSetting(M.SettingsEnum.Target);
    this.uses = target
      ? this.visStorage.holders.itemUsages
          .getByAbility(ab.id)
          .sort((a, b) => a.startAsNumber - b.startAsNumber)
          .map(use => {
            const s = use.getSettingData(target.name);
            const jobMap = (s?.value && this.visStorage.holders.jobs.get(s.value)) || use.ability.job;
            return {
              id: use.id,
              offset: this.clock.offset(use.offset),
              icon: jobMap?.job?.icon,
              target: jobMap?.actorName || jobMap?.translated || "",
              current: use.id === this.it.id,
            };
          })
      : undefined;

    if (ab.isDef || ab.isHeal) {
      const from = this.it.startAsNumber;
      const to = from + this.it.calculatedDuration * 1000;
      // a checkpoint ends the use
      const reset = this.it.resetAt ?? Infinity;
      const source = this.visStorage.presenter.filter?.attacks?.fflogsSource;
      this.covered = this.visStorage.holders.bossAttacks
        .filter(a => a.isForFfLogs(source) && a.startAsNumber >= from && a.startAsNumber <= to && a.startAsNumber < reset)
        .sort((a, b) => a.startAsNumber - b.startAsNumber);
    } else {
      this.covered = [];
    }

    this.coveredOgcds = [];
    if (ab.isSelfDamage || ab.isPartyDamage) {
      const jobs = ab.isSelfDamage ? [ab.job] : this.visStorage.holders.jobs.getAll();
      for (const j of jobs) {
        const list = this.visStorage.holders.abilities
          .getByParentId(j.id)
          .filter(a => a.isOgcd)
          .flatMap(a => this.visStorage.holders.itemUsages.getByAbility(a.id).filter(u => this.it.checkCoversDate(u.start)));
        if (list.length > 0) {
          this.coveredOgcds.push({
            jobName: j.actorName || j.translated,
            jobIcon: j.job.icon,
            abilities: list.sort((a, b) => a.startAsNumber - b.startAsNumber),
          });
        }
      }
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  /** Under Recitation the use is critical whatever its setting: the switch shows it on, locked. */
  private lockCritical() {
    const control = this.form.controls[M.SettingsEnum.Critical];
    if (!control) {
      return;
    }
    const by = guaranteedCriticalBy(this.visStorage.holders, this.it);
    this.criticalBy = by
      ? { ability: by.ability.translated || by.ability.ability.name, time: this.clock.offset(by.offset) }
      : undefined;
    if (by && control.enabled) {
      control.disable({ emitEvent: false });
    } else if (!by && control.disabled && this.editable) {
      control.enable({ emitEvent: false });
    }
  }

  private valueOf(setting: M.IAbilitySetting) {
    if (setting.name === M.SettingsEnum.Critical && this.criticalBy) {
      return true;
    }
    const value = this.it.getSettingData(setting.name);
    return value ? value.value : setting.default;
  }

  private fillForm() {
    for (const f of this.fields) {
      this.form.controls[f.name]?.setValue(this.valueOf(f), { emitEvent: false });
    }
  }

  /** Loads the description once for each language, not on every change of the plan. */
  private loadDescription() {
    const ability = this.ability;
    const field = descriptionField(this.visStorage.presenter.language);
    const key = `${ability.xivDbType}|${ability.xivDbId}|${field}`;
    if (!ability.xivDbId || key === this.descriptionFor) {
      return;
    }
    this.descriptionFor = key;
    this.subs.add(
      this.xivapi.loadDescription(ability.xivDbType, ability.xivDbId).subscribe(a => {
        const text = a?.[field] || a?.Description;
        this.description = text
          ? this.sanitizer.bypassSecurityTrustHtml(Utils.sanitizeDescription(descriptionLines(text)))
          : undefined;
      })
    );
  }
}
