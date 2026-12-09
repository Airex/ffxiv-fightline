import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import * as M from "../../core/Models";
import { Holders } from "../../core/Holders";
import { BossAttackMap } from "../../core/Maps/BossAttackMap";
import { Utils } from "../../core/Utils";
import {
  calculateAvailDefsForAttack,
  calculateDefsForAttack,
  calculateMitigationForAttack,
} from "../../core/Defensives/functions";
import {
  DefsCalcResult,
  DefsCalcResultAbility,
  MitigationForAttack,
  Warning,
} from "../../core/Defensives/types";
import { VisStorageService } from "../../services/VisStorageService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { percent } from "../sidepanel/sidepanel.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NgClass } from "@angular/common";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { AreaComponent } from "../area/area.component";
import { NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzTbodyComponent } from "ng-zorro-antd/table";
import { TranslatePipe } from "@ngx-translate/core";
import { SoloPartyPipe } from "../../helpers/SoloPartyPipe";

type JobGroup<T> = { jobId: string; icon: string; name: string; abilities: T[] };
type UsedDefensive = DefsCalcResultAbility & { time: string; targetIcon?: string };

@Component({
    selector: "[singleAttack]",
    templateUrl: "./singleAttack.component.html",
    styleUrls: ["./singleAttack.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NgClass, NzTooltipDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, AreaComponent, NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzTbodyComponent, TranslatePipe, SoloPartyPipe]
})
export class SingleAttackComponent implements OnDestroy, ISidePanelComponent {
  used: JobGroup<UsedDefensive>[] = [];
  available: JobGroup<DefsCalcResultAbility>[] = [];
  similar: BossAttackMap[] = [];
  mitigations: MitigationForAttack[] = [];
  warnings: Warning[] = [];
  hasHpIncrease = false;
  ff: { icon: string; name: string; data: { name: string; value: string }[] }[] = [];

  items: BossAttackMap[];
  holders: Holders;
  defSolo = true;
  defParty = true;
  defSoloAv = true;
  defPartyAv = true;
  readonly percent = percent;
  private sub: Subscription;

  constructor(
    private visStorage: VisStorageService,
    @Inject("DispatcherPayloads")
    private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams
  ) {
    this.items = this.data.items as BossAttackMap[];
    this.holders = visStorage.holders;
    this.sub = this.data.refresh.subscribe(() => this.refresh());
    this.refresh();
  }

  get it(): BossAttackMap {
    return this.items[0];
  }

  get editable(): boolean {
    return this.data.mode === "default";
  }

  /** Pinning matters only for an attack imported from FFLogs: see the Filter. */
  get canPin(): boolean {
    return this.editable && (this.it.fromFFLogs || this.it.pinned);
  }

  get typeKey(): string {
    switch (this.it.attack.type) {
      case M.DamageType.Physical:
        return "damageType.physical";
      case M.DamageType.Magical:
        return "damageType.magical";
      default:
        return "damageType.unaspected";
    }
  }

  get typeClass(): string {
    switch (this.it.attack.type) {
      case M.DamageType.Physical:
        return "sp-chip-physical";
      case M.DamageType.Magical:
        return "sp-chip-magical";
      default:
        return "";
    }
  }

  copy() {
    this.dispatcher.dispatch("attackCopy", [this.it.id]);
  }

  edit() {
    this.dispatcher.dispatch("attackEdit", this.it.id);
  }

  togglePin() {
    this.dispatcher.dispatch("toggleAttackPin", this.it.id);
  }

  similarClick(attack: BossAttackMap) {
    this.dispatcher.dispatch("similarClick", attack.id);
  }

  similarAllClick() {
    this.dispatcher.dispatch("similarAllClick", this.similar.map(it => it.id).concat([this.it.id]));
  }

  defenseClick(val: DefsCalcResultAbility) {
    this.dispatcher.dispatch("abilityClick", val.id);
  }

  availDefenseClick(val: DefsCalcResultAbility) {
    const abilityMap = this.holders.abilities.getByParentAndAbility(val.jobId, val.ability.name);
    this.dispatcher.dispatch("availAbilityClick", { abilityMap, attackId: this.it.id });
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  trackByJob(_: number, v: { jobId: string }) {
    return v.jobId;
  }

  refresh() {
    if (!this.it) {
      return;
    }
    const defs = calculateDefsForAttack(this.holders, this.it.id);
    const level = this.visStorage.presenter.fightLevel;

    this.used = this.groups(defs, ab => ({
      ...ab,
      time: ab.start ? Utils.formatTime(ab.start) : "",
      targetIcon: this.targetIcon(ab),
    }));
    // what the jobs cannot have at the level of the fight is left out
    this.available = this.groups(calculateAvailDefsForAttack(this.holders, this.it.id), ab => ab)
      .map(g => ({
        ...g,
        abilities: g.abilities.filter(a => !(a.ability.levelAcquired > level) && !(a.ability.levelRemoved <= level)),
      }))
      .filter(g => g.abilities.length > 0);

    const stats = calculateMitigationForAttack(this.holders, defs);
    this.mitigations = stats.mitigations;
    this.warnings = stats.warnings || [];
    this.hasHpIncrease = this.mitigations.some(m => (m.hpIncrease || 0) > 0);

    const source = this.visStorage.presenter.filter?.attacks?.fflogsSource;
    this.similar = this.holders.bossAttacks
      .filter(it => it.isForFfLogs(source) && it.attack.name === this.it.attack.name && it.id !== this.it.id)
      .sort((a, b) => a.startAsNumber - b.startAsNumber);

    const fflogs = this.it.attack.fflogsData || {};
    this.ff = Object.keys(fflogs).map(k => {
      const job = this.holders.jobs.get(k);
      return {
        icon: job?.job?.icon || "",
        name: job?.actorName || job?.translated || k,
        data: Object.keys(fflogs[k])
          .filter(t => fflogs[k][t])
          .map(t => ({ name: t, value: fflogs[k][t] })),
      };
    });
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  private groups<T>(result: DefsCalcResult, map: (ab: DefsCalcResultAbility) => T): JobGroup<T>[] {
    return result.defs
      .filter(d => d.abilities.length > 0)
      .map(d => {
        const job = this.holders.jobs.get(d.jobId);
        return {
          jobId: d.jobId,
          icon: d.job.icon,
          name: job?.actorName || job?.translated || d.job.name,
          abilities: d.abilities.map(map),
        };
      });
  }

  private targetIcon(ab: DefsCalcResultAbility): string | undefined {
    const target = this.holders.itemUsages.get(ab.id)?.getSettingData(M.SettingsEnum.Target);
    return target?.value ? this.holders.jobs.get(target.value)?.job?.icon : undefined;
  }
}
