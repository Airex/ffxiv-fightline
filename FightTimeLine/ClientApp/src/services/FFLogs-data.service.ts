import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom, from, Observable, of } from "rxjs";
import { map, tap } from "rxjs/operators";
import { LocalStorageService } from "./LocalStorageService";
import { BaseEventFields, Parse, ReportFightsResponse, Zone } from "../core/FFLogs";
import { isLive, toEvents, toReportFights, TranslatedReport, V2EventsPage, V2Report } from "../core/FFLogsV2";
import { Parser } from "../core/Parser";
import { IJobRegistryService } from "./jobregistry.service-interface";
import { FFLogsCharacter, GetEventsOptions, IDataService, ParsesCharacter } from "./data.service-interface";
import { SettingsService } from "./SettingsService";
import { FFLOGS_API, FFLOGS_HEADERS, FFLogsAuthService } from "./FFLogsAuthService";
import { CLOSED_POSITION, ENDING, PARTY_BUFFS } from "../core/Rotation/partyBuffs";

/** The page should connect FFLogs first: the server has no FFLogs token for this browser. */
export class FFLogsNotConnectedError extends Error {
  constructor() {
    super("Not connected to FFLogs");
    this.name = "FFLogsNotConnectedError";
  }
}

/** The most pages of events one fight is read in: a safeguard, a fight has a few. */
const MAX_EVENT_PAGES = 200;

/**
 * How long before a pull the rotation import asks for. On the live logs checked (2026) FFLogs sent
 * nothing from before the pull, even asked from earlier: the import works out what began then from
 * its end (core/Rotation/fflogsImport). Asked still, in case a report has more.
 */
const BEFORE_PULL_MS = 30 * 1000;

/**
 * What the rotation import reads of the party: every cast and begincast (the player's are picked
 * out after, with the party's buffs), the players' stats, and the Medicated status a potion gives.
 * Not by `source.id`, whose meaning for players this app has not checked; the syntax is the one
 * `Parser.createFilter` sends. 1000049: FFLogs counts statuses from 1,000,000, Medicated is 49.
 */
export const ROTATION_PARTY_FILTER =
  "type in ('begincast', 'cast', 'combatantinfo') or (type in ('applybuff') and ability.id in (1000049))";

/** ...and of the enemies: when they can be targeted. */
export const ROTATION_ENEMY_FILTER = "type in ('targetabilityupdate')";

/**
 * FFLogs reports, fights, events, parses and zones, through the site's server (/api/fflogs),
 * which calls FFLogs with the user's own FFLogs account. v2 answers are turned into the v1
 * shapes the app reads (core/FFLogsV2). What was loaded is kept in local storage for a while.
 */
export class FFLogsService implements IDataService {
  constructor(
    private jobRegistry: IJobRegistryService,
    private httpClient: HttpClient,
    private settings: SettingsService,
    private storage: LocalStorageService,
    private auth: FFLogsAuthService | null
  ) {}

  async getCached<T>(
    cacheKey: string,
    itemKey: string,
    maxItems: number,
    cacheDays: number,
    action: () => Promise<T>,
    /** Whether a freshly loaded value may be cached; one that is not is loaded again next time. */
    keep: (data: T) => boolean = () => true
  ): Promise<T> {
    let cache = this.storage.getObject<ICacheItem<T>[]>(cacheKey) || [];

    const maxAge = 1000 * 60 * 60 * 24 * cacheDays;

    const cached = cache.find(
      (it) => it.key === itemKey && cacheItemAge(it) < maxAge
    );
    const item = cached || { key: itemKey, timestamp: Date.now(), data: await action() };
    if (!cached && !keep(item.data)) {
      return item.data;
    }

    // The timestamp stays the time the item was loaded: restamping it on every read kept
    // an often-read item forever. Moving it to the end keeps the eviction below
    // least-recently-used.
    cache = cache.filter(
      (it) => it.key !== itemKey && cacheItemAge(it) < maxAge
    );
    cache.push(item);
    if (cache.length > maxItems) {
      cache.splice(0, cache.length - maxItems);
    }
    // event lists are large and local storage is small and shared with the settings:
    // drop the oldest entries until the cache fits its share
    while (cache.length > 0 && JSON.stringify(cache).length > maxCacheSize) {
      cache.shift();
    }

    this.storage.setObject(cacheKey, cache);

    return item.data;
  }

  getFight(code: string): Promise<ReportFightsResponse> {
    return this.getReport(code);
  }

  /** The report in v1 shape, with its abilities and party for translating its events. */
  private getReport(code: string): Promise<TranslatedReport> {
    return this.getCached<TranslatedReport>(
      "fights_cache",
      // "v2:": the entries of the v1 API, under the bare code, are left to expire
      "v2:" + code,
      15,
      // a report gets new fights while it is being logged: keep its list for 5 minutes only
      5 / (24 * 60),
      () => this.call(async () => toReportFights(await firstValueFrom(this.httpClient.get<V2Report>(
        `${FFLOGS_API}reports/${encodeURIComponent(code)}/fights?translate=true`, { headers: FFLOGS_HEADERS })))),
      // a fight still being logged will change: ask again next time
      (report) => !!report?.fights && !isLive(report)
    );
  }

  private loadEventsPage(
    code: string,
    fight: number,
    start: number,
    end: number,
    filter: string,
    translate: boolean,
    // resources: the boss's HP is a sync condition of boss templates, the players' max HP is read too
    resources = true,
    /** "enemies" for the events of the enemies; the server's default is the party's. */
    hostility?: "enemies"
  ): Promise<V2EventsPage> {
    return this.call(() => firstValueFrom(this.httpClient.post<V2EventsPage>(
      `${FFLOGS_API}reports/${encodeURIComponent(code)}/events`,
      { fight, start, end, filter, translate, resources, ...(hostility ? { hostility } : {}) },
      { headers: FFLOGS_HEADERS })));
  }

  /** Every page of events from `start` to `end`, following nextPageTimestamp as getEvents does. */
  private async loadAllEvents(
    code: string,
    fight: number,
    start: number,
    end: number,
    filter: string,
    hostility: "enemies" | undefined,
    report: TranslatedReport,
    progress: (part: number) => void
  ): Promise<BaseEventFields[]> {
    const events: BaseEventFields[] = [];
    let from = start;
    for (let pages = 0; pages < MAX_EVENT_PAGES; pages++) {
      const page = await this.loadEventsPage(code, fight, from, end, filter, true, false, hostility);
      events.push(...toEvents(page?.data || [], report));
      const next = page?.nextPageTimestamp;
      if (typeof next !== "number" || next <= from) {
        break;
      }
      progress((next - start) / Math.max(1, end - start));
      from = next;
    }
    return events;
  }

  /**
   * What the rotation planner's import reads of one player in a pull: their casts, stats and
   * potions (asked from `BEFORE_PULL_MS` before the pull), the other players' casts of party buffs, and when the
   * enemies could be targeted. Kept in the events cache under a key of its own; only what the
   * import reads is kept. Empty when the report has no such pull.
   */
  async getPlayerEvents(code: string, fight: number, player: number, callBack: (percentage: number) => void): Promise<BaseEventFields[]> {
    const report = await this.getReport(code);
    const found = (report?.fights || []).find((f) => f.id === fight);
    if (!found) {
      return [];
    }
    const buffActions = new Set([...PARTY_BUFFS.flatMap((b) => b.actions), CLOSED_POSITION, ENDING]);
    const events = await this.getCached<BaseEventFields[]>(
      "events_cache",
      `rotation1:${code}:${fight}:${player}`,
      10,
      10,
      async () => {
        const start = Math.max(0, found.start_time - BEFORE_PULL_MS);
        const party = await this.loadAllEvents(code, fight, start, found.end_time, ROTATION_PARTY_FILTER, undefined, report, (p) => callBack(p * 0.9));
        const enemies = await this.loadAllEvents(code, fight, start, found.end_time, ROTATION_ENEMY_FILTER, "enemies", report, (p) => callBack(0.9 + p * 0.1));
        callBack(1);
        return [...party, ...enemies].filter((e) => {
          const event = e as BaseEventFields & { type?: string; ability?: { guid: number } };
          return event.sourceID === player
            || event.type === "targetabilityupdate"
            || (event.type === "cast" && buffActions.has(event.ability?.guid));
        });
      }
    );
    return events || [];
  }

  async getEvents(
    code: string,
    instance: number,
    options: GetEventsOptions,
    callBack: (percentage: number) => void
  ): Promise<Parser> {
    const config = this.settings.load();
    const translate =
      config.fflogsImport.translate === undefined
        ? true
        : config.fflogsImport.translate;

    const report = await this.getReport(code);
    const parser = new Parser(instance, report);

    // "v3:": the events of the v2 API carry other fields than those older versions cached
    const eventsKey =
      `v3:${code}:${instance}` + (options?.bossAttacksOnly ? ":boss" : "") + (translate ? "" : ":raw");

    const resp = await this.getCached<BaseEventFields[]>(
      "events_cache",
      eventsKey,
      10,
      10,
      async () => {
        const foundFight = parser.fight;
        if (!foundFight) {
          return Promise.resolve(null);
        }

        const filter = parser.createFilter(
          this.jobRegistry,
          options?.bossAttacksOnly
        );
        const events: BaseEventFields[] = [];
        let start = foundFight.start_time;

        for (let pages = 0; pages < MAX_EVENT_PAGES; pages++) {
          const page = await this.loadEventsPage(code, instance, start, foundFight.end_time, filter, translate);
          events.push(...toEvents(page?.data || [], report));

          // FFLogs: follow nextPageTimestamp until it is null, even when a page is empty
          const next = page?.nextPageTimestamp;
          if (typeof next !== "number" || next <= start) {
            break;
          }
          callBack((next - foundFight.start_time) / Math.max(1, foundFight.end_time - foundFight.start_time));
          start = next;
        }

        callBack(1);
        return events;
      }
    );

    parser.setEvents(resp);
    return parser;
  }

  getZones(): Observable<Zone[]> {
    const cache = this.storage.getObject<ICacheItem<Zone[]>>("zones_cache");
    if (cache) {
      if (cacheItemAge(cache) < 1000 * 60 * 60 * 24) {
        return of(cache.data);
      }
    }
    // public data: the server asks FFLogs with the site's own token, no connection needed
    return this.httpClient.get<V2Zone[]>(FFLOGS_API + "zones", { headers: FFLOGS_HEADERS })
      .pipe(
        map((zones) => (zones || []).map(toZone)),
        tap((zones) => {
          this.storage.setObject("zones_cache", {
            key: "",
            data: zones,
            timestamp: Date.now(),
          });
        }),
      );
  }

  getParses(character: ParsesCharacter): Observable<Parse[]> {
    // the parses have the fields of v1's the dialog reads
    return from(this.call(() => firstValueFrom(this.httpClient.get<Parse[]>(
      `${FFLOGS_API}parses?characterId=${encodeURIComponent(character.id)}`, { headers: FFLOGS_HEADERS }))));
  }

  getCharacters(): Observable<FFLogsCharacter[]> {
    return from(this.call(async () => (await firstValueFrom(this.httpClient.get<V2Character[]>(
      FFLOGS_API + "characters", { headers: FFLOGS_HEADERS })) || []).map(toCharacter)));
  }

  /**
   * A call of the FFLogs api; when the server says the browser is not connected, the user is
   * asked to connect, and the call made once more.
   */
  private async call<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      if (!isNotConnected(error)) {
        throw error;
      }
      this.auth?.markDisconnected();
      if (!this.auth || !(await this.auth.askToConnect())) {
        throw new FFLogsNotConnectedError();
      }
      try {
        return await request();
      } catch (again) {
        throw isNotConnected(again) ? new FFLogsNotConnectedError() : again;
      }
    }
  }
}

function isNotConnected(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 401;
}

interface V2Zone {
  id: number;
  name: string;
  frozen: boolean;
  encounters?: { id: number; name: string }[] | null;
  brackets?: { min: number; max: number; bucket: number; type: string } | null;
  partitions?: { id: number; name: string; compactName: string; default: boolean }[] | null;
}

/** A zone as v1 gave it: the partitions' compact name was "compact". */
export function toZone(zone: V2Zone): Zone {
  return {
    id: zone.id,
    name: zone.name,
    frozen: !!zone.frozen,
    encounters: zone.encounters || [],
    brackets: zone.brackets || null,
    partitions: (zone.partitions || []).map(p => ({ name: p.name, compact: p.compactName, default: p.default })),
  };
}

interface V2Character {
  id: number;
  name: string;
  hidden?: boolean;
  server?: { slug: string; name: string; region?: { slug: string; compactName: string } | null } | null;
}

function toCharacter(c: V2Character): FFLogsCharacter {
  return {
    id: c.id,
    name: c.name,
    server: c.server?.name ?? "",
    region: c.server?.region?.compactName ?? c.server?.region?.slug ?? "",
    hidden: !!c.hidden,
  };
}

// characters of JSON one cache may take in local storage
const maxCacheSize = 2 * 1000 * 1000;

interface ICacheItem<T> {
  key: string;
  data: T;
  // milliseconds; caches written by older versions hold an ISO date string
  timestamp: number | string;
}

// A stored date comes back from JSON as a string: subtracting it gave NaN,
// which made every entry look expired.
function cacheItemAge(item: ICacheItem<unknown>): number {
  const age = Date.now() - new Date(item.timestamp).valueOf();
  return Number.isNaN(age) ? Number.POSITIVE_INFINITY : age;
}
