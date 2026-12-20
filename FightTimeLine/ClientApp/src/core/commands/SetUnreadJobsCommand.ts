import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";
import type { IAbilityUsageData, IJobSerializeData } from "../SerializeController";
import { UnreadJobs } from "../Plan/UnreadJobs";

/**
 * Sets the jobs of the plan this version does not know, with their uses, as a version of the plan
 * has them: when it is restored, they are what Save writes back. A client that knows one of them
 * as a job of its own keeps its own.
 */
export class SetUnreadJobsCommand extends Command {
  private replaced: UnreadJobs | null = null;

  constructor(private value: UnreadJobs) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "setUnreadJobs",
      params: { jobs: this.value.jobs, abilities: this.value.abilities, savedOrder: this.value.savedOrder },
    };
  }

  reverse(context: ICommandExecutionContext): void {
    if (this.replaced) {
      context.holders.unreadJobs = this.replaced;
    }
  }

  execute(context: ICommandExecutionContext): void {
    this.replaced = context.holders.unreadJobs;
    const shown = (id: unknown) => typeof id === "string" && !!context.holders.jobs.get(id);
    context.holders.unreadJobs = {
      jobs: this.value.jobs.filter((j) => !shown(j.id)),
      abilities: this.value.abilities.filter((a) => !shown(a.job)),
      savedOrder: [...this.value.savedOrder],
    };
  }
}

/** The jobs of a command from another client, read with care: what is no list is none. */
export function readUnreadJobs(params: { jobs?: unknown; abilities?: unknown; savedOrder?: unknown } | undefined): UnreadJobs {
  const objects = <T>(value: unknown): T[] =>
    Array.isArray(value) ? (value.filter((it) => it && typeof it === "object" && !Array.isArray(it)) as T[]) : [];
  return {
    jobs: objects<IJobSerializeData>(params?.jobs),
    abilities: objects<IAbilityUsageData>(params?.abilities),
    savedOrder: Array.isArray(params?.savedOrder) ? params.savedOrder.filter((id): id is string => typeof id === "string") : [],
  };
}
