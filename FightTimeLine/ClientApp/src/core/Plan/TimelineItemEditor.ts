import { DataItem, IdType } from "vis-timeline";
import { ChangeBossAttackCommand } from "../commands/ChangeBossAttackCommand";
import { MoveCommand } from "../commands/MoveCommand";
import { MoveStanceCommand } from "../commands/MoveStanceCommand";
import { RemoveAbilityCommand } from "../commands/RemoveAbilityCommand";
import { RemoveBossAttackCommand } from "../commands/RemoveBossAttackCommand";
import { RemoveStanceCommand } from "../commands/RemoveStanceCommand";
import { planClock } from "../Checkpoints";
import { IMoveable } from "../Holders/BaseHolder";
import { AbilityMap } from "../Maps";
import { IOverlapCheckData } from "../Maps/BaseMap";
import * as M from "../Models";
import { Utils, startOffsetConst } from "../Utils";
import { AbilityUseEditor } from "./AbilityUseEditor";
import { BossAttackEditor } from "./BossAttackEditor";
import { DerivedRows } from "./DerivedRows";
import { PartyEditor } from "./PartyEditor";
import { bossGroup, PagePoint, PlanContext } from "./PlanContext";

/**
 * What the timeline does with its items whatever they are (ability uses, stances, boss
 * attacks): deleting, moving and double-clicking them, as one step to undo each.
 */
export class TimelineItemEditor {
  constructor(
    private readonly ctx: PlanContext,
    private readonly uses: AbilityUseEditor,
    private readonly attacks: BossAttackEditor,
    private readonly party: PartyEditor,
    private readonly derived: DerivedRows
  ) {}

  /** Deletes the uses, stances and attacks among `selected`, and the follow-ups they leave alone. */
  handleDelete(selected: IdType[]): void {
    const holders = this.ctx.holders;
    const toRemove = [
      ...holders.itemUsages.getByIds(selected).map((x) => x.id),
      ...holders.stances.getByIds(selected).map((x) => x.id),
      ...holders.bossAttacks.getByIds(selected).map((x) => x.id),
    ];
    for (const r of [...toRemove, ...this.uses.followUpsToRemove(toRemove)]) {
      this.pushRemove(r, false);
    }
    this.ctx.history.evaluate();
  }

  /** How many ability and stance uses the plan has: what Clear ability uses removes. */
  get abilityUseCount(): number {
    return this.ctx.holders.itemUsages.getAll().length + this.ctx.holders.stances.getAll().length;
  }

  /** Removes every ability and stance use, as one step to undo. Jobs, attacks and phases stay. */
  clearAbilityUses(): number {
    const holders = this.ctx.holders;
    const ids = [...holders.itemUsages.getAll().map((u) => u.id), ...holders.stances.getAll().map((s) => s.id)];
    if (ids.length) {
      this.handleDelete(ids);
    }
    return ids.length;
  }

  /** Removes every use of the ability row `group`. */
  clearAbility(group: string): void {
    const map = this.ctx.holders.abilities.get(group);
    if (map) {
      const abs = this.ctx.holders.itemUsages.getByAbility(group);
      this.handleDelete(abs.map((a) => a.id));
      this.derived.updateBuffHeatmap(this.ctx.presenter.view.buffmap, map.ability);
    }
  }

  /** The timeline moved these items: each takes its new place, all as one step to undo. */
  notifyMove(items: DataItem[]): void {
    const { idgen, history } = this.ctx;
    items.forEach((item) => {
      if (idgen.isAbilityUsage(item.id)) {
        history.push(new MoveCommand(item.id.toString(), item.start as Date));
      } else if (idgen.isStanceUsage(item.id)) {
        history.push(new MoveStanceCommand(item.id.toString(), item.start as Date, item.end as Date));
      } else if (idgen.isBossAttack(item.id)) {
        history.push(
          new ChangeBossAttackCommand(item.id.toString(), { offset: Utils.formatTime(new Date(item.start)) }, false)
        );
      }
    });
    history.evaluate();
  }

  /** Moves the selected items `delta` seconds, those that can move there. */
  moveSelection(delta: number, selection: string[]): void {
    if (!selection || !selection.length) {
      return;
    }
    const holders = this.ctx.holders;
    const toMove: (IMoveable & { id: string; start: Date; ability?: AbilityMap; end?: Date })[] = [
      ...holders.itemUsages.getByIds(selection),
      ...holders.stances.getByIds(selection),
      ...holders.bossAttacks.getByIds(selection),
    ];

    const moved: DataItem[] = [];
    for (const r of toMove) {
      const newDate = new Date((new Date(r.start).valueOf() as number) + delta * 1000);
      const newDateEnd = r.end && new Date((new Date(r.end).valueOf() as number) + delta * 1000);
      const item = {
        id: r.id,
        start: newDate,
        end: newDateEnd,
        group: r.ability && r.ability.id,
        content: null,
      } as DataItem;
      // the commands built by notifyMove do the move: moving here as well
      // would make them record the new position as the one to undo to
      if (this.canMove(item, selection)) {
        moved.push(item);
      }
    }
    if (moved.length) {
      this.notifyMove(moved);
    }
  }

  canMove(item: DataItem, selection: string[]): boolean {
    const holders = this.ctx.holders;
    const overlapCheckData: IOverlapCheckData = {
      holders,
      itemUsageId: item.id.toString(),
      jobAbilityId: item.group,
      start: new Date(item.start),
      end: new Date(item.end),
      globalStart: new Date(startOffsetConst),
      selectionRegistry: selection,
    };

    switch (this.ctx.idgen.getEntryType(item.id)) {
      case M.EntryType.AbilityUsage:
        return holders.itemUsages.get(overlapCheckData.itemUsageId).canMove(overlapCheckData);
      case M.EntryType.BossAttack:
        return holders.bossAttacks.get(overlapCheckData.itemUsageId).canMove(overlapCheckData);
    }
    return false;
  }

  /** Puts the boss attack where it is dragged, while it is dragged: not a command. */
  moveBossAttack(item: DataItem): void {
    this.ctx.holders.bossAttacks.sync(item.id.toString(), new Date(item.start));
  }

  /**
   * A double click on the timeline: on a boss attack, edits it; on the boss row, adds an
   * attack; on an ability row, adds a use; on a tank's row, makes it the first boss target.
   * `point` is where the pointer was: the quick add box for the attack opens there.
   */
  notifyDoubleClick(itemId: string, group: string, time: Date, point?: PagePoint): void {
    if (itemId !== undefined && itemId !== null) {
      if (this.ctx.idgen.isBossAttack(itemId)) {
        this.attacks.updateBossAttack(itemId);
      }
      return;
    }

    if (!time) {
      return;
    }
    time.setMilliseconds(0);

    if (group === bossGroup || !group) {
      this.attacks.newBossAttack(time, undefined, point);
      return;
    }
    const map = this.ctx.holders.abilities.get(group);
    if (map) {
      this.uses.addClassAbility(null, map, time, false);
      return;
    }
    const job = this.ctx.holders.jobs.get(group);
    if (job !== undefined) {
      this.party.switchInitialBossTarget(job, true);
    }
  }

  /** The time shown while an item is dragged: a stance's start and end, a use's or an attack's start. */
  tooltipOnItemUpdateTime(item: DataItem): string {
    const idgen = this.ctx.idgen;
    const clock = planClock(this.ctx.presenter);
    if (idgen.isStanceUsage(item.id)) {
      return clock.at(item.start as Date) + " - " + clock.end(item.end as Date);
    }
    if (!idgen.isAbilityUsage(item.id) && !idgen.isBossAttack(item.id)) {
      return undefined;
    }
    return clock.at(item.start as Date);
  }

  isJobGroup(group: string): boolean {
    return !!this.ctx.holders.jobs.get(group);
  }

  /** The maps of the items with these ids, of any kind. */
  getItems(items: any[]): any[] {
    const holders = this.ctx.holders;
    return [
      ...holders.bossAttacks.getByIds(items),
      ...holders.itemUsages.getByIds(items),
      ...holders.stances.getByIds(items),
      ...holders.jobs.getByIds(items),
      ...holders.abilities.getByIds(items),
      ...holders.bossDownTime.getByIds(items),
    ];
  }

  private pushRemove(id: string, updateAttacks?: boolean): void {
    const { idgen, history } = this.ctx;
    if (idgen.isAbilityUsage(id)) {
      history.push(new RemoveAbilityCommand(id, updateAttacks));
    } else if (idgen.isStanceUsage(id)) {
      history.push(new RemoveStanceCommand(id, updateAttacks));
    } else if (idgen.isBossAttack(id)) {
      history.push(new RemoveBossAttackCommand(id, updateAttacks));
    }
  }
}
