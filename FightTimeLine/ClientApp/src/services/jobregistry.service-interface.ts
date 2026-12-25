import { IJob, IAbility } from "../core/Models";

export interface IJobRegistryService {

  /** The jobs of the game, without the role slots. */
  getJobs(): IJob[];

  /** The role slots: the rows of a party that stand for any job of a role. */
  getSlots(): IJob[];

  /** The job, or the role slot, of the name. */
  getJob(jobName: string): IJob;

  getAbilityForJob(jobName: string, abilityName: string): IAbility;

  getStanceAbilityForJob(jobName: string, abilityName: string): IAbility;

  setLevel(level: number);
}


