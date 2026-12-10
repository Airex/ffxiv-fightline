import { Component, Inject, OnDestroy, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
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

type Row = Warning & { what: "attack" | "ability" | undefined; at: number; time?: string; name?: string };

/** Every warning of the plan; one about an attack or an ability selects it. */
@Component({
    selector: "[warnings]",
    templateUrl: "./warnings.component.html",
    styleUrls: ["./warnings.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, TranslatePipe, FixSuggestionsComponent]
})
export class WarningsComponent implements OnDestroy, ISidePanelComponent {
  holders: Holders;
  warnings: Row[] = [];
  private sub: Subscription;

  constructor(
    visStorage: VisStorageService,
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
    this.warnings = (this.holders.warnings || []).map(w => this.row(w)).sort((a, b) => a.at - b.at);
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

  private row(w: Warning): Row {
    const attack = w.source ? this.holders.bossAttacks.get(w.source) : undefined;
    if (attack) {
      return { ...w, what: "attack", at: attack.startAsNumber, time: attack.offset, name: attack.attack.name };
    }
    const use = w.source ? this.holders.itemUsages.get(w.source) : undefined;
    if (use) {
      return { ...w, what: "ability", at: use.startAsNumber, time: use.offset, name: use.ability.translated };
    }
    return { ...w, what: undefined, at: Number.MAX_SAFE_INTEGER };
  }
}
