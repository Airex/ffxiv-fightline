import { AddDowntimeCommand } from "../commands/AddDowntimeCommand";
import { ChangeDowntimeCheckpointCommand } from "../commands/ChangeDowntimeCheckpointCommand";
import { ChangeDowntimeColorCommand } from "../commands/ChangeDowntimeColorCommand";
import { ChangeDowntimeCommand } from "../commands/ChangeDowntimeCommand";
import { ChangeDowntimeCommentCommand } from "../commands/ChangeDowntimeCommentCommand";
import { RemoveDownTimeCommand } from "../commands/RemoveDownTimeCommand";
import { BossDownTimeMap } from "../Maps";
import * as M from "../Models";
import { PlanContext } from "./PlanContext";

/** The boss's downtimes (phases) of the plan, each change one step to undo. */
export class DowntimeEditor {
  constructor(private readonly ctx: PlanContext) {}

  addDownTime(
    window: { start: Date; startId: string; end: Date; endId: string },
    color: string,
    comment: string = ""
  ): void {
    this.ctx.history.execute(
      new AddDowntimeCommand(this.ctx.idgen.getNextId(M.EntryType.BossDownTime), window, color, comment)
    );
  }

  removeDownTime(id: string): void {
    this.ctx.history.execute(new RemoveDownTimeCommand(id));
  }

  setDownTimeColor(id: string, color: string): void {
    this.ctx.history.execute(new ChangeDowntimeColorCommand(id, color));
  }

  setDownTimeComment(id: string, comment: string): void {
    this.ctx.history.execute(new ChangeDowntimeCommentCommand(id, comment));
  }

  /** Turns "Checkpoint when this phase ends" on or off. */
  setDownTimeCheckpoint(id: string, checkpoint: boolean): void {
    this.ctx.history.execute(new ChangeDowntimeCheckpointCommand(id, checkpoint));
  }

  /** A marker of a downtime was dragged: `id` is the id of its start or its end marker. */
  notifyTimeChanged(id: string, date: Date): void {
    const map = this.ctx.holders.bossDownTime.getById(id);
    if (map) {
      let start = map.start;
      let end = map.end;
      if (map.startId === id) {
        start = date;
      } else {
        end = date;
      }
      this.ctx.history.execute(new ChangeDowntimeCommand(map.id, start as Date, end as Date));
    }
  }

  getDowntimesAtTime(time: Date): BossDownTimeMap[] {
    return this.ctx.holders.bossDownTime.filter((it) => it.checkTime(time));
  }

  getBossDownTimeMarkers(): { map: BossDownTimeMap; start: Date; end: Date }[] {
    return this.ctx.holders.bossDownTime.getAll().map((it) => ({ map: it, start: it.start, end: it.end }));
  }
}
