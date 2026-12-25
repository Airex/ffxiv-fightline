import {
  DRK,
  GNB,
  PLD,
  WAR,
  AST,
  SCH,
  SGE,
  WHM,
  BRD,
  DNC,
  MCH,
  DRG,
  MNK,
  NIN,
  RPR,
  SAM,
  BLM,
  RDM,
  SMN,
  VPR,
  PCT,
} from "../Jobs/FFXIV/index";
import * as Models from "../core/Models";
import * as Shared from "../Jobs/FFXIV/shared";
import { buildSlots } from "../Jobs/FFXIV/slots";
import { BaseOverlapStrategy } from "../core/Overlap";
import { DetectStrategies } from "../core/AbilityDetectors";
import { IJobRegistryService } from "./jobregistry.service-interface";

export class FFXIVJobRegistryService implements IJobRegistryService {
  private jobs: { [name: string]: Models.IJob };
  /** The role slots, by name: apart from the jobs, which logs, the help and the rotation planner list. */
  private slots: { [name: string]: Models.IJob };
  private level: number;

  constructor() {
    this.setLevel(100);
  }

  setLevel(level: number) {
    if (!this.jobs || this.level !== level) {
      this.level = level;
      this.jobs = [
        WAR,
        PLD,
        DRK,
        GNB,
        AST,
        SCH,
        SGE,
        WHM,
        BRD,
        DNC,
        MCH,
        DRG,
        MNK,
        NIN,
        RPR,
        SAM,
        VPR,
        BLM,
        RDM,
        SMN,
        PCT,
      ].reduce(
        (acc, j) => ({ ...acc, [j.translation.en]: this.build(j, level) }),
        {}
      );
      this.slots = Object.fromEntries(buildSlots(this.jobs, level).map((s) => [s.name, s]));
    }
  }

  public getJobs(): Models.IJob[] {
    return Object.values(this.jobs);
  }

  public getSlots(): Models.IJob[] {
    return Object.values(this.slots);
  }

  private build(job: Models.IJobTemplate, level: number): Models.IJob {
    const j: Models.IJob = {
      ...job,
      name: job.translation.en,
      fullName: job.fullNameTranslation.en,
      icon: this.getIcon(job.fullNameTranslation.en, "_job"),
      pets:
        job.pets &&
        job.pets.map((p) => {
          return {
            ...p,
            icon: this.getIcon(job.fullNameTranslation.en, p.name),
          };
        }),
      stances:
        job.stances &&
        job.stances.map((s) => {
          return {
            ability: this.buildAbility(job.fullNameTranslation.en, s.ability),
          };
        }),
      abilities: Shared.toAbilities(
        job.abilities
          .map((a) => this.buildAbility(job.fullNameTranslation.en, a))
          .sort(Shared.abilitySortFn)
      ),
    };

    job.traits
      ?.sort((a, b) => a.level - b.level)
      .filter((t) => t.level <= level)
      .forEach((t) => {
        t.apply(j);
      });

    return j;
  }

  private getIcon(prefix: string, id: string) {
    return `/assets/images/ffhqicons/${prefix}/${id}${
      id.endsWith(".jpg") ? "" : ".png"
    }`;
  }

  private buildAbility(prefix: string, a: Models.IAbility): Models.IAbility {
    try {
      return {
        ...a,
        icon: a.icon
          ? `/assets/images/ffhqicons/${a.icon}${
              a.icon.endsWith(".jpg") ? "" : ".png"
            }`
          : this.getIcon(
              a.iconPrefix || prefix,
              (a.iconPrefix || "pve") +
                "_" +
                encodeURIComponent(a.name.replace(": ", "_"))
            ),
        detectStrategy:
          a.detectStrategy || DetectStrategies.byName([a.xivDbId], [a.name]),
        overlapStrategy: a.overlapStrategy || new BaseOverlapStrategy(),
        settings: [Models.settings.note, ...(a.settings || [])],
      };
    } catch (e) {
      console.log(a);
      throw e;
    }
  }

  getJob(jobName: string): Models.IJob {
    // only a job's own name: "constructor" or "toString" from a saved plan is no job
    const own = (jobs: { [name: string]: Models.IJob }) =>
      Object.prototype.hasOwnProperty.call(jobs, jobName) ? jobs[jobName] : undefined;
    return own(this.jobs) || own(this.slots);
  }

  getAbilityForJob(jobName: string, abilityName: string): Models.IAbility {
    const job = this.getJob(jobName);
    return job.abilities[abilityName];
  }

  getStanceAbilityForJob(
    jobName: string,
    abilityName: string
  ): Models.IAbility {
    const job = this.getJob(jobName);
    return job.stances.find(
      (a: Models.IStance) => a.ability.name === abilityName
    ).ability as Models.IAbility;
  }
}
