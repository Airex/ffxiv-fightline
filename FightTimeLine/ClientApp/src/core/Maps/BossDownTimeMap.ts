import { DataItem } from "vis-timeline";
import { BaseMap } from "./BaseMap";
import { Utils } from "../Utils";
import * as BaseHolder from "../Holders/BaseHolder";
import { IPresenterData } from "../Models";

export interface IBossDownTimeMapData {
  start?: Date;
  end?: Date;
  color?: string;
  comment?: string;
  /** The fight restarts when the phase ends (core/Checkpoints). */
  checkpoint?: boolean;
}

export class BossDownTimeMap extends BaseMap<string, DataItem, IBossDownTimeMapData> implements BaseHolder.IForSidePanel {

  get start(): Date {
    return this.data.start as Date;
  }

  get end(): Date {
    return this.data.end as Date;
  }

  set start(v: Date) {
    this.data.start = v;
  }

  set end(v: Date) {
    this.data.end = v;
  }

  get displayName(): string {
    return Utils.formatTime(this.start) + "-" + Utils.formatTime(this.end);
  }

  constructor(presenter: IPresenterData, id: string, startId: string, endId: string, data: IBossDownTimeMapData) {
    super(presenter, id);
    this.startId = startId;
    this.endId = endId;
    this.applyData(data);
  }

  get color(): string {
    return this.data.color;
  }

  get comment() {
    return this.data.comment;
  }

  get checkpoint(): boolean {
    return !!this.data.checkpoint;
  }
  sidePanelComponentName = "downtime";

  startId: string;
  endId: string;

  onDataUpdate(data: IBossDownTimeMapData): void {
    this.setItem(this.createDownTime(this.id, data.start, data.end, data.color));
  }

  createDownTime(id: string, start: Date, end: Date, color: string): DataItem {
    return {
      start: start < end ? start : end,
      end: end < start ? start : end,
      id,
      // the comment is user text and the content is rendered as HTML
      content: Utils.escapeHtml(this.data.comment || ""),
      type: "background",
      style: "background-color:" + color,
      className: "downtime"
    };
  }

  checkTime(time: Date): boolean {
    return time >= (this.start < this.end ? this.start : this.end) && time <= (this.start > this.end ? this.start : this.end);
  }
}
