import type { FightTimeLineController } from "../../core/FightTimeLineController";
import type { Holders } from "../../core/Holders";
import { abilitiesAt, canChangeTo, CarriedUses, CounterpartChoices, counterpartsOf } from "../../core/JobChange";
import { IAbility, SupportedLanguages } from "../../core/Models";
import { PartyStorage, partyStatsOf } from "../../core/Parties";
import { jobTile } from "../../pages/fightline/addJob/addJob.model";
import type { IJobRegistryService } from "../../services/jobregistry.service-interface";

/** A job the player can change to. */
export interface JobChoice {
  /** Its English abbreviation, as jobs are added by. */
  name: string;
  label: string;
  icon?: string;
  /** The plan has the job already; it can be chosen all the same. */
  inPlan: boolean;
}

/** An ability in the language of the site; `name` is the one it is known by. */
export interface AbilityOption {
  name: string;
  label: string;
  icon?: string;
}

/** An ability of the old job with uses in the plan. */
export interface UsedAbility extends AbilityOption {
  uses: number;
}

export interface ChangeJobDialogData {
  /** The player as it is now. */
  player: { icon?: string; title: string; subtitle?: string };
  jobs: JobChoice[];
  used: UsedAbility[];
  /** The fight level. */
  level: number;
  /** The counterparts the rules give, for every ability of the old job. */
  counterparts(job: string): CounterpartChoices;
  /** What a counterpart can be chosen from: every ability the new job has at the fight level. */
  abilities(job: string): AbilityOption[];
  /** What the change would carry with these counterparts: the calculation the change itself uses. */
  carry(job: string, choices: CounterpartChoices): CarriedUses;
  /** The name of the saved party the player's stats for the job come from; undefined for the defaults. */
  party(job: string): string | undefined;
}

/** What the dialog closes with; nothing when it was cancelled. */
export interface ChangeJobResult {
  job: string;
  counterparts: CounterpartChoices;
}

export interface CounterpartRow {
  ability: UsedAbility;
  /** The counterpart chosen; null for none. */
  choice: string | null;
  /** How many of its uses the counterpart cannot take. */
  doesNotFit: number;
}

/** What the dialog shows for a job and its counterparts. */
export interface ChangePreview {
  rows: CounterpartRow[];
  /** Carried under the same name, every use: one line for all of them. */
  same: UsedAbility[];
  carried: number;
  leftOut: number;
  all: number;
}

export function previewOf(
  data: Pick<ChangeJobDialogData, "used" | "carry">,
  job: string,
  choices: CounterpartChoices
): ChangePreview {
  const uses = data.carry(job, choices);
  const doesNotFit = new Map<string, number>();
  uses.leftOut
    .filter((l) => l.reason === "doesNotFit")
    .forEach(({ use }) => {
      const name = use.ability.ability.name;
      doesNotFit.set(name, (doesNotFit.get(name) || 0) + 1);
    });
  const rows = data.used.map((ability) => ({
    ability,
    choice: choices[ability.name] ?? null,
    doesNotFit: doesNotFit.get(ability.name) || 0,
  }));
  const isSame = (r: CounterpartRow) => r.choice === r.ability.name && !r.doesNotFit;
  return {
    rows: rows.filter((r) => !isSame(r)),
    same: rows.filter(isSame).map((r) => r.ability),
    carried: uses.carried.length,
    leftOut: uses.leftOut.length,
    all: uses.carried.length + uses.leftOut.length,
  };
}

/** The plan the dialog is opened on. */
export interface ChangeJobPlan {
  controller: Pick<FightTimeLineController, "party">;
  holders: Holders;
  registry: IJobRegistryService;
  level: number;
  language: SupportedLanguages | undefined;
  parties: PartyStorage;
}

/** What the dialog is opened with for the player's job; undefined when the plan does not have it. */
export function changeJobData(plan: ChangeJobPlan, id: string): ChangeJobDialogData | undefined {
  const { holders, registry, level, language } = plan;
  const map = holders.jobs.get(id);
  if (!map) {
    return undefined;
  }
  const option = (a: IAbility): AbilityOption => ({
    name: a.name,
    label: (language && a.translation?.[language]) || a.name,
    icon: a.icon,
  });
  const inPlan = new Set(holders.jobs.getAll().map((j) => j.job.name));
  return {
    player: {
      icon: map.job.icon,
      title: map.actorName || map.fullName,
      subtitle: map.actorName ? map.fullName : undefined,
    },
    // the role slots after the jobs: a player whose job is open again
    jobs: [...registry.getJobs(), ...registry.getSlots()]
      .filter((j) => canChangeTo(map.job, j))
      .map((j) => ({ name: j.name, label: jobTile(j, language).fullName, icon: j.icon, inPlan: inPlan.has(j.name) })),
    used: holders.abilities
      .getByParentId(id)
      .filter((row) => !!row.ability)
      .sort((a, b) => a.index - b.index)
      .map((row) => ({ ...option(row.ability), uses: holders.itemUsages.getByAbility(row.id).length }))
      .filter((a) => a.uses > 0),
    level,
    counterparts: (job) => {
      const choices: Record<string, string | null> = {};
      counterpartsOf(map.job, registry.getJob(job), level).forEach((c, name) => (choices[name] = c.ability?.name ?? null));
      return choices;
    },
    abilities: (job) => abilitiesAt(registry.getJob(job), level).map(option),
    carry: (job, choices) => plan.controller.party.carriedUses(id, job, choices) || { carried: [], leftOut: [] },
    party: (job) => partyStatsOf(plan.parties, map.actorName, job)?.party,
  };
}
