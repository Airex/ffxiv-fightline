import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import * as M from "../../core/Models";
import { Holders } from "../../core/Holders";
import { BossAttackMap } from "../../core/Maps/BossAttackMap";
import { PlanClock, planClock, runningClock } from "../../core/Checkpoints";
import {
  calculateAvailDefsForAttack,
  calculateDefsForAttack,
  calculateMitigationForAllAttacks,
  mitigationForAttack,
  UnavailableReason,
  unavailableReason,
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
import { NgClass, NgTemplateOutlet } from "@angular/common";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { AreaComponent } from "../area/area.component";
import { NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzTbodyComponent } from "ng-zorro-antd/table";
import { TranslatePipe } from "@ngx-translate/core";
import { SoloPartyPipe } from "../../helpers/SoloPartyPipe";
import { HitPickerComponent, HitPickerPlayer } from "../hitPicker/hitPicker.component";
import { AttackHit, isHitTag } from "../../core/HitPattern";
import { DamageRow, damageRows, hpPercent, signedAmount } from "../../core/Survival/DamageTaken";
import { healingNeeded } from "../../core/Survival/HealingNeeded";
import { FixSuggestion } from "../../core/Survival/FixSuggestions";
import { FixSuggestionsComponent } from "../fixSuggestions/fixSuggestions.component";

/** A player's part of the healing needed before the attack, as the panel shows it. */
type HealRow = { jobId: string; name: string; icon: string; amount: number; seconds: number; after: string; dies: boolean };

type JobGroup<T> = { jobId: string; icon: string; name: string; abilities: T[] };
type UsedDefensive = DefsCalcResultAbility & { time: string; targetIcon?: string };
/** A defensive that cannot cover the attack, with why: a text key and its values. */
type UnavailableDefensive = {
  id: string;
  jobId: string;
  jobName: string;
  ability: M.IAbility;
  name: string;
  reasonKey: string;
  reasonParams: Record<string, string>;
};

/** The text that says why an ability cannot cover an attack. */
export function reasonText(reason: UnavailableReason, clock: PlanClock = runningClock): { key: string; params: Record<string, string> } {
  if (!reason.readyAt) {
    return { key: "component.singleAttack.unavailable.never", params: {} };
  }
  const ready = clock.end(reason.readyAt);
  switch (reason.kind) {
    case "charges":
      return { key: "component.singleAttack.unavailable.charges", params: { ready } };
    case "shared":
      return {
        key: "component.singleAttack.unavailable.shared",
        params: { ready, with: reason.with.map((a) => a.translated).join(", ") },
      };
    default:
      return { key: "component.singleAttack.unavailable.cooldown", params: { ready } };
  }
}

@Component({
    selector: "[singleAttack]",
    templateUrl: "./singleAttack.component.html",
    styleUrls: ["./singleAttack.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NgClass, NgTemplateOutlet, NzTooltipDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, AreaComponent, NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzTbodyComponent, TranslatePipe, SoloPartyPipe, HitPickerComponent, FixSuggestionsComponent]
})
export class SingleAttackComponent implements OnDestroy, ISidePanelComponent {
  used: JobGroup<UsedDefensive>[] = [];
  available: JobGroup<DefsCalcResultAbility>[] = [];
  unavailable: JobGroup<UnavailableDefensive>[] = [];
  similar: BossAttackMap[] = [];
  mitigations: MitigationForAttack[] = [];
  warnings: Warning[] = [];
  /** For each death to the attack, what would keep the player alive, from the warnings pass. */
  fixes = new Map<string, FixSuggestion[]>();
  hasHpIncrease = false;
  /** Damage and HP left of each player hit; for an imported attack, also the pull's. */
  damage: DamageRow[] = [];
  hasLogged = false;
  /** After a chain of hits not healed between: what the party must heal before this one. */
  healing?: { rows: HealRow[]; total: number; perSecond: number };
  hit: AttackHit = { pattern: "raidwide", targets: [] };
  hitPlayers: HitPickerPlayer[] = [];
  /** The tags shown: the three that decided who is hit are under Hits. */
  tags: string[] = [];
  ff: { icon: string; name: string; data: { name: string; value: string }[] }[] = [];

  items: BossAttackMap[];
  holders: Holders;
  defSolo = true;
  defParty = true;
  defSoloAv = true;
  defPartyAv = true;
  readonly percent = percent;
  readonly amount = signedAmount;
  readonly hpPercent = hpPercent;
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

  /** The clock the plan's times are shown by. */
  get clock(): PlanClock {
    return planClock(this.visStorage.presenter);
  }

  get editable(): boolean {
    return this.data.mode === "default";
  }

  /** A click on an available defensive adds a use of it: on the timeline and in a table, not on a view-only plan. */
  get canAddUse(): boolean {
    return this.data.mode !== "view";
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

  /** Opens the dialog that adds the attack again later in the fight. */
  repeat() {
    this.dispatcher.dispatch("attacksRepeat", [this.it.id]);
  }

  edit() {
    this.dispatcher.dispatch("attackEdit", this.it.id);
  }

  togglePin() {
    this.dispatcher.dispatch("toggleAttackPin", this.it.id);
  }

  setHit(hit: AttackHit) {
    this.dispatcher.dispatch("setAttackHit", { attackId: this.it.id, hit });
  }

  /** The player is not healed before the attack: it hits from what the previous hit left. */
  isNotHealed(jobId: string): boolean {
    return !!this.it.attack.notHealed?.includes(jobId);
  }

  toggleNotHealed(jobId: string) {
    this.dispatcher.dispatch("setNotHealed", { attackId: this.it.id, jobId, notHealed: !this.isNotHealed(jobId) });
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
      time: ab.start ? this.clock.at(ab.start) : "",
      targetIcon: this.targetIcon(ab),
    }));
    // what the jobs cannot have at the level of the fight is left out
    this.available = this.groups(calculateAvailDefsForAttack(this.holders, this.it.id), ab => ab)
      .map(g => ({
        ...g,
        abilities: g.abilities.filter(a => !(a.ability.levelAcquired > level) && !(a.ability.levelRemoved <= level)),
      }))
      .filter(g => g.abilities.length > 0);
    this.unavailable = this.visStorage.presenter.view?.showUnavailableAbilities === false ? [] : this.unavailableGroups(level, defs);

    this.hit = this.it.hit;
    this.tags = (this.it.attack.tags || []).filter(t => !isHitTag(t));
    this.hitPlayers = this.holders.jobs.getAll().map(j => ({
      id: j.id,
      name: j.actorName || j.translated || j.job.name,
      icon: j.job.icon,
    }));

    const stats = mitigationForAttack(this.holders, this.it.id);
    this.mitigations = stats.mitigations;
    this.warnings = stats.warnings || [];
    this.fixes = new Map(
      (this.holders.warnings || [])
        .filter(w => w.source === this.it.id && !!w.fixes?.length)
        .map(w => [w.id, w.fixes])
    );
    this.hasHpIncrease = this.mitigations.some(m => (m.hpIncrease || 0) > 0);
    this.damage = damageRows(this.mitigations, this.it.attack.fflogsData);
    this.hasLogged = this.damage.some(d => d.logged !== undefined);
    this.healing = this.healingBefore();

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

  /** Worked out only for a plan with a hit marked "not healed": without one there is no chain. */
  private healingBefore(): SingleAttackComponent["healing"] {
    const chained = this.holders.bossAttacks.getAll().some(a => !!a.attack.notHealed?.length);
    if (!chained) {
      return undefined;
    }
    const need = healingNeeded(this.holders, calculateMitigationForAllAttacks(this.holders)).get(this.it.id);
    if (!need) {
      return undefined;
    }
    return {
      total: need.total,
      perSecond: need.perSecond,
      rows: need.players.map(p => {
        const job = this.holders.jobs.get(p.jobId);
        const after = this.holders.bossAttacks.get(p.afterAttackId);
        return {
          jobId: p.jobId,
          name: job?.actorName || job?.translated || job?.job.name || p.jobId,
          icon: job?.job.icon || "",
          amount: p.amount,
          seconds: Math.round(p.seconds * 10) / 10,
          after: after ? `${after.attack.name} (${this.clock.at(after.start)})` : "",
          dies: p.dies,
        };
      }),
    };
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

  /** The defensives of each job that cannot cover the attack, with why. */
  private unavailableGroups(level: number, used: DefsCalcResult): JobGroup<UnavailableDefensive>[] {
    const atLevel = (a: M.IAbility) => !(a.levelAcquired > level) && !(a.levelRemoved <= level);
    // an ability already used for the attack is under Defensives
    const covering = new Set(used.defs.flatMap(d => d.abilities.map(ab => d.jobId + "/" + ab.ability.name)));
    return this.holders.jobs
      .getAll()
      .map(job => ({
        jobId: job.id,
        icon: job.job.icon,
        name: job.actorName || job.translated || job.job.name,
        abilities: this.holders.abilities
          .filter(a => a.isDef && a.job.id === job.id && atLevel(a.ability) && !covering.has(job.id + "/" + a.ability.name))
          .map(a => ({ a, reason: unavailableReason(this.holders, a, this.it) }))
          .filter(({ reason }) => !!reason)
          .map(({ a, reason }) => {
            const text = reasonText(reason, this.clock);
            return {
              id: a.id,
              jobId: job.id,
              jobName: job.job.name,
              ability: a.ability,
              name: a.translated,
              reasonKey: text.key,
              reasonParams: text.params,
            };
          }),
      }))
      .filter(g => g.abilities.length > 0);
  }

  private targetIcon(ab: DefsCalcResultAbility): string | undefined {
    const target = this.holders.itemUsages.get(ab.id)?.getSettingData(M.SettingsEnum.Target);
    return target?.value ? this.holders.jobs.get(target.value)?.job?.icon : undefined;
  }
}
