import { Injectable } from "@angular/core";
import { LocalStorageService } from "./LocalStorageService";
import { IPlanSummary, isPlaceholderName } from "../core/PlanSummary";

@Injectable({ providedIn: "root" })
export class RecentActivityService {
  private storageKey = "recentActivity";

  constructor(private storage: LocalStorageService) {

  }

  public load(): IRecentStorage {
    const result = this.storage.getObject<IRecentStorage>(this.storageKey);

    return result || {
      activities: []
    };
  }

  public save(storage: IRecentStorage) {
    this.storage.setObject(this.storageKey, storage);
  }


  public register(input: Partial<IRecentActivity>): void {
    const storage = this.load();

    input = { pinned: false, timestamp: new Date(), ...input };

    const found = storage.activities.find(t => t.id === input.id);
    if (found) {
      // keep what the user set on the entry, take the new name, url and time
      const merged = { ...found, ...input, pinned: found.pinned };
      // the name a new fight gets from the server does not replace a real one, such as
      // the fight name of an FFLogs import
      if (isPlaceholderName(input.name) && !isPlaceholderName(found.name)) {
        merged.name = found.name;
      }
      // a plan imported from FFLogs stays one when it is opened again
      if (found.source === ActivitySource.FFLogs) {
        merged.source = ActivitySource.FFLogs;
        merged.boss = input.boss || found.boss;
      }
      storage.activities.push(merged);
    }
    else {
      // when it was first listed: what an entry with nothing else to go by is called after
      storage.activities.push({ created: input.timestamp, ...input });
    }

    let result = new Array<Partial<IRecentActivity>>();
    const map = {};
    for (const item of storage.activities.reverse()) {
      if (!map[item.id]) {
        map[item.id] = {}; // set any value to Map
        result.push(item);
      }
    }
    result = result.reverse();
    if (result.length > 20) {
      result.splice(0, result.length - 20);
    }

    storage.activities = result;

    this.save(storage);

  }

  /**
   * Keeps what the plan holds with its entry. The entry keeps its place and time: a plan
   * not listed yet (nobody changed it) gets no entry from this.
   */
  public describe(id: string, summary: IPlanSummary): void {
    if (!id) {
      return;
    }
    const storage = this.load();
    const found = storage.activities.find(t => t.id?.toLowerCase() === id.toLowerCase());
    if (found) {
      found.summary = summary;
      this.save(storage);
    }
  }
}

/**
 * A plan nobody changed yet is not put among the recent ones: an empty plan is of no
 * use on the home page. Its entry waits until the server stores its first change.
 */
export class RecentAfterChange {
  private waiting: Partial<IRecentActivity> | null = null;

  constructor(private recent: RecentActivityService) {}

  /** The entry is registered once a change of the plan is stored. */
  wait(entry: Partial<IRecentActivity>): void {
    this.waiting = entry;
  }

  /** The plan got its entry another way (a save, for one): nothing waits any more. */
  cancel(): void {
    this.waiting = null;
  }

  /** The server stored a change of the plan. */
  stored(): void {
    const entry = this.waiting;
    if (entry) {
      this.waiting = null;
      this.recent.register(entry);
    }
  }
}

export enum ActivitySource {
  FFLogs,
  Table,
  Timeline
}

export interface IRecentStorage {
  activities: Partial<IRecentActivity>[];

}

export interface IRecentActivity {
  id: string;
  source: ActivitySource;
  name: string;
  url: string;
  timestamp: Date;
  pinned: boolean;
  boss?: number;
  /** When the entry was first listed. */
  created?: Date;
  /** What the plan holds, as it was when it was last open here. */
  summary?: IPlanSummary;
}

export interface IFFLogsActivity extends  IRecentActivity {
  source: ActivitySource.FFLogs;
  url: string;
}
