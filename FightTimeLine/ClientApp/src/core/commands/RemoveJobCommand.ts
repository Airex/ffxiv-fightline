import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";
import { AbilityUsageMap, JobMap, JobStanceMap } from "../Maps/index";
import { IAbilityWithUsages } from "./Commands";
import { withoutUnreadJob } from "../Plan/UnreadJobs";


export class RemoveJobCommand extends Command {
  private storedData: {
    abilityMaps?: IAbilityWithUsages[];
    jobMap?: JobMap;
    wasBossTarget?: boolean;
    stances?: JobStanceMap[];
  } = {};

  constructor(private id: string) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "removeJob",
      params: {
        id: this.id
      }
    };
  }

  reverse(context: ICommandExecutionContext): void {

    const abilityMaps = this.storedData.abilityMaps;
    const jobMap = this.storedData.jobMap as JobMap;
    // the job was gone already when this command was executed: there is nothing to put back
    if (!jobMap) {
      return;
    }
    context.holders.jobs.add(jobMap);

    abilityMaps.forEach((it: IAbilityWithUsages) => {
      it.map.applyData({});
      context.holders.abilities.add(it.map);
      it.usages.forEach((x) => {
        context.holders.itemUsages.add(new AbilityUsageMap(context.presenter, x.id, it.map, x.settings,
          {
            start: x.start,
            loaded: x.loaded,
            showLoaded: context.highlightLoaded(),
            ogcdAsPoints: context.ogcdAttacksAsPoints(it.map.ability),
          }));
      });
    });

    (this.storedData.stances || []).forEach((it) => {
      context.holders.stances.add(new JobStanceMap(context.presenter, it.id, it.ability, it.stanceAbility,
        {
          start: it.start,
          end: it.end,
          loaded: it.loaded,
          showLoaded: context.highlightLoaded()
        }));
    });

    if (this.storedData.wasBossTarget) {
      context.holders.bossTargets.initialBossTarget = jobMap.id;
    }

    context.update({ updateBossAttacks: true, updateBossTargets: true });
  }

  execute(context: ICommandExecutionContext): void {
    const abilitiesToStore: Array<IAbilityWithUsages> = [];
    const abilities = context.holders.abilities.getByParentId(this.id);
    const job = context.holders.jobs.get(this.id);
    this.storedData = {};
    // somebody else removed it a moment before
    if (!job) {
      // or it is a job this version does not show, removed by somebody with a newer version after
      // the save: without this, Save here would bring it back. There is nothing to undo for it
      context.holders.unreadJobs = withoutUnreadJob(context.holders.unreadJobs, this.id);
      return;
    }

    for (const ab of abilities) {

      const abs = context.holders.itemUsages.getByAbility(ab.id);
      abilitiesToStore.push({
        map: ab,
        usages: abs
      } as IAbilityWithUsages);

      context.holders.itemUsages.remove(abs.map(value => value.id));
      context.holders.abilities.remove([ab.id]);
    }

    // stances of the job, from fights saved and commands stored by older versions
    const abilityIds = new Set(abilities.map((it) => it.id));
    const stances = context.holders.stances.filter((it) => abilityIds.has(it.ability.id));
    context.holders.stances.remove(stances.map((it) => it.id));

    this.storedData.abilityMaps = abilitiesToStore;
    this.storedData.jobMap = job;
    this.storedData.stances = stances;

    context.holders.jobs.remove([this.id]);

    if (context.holders.bossTargets.initialBossTarget === this.id) {
      this.storedData.wasBossTarget = true;
      context.holders.bossTargets.initialBossTarget = "boss";
    }

    context.update({ updateBossAttacks: true, updateBossTargets: true });

  }
}
