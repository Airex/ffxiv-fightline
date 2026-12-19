import type { IAbilityUsageData, IJobSerializeData } from "../SerializeController";

/**
 * What a saved plan holds for jobs this version does not know, such as a job added to the site
 * after this page was loaded: the jobs and their uses, kept as they were read. They are not
 * shown, and Save writes them back, so saving from an older page does not delete them.
 */
export interface UnreadJobs {
  jobs: IJobSerializeData[];
  abilities: IAbilityUsageData[];
  /**
   * The ids of every job of the saved plan, known or not, in the order of their rows: Save puts
   * an unread job back in its row among the others.
   */
  savedOrder: string[];
}

export function noUnreadJobs(): UnreadJobs {
  return { jobs: [], abilities: [], savedOrder: [] };
}

/** The unread jobs without the job `id` and its uses; the object given is not changed. */
export function withoutUnreadJob(unread: UnreadJobs, id: string): UnreadJobs {
  return {
    jobs: unread.jobs.filter((j) => j.id !== id),
    abilities: unread.abilities.filter((a) => a.job !== id),
    savedOrder: unread.savedOrder,
  };
}

/** The gap between the orders Save gives the rows when it puts unread jobs among them. */
const orderStep = 100;

/**
 * The jobs Save writes: the plan's own and the unread ones, each unread job in its row as it was
 * saved, after the last job that was above it then and is still in the plan (at the top when
 * there is none). One that cannot be placed so goes at the end. The orders are given again by
 * row, on copies: the jobs given are not changed. Without unread jobs, `known` itself.
 */
export function jobsWithUnread(known: IJobSerializeData[], unread: UnreadJobs): IJobSerializeData[] {
  if (!unread.jobs.length) {
    return known;
  }
  // the orders of this page are a counter of its own: only how they sort counts
  const rows = [...known].sort((a, b) => a.order - b.order);
  const atEnd: IJobSerializeData[] = [];
  for (const job of unread.jobs) {
    const index = typeof job.id === "string" ? unread.savedOrder.indexOf(job.id) : -1;
    if (index < 0) {
      atEnd.push(job);
      continue;
    }
    const above = new Set(unread.savedOrder.slice(0, index));
    let at = 0;
    rows.forEach((row, i) => {
      if (above.has(row.id)) {
        at = i + 1;
      }
    });
    rows.splice(at, 0, job);
  }
  return [...rows, ...atEnd].map((j, i) => ({ ...j, order: (i + 1) * orderStep }));
}

/** The longest a job's name is shown in the notice: a saved plan can hold any text there. */
const maxNameLength = 16;

/**
 * The names of the unread jobs for the notice, each once, in the order read. A name that is
 * not text is "?". Not escaped for HTML: the notice does that.
 */
export function unreadJobNames(unread: UnreadJobs): string[] {
  const names = unread.jobs.map((j) => {
    const name = typeof j?.name === "string" ? j.name.trim().slice(0, maxNameLength) : "";
    return name || "?";
  });
  return [...new Set(names)];
}
