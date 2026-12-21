import { IPlanSummary, isPlaceholderName } from "../../core/PlanSummary";
import { IRecentActivity } from "../../services/RecentActivitiesService";
import { localeFor } from "../../helpers/locale";

export interface FFLogsReference {
  code: string;
  /** A fight id from the link, or null when the link names only the report. */
  fight: string | null;
}

const REPORT_IN_URL = /reports\/([a-zA-Z0-9]{16})(?![a-zA-Z0-9])/i;
const FIGHT_IN_URL = /[#?&]fight=([^&#\s]+)/i;
const BARE_CODE = /^[a-zA-Z0-9]{16}$/;

/**
 * Reads an FFLogs report reference from pasted text: a report URL (with or
 * without a fight) or a bare 16-character report code. Returns null for
 * anything else, so the text can be used as a search query instead; also for
 * a link whose fight is not valid URL encoding (`#fight=%`).
 */
export function parseFFLogsInput(text: string | null | undefined): FFLogsReference | null {
  const value = (text || "").trim();
  if (!value) {
    return null;
  }

  if (BARE_CODE.test(value)) {
    return { code: value, fight: null };
  }

  const report = REPORT_IN_URL.exec(value);
  if (!report) {
    return null;
  }

  const fight = FIGHT_IN_URL.exec(value);
  try {
    return { code: report[1], fight: fight ? decodeURIComponent(fight[1]) : null };
  } catch {
    // a URIError: the callers ask on every keystroke and must not throw
    return null;
  }
}

export type RecencyKey = "today" | "yesterday" | "week" | "earlier";

export interface RecencyGroup<T> {
  key: RecencyKey;
  items: T[];
}

/**
 * Midnight of the day `days` calendar days before the day of `date`, in local time. Counted
 * in days, not in 24 hours: where the clocks change a day has 23 or 25 hours.
 */
export function startOfDay(date: Date, days = 0): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days).getTime();
}

export function recencyOf(timestamp: Date | string | undefined, now: Date): RecencyKey {
  const time = timestamp ? new Date(timestamp).getTime() : NaN;
  if (isNaN(time)) {
    return "earlier";
  }
  const today = startOfDay(now);
  if (time >= today) {
    return "today";
  }
  if (time >= startOfDay(now, 1)) {
    return "yesterday";
  }
  if (time >= startOfDay(now, 6)) {
    return "week";
  }
  return "earlier";
}

/** Groups activities newest first into today / yesterday / last 7 days / earlier; empty groups are left out. */
export function groupByRecency<T extends Partial<IRecentActivity>>(items: T[], now: Date): RecencyGroup<T>[] {
  const order: RecencyKey[] = ["today", "yesterday", "week", "earlier"];
  const sorted = [...items].sort((a, b) => timeOf(b.timestamp) - timeOf(a.timestamp));
  return order
    .map(key => ({ key, items: sorted.filter(item => recencyOf(item.timestamp, now) === key) }))
    .filter(group => group.items.length > 0);
}

export function timeOf(timestamp: Date | string | undefined): number {
  const time = timestamp ? new Date(timestamp).getTime() : NaN;
  return isNaN(time) ? 0 : time;
}

/**
 * What a plan is called on the home page, first that applies: the name it was given (for an
 * FFLogs import, the fight's), the boss of its template, its party, when it was first listed.
 * The page puts the words to the last two, in the user's language.
 */
export type PlanTitle =
  | { from: "name" | "boss"; text: string }
  | { from: "party"; jobs: string[] }
  | { from: "date"; date: Date | string | undefined };

export function planTitle(name: string | undefined, summary: IPlanSummary | undefined, date: Date | string | undefined): PlanTitle {
  if (!isPlaceholderName(name)) {
    return { from: "name", text: name.trim() };
  }
  if (summary?.boss) {
    return { from: "boss", text: summary.boss };
  }
  if (summary?.jobs?.length) {
    return { from: "party", jobs: summary.jobs };
  }
  return { from: "date", date };
}

export function activityTitle(item: Partial<IRecentActivity>): PlanTitle {
  return planTitle(item.name, item.summary, item.created || item.timestamp);
}

/** The boss of the plan when the title does not already say it. */
export function activityBoss(item: Partial<IRecentActivity>): string {
  return activityTitle(item).from === "name" ? item.summary?.boss || "" : "";
}

/** The text a search looks in: the given name, the boss and the jobs of the party. */
export function activitySearchText(item: Partial<IRecentActivity>): string {
  const name = isPlaceholderName(item.name) ? "" : item.name;
  return [name, item.summary?.boss, ...(item.summary?.jobs || [])].filter(Boolean).join(" ");
}

export function matchesQuery(name: string | undefined, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  return !q || (name || "").toLocaleLowerCase().includes(q);
}

/** "3 hours ago", "yesterday", "2 weeks ago" in the given UI language. */
export function relativeTime(timestamp: Date | string | undefined, now: Date, lang: string): string {
  const time = timeOf(timestamp);
  if (!time) {
    return "";
  }
  const seconds = Math.round((time - now.getTime()) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["second", 60], ["minute", 60], ["hour", 24], ["day", 7], ["week", 4.35], ["month", 12], ["year", Infinity],
  ];
  const format = new Intl.RelativeTimeFormat(localeFor(lang), { numeric: "auto" });
  let value = seconds;
  for (const [unit, size] of steps) {
    if (Math.abs(value) < size) {
      return format.format(Math.round(value), unit);
    }
    value /= size;
  }
  return "";
}

/**
 * The home page wears its winter pictures from 15 December to 10 January, by the visitor's clock,
 * and its usual ones the rest of the year.
 */
export function isWinterHoliday(date: Date): boolean {
  const month = date.getMonth();
  const day = date.getDate();
  return (month === 11 && day >= 15) || (month === 0 && day <= 10);
}
