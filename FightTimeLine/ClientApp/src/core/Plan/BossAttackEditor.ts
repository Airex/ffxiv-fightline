import * as _ from "lodash";
import { AddBatchAttacksCommand } from "../commands/AddBatchAttacksCommand";
import { AddBossAttackCommand } from "../commands/AddBossAttackCommand";
import { ChangeBossAttackCommand } from "../commands/ChangeBossAttackCommand";
import { SetSequenceCommand } from "../commands/SetSequenceCommand";
import { KnownAttack, knownAttacks, placeKnown } from "../AttackLibrary";
import { repeatOf, RepeatRule } from "../AttackRepeat";
import {
  AttackSequence,
  placeSequence,
  sameSequence,
  SequenceAttack,
  sequenceNamed,
  sequenceOf,
  SEQUENCE_LIMITS,
} from "../AttackSequences";
import { AttackHit, isHitGroup, sameHit, withHit } from "../HitPattern";
import * as M from "../Models";
import { timeForNewAttack } from "../TableActions";
import { Utils, startOffsetConst } from "../Utils";
import { v4 } from "uuid";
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
   * and adds what it returns, as one step to undo: an attack, or a sequence chosen in the box,
   * with its first attack at the time of the box. The attack starts at `time`; without one,
   * 10 seconds after the last attack, or at the pull. Nothing opens for a time before the
   * pull. `added` gets the id of the new attack, or of the first attack of the sequence.
   */
  newBossAttack(time?: Date, added?: (id: string) => void, point?: PagePoint): void {
    const at = new Date(time ?? timeForNewAttack(this.ctx.holders));
    at.setMilliseconds(0);
    if (at < new Date(startOffsetConst)) {
      return;
    }
    this.ctx.dialogs.newBossAttack(Utils.formatTime(at), point, (attack, sequence) => {
      if (sequence) {
        const ids = this.stampSequence(sequence, Utils.getDateFromOffset(sequence.offset));
        if (ids.length) {
          added?.(ids[0]);
        }
        return;
      }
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

  /** Colours the attacks at once, as one step to undo; without a colour, takes theirs away. */
  setAttacksColor(ids: string[], color: string | null | undefined): void {
    this.ctx.history.combineAndExecute(
      this.ctx.holders.bossAttacks.getByIds(ids).map((map) => {
        const { color: _, ...attack } = map.attack;
        // the attack is replaced: merged into it, no colour could take its colour away
        return new ChangeBossAttackCommand(map.id, color ? { ...attack, color } : attack, false, true);
      })
    );
  }

  /**
   * Opens the dialog on the latest of the attacks and puts what it returns into each of them,
   * as one step to undo: the copies of one attack changed together. Each keeps what is its own:
   * its time, its FFLogs sync rule and phases, whether it is pinned, who is not healed before
   * it and what FFLogs recorded of it.
   */
  updateBossAttacks(ids: string[]): void {
    const copies = this.ctx.holders.bossAttacks
      .getByIds(ids)
      .slice()
      .sort((a, b) => a.startAsNumber - b.startAsNumber);
    if (!copies.length) {
      return;
    }
    const shown = copies[copies.length - 1];
    this.ctx.dialogs.editBossAttacks(Utils.clone<M.IBossAbility>(shown.attack), copies.length, (changed) => {
      if (!changed) {
        return;
      }
      this.ctx.history.combineAndExecute(
        copies.map((copy) => {
          const own = copy.attack;
          return new ChangeBossAttackCommand(
            copy.id,
            {
              ...changed,
              offset: own.offset,
              syncSettings: own.syncSettings,
              syncDowntime: own.syncDowntime,
              syncPreDowntime: own.syncPreDowntime,
              pinned: own.pinned,
              notHealed: own.notHealed,
              fflogsData: own.fflogsData,
              fflogsAttackSource: own.fflogsAttackSource,
            },
            false
          );
        })
      );
      this.ctx.holders.bossAttacks.applyFilter(this.ctx.presenter.filter.attacks);
    });
  }

  /**
   * Adds another one of the known attack at the time, as one step to undo, and returns its id.
   * An attack of the plan is added with the values it has at that time (see knownAttacks), an
   * attack of a catalog as the catalog has it. Nothing is added before the pull.
   */
  stampAttack(known: KnownAttack, time: Date): string | null {
    const at = new Date(time);
    at.setMilliseconds(0);
    if (at < new Date(startOffsetConst)) {
      return null;
    }
    const offset = Utils.formatTime(at);
    const attacks = this.ctx.holders.bossAttacks.getAll().map((a) => a.attack);
    const then = knownAttacks(attacks, offset).find((k) => k.key === known.key) || known;
    const id = this.ctx.idgen.getNextId(M.EntryType.BossAttack);
    this.addBossAttack(id, placeKnown(then, offset));
    return id;
  }

  /**
   * Adds the attacks again by the rule, each run keeping the time between them, as one step
   * to undo. An attack the plan has already in that second is not added again. Returns the
   * ids of what was added.
   */
  repeat(ids: string[], rule: RepeatRule): string[] {
    const own = new Set(ids);
    const picked = this.ctx.holders.bossAttacks.getByIds(ids).map((m) => m.attack);
    const others = this.ctx.holders.bossAttacks.getAll().filter((m) => !own.has(m.id)).map((m) => m.attack);
    return this.addAll(repeatOf(picked, rule, others).attacks);
  }

  /** Opens the dialog that asks how the attacks are repeated, and adds what it asks for. */
  repeatBossAttacks(ids: string[], added?: (ids: string[]) => void): void {
    const maps = this.ctx.holders.bossAttacks.getByIds(ids);
    if (!maps.length) {
      return;
    }
    const own = new Set(maps.map((m) => m.id));
    const others = this.ctx.holders.bossAttacks.getAll().filter((m) => !own.has(m.id)).map((m) => m.attack);
    this.ctx.dialogs.repeatAttacks(maps.map((m) => Utils.clone<M.IBossAbility>(m.attack)), others, (rule) => {
      if (rule) {
        added?.(this.repeat([...own], rule));
      }
    });
  }

  /** The plan's sequences of boss attacks. */
  get sequences(): readonly AttackSequence[] {
    return this.ctx.holders.sequences;
  }

  /** Whether the plan can take one more sequence. */
  get canAddSequence(): boolean {
    return this.sequences.length < SEQUENCE_LIMITS.sequences;
  }

  /**
   * Opens the dialog of a new sequence made of the attacks, and keeps what it returns in the
   * plan. The attacks themselves stay as they are.
   */
  saveAsSequence(ids: string[]): void {
    const attacks = this.ctx.holders.bossAttacks.getByIds(ids).map((m) => m.attack);
    const draft = sequenceOf(v4(), "", attacks);
    if (!draft.attacks.length) {
      return;
    }
    this.ctx.dialogs.editSequence(draft, { isNew: true, others: this.sequences }, (sequence) => {
      if (sequence) {
        this.putSequence(sequence);
      }
    });
  }

  /** Opens the dialog of the plan's sequence and keeps what it returns. */
  editSequence(id: string): void {
    const sequence = this.sequences.find((s) => s.id === id);
    if (!sequence) {
      return;
    }
    const others = this.sequences.filter((s) => s.id !== id);
    this.ctx.dialogs.editSequence(Utils.clone<AttackSequence>(sequence), { isNew: false, others }, (changed) => {
      if (changed && !sameSequence(sequence, changed)) {
        this.putSequence(changed);
      }
    });
  }

  /**
   * Keeps the sequence in the plan, as one step to undo: in place of the one that has its id,
   * and of another one that has its name, as a plan has each name once. Nothing is kept past
   * what a plan may hold.
   */
  putSequence(sequence: AttackSequence): boolean {
    const own = this.sequences.find((s) => s.id === sequence.id) || null;
    const named = sequenceNamed(this.sequences, sequence.name);
    const replaced = named && named.id !== sequence.id ? named : null;
    if (!own && !replaced && !this.canAddSequence) {
      return false;
    }
    const commands = replaced ? [new SetSequenceCommand(replaced.id, replaced, null)] : [];
    commands.push(new SetSequenceCommand(sequence.id, own, sequence));
    this.ctx.history.combineAndExecute(commands);
    return true;
  }

  /**
   * Keeps a copy of a sequence that is not the plan's (one of a catalog) in the plan, where it
   * can be changed. Its name gets a number when the plan has that name already: nothing of the
   * plan is replaced.
   */
  keepSequence(sequence: { name: string; attacks: readonly SequenceAttack[] }): boolean {
    let name = sequence.name;
    for (let n = 2; sequenceNamed(this.sequences, name); n++) {
      name = `${sequence.name} (${n})`;
    }
    return this.putSequence({ id: v4(), name, attacks: Utils.clone(sequence.attacks) as SequenceAttack[] });
  }

  removeSequence(id: string): void {
    const sequence = this.sequences.find((s) => s.id === id);
    if (sequence) {
      this.ctx.history.execute(new SetSequenceCommand(id, sequence, null));
    }
  }

  /**
   * Adds the attacks of the sequence with its first at the time, as one step to undo, and
   * returns their ids. A sequence of the plan or of a catalog: players it names that the plan
   * does not have are not hit. Nothing is added before the pull, nor after the end of the
   * timeline.
   */
  stampSequence(sequence: { attacks: readonly SequenceAttack[] }, time: Date): string[] {
    const start = Math.round((new Date(time).valueOf() - startOffsetConst) / 1000);
    if (start < 0) {
      return [];
    }
    const jobs = this.ctx.holders.jobs;
    const attacks = placeSequence(sequence, start).attacks.map((attack) => {
      const targets = attack.hitTargets?.filter((t) => isHitGroup(t) || !!jobs.get(t));
      const { hitTargets: _, ...rest } = attack;
      return (targets?.length ? { ...rest, hitTargets: targets } : rest) as M.IBossAbility;
    });
    return this.addAll(attacks);
  }

  /** Adds the attacks as one step to undo and returns their ids. */
  private addAll(attacks: M.IBossAbility[]): string[] {
    if (!attacks.length) {
      return [];
    }
    const ids = attacks.map(() => this.ctx.idgen.getNextId(M.EntryType.BossAttack));
    this.ctx.history.execute(new AddBatchAttacksCommand(attacks.map((a, i) => new AddBossAttackCommand(ids[i], a))));
    this.ctx.holders.bossAttacks.applyFilter(this.ctx.presenter.filter.attacks);
    return ids;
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
