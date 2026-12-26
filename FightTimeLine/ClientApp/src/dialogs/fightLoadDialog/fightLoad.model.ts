import type { IFight } from "../../core/Models";
import type { IRecentActivity } from "../../services/RecentActivitiesService";
import { RecencyKey, activitySearchText, groupByRecency, matchesQuery, timeOf } from "../../pages/home/home.utils";

/** The lists of the dialog: the plans this browser opened, and those saved to the account. */
export type PlanListTab = "device" | "account";

export interface FightLoadDialogData {
  /** The list to show first. */
  tab: PlanListTab;
}

/** One saved plan, as the list shows it. */
export interface PlanRow {
  id: string;
  name: string;
  created: Date | null;
  /** Null when the plan was not changed after it was made. */
  updated: Date | null;
  /** Whose plan it is, for one the user is an editor of; null for the user's own. */
  owner: string | null;
}

const date = (value: Date | string | null | undefined): Date | null => {
  if (!value) {
    return null;
  }
  const d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? null : d;
};

/** Saves within a minute of making the plan are the making of it. */
const CHANGED_AFTER_MS = 60 * 1000;

/** The time a plan was last saved: its update, else its making. */
export const lastChange = (row: PlanRow): number => (row.updated || row.created)?.getTime() ?? 0;

/** The plans, the last changed first; plans changed at the same time by name. */
export const planRows = (fights: IFight[] | null | undefined): PlanRow[] =>
  (fights || [])
    .filter((f) => f && f.id)
    .map((f) => {
      const created = date(f.dateCreated);
      const modified = date(f.dateModified);
      const updated = modified && (!created || modified.getTime() - created.getTime() >= CHANGED_AFTER_MS) ? modified : null;
      return { id: f.id, name: (f.name || "").trim(), created, updated, owner: (f.owner || "").trim() || null };
    })
    .sort((a, b) => lastChange(b) - lastChange(a) || a.name.localeCompare(b.name));

/** The plans whose name, or whose owner's, has every word of the query, ignoring case. */
export const filterPlans = (rows: PlanRow[], query: string): PlanRow[] => {
  const words = (query || "").toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) {
    return rows;
  }
  return rows.filter((r) => {
    const text = `${r.name} ${r.owner || ""}`.toLocaleLowerCase();
    return words.every((w) => text.includes(w));
  });
};

/** A click that opens the link here: not one meant for a new tab or window. */
export const isPlainClick = (event: Pick<MouseEvent, "button" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">): boolean =>
  event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;

type Activity = Partial<IRecentActivity>;

export interface DeviceGroup {
  key: "pinned" | RecencyKey;
  items: Activity[];
}

/**
 * The plans of this device that match the query: the pinned ones, then the others by when they were
 * opened, the newest first. A plan matches when its name, boss and jobs have every word of the
 * query, in any order: the one search field finds the saved plans the same way.
 */
export const deviceGroups = (activities: Activity[], query: string, now: Date): DeviceGroup[] => {
  const words = (query || "").split(/\s+/).filter(Boolean);
  const matching = activities.filter((a) => {
    const text = activitySearchText(a);
    return words.every((w) => matchesQuery(text, w));
  });
  const pinned = matching.filter((a) => a.pinned).sort((a, b) => timeOf(b.timestamp) - timeOf(a.timestamp));
  const groups: DeviceGroup[] = groupByRecency(matching.filter((a) => !a.pinned), now);
  return pinned.length ? [{ key: "pinned", items: pinned }, ...groups] : groups;
};

/** The plan listed first, which Enter opens. */
export const firstOf = (groups: DeviceGroup[]): Activity | null => groups[0]?.items[0] ?? null;
