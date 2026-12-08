import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";
import { Role, EntryType } from "../Models";
import { AbilityMap, JobMap } from "../Maps/index";


export class AddJobCommand extends Command {
  // the boss target execute found, when execute changed it
  private targetBefore: { value: string } = null;

  constructor(
    private id: string,
    private jobName: string,
    private actorName: string,
    private prevBossTarget: string,
    private doUpdates: boolean,
    private pet: string,
    private collapsed: boolean) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "addJob",
      params: {
        id: this.id,
        jobName: this.jobName,
        prevBossTarget: this.prevBossTarget,
        doUpdates: this.doUpdates,
        actorName: this.actorName,
        pet: this.pet
      }
    };
  }

  reverse(context: ICommandExecutionContext): void {
    const abilities = context.holders.abilities.getByParentId(this.id);
    // stances of the job, from commands stored by older versions
    const abilityIds = new Set(abilities.map((it) => it.id));
    const stances = context.holders.stances.filter((it) => abilityIds.has(it.ability.id));
    if (stances.length) {
      context.holders.stances.remove(stances.map((it) => it.id));
    }
    for (const sg of abilities) {
      // Another client can have used abilities of the job since it was added.
      // Without their rows they would stay in the fight, shown nowhere.
      const usages = context.holders.itemUsages.getByAbility(sg.id);
      if (usages.length) {
        context.holders.itemUsages.remove(usages.map((u) => u.id));
      }
      context.holders.abilities.remove([sg.id]);
    }
    // const job = context.holders.jobs.get(this.id);
    context.holders.jobs.remove([this.id]);

    // this.filter = job.filter;
    // The target goes back to what it was when adding the job changed it and nothing changed
    // it since. prevBossTarget is what the client that made the command had then: on another
    // client, or when the command is executed again later, that can be another one.
    if (context.holders.bossTargets.initialBossTarget === this.id) {
      context.holders.bossTargets.initialBossTarget = this.targetBefore
        ? this.targetBefore.value
        : this.prevBossTarget;
    }
    this.targetBefore = null;

    context.update({ updateBossTargets: true, updateBossAttacks: true });
  }

  execute(context: ICommandExecutionContext): void {
    if (!this.id) {
      this.id = context.idGen.getNextId(EntryType.Job);
    }
    const job = context.jobRegistry.getJob(this.jobName);
    const abilityIds = [];
    let index = 0;

    const map = {
      id: this.id,
      job,
      actorName: this.actorName,
      isCompactView: context.isCompactView(),
      collapsed: this.collapsed
    };
    const jobMap = new JobMap(context.presenter, map.id, map.job, { actorName: map.actorName }, this.pet);


    if (job.stances && job.stances.length) {
      const nextId = this.id + "_" + index;
      abilityIds.push(new AbilityMap(
        context.presenter,
        nextId,
        jobMap,
        null,
        true,
        {}
      ));
      index++;
    }

    for (const a of Object.keys(job.abilities)) {
      const nextId = this.id + "_" + index;
      abilityIds.push(new AbilityMap(context.presenter, nextId, jobMap, a, false, {}));
      index++;
    }

    context.holders.jobs.add(jobMap);
    context.holders.abilities.addRange(abilityIds);


    this.targetBefore = null;
    if ((context.holders.bossTargets.initialBossTarget === undefined || context.holders.bossTargets.initialBossTarget === "boss")
      && map.job.role === Role.Tank) {
      this.targetBefore = { value: context.holders.bossTargets.initialBossTarget };
      context.holders.bossTargets.initialBossTarget = this.id;
    }

    if (this.doUpdates) {
      context.update({ updateBossTargets: true });
    }
  }
}
