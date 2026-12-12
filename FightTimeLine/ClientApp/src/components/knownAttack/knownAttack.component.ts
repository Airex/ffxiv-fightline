import { ChangeDetectionStrategy, Component, Input } from "@angular/core";
import { NgClass } from "@angular/common";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { AttackSummary, hitLabel, KnownAttack, summaryOf } from "../../core/AttackLibrary";
import { shortAmount } from "../../core/Survival/HpBars";

/** A player of the plan, to name who an attack hits. */
export interface KnownAttackPlayer {
  id: string;
  name: string;
}

const TYPE_ICONS: Record<AttackSummary["type"], string> = {
  physical: "aim",
  magical: "fire",
  unaspected: "minus-circle",
};

/**
 * A boss attack as a list offers it: its damage type, name, who it hits, its raw damage and
 * source, and how many the plan has, or the catalog it comes from. What is beside the name
 * tells attacks with one name apart. Used by the quick add box, the name of the attack dialog
 * and the catalogs of boss attacks.
 */
@Component({
  selector: "knownAttack",
  templateUrl: "./knownAttack.component.html",
  styleUrls: ["./knownAttack.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [NgClass, NzIconDirective, TranslatePipe],
})
export class KnownAttackComponent {
  @Input() known: KnownAttack;
  @Input() players: KnownAttackPlayer[] = [];

  constructor(private translate: TranslateService) {}

  get summary(): AttackSummary {
    return summaryOf(this.known.attack);
  }

  get icon(): string {
    return TYPE_ICONS[this.summary.type];
  }

  get hit(): string {
    return hitLabel(
      this.known.attack,
      (id) => this.players.find((p) => p.id === id)?.name,
      (key, params) => this.translate.instant(key, params) as string
    );
  }

  get damage(): string | null {
    const raw = this.summary.rawDamage;
    return raw ? shortAmount(raw) : null;
  }
}
