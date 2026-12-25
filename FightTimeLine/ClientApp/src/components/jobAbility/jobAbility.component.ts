import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { Subscription } from "rxjs";
import * as M from "../../core/Models";
import { AbilityMap } from "../../core/Maps/AbilityMap";
import { AbilityUsageMap } from "../../core/Maps/AbilityUsageMap";
import { PlanClock, planClock } from "../../core/Checkpoints";
import { Utils } from "../../core/Utils";
import { FFXIVApiService } from "../../services/FFxivApiService";
import { VisStorageService } from "../../services/VisStorageService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { descriptionField, descriptionLines } from "../sidepanel/sidepanel.model";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSwitchComponent } from "ng-zorro-antd/switch";
import { FormsModule } from "@angular/forms";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { AreaComponent } from "../area/area.component";
import { StandInComponent } from "../standIn/standIn.component";
import { TranslatePipe } from "@ngx-translate/core";

/** The row of one ability of a job, chosen by its name on the left. */
@Component({
    selector: "job-ability",
    templateUrl: "./jobAbility.component.html",
    styleUrls: ["./jobAbility.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzTooltipDirective, ɵNzTransitionPatchDirective, NzIconDirective, NzSwitchComponent, FormsModule, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, AreaComponent, StandInComponent, TranslatePipe]
})
export class JobAbilityComponent implements OnDestroy, ISidePanelComponent {
  description: SafeHtml | undefined;
  compactView = false;
  uses: AbilityUsageMap[] = [];
  items: AbilityMap[];
  private subs = new Subscription();
  private descriptionFor: string | undefined;

  constructor(
    private visStorage: VisStorageService,
    private xivapi: FFXIVApiService,
    private sanitizer: DomSanitizer,
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams
  ) {
    this.items = this.data.items as AbilityMap[];
    this.subs.add(this.data.refresh.subscribe(() => this.refresh()));
    this.refresh();
  }

  get it(): AbilityMap {
    return this.items[0];
  }

  get ability(): M.IAbility {
    return this.it.ability;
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

  compact() {
    this.dispatcher.dispatch("toggleJobAbilityCompactView", this.it.id);
  }

  hide() {
    this.dispatcher.dispatch("hideJobAbility", this.it.id);
  }

  clear() {
    this.dispatcher.dispatch("clearJobAbility", this.it.id);
  }

  select(use: AbilityUsageMap) {
    this.dispatcher.dispatch("abilityClick", use.id);
  }

  trackById(_: number, v: { id: string }) {
    return v.id;
  }

  refresh() {
    if (!this.it) {
      return;
    }
    this.compactView = this.it.isCompact;
    this.uses = this.visStorage.holders.itemUsages
      .getByAbility(this.it.id)
      .sort((a, b) => a.startAsNumber - b.startAsNumber);
    this.loadDescription();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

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
