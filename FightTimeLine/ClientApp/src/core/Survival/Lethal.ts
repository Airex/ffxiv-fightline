import { MitigationsResult } from "../Defensives/types";
import { Holders } from "../Holders";
import { IView } from "../Models";

/**
 * The players an attack kills, by the name the plan shows, from its result: the deaths the
 * warnings panel lists for it. Each player once.
 */
export function lethalPlayerNames(holders: Holders, result: MitigationsResult | undefined): string[] {
  const ids = new Set(
    (result?.warnings || []).filter((w) => w.type === "death" && w.jobId).map((w) => w.jobId)
  );
  return Array.from(ids).map((id) => {
    const job = holders.jobs.get(id);
    return job?.actorName || job?.translated || id;
  });
}

/** Whether a view shows attacks that kill: on unless turned off, also in a view saved before it existed. */
export function showsLethalAttacks(view: Partial<IView> | undefined): boolean {
  return view?.lethalAttacks !== false;
}
