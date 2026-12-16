import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { GearLine, GearPickerComponent, PickedGear } from "../../../components/gearPicker/gearPicker.component";
import { editedGear, rotationStatsOf, sameGear } from "../../../core/GearSet";
import type { Translation } from "../../../core/Models";
import { gcdTime } from "../../../core/Rotation/formulas";
import { PartyBuffSetting, RotationJob, RotationSettings, RotationStats } from "../../../core/Rotation/model";
import { buffsOfJob, defOf, partyBuff, partyBuffsFor, withoutOwnBuffs } from "../../../core/Rotation/partyBuffs";
import { MAX_FIGHT, MIN_FIGHT } from "../../../core/Rotation/storage";
import { CustomScrollDirective } from "../../../helpers/customScroll.directive";
import { clock, effectParts } from "../rotation.view";

/** A buff switched on or off; "on" is not stored. */
export function switched(buff: PartyBuffSetting): PartyBuffSetting {
  const { off, ...rest } = buff;
  return off ? rest : { ...rest, off: true };
}

/** The level the planner works at: its formulas and potencies are of this level. */
export const ROTATION_LEVEL = 100;

/** A stat field of the form. */
interface StatField {
  key: keyof RotationStats;
  label: string;
}

/** A job of the party: its icon, and whether its buffs are in the rotation. */
export interface PartyJob {
  job: string;
  icon?: string;
}

/**
 * The settings of a rotation: the fight, the player's stats and the party's buffs.
 * It changes nothing itself: each edit goes to the page, which makes it a step of its undo history.
 */
@Component({
  selector: "rotation-settings",
  templateUrl: "./settings.component.html",
  styleUrls: ["../../fightline/toolbar-panel.css", "./settings.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, CustomScrollDirective, GearPickerComponent],
})
export class RotationSettingsComponent {
  @Input() job: RotationJob;
  @Input() settings: RotationSettings;
  @Input() lang = "en";
  /** The jobs that can be in the party, with their icons. */
  @Input() partyJobs: PartyJob[] = [];
  /** Names and icons of the party's buffs. */
  @Input() buffName: (key: string) => { name: Translation; icon?: string };
  @Output() changed = new EventEmitter<Partial<RotationSettings>>();

  readonly minFight = MIN_FIGHT;
  readonly maxFight = MAX_FIGHT;
  readonly level = ROTATION_LEVEL;

  get stats(): StatField[] {
    const fields: StatField[] = [
      { key: "weaponDamage", label: "component.job.stat.weaponDamage" },
      { key: "mainStat", label: `rotation.settings.stat.${this.job.def.mainStat}` },
      { key: "criticalHit", label: "component.job.stat.criticalHit" },
      { key: "determination", label: "component.job.stat.determination" },
      { key: "directHit", label: "component.job.stat.directHit" },
      { key: "speed", label: this.job.def.speed === "sks" ? "rotation.settings.skillSpeed" : "rotation.settings.spellSpeed" },
    ];
    if (this.job.def.role === "tank") {
      fields.push({ key: "tenacity", label: "component.job.stat.tenacity" });
    }
    return fields;
  }

  /** The global cooldown the speed gives. */
  get gcd(): string {
    return gcdTime(2.5, this.settings.stats.speed, this.job?.def.haste || 0).toFixed(2);
  }

  get fightClock(): string {
    return clock(this.settings.fight);
  }

  name(translation: Translation | undefined): string {
    return translation ? translation[this.lang as keyof Translation] || translation.en : "";
  }

  private number(event: Event, fallback: number): number {
    const value = Number((event.target as HTMLInputElement).value);
    return Number.isFinite(value) ? value : fallback;
  }

  setFight(event: Event): void {
    this.changed.emit({ fight: Math.min(MAX_FIGHT, Math.max(MIN_FIGHT, Math.round(this.number(event, this.settings.fight)))) });
  }

  setTargets(event: Event): void {
    this.changed.emit({ targets: Math.min(20, Math.max(1, Math.round(this.number(event, 1)))) });
  }

  setLock(event: Event): void {
    this.changed.emit({ lock: Math.min(1.5, Math.max(0.3, this.number(event, this.settings.lock))) });
  }

  setStat(key: keyof RotationStats, event: Event): void {
    const value = Math.min(99999, Math.max(0, Math.round(this.number(event, this.settings.stats[key]))));
    const stats = { ...this.settings.stats, [key]: value };
    // no longer what the gear set gave
    const edited = this.settings.gear && value !== this.settings.stats[key];
    this.changed.emit(edited ? { stats, gear: editedGear(this.settings.gear) } : { stats });
  }

  /** The global cooldown a gear set gives, as the list of sets shows it. */
  readonly gearLine: GearLine = (set) => {
    const { speed } = rotationStatsOf(set, this.job.def, this.settings.stats);
    return { key: "rotation.settings.gcd", params: { seconds: gcdTime(2.5, speed, this.job.def.haste || 0).toFixed(2) } };
  };

  /** The stats of a gear set, and where they came from, as one change. The same ones again are none. */
  setGear({ set, source }: PickedGear): void {
    const stats = rotationStatsOf(set, this.job.def, this.settings.stats);
    if (!sameGear(source, this.settings.gear) || JSON.stringify(stats) !== JSON.stringify(this.settings.stats)) {
      this.changed.emit({ stats, gear: source });
    }
  }

  togglePartyBonus(): void {
    this.changed.emit({ partyBonus: !this.settings.partyBonus });
  }

  setPotion(event: Event): void {
    this.changed.emit({ potion: Number((event.target as HTMLSelectElement).value) });
  }

  // ---- party

  inParty(job: string): boolean {
    return this.settings.party.some((b) => partyBuff(b.buff)?.job === job);
  }

  hasBuffs(job: string): boolean {
    return partyBuffsFor(this.job).some((b) => b.job === job);
  }

  /** Adds a job's buffs at their usual times, or takes them out. */
  toggleJob(job: string): void {
    const party = this.inParty(job)
      ? this.settings.party.filter((b) => partyBuff(b.buff)?.job !== job)
      : [...this.settings.party, ...withoutOwnBuffs(this.job, buffsOfJob(job))];
    this.changed.emit({ party });
  }

  /** What a buff does, from its numbers, as texts to translate. */
  effect(buff: PartyBuffSetting): { key: string; params: Record<string, number> }[] {
    return effectParts(defOf(buff), this.job.def.melee);
  }

  toggleBuff(buff: PartyBuffSetting): void {
    this.changed.emit({ party: this.settings.party.map((b) => (b === buff ? switched(b) : b)) });
  }

  setFirst(buff: PartyBuffSetting, event: Event): void {
    const first = Math.min(this.settings.fight, Math.max(0, Math.round(this.number(event, buff.first) * 10) / 10));
    this.changed.emit({ party: this.settings.party.map((b) => (b === buff ? { ...b, first } : b)) });
  }

  // ---- downtime

  addDowntime(): void {
    const last = this.settings.downtime[this.settings.downtime.length - 1];
    const from = Math.min(this.settings.fight - 10, last ? last[1] + 60 : 120);
    this.changed.emit({ downtime: [...this.settings.downtime, [Math.max(0, from), Math.max(0, from) + 20]] });
  }

  setDowntime(index: number, end: 0 | 1, event: Event): void {
    const value = Math.min(this.settings.fight, Math.max(0, this.number(event, this.settings.downtime[index][end])));
    this.changed.emit({
      downtime: this.settings.downtime.map((d, i) => (i === index ? (end === 0 ? [value, Math.max(d[1], value + 1)] : [Math.min(d[0], value - 1), value]) as [number, number] : d)),
    });
  }

  removeDowntime(index: number): void {
    this.changed.emit({ downtime: this.settings.downtime.filter((_, i) => i !== index) });
  }
}
