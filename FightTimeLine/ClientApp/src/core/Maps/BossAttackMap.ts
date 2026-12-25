import { DataItem } from "vis-timeline";
import { BaseMap, IOverlapCheckData } from "./BaseMap";
import { Utils } from "../Utils";
import * as Models from "../Models";
import { IForSidePanel, IMoveable } from "../Holders/BaseHolder";
import * as _ from "lodash";
import { planClock } from "../Checkpoints";
import { AttackHit, HIT_PATTERNS, hitOf } from "../HitPattern";

export interface IBossAttackMapData {
  vertical?: boolean;
  attack?: Models.IBossAbility;
  /** The players the attack kills, when View → Lethal attacks marks it. Never saved. */
  lethal?: string[];
}

export class BossAttackMap extends BaseMap<string, DataItem, IBossAttackMapData> implements IMoveable, IForSidePanel {
  sidePanelComponentName = "bossAbility";

  public visible = true;

  onDataUpdate(data: IBossAttackMapData, originalData?: IBossAttackMapData): void {
    // applyData merges arrays index by index, so tags are replaced as a whole,
    // but only when the patch carries them: a move patch holds just the offset.
    // The copy keeps attacks updated together from sharing one array.
    if (originalData?.attack?.tags !== undefined) {
      this.attack.tags = originalData.attack.tags && [...originalData.attack.tags];
    }
    // the same for the players and groups the attack hits
    if (originalData?.attack?.hitTargets !== undefined) {
      this.attack.hitTargets = originalData.attack.hitTargets && [...originalData.attack.hitTargets];
    }
    this.setItem(this.createBossAttack(this.id, data.attack, data.vertical, data.lethal));
  }

  /**
   * Marks the attack as one that kills these players, or unmarks it with none.
   * Set here, not merged: applyData would keep the names of a longer list.
   * @returns whether the item changed
   */
  setLethal(names: string[]): boolean {
    const next = names.length ? [...names] : undefined;
    if ((this.data.lethal || []).join("\n") === (next || []).join("\n")) {
      return false;
    }
    this.data.lethal = next;
    this.onDataUpdate(this.data);
    return true;
  }

  /**
   * Replaces the attack as a whole. applyData merges into the current attack
   * and so cannot drop a key (pinned, color...) the restored attack lacks.
   */
  restoreAttack(attack: Models.IBossAbility): void {
    this.data.attack = attack;
    this.onDataUpdate(this.data);
  }

  constructor(presenter: Models.IPresenterData, id: string, data: IBossAttackMapData) {
    super(presenter, id);
    this.applyData(data);
  }

  get start(): Date {
    return this.item.start as Date;
  }

  get offset(): string {
    return Utils.formatTime(this.start);
  }

  get startAsNumber(): number {
    return this.start.valueOf() as number;
  }

  get attack(): Models.IBossAbility {
    return this.data.attack;
  }

  get type(): Models.DamageType{
    return this.attack.type;
  }

  get pinned(): boolean {
    return !!this.attack.pinned;
  }

  get fromFFLogs(): boolean {
    return !!this.attack.fflogsAttackSource;
  }

  get damageValue(): number | undefined {
    return this.attack.rawDamage;
  }

  get fflogsDataString() {
    return JSON.stringify(this.data.attack.fflogsData);
  }

  /**
   * Whether the attack shows when imported attacks are timed from `source`. A filter saved without a
   * source is read as the filter panel shows it: timed from damage.
   */
  public isForFfLogs(source: string | undefined){
    return (this.attack.fflogsAttackSource === undefined
      || (source || "damage") === this.attack.fflogsAttackSource
      || this.pinned)
  }



  createBossAttack(id: string, attack: Models.IBossAbility, vertical: boolean, lethal?: string[]): DataItem {
    const cls = { bossAttack: true, vertical, lethal: !!lethal?.length };
    // the dot before the name: its damage type (the default, as before), its hit pattern, or none
    // (every class is set either way: the item keeps the classes it had before)
    const colorBy = this.presenter?.view?.attackColorBy || "damageType";
    const pattern = hitOf(attack).pattern;
    cls["colorBy-hitPattern"] = colorBy === "hitPattern";
    cls["colorBy-none"] = colorBy === "none";
    HIT_PATTERNS.forEach((p) => {
      cls["hit-" + p] = colorBy === "hitPattern" && pattern === p;
    });
    Object.keys(Models.DamageType).forEach((value) => {
      cls[value] = attack.type === Models.DamageType[value];
    });

    ["red", "blue", "pink", "purple", "green", "orange", "silver"].forEach(c => {
      cls[c] = attack.color === c;
    });

    return  {
      id,
      content: this.createBossAttackElement(attack),
      start: Utils.getDateFromOffset(attack.offset),
      group: "boss",
      type: "box",
      className: this.buildClass(cls),
      selectable: true,
      // comes from saved data and is rendered as HTML
      title: Utils.escapeHtml(planClock(this.presenter).offset(attack.offset)) +
        (lethal?.length ? "<br>☠ " + lethal.map((n) => Utils.escapeHtml(n)).join(", ") : "")
    } as DataItem;
  }

  private createBossAttackElement(ability: Models.IBossAbility): string {
    return "<div><div class='marker'></div><div class='name'>" +
      Utils.escapeHtml(ability.name) +
      "</div></div>";
  }

  move(delta: number): boolean {
    const newDate = new Date(this.startAsNumber + delta * 1000);
    this.applyData({ attack: { offset: Utils.formatTime(newDate) } });
    return true;
  }

  /** Who the attack hits: its hit pattern, or for an older attack what its tags say. */
  public get hit(): AttackHit {
    return hitOf(this.attack);
  }

  /** The attack hits the boss's target, as a tank buster does. */
  public get isTankBuster(): boolean {
    const hit = this.hit;
    return hit.pattern !== "raidwide" && hit.targets.includes("@target");
  }

  /** The players it hits share the damage. */
  public get isShareDamage(): boolean {
    return this.hit.pattern === "stack";
  }

  canMove(overlapData: IOverlapCheckData): boolean {
    return overlapData.start >= overlapData.globalStart;
  }
}

