import * as _ from "lodash";
import { AddBatchAttacksCommand } from "../commands/AddBatchAttacksCommand";
import { AddBossAttackCommand } from "../commands/AddBossAttackCommand";
import { ChangeBossAttackCommand } from "../commands/ChangeBossAttackCommand";
import { AttackHit, sameHit, withHit } from "../HitPattern";
import * as M from "../Models";
import { timeForNewAttack } from "../TableActions";
import { Utils, startOffsetConst } from "../Utils";
import { PagePoint, PlanContext } from "./PlanContext";

/** Where copied boss attacks are kept in the browser, for every plan. */
const clipboardKey = "copypaste";

/** The boss attacks of the plan: adding, changing and copying them, each as one step to undo. */
export class BossAttackEditor {
  constructor(private readonly ctx: PlanContext) {}

  addBossAttack(id: string, bossAbility: M.IBossAbility): void {
    this.ctx.history.execute(
      new AddBossAttackCommand(id || this.ctx.idgen.getNextId(M.EntryType.BossAttack), bossAbility)
    );
  }

  /**
   * Opens the quick add box for a new boss attack, at `point` of the page when there is one,
   * and adds what it returns, as one step to undo. The attack starts at `time`; without one,
   * 10 seconds after the last attack, or at the pull. Nothing opens for a time before the
   * pull. `added` gets the id of the new attack.
   */
  newBossAttack(time?: Date, added?: (id: string) => void, point?: PagePoint): void {
    const at = new Date(time ?? timeForNewAttack(this.ctx.holders));
    at.setMilliseconds(0);
    if (at < new Date(startOffsetConst)) {
      return;
    }
    this.ctx.dialogs.newBossAttack(Utils.formatTime(at), point, (attack) => {
      if (attack) {
        const id = this.ctx.idgen.getNextId(M.EntryType.BossAttack);
        this.addBossAttack(id, attack);
        added?.(id);
      }
    });
  }

  /** Opens the dialog of the attack and puts what it returns in its place. */
  updateBossAttack(itemid: string): void {
    const map = this.ctx.holders.bossAttacks.get(itemid);
    this.ctx.dialogs.openBossAttackAddDialog(Utils.clone<M.IBossAbility>(map.attack), (result) => {
      if (result) {
        this.ctx.history.execute(new ChangeBossAttackCommand(itemid, result.data, result.updateAllWithSameName));
        this.ctx.holders.bossAttacks.applyFilter(this.ctx.presenter.filter.attacks);
      }
    });
  }

  toggleBossAttackPin(id: string): void {
    const att = this.ctx.holders.bossAttacks.get(id);
    if (!att) {
      return;
    }
    const data = { ...att.attack, pinned: !att.attack.pinned };
    this.ctx.history.execute(new ChangeBossAttackCommand(id, data, false));
    this.ctx.holders.bossAttacks.applyFilter(this.ctx.presenter.filter.attacks);
  }

  /** Who the attack hits, as one undoable change of the attack; its tags are set to match. */
  setAttackHit(attackId: string, hit: AttackHit): void {
    const attack = this.ctx.holders.bossAttacks.get(attackId);
    if (!attack || sameHit(attack.hit, hit)) {
      return;
    }
    this.ctx.history.execute(new ChangeBossAttackCommand(attackId, withHit(attack.attack, hit), false, true));
  }

  /** Whether the player is healed before the attack, as one undoable change of the attack. */
  setNotHealed(attackId: string, jobIds: string[], notHealed: boolean): void {
    const attack = this.ctx.holders.bossAttacks.get(attackId);
    if (!attack) {
      return;
    }
    const current = attack.attack.notHealed || [];
    const next = notHealed
      ? current.concat(jobIds.filter((id, i) => !current.includes(id) && jobIds.indexOf(id) === i))
      : current.filter((id) => !jobIds.includes(id));
    if (next.length === current.length && next.every((id, i) => id === current[i])) {
      return;
    }
    // the attack is replaced: merged into it, a shorter list would keep the old names
    const { notHealed: _notHealed, ...rest } = attack.attack;
    this.ctx.history.execute(
      new ChangeBossAttackCommand(attackId, next.length ? { ...rest, notHealed: next } : rest, false, true)
    );
  }

  getLatestBossAttackTime(): Date | null {
    const filtered = this.ctx.holders.bossAttacks.getAll();
    if (filtered.length === 0) {
      return null;
    }
    return filtered.reduce((a, b) => (a.start < b.start ? b : a)).start as Date;
  }

  /** Copies the attacks to the browser, where every plan can paste them. */
  copy(ids: string[]): void {
    const ba = this.ctx.holders.bossAttacks.getByIds(ids).map((t) => Utils.clone(t.attack));
    localStorage.setItem(clipboardKey, JSON.stringify(ba));
  }

  /** How many boss attacks are copied and can be pasted. They are kept in the browser, for every plan. */
  get copiedAttacks(): number {
    try {
      const copied = JSON.parse(localStorage.getItem(clipboardKey) || "null");
      return Array.isArray(copied) ? copied.length : 0;
    } catch {
      return 0;
    }
  }

  /** Adds the copied attacks with the first at `time` and the others as far from it as they were. */
  paste(time: any): void {
    const containerString = localStorage.getItem(clipboardKey);
    if (!containerString) {
      return;
    }
    const container = JSON.parse(containerString);
    if (!container) {
      return;
    }
    const copy = container as M.IBossAbility[];
    const minOffset = _.min(copy.map((c) => Utils.getDateFromOffset(c.offset).valueOf()));
    const locals = copy.map((c) => {
      const originalOffset = Utils.getDateFromOffset(c.offset).valueOf() - minOffset;
      c.offset = Utils.formatTime(new Date(time.valueOf() + originalOffset));
      return new AddBossAttackCommand(this.ctx.idgen.getNextId(M.EntryType.BossAttack), c);
    });
    this.ctx.history.execute(new AddBatchAttacksCommand(locals));
  }
}
