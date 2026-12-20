import { Command, ICommandExecutionContext, ICommandData } from "../UndoRedo";
import type { Holders } from "../Holders";

/**
 * Puts the jobs of the plan in the order given, top to bottom: as a version of the plan has them,
 * when it is restored. The jobs not named stay below, in their order. The rows take the places the
 * jobs had, so no other order changes.
 */
export class SetJobOrderCommand extends Command {
  // the order execute replaced, top to bottom
  private replaced: string[] | null = null;

  constructor(private ids: string[]) {
    super();
  }

  serialize(): ICommandData {
    return {
      name: "setJobOrder",
      params: { ids: this.ids },
    };
  }

  reverse(context: ICommandExecutionContext): void {
    if (this.replaced) {
      setJobOrder(context.holders, this.replaced);
    }
  }

  execute(context: ICommandExecutionContext): void {
    this.replaced = jobOrder(context.holders);
    setJobOrder(context.holders, this.ids);
  }
}

/** The ids of the plan's jobs, top to bottom. */
export function jobOrder(holders: Holders): string[] {
  return holders.jobs
    .getAll()
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((j) => j.id);
}

/** Puts the jobs in the order given; see SetJobOrderCommand. */
function setJobOrder(holders: Holders, ids: readonly string[]): void {
  const rows = holders.jobs.getAll().slice().sort((a, b) => a.index - b.index);
  const places = rows.map((j) => j.index);
  const named = new Set<string>();
  const listed = ids
    .filter((id) => !named.has(id) && named.add(id))
    .map((id) => holders.jobs.get(id))
    .filter((j) => !!j);
  const order = [...listed, ...rows.filter((j) => !named.has(j.id))];
  const moved = order.filter((job, i) => job.index !== places[i]);
  if (!moved.length) {
    return;
  }
  order.forEach((job, i) => (job.index = places[i]));
  // the rows are drawn again at their new places, as when a job is dragged onto another
  moved.forEach((job) => job.applyData({}));
  holders.jobs.update(moved);
  const abilities = moved.flatMap((job) => holders.abilities.getByParentId(job.id));
  abilities.forEach((ability) => ability.applyData({}));
  holders.abilities.update(abilities);
}
