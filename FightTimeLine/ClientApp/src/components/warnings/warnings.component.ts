import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import { PlanClock, planClock } from "../../core/Checkpoints";
import { Holders } from "../../core/Holders";
import { Warning } from "../../core/Defensives/types";
import { VisStorageService } from "../../services/VisStorageService";
import { SettingsService } from "../../services/SettingsService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { TranslatePipe } from "@ngx-translate/core";
import { FixSuggestionsComponent } from "../fixSuggestions/fixSuggestions.component";
import { AreaComponent } from "../area/area.component";
import { HealthFilter, matchesFilter, PlanHealth } from "../../core/Survival/PlanHealth";
import { hpLeftPercent } from "../../core/Survival/CloseCalls";

type Row = Warning & { what: "attack" | "ability" | undefined; at: number; time?: string; name?: string };

/** The hit that leaves a player the least HP, as the summary shows it. */
type Hardest = {
  attackId: string;
  attack: string;
  time: string;
  player: string;
  icon: string;
  /** HP left, or the overkill for a death, as a whole percent of max HP. */
  percent: string;
  death: boolean;
};

/** The numbers of the summary that filter the list. */
const FILTERS: readonly { filter: HealthFilter; key: keyof PlanHealth; labelKey: string }[] = [
  { filter: "death", key: "deaths", labelKey: "component.warnings.health.deaths" },
  { filter: "closeCall", key: "closeCalls", labelKey: "component.warnings.health.closeCalls" },
  { filter: "wasted", key: "wasted", labelKey: "component.warnings.health.wasted" },
];

/**
 * Every warning of the plan; one about an attack or an ability selects it. Above them, the
 * plan's health: numbers that filter the list, the abilities used under half as often as they
 * could be (opens the Cooldown use table) and the hardest hit (selects its attack).
 */
@Component({
    selector: "[warnings]",
    templateUrl: "./warnings.component.html",
    styleUrls: ["./warnings.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, TranslatePipe, FixSuggestionsComponent, AreaComponent]
})
export class WarningsComponent implements OnDestroy, ISidePanelComponent {
  holders: Holders;
  /** The warnings the list shows: all of them, or those of the filter. */
  warnings: Row[] = [];
  health: PlanHealth | undefined;
  /** The numbers of the summary that filter the list, with their counts. */
  filters: { filter: HealthFilter; count: number; labelKey: string }[] = [];
  hardest: Hardest | undefined;
  /** The summary's number the list is filtered by; null for every warning. */
  filter: HealthFilter | null = null;
  private all: Row[] = [];
  private sub: Subscription;

  constructor(
    private visStorage: VisStorageService,
    @Inject("DispatcherPayloads")
    private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams,
    private settings: SettingsService
  ) {
    this.holders = visStorage.holders;
    this.sub = this.data.refresh.subscribe(() => this.refresh());
    this.refresh();
  }

  /** Whether the user can change the plan, as for adding a suggested defensive. */
  get editable(): boolean {
    return this.data.mode === "default";
  }

  /** The user's switch: the list has the uses that look wasted. */
  get showWasted(): boolean {
    return !!this.settings.load().main?.showWasted;
  }

  /** Turns the wasted-use hints on or off for every plan, and works the warnings out again. */
  toggleWasted() {
    const s = this.settings.load();
    s.main = { ...s.main, showWasted: !this.showWasted };
    this.settings.save(s);
    this.dispatcher.dispatch("updateSettings");
  }

  refresh() {
    this.all = (this.holders.warnings || []).map(w => this.row(w)).sort((a, b) => a.at - b.at);
    this.health = this.holders.health;
    const health = this.health;
    this.filters = health
      ? FILTERS
          // the wasted-use count only means something with the hints on
          .filter(f => f.filter !== "wasted" || this.showWasted)
          .map(f => ({ filter: f.filter, count: health[f.key] as number, labelKey: f.labelKey }))
      : [];
    this.hardest = this.hardestRow();
    // a filter with nothing left to show lets go
    if (this.filter && !this.filters.some(f => f.filter === this.filter && f.count > 0)) {
      this.filter = null;
    }
    this.applyFilter();
  }

  /** Shows only the warnings of this number of the summary; again, every warning. */
  toggleFilter(filter: HealthFilter) {
    this.filter = this.filter === filter ? null : filter;
    this.applyFilter();
  }

  /** The label of the number the list is filtered by. */
  get filterLabelKey(): string {
    return FILTERS.find(f => f.filter === this.filter)?.labelKey ?? "";
  }

  clearFilter() {
    this.filter = null;
    this.applyFilter();
  }

  /** Opens the Cooldown use table, which lists how often each ability is used. */
  openCooldownUse() {
    this.dispatcher.dispatch("openTable", "cooldownUse");
  }

  openHardest() {
    if (this.hardest) {
      this.dispatcher.dispatch("similarClick", this.hardest.attackId);
    }
  }

  open(w: Row) {
    if (w.what === "attack") {
      this.dispatcher.dispatch("similarClick", w.source!);
    } else if (w.what === "ability") {
      this.dispatcher.dispatch("abilityClick", w.source!);
    }
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  private applyFilter() {
    this.warnings = this.all.filter(w => matchesFilter(w, this.filter));
  }

  /** The clock the plan's times are shown by. */
  private get clock(): PlanClock {
    return planClock(this.visStorage.presenter);
  }

  private hardestRow(): Hardest | undefined {
    const h = this.health?.hardest;
    const attack = h ? this.holders.bossAttacks.get(h.attackId) : undefined;
    if (!h || !attack) {
      return undefined;
    }
    const death = h.share <= 0;
    return {
      attackId: h.attackId,
      attack: attack.attack.name,
      time: this.clock.offset(attack.offset),
      player: h.name,
      icon: h.icon,
      percent: death ? Math.round(-h.share * 100).toFixed(0) : hpLeftPercent(h.share, 1),
      death,
    };
  }

  private row(w: Warning): Row {
    const attack = w.source ? this.holders.bossAttacks.get(w.source) : undefined;
    if (attack) {
      return { ...w, what: "attack", at: attack.startAsNumber, time: this.clock.offset(attack.offset), name: attack.attack.name };
    }
    const use = w.source ? this.holders.itemUsages.get(w.source) : undefined;
    if (use) {
      return { ...w, what: "ability", at: use.startAsNumber, time: this.clock.offset(use.offset), name: use.ability.translated };
    }
    return { ...w, what: undefined, at: Number.MAX_SAFE_INTEGER };
  }
}
