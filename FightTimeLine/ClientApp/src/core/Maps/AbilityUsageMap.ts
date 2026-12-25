import { DataItem } from "vis-timeline";
import { BaseMap, IOverlapCheckData } from "./BaseMap";
import { IMoveable, IForSidePanel } from "../Holders/BaseHolder";
import { Utils } from "../Utils";
import * as Models from "../Models";
import { AbilityMap } from "./AbilityMap";
import { calculateDuration } from "../Durations/functions";
import { nextCheckpoint, planClock, resetsOf } from "../Checkpoints";

/**
 * Before the time a use is ended by hand, in its tooltip: the stop sign as a plain glyph (the
 * selector after it keeps a browser from drawing a colour emoji).
 */
export const ENDED_BY_HAND_SIGN = "\u23F9\uFE0E";

export interface IAbilityUsageMapData {
  start?: Date;
  ogcdAsPoints?: boolean;
  loaded?: boolean;
  showLoaded?: boolean;
  cooldown?: number;
}

export class AbilityUsageMap
  extends BaseMap<string, DataItem, IAbilityUsageMapData>
  implements IMoveable, IForSidePanel
{
  constructor(
    presenter: Models.IPresenterData,
    id: string,
    ability: AbilityMap,
    settings: Models.ISettingData[],
    data: IAbilityUsageMapData
  ) {
    super(presenter, id);
    this.ability = ability;
    this.settings = settings;

    this.applyData(
      Object.assign(
        { ogcdAsPoints: false, loaded: false, showLoaded: false },
        data
      )
    );
  }

  get start(): Date {
    return this.item.start as Date;
  }

  get offset(): string {
    return Utils.formatTime(this.item.start as Date);
  }

  get end(): Date {
    return this.item.end as Date;
  }

  get startAsNumber(): number {
    return this.item.start.valueOf() as number;
  }

  get endAsNumber(): number {
    return this.item.end.valueOf() as number;
  }

  get loaded(): boolean {
    return this.data.loaded;
  }

  get hasNote(): boolean {
    return !!this.getSettingData("note")?.value;
  }

  get target(): string {
    return this.getSettingData("target")?.value || this.ability.job.id;
  }

  sidePanelComponentName = "ability";

  ability: AbilityMap;
  settings: Models.ISettingData[];
  /** How long the use is without a checkpoint, in ms: the longer of recast and full duration. */
  private fullLength: number;

  /**
   * The seconds after which the player ends the effect by hand, from the setting Ends after.
   * Undefined for a use that runs its full time: nothing is set, or not less than that time, or
   * the ability has no such setting.
   */
  get endsAfter(): number | undefined {
    const value: unknown = this.getSettingData(Models.SettingsEnum.EndsAfter)?.value;
    return typeof value === "number" &&
      value >= 1 &&
      !!this.getSetting(Models.SettingsEnum.EndsAfter) &&
      value < calculateDuration(this.ability.ability)
      ? value
      : undefined;
  }

  /** How long the effect of this use lasts, in seconds: its full time, or less when it is ended by hand. */
  get calculatedDuration(): number {
    return this.endsAfter ?? calculateDuration(this.ability.ability);
  }

  /** How long the status lasts in this use, in seconds. */
  durationOf(status: Models.IAbilityStatus): number {
    const endsAfter = this.endsAfter;
    return endsAfter === undefined ? status.duration : Math.min(status.duration, endsAfter);
  }

  /**
   * The checkpoint that ends the use: its recast is back there, and its statuses are gone.
   * Undefined without one after it, and for Medicine, which runs on.
   */
  get resetAt(): number | undefined {
    return this.resetAfter(this.start);
  }

  private resetAfter(start: Date): number | undefined {
    return nextCheckpoint(resetsOf(this.presenter?.checkpoints?.() ?? [], this.ability.ability), start);
  }

  onDataUpdate(data: IAbilityUsageMapData): void {
    this.setItem(this.createAbilityUsage(this.id, this.ability, data));
  }

  getSettingData(name: string): Models.ISettingData {
    return (
      this.settings &&
      this.settings.find &&
      this.settings.find((it) => it.name === name)
    );
  }

  getSetting(name: string): Models.IAbilitySetting {
    return (
      this.ability.ability.settings &&
      this.ability.ability.settings.find((it) => it.name === name)
    );
  }

  checkCoversDate(date: Date, offset?: number): boolean {
    return (
      this.start <= date &&
      new Date(
        this.startAsNumber + (offset ?? this.calculatedDuration * 1000)
      ) >= date &&
      !this.endedBy(date)
    );
  }

  /** Whether a checkpoint after the use has come by then: at the checkpoint itself the use is over. */
  private endedBy(date: Date): boolean {
    const reset = this.resetAt;
    return reset !== undefined && date.valueOf() >= reset;
  }

  createAbilityUsage(
    id: string,
    ability: AbilityMap,
    data: IAbilityUsageMapData
  ): DataItem {
    const start = data.start;
    const cd = data.cooldown || ability.ability.cooldown;
    const duration = calculateDuration(ability.ability);
    this.fullLength = Math.max(cd, duration) * 1000;
    // a checkpoint gives the recast back and ends the statuses: the bar ends there
    const end = new Date(
      Math.min((start.valueOf() as number) + this.fullLength, this.resetAfter(start) ?? Infinity)
    );
    const clock = planClock(this.presenter);

    let title = `<div><img class='tooltipAbilityIcon' src='${
      ability.ability.icon
    }'/><span>${clock.at(start)} - ${clock.end(end)}</span><span></span></div>`;
    const note = this.getSettingData("note");
    if (note && note.value) {
      // the note is user text and the tooltip is rendered as HTML
      title += `<div>${Utils.escapeHtml(note.value)}</div>`;
    }

    const endsAt = start.valueOf() + (this.endsAfter ?? Infinity) * 1000;
    // without words, a map has no translations; not when a checkpoint ends the use first
    if (endsAt < end.valueOf()) {
      title += `<div>${ENDED_BY_HAND_SIGN} ${clock.at(endsAt)}</div>`;
    }

    const ogcdPoint = data.ogcdAsPoints && !ability.isDef;

    const item = {
      id,
      start,
      end,
      title,
      group: ability.id,
      className: this.buildClass({
        ability: true,
        compact:
          ability.isCompact ||
          ability.job.isCompact ||
          this.presenter.view.compactView,
        loaded: data.showLoaded && data.loaded,
      }),
      content: "",
      subgroup: "sg" + ability.id,
      selectable: true,
      type: ogcdPoint ? "point" : "range",
    } as DataItem;

    (item as any).limitSize = false;
    return item;
  }

  move(delta: number): boolean {
    const newDate = new Date(this.startAsNumber + delta * 1000);
    this.applyData({ start: newDate });
    return true;
  }

  canMove(overlapData: IOverlapCheckData): boolean {
    // a move keeps the length of the item, which is the longer of cooldown and duration
    const doNotAllowResize =
      overlapData.end.valueOf() - overlapData.start.valueOf() ===
      this.endAsNumber - this.startAsNumber;
    const diff = new Date(
      overlapData.globalStart.valueOf() -
        (this.ability.ability.requiresBossTarget ? 0 : 1) * 30 * 1000
    );
    const windowStartCheck = overlapData.start >= diff;
    const overlapCheck = this.ability.ability.overlapStrategy.check({
      ...overlapData,
      // the item can be cut short by a checkpoint it is moved away from
      end: new Date(overlapData.start.valueOf() + this.fullLength),
      ability: this.ability.ability,
    });

    return doNotAllowResize && windowStartCheck && !overlapCheck;
  }

  getActiveStatusesAtTime(
    time: Date,
    predicate?: (ab: AbilityMap, st: Models.IAbilityStatus) => boolean
  ): Models.IStatusSnapshot[] {
    const statuses = this.ability?.ability?.statuses;
    const covers = (st: Models.IAbilityStatus) => {
      const start = this.startAsNumber + (st.delay || 0) * 1000;
      // ended by hand, every status ends at the same moment, a delayed one too
      const end = Math.min(
        start + (st.duration || 0) * 1000,
        this.startAsNumber + (this.endsAfter ?? Infinity) * 1000
      );
      return start <= time.getTime() && end >= time.getTime() && !this.endedBy(time);
    };
    const activeStatuses = statuses?.filter(
      (st) => (!predicate || predicate(this.ability, st)) && covers(st)
    );
    return (
      activeStatuses?.map((st) => ({
        start: this.start,
        source: this,
        target: this.target,
        status: st,
      })) || []
    );
  }
}
