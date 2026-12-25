import { ChangeDetectionStrategy, Component, Inject, Input } from "@angular/core";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { TranslatePipe } from "@ngx-translate/core";
import { FixSuggestion } from "../../core/Survival/FixSuggestions";
import { hpLeftPercent } from "../../core/Survival/CloseCalls";
import { planClock } from "../../core/Checkpoints";
import { VisStorageService } from "../../services/VisStorageService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";

type Row = {
  fix: FixSuggestion;
  key: string;
  name: string;
  icon: string;
  time: string;
  percent: string;
  /** "≈4% HP left", or "<1% HP left" below 1%. */
  leftKey: string;
  targetName?: string;
  targetIcon?: string;
};

/**
 * The defensives that would each keep a player alive through the attack the player dies to;
 * a click adds the use, as Available in the attack's side panel does.
 */
@Component({
  selector: "fix-suggestions",
  templateUrl: "./fixSuggestions.component.html",
  styleUrls: ["./fixSuggestions.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NzIconDirective, TranslatePipe],
})
export class FixSuggestionsComponent {
  /** The attack the player dies to. */
  @Input({ required: true }) attackId: string;
  /** Whether the user can change the plan: without it the list only says what would help. */
  @Input() editable = true;
  rows: Row[] = [];

  constructor(
    private visStorage: VisStorageService,
    @Inject("DispatcherPayloads")
    private dispatcher: DispatcherService<DispatcherPayloads>
  ) {}

  @Input({ required: true }) set fixes(fixes: FixSuggestion[] | undefined) {
    const holders = this.visStorage.holders;
    const clock = planClock(this.visStorage.presenter);
    this.rows = (fixes || [])
      .map((fix) => {
        const ability = holders.abilities.get(fix.abilityId);
        if (!ability) {
          return undefined;
        }
        const target = fix.target ? holders.jobs.get(fix.target) : undefined;
        const percent = hpLeftPercent(fix.hpLeft, fix.maxHp);
        return {
          fix,
          key: fix.abilityId + "|" + (fix.target || ""),
          name: ability.translated || ability.ability.name,
          icon: ability.ability.icon,
          time: clock.at(fix.at),
          percent,
          leftKey: percent === "<1" ? "component.fixSuggestions.leftUnder1" : "component.fixSuggestions.left",
          targetName: target ? target.actorName || target.translated || target.job.name : undefined,
          targetIcon: target?.job?.icon,
        } as Row;
      })
      .filter(Boolean);
  }

  add(row: Row) {
    const abilityMap = this.visStorage.holders.abilities.get(row.fix.abilityId);
    if (abilityMap) {
      this.dispatcher.dispatch("availAbilityClick", { abilityMap, attackId: this.attackId, target: row.fix.target });
    }
  }
}
