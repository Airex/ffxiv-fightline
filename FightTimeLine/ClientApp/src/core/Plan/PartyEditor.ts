import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { AddAbilityCommand } from "../commands/AddAbilityCommand";
import { AddJobCommand } from "../commands/AddJobCommand";
import { ChangeJobStats } from "../commands/ChangeJobStats";
import { RemoveJobCommand } from "../commands/RemoveJobCommand";
import { SetJobActorCommand } from "../commands/SetJobActorCommand";
import { jobOrder, SetJobOrderCommand } from "../commands/SetJobOrderCommand";
import { SwitchTargetCommand } from "../commands/SwitchTargetCommand";
import { canChangeTo, CarriedUses, carryUses, CounterpartChoices } from "../JobChange";
import { JobMap } from "../Maps";
import * as M from "../Models";
import { JobToAdd, PartyReplacement, replacePartyOf } from "../Parties";
import { Command } from "../UndoRedo";
import { bossGroup, PlanContext } from "./PlanContext";

/** The jobs of the plan, with their players' names and stats. */
export class PartyEditor {
  constructor(
    private readonly ctx: PlanContext,
    /** Shows and hides rows again after the party changed. */
    private readonly applyFilter: () => void
  ) {}

  /**
   * Adds a job with the stats given, or with its role's typical ones. Returns its id; a job the
   * game does not know is not added, and gives undefined.
   */
  addJob(
    id: string,
    name: string,
    actorName?: string,
    pet?: string,
    collapsed: boolean = false,
    doUpdates: boolean = true,
    stats?: M.IJobStats
  ): string | undefined {
    const { idgen, gameService, holders, history, presenter } = this.ctx;
    const job = gameService.jobRegistry.getJob(name);
    if (!job) {
      return undefined;
    }
    const rid = id || idgen.getNextId(M.EntryType.Job);
    const defaults = defaultStats(job, presenter.fightLevel);
    history.execute([
      new AddJobCommand(rid, name, actorName, holders.bossTargets.initialBossTarget, doUpdates, pet, collapsed),
      new ChangeJobStats(rid, stats || defaults),
    ]);
    if (doUpdates) {
      this.applyFilter();
    }
    return rid;
  }

  /**
   * Adds several jobs as one step to undo, each with a player's name and its stats: a stat it
   * does not have is its role's. A job the game does not know is left out. Returns the new ids.
   */
  addJobs(jobs: readonly { name: string; actorName?: string; stats?: M.IJobStats }[]): string[] {
    const ids: string[] = [];
    const commands: Command[] = [];
    jobs.forEach((j) => {
      const job = this.ctx.gameService.jobRegistry.getJob(j.name);
      if (!job) {
        return;
      }
      const rid = this.ctx.idgen.getNextId(M.EntryType.Job);
      ids.push(rid);
      commands.push(...this.newJobCommands(rid, j.name, j.actorName, { ...defaultStats(job, this.ctx.presenter.fightLevel), ...(j.stats || {}) }));
    });
    if (commands.length) {
      this.ctx.history.execute(commands);
      this.applyFilter();
    }
    return ids;
  }

  setJobStats(id: string, data: M.IJobStats): void {
    this.ctx.history.execute(new ChangeJobStats(id, data));
  }

  removeJob(id: string): void {
    this.ctx.history.execute(new RemoveJobCommand(id));
  }

  /** Removes several jobs as one step to undo, as the jobs of a party member. */
  removeJobs(ids: string[]): void {
    if (ids.length === 1) {
      this.removeJob(ids[0]);
    } else if (ids.length > 1) {
      this.ctx.history.combineAndExecute(ids.map((id) => new RemoveJobCommand(id)));
    }
  }

  /**
   * Puts a saved party in place of the plan's, as one step to undo: a job a member plays is kept
   * with its uses and takes the member's name and stats; the other jobs go with their uses, and
   * the members left are added. Returns what it did.
   */
  replaceParty(members: readonly JobToAdd[]): PartyReplacement {
    const { holders, gameService, idgen, history, presenter } = this.ctx;
    const registry = gameService.jobRegistry;
    const known = members.filter((m) => !!registry.getJob(m.name));
    const plan = holders.jobs.getAll().map((j) => ({ id: j.id, job: j.job.name, actorName: j.actorName }));
    const change = replacePartyOf(known, plan);

    const commands: Command[] = change.remove.map((id) => new RemoveJobCommand(id));
    change.keep.forEach(({ id, member }) => {
      const job = holders.jobs.get(id);
      if ((member.actorName || "") !== job.actorName) {
        commands.push(new SetJobActorCommand(id, member.actorName));
      }
      if (member.stats) {
        commands.push(new ChangeJobStats(id, { ...defaultStats(job.job, presenter.fightLevel), ...member.stats }));
      }
    });
    change.add.forEach((m) => {
      const rid = idgen.getNextId(M.EntryType.Job);
      commands.push(
        ...this.newJobCommands(rid, m.name, m.actorName, {
          ...defaultStats(registry.getJob(m.name), presenter.fightLevel),
          ...(m.stats || {}),
        })
      );
    });
    if (commands.length) {
      history.combineAndExecute(commands);
      this.applyFilter();
    }
    return change;
  }

  /**
   * The uses of the player as the other job would have them with these counterparts: which are
   * carried, and which are left out. Undefined when there is no such job to change to.
   */
  carriedUses(id: string, jobName: string, counterparts: CounterpartChoices): CarriedUses | undefined {
    const { holders, gameService } = this.ctx;
    const map = holders.jobs.get(id);
    const job = gameService.jobRegistry.getJob(jobName);
    if (!map || !job || !canChangeTo(map.job, job)) {
      return undefined;
    }
    return carryUses(holders.itemUsages.filter((u) => u.ability.job.id === id), job, counterparts, holders.bossDownTime);
  }

  /**
   * Makes the player's job another one, as one step to undo: the uses that fit are carried to
   * their counterparts, the others go. The job keeps its id, so whatever names the player (who an
   * attack hits, the target of a use, the boss's target) still does; it keeps its place among the
   * rows too. The stats are those given, over the new job's defaults. Returns how many uses were
   * carried and left out; undefined when nothing was changed.
   */
  changeJob(
    id: string,
    jobName: string,
    counterparts: CounterpartChoices,
    stats?: M.IJobStats
  ): { carried: number; leftOut: number } | undefined {
    const { holders, gameService, history, idgen, presenter } = this.ctx;
    const uses = this.carriedUses(id, jobName, counterparts);
    if (!uses) {
      return undefined;
    }
    const map = holders.jobs.get(id);
    const job = gameService.jobRegistry.getJob(jobName);
    const target = holders.bossTargets.initialBossTarget;
    const noTarget = !target || target === bossGroup;

    const commands: Command[] = [
      new RemoveJobCommand(id),
      new AddJobCommand(id, job.name, map.actorName || undefined, target === id ? bossGroup : target, true, undefined, map.collapsed),
    ];
    if (noTarget && job.role === M.Role.Tank) {
      // adding a tank makes it the target when nobody is: here nobody was, and nobody is to be
      commands.push(new SwitchTargetCommand(id, target));
    }
    commands.push(new ChangeJobStats(id, { ...defaultStats(job, presenter.fightLevel), ...(stats || {}) }));
    uses.carried.forEach(({ use, ability, settings }) =>
      commands.push(
        new AddAbilityCommand(idgen.getNextId(M.EntryType.AbilityUsage), null, id, ability, new Date(use.startAsNumber), false, settings)
      )
    );
    const order = jobOrder(holders);
    if (order[order.length - 1] !== id) {
      // the job added comes last otherwise
      commands.push(new SetJobOrderCommand(order));
    }

    history.combineAndExecute(commands);
    if (history.viewOnly) {
      return undefined;
    }
    this.applyFilter();
    return { carried: uses.carried.length, leftOut: uses.leftOut.length };
  }

  /**
   * Makes the tank the boss targets at the pull. `addToUndoRedo` false sets it without a
   * command, as when a saved fight is loaded.
   */
  switchInitialBossTarget(map: JobMap, addToUndoRedo: boolean): void {
    if (map.job.role !== M.Role.Tank) {
      return;
    }
    const targets = this.ctx.holders.bossTargets;
    if (addToUndoRedo && targets.initialBossTarget !== map.id) {
      this.ctx.history.execute(new SwitchTargetCommand(targets.initialBossTarget, map.id));
    } else {
      targets.initialBossTarget = map.id;
    }
  }

  /** A job added with its player's name and full stats, not collapsed. */
  private newJobCommands(id: string, name: string, actorName: string | undefined, stats: M.IJobStats): Command[] {
    return [
      new AddJobCommand(id, name, actorName, this.ctx.holders.bossTargets.initialBossTarget, true, undefined, false),
      new ChangeJobStats(id, stats),
    ];
  }
}
