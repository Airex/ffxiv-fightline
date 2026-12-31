import { Inject, Injectable } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { IFight } from "../core/Models";
import { formatPlanLength, isPlaceholderName } from "../core/PlanSummary";
import { localeFor } from "../helpers/locale";
import { PlanTitle, activityBoss, activityTitle, planTitle, relativeTime, timeOf } from "../pages/home/home.utils";
import { IGameService } from "./game.service-interface";
import { gameServiceToken } from "./game.service-provider";
import { ActivitySource, IRecentActivity } from "./RecentActivitiesService";

/** The tables a plan in a list can be opened as. */
export const PLAN_TABLE_VIEWS: readonly { name: string; label: string }[] = [
  { name: "defence", label: "tables.defensive" },
  { name: "descriptive", label: "tables.timeline" },
  { name: "mitigations", label: "tables.mitigations" },
  { name: "mitWithAbilities", label: "tables.mitWithAbilities" },
  { name: "damageTaken", label: "tables.damageTaken" },
  { name: "cooldownUse", label: "tables.cooldownUse" },
  { name: "cheatSheet", label: "tables.cheatSheet" },
];

/** Job icons a plan in a list shows before it counts the rest. */
const SHOWN_JOBS = 8;

export interface PlanJobIcon {
  name: string;
  icon: string;
}

/**
 * What a plan in a list is called and what is said about it, in the user's language: the home
 * page and the dialog with all plans say the same.
 */
@Injectable({ providedIn: "root" })
export class PlanNamesService {

  private readonly dateFormats = new Map<string, Intl.DateTimeFormat>();

  constructor(
    @Inject(gameServiceToken) private gameService: IGameService,
    private translate: TranslateService,
  ) { }

  title(item: Partial<IRecentActivity>): string {
    return this.titleText(activityTitle(item));
  }

  /** The plan is called after its party: its job icons would say it twice. */
  titledByParty(item: Partial<IRecentActivity>): boolean {
    return activityTitle(item).from === "party";
  }

  /**
   * A plan saved to the account: its name, else what this browser knows of it (`activities`),
   * else when it was made. A plan opened once has its "new" from the server until it is saved.
   */
  savedTitle(fight: IFight, activities: Partial<IRecentActivity>[]): string {
    if (!isPlaceholderName(fight.name)) {
      return fight.name.trim();
    }
    const id = (fight.id || "").toLowerCase();
    const known = activities.find(a => (a.id || "").toLowerCase() === id);
    return this.titleText(known
      ? activityTitle(known)
      : planTitle(undefined, undefined, fight.dateCreated || fight.dateModified));
  }

  /** The boss of the plan when the title does not say it. */
  boss(item: Partial<IRecentActivity>): string {
    return activityBoss(item);
  }

  /** The icon of the boss: of the fight for an FFLogs import, of the template for a plan. */
  avatarBoss(item: Partial<IRecentActivity>): number | null {
    return item.source === ActivitySource.FFLogs ? item.boss || null : item.summary?.encounter || null;
  }

  /** The party of the plan as icons, the first few of it. */
  jobs(item: Partial<IRecentActivity>): PlanJobIcon[] {
    return (item.summary?.jobs || []).slice(0, SHOWN_JOBS).map(name => {
      const job = this.gameService.jobRegistry.getJob(name);
      const lang = this.translate.getCurrentLang();
      return { name: (job?.fullNameTranslation as Record<string, string> | undefined)?.[lang] || job?.fullName || name, icon: job?.icon || "" };
    });
  }

  /** How many jobs of the party there is no room for. */
  moreJobs(item: Partial<IRecentActivity>): number {
    return Math.max(0, (item.summary?.jobs || []).length - SHOWN_JOBS);
  }

  planLength(item: Partial<IRecentActivity>): string {
    const length = item.summary?.length;
    return length ? formatPlanLength(length) : "";
  }

  bossIcon(id: number): string {
    return "https://assets.rpglogs.com/img/ff/bosses/" + id + "-icon.jpg";
  }

  monogram(name: string): string {
    // words only: a party title has dots between its jobs
    const words = (name || "?").trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
    return ((words[0] || "?")[0] + (words.length > 1 ? words[1][0] : "")).toUpperCase();
  }

  ago(timestamp: Date | string | undefined, now: Date): string {
    return relativeTime(timestamp, now, this.translate.getCurrentLang());
  }

  private titleText(title: PlanTitle): string {
    switch (title.from) {
      case "party":
        return title.jobs.map(name => this.jobShortName(name)).join(" · ");
      case "date": {
        const time = timeOf(title.date);
        return time
          ? this.translate.instant("home.planFrom", { date: this.dateFormat().format(time) })
          : this.translate.instant("home.untitled");
      }
      default:
        return title.text;
    }
  }

  private dateFormat(): Intl.DateTimeFormat {
    const locale = localeFor(this.translate.getCurrentLang());
    let format = this.dateFormats.get(locale);
    if (!format) {
      format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      this.dateFormats.set(locale, format);
    }
    return format;
  }

  private jobShortName(name: string): string {
    const job = this.gameService.jobRegistry.getJob(name);
    const lang = this.translate.getCurrentLang();
    return (job?.translation as Record<string, string> | undefined)?.[lang] || name;
  }
}
