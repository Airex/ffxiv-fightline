import type { IJob, Role } from "../../../core/Models";
import type { RotationLibrary, SavedRotation } from "../../../core/Rotation/library";

/** A job the panel offers to start a rotation for: its full name in the page's language and its icon. */
export interface PanelJob {
  job: string;
  name: string;
  icon: string;
  role: Role;
}

/** The jobs of one role, on one line of the panel. */
export interface PanelGroup {
  role: Role;
  jobs: PanelJob[];
}

/** The jobs the planner knows, in its order, grouped by role in the order the roles first appear. */
export function panelGroups(names: readonly string[], jobs: IJob[], lang: string): PanelGroup[] {
  const groups: PanelGroup[] = [];
  for (const name of names) {
    // a job the site does not have is not offered
    const job = jobs.find(j => j.name === name);
    if (!job) {
      continue;
    }
    const full = (job.fullNameTranslation as Record<string, string> | undefined)?.[lang] || job.fullName || job.name;
    const item: PanelJob = { job: name, name: full, icon: job.icon || "", role: job.role };
    const group = groups.find(g => g.role === job.role);
    if (group) {
      group.jobs.push(item);
    } else {
      groups.push({ role: job.role, jobs: [item] });
    }
  }
  return groups;
}

/** The rotations saved last: newest first by `modified`, only of jobs the planner knows, at most `count`. */
export function recentRotations(library: RotationLibrary, names: readonly string[], count = 3): SavedRotation[] {
  return library.items
    .filter(item => names.includes(item.job))
    .sort((a, b) => b.modified - a.modified)
    .slice(0, count);
}
