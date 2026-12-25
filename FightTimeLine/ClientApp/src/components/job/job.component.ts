import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import * as M from "../../core/Models";
import { planClock } from "../../core/Checkpoints";
import { Holders } from "../../core/Holders";
import { AbilityMap } from "../../core/Maps/AbilityMap";
import { JobMap } from "../../core/Maps/JobMap";
import type { StatKey } from "../../dialogs/character-dialog/character.model";
import { ABILITY_FILTER_GROUPS } from "../../dialogs/settingsDialog/settings.model";
import { VisStorageService } from "../../services/VisStorageService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { JobFilterState, jobFilterOverrides, jobFilterState, setJobFilterState } from "../sidepanel/sidepanel.model";
import { cooldownUsesOfJob } from "../../core/Survival/CooldownUse";

/** An ability of the job with how much of its cooldown the plan uses. */
export type CooldownRow = {
  id: string;
  name: string;
  icon: string;
  used: number;
  possible: number;
  /** The uses placed so late that a later one no longer fits. */
  drifted: { usageId: string; time: string; lost: number }[];
};

type FilterKey = keyof M.IAbilityFilter;

/** The stats of a job, in the order of the character sheet of the game. */
const STATS: readonly StatKey[] = [
  "attackMagicPotency",
  "weaponDamage",
  "criticalHit",
  "determination",
  "directHit",
  "tenacity",
  "hp",
];

import { isCompactScreen } from "../../pages/fightline/planArea/planArea.model";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { FormsModule } from "@angular/forms";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { AreaComponent } from "../area/area.component";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { TranslatePipe } from "@ngx-translate/core";
@Component({
    selector: "job-area",
    templateUrl: "./job.component.html",
    styleUrls: ["./job.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSwitchComponent, FormsModule, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzIconDirective, AreaComponent, NzTooltipDirective, TranslatePipe]
})
export class JobComponent implements OnDestroy, ISidePanelComponent {
  readonly stats = STATS;
  readonly states: JobFilterState[] = ["plan", "show", "hide"];
  /**
   * The ability types as the settings and the Filter group them. Party Healing and Party
   * Healing Buff were missing here, so a job could not show or hide them on its own.
   */
  readonly groups = ABILITY_FILTER_GROUPS;
  private readonly keys: FilterKey[] = ABILITY_FILTER_GROUPS.flatMap(g => g.options.map(o => o.key));

  items: JobMap[];
  holders: Holders;
  hiddenAbilities: AbilityMap[] = [];
  /** Uses against uses possible, for each ability with a cooldown; none without boss attacks. */
  cooldowns: CooldownRow[] = [];
  compactView = false;
  overrides = 0;
  private sub: Subscription;

  constructor(
    @Inject("DispatcherPayloads")
    private dispatcher: DispatcherService<DispatcherPayloads>,
    visStorage: VisStorageService,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams
  ) {
    this.items = this.data.items as JobMap[];
    this.holders = visStorage.holders;
    this.sub = this.data.refresh.subscribe(() => this.refresh());
    this.refresh();
  }

  get it(): JobMap {
    return this.items[0];
  }

  get editable(): boolean {
    return this.data.mode === "default";
  }

  /** On the plan, and in a table where it is edited: not on a phone, where a table is read. */
  get removable(): boolean {
    return this.editable || (this.data.mode === "table" && !isCompactScreen(window));
  }

  state(key: FilterKey): JobFilterState {
    return jobFilterState(this.it.filter, key);
  }

  setState(key: FilterKey, state: JobFilterState) {
    setJobFilterState(this.it.filter, key, state);
    this.overrides = jobFilterOverrides(this.it.filter, this.keys);
    this.dispatcher.dispatch("updateFilter");
  }

  resetFilter() {
    this.keys.forEach(k => setJobFilterState(this.it.filter, k, "plan"));
    this.overrides = 0;
    this.dispatcher.dispatch("updateFilter");
  }

  /** The page opens the dialog: the stats could be edited in the table, which did not save them. */
  editStats() {
    this.dispatcher.dispatch("editJobStats", this.it.id);
  }

  /** The page opens the player's cheat sheet in a tab of its own. */
  openCheatSheet() {
    this.dispatcher.dispatch("openCheatSheet", this.it.id);
  }

  compact() {
    this.dispatcher.dispatch("toggleJobCompactView", this.it.id);
  }

  /** The page opens the dialog that asks for the new job. */
  changeJob() {
    this.dispatcher.dispatch("changeJob", this.it.id);
  }

  remove() {
    this.dispatcher.dispatch("removeJob", this.it.id);
  }

  restore(ab: AbilityMap) {
    this.dispatcher.dispatch("jobAbilityRestore", ab.id);
    this.refresh();
  }

  restoreAll() {
    this.dispatcher.dispatch("jobAbilityRestoreAll", this.it.id);
    this.refresh();
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  refresh() {
    if (!this.it) {
      return;
    }
    this.compactView = this.it.isCompact;
    this.overrides = jobFilterOverrides(this.it.filter, this.keys);
    this.hiddenAbilities = this.holders.abilities.getByParentId(this.it.id).filter(t => t.hidden);
    const clock = planClock(this.it.presenter);
    this.cooldowns = cooldownUsesOfJob(this.holders, this.it.id).map(u => {
      const ability = this.holders.abilities.get(u.abilityId);
      return {
        id: u.abilityId,
        name: ability.translated || ability.ability.name,
        icon: ability.ability.icon,
        used: u.used,
        possible: u.possible,
        drifted: u.drifted.map(d => ({ ...d, time: clock.offset(this.holders.itemUsages.get(d.usageId)?.offset ?? "") })),
      };
    });
  }

  /** Selects the use a drift is about. */
  selectUse(usageId: string) {
    this.dispatcher.dispatch("abilityClick", usageId);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
