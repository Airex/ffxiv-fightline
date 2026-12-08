import { HttpClient } from "@angular/common/http";
import { tap, debounceTime } from "rxjs/operators";
import { Observable, of } from "rxjs";
import { LocalStorageService } from "./LocalStorageService";
import {
  BaseEventFields,
  CorrectReportEventsResponse,
  Parse,
  ReportFightsResponse,
  Zone,
} from "../core/FFLogs";
import * as _ from "lodash";
import { Parser } from "../core/Parser";
import { IJobRegistryService } from "./jobregistry.service-interface";
import { GetEventsOptions, IDataService } from "./data.service-interface";
import { SettingsService } from "./SettingsService";

export class FFLogsService implements IDataService {
  constructor(
    private jobRegistry: IJobRegistryService,
    private httpClient: HttpClient,
    private fflogsUrl: string,
    private apiKey: string,
    private settings: SettingsService,
    private storage: LocalStorageService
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

  async getFight(code: string): Promise<ReportFightsResponse> {
    return this.getCached<ReportFightsResponse>(
      "fights_cache",
      code,
      15,
      // a report gets new fights while it is being logged: keep its list for 5 minutes only
      5 / (24 * 60),
      async () => {
        const url = `${this.fflogsUrl}v1/report/fights/${encodeURIComponent(
          code
        )}?translate=true&api_key=${this.apiKey}`;
        return await this.httpClient.get<ReportFightsResponse>(url).toPromise();
      },
      // FFLogs answers without fights while it is still processing a new report: ask again next time
      (report) => !!report && !report.processing && !!report.fights
    );
  }

  private loadFightChunk(
    code: string,
    instance: number,
    start: number,
    end: number,
    filter: string,
    translate: boolean
  ): Observable<CorrectReportEventsResponse> {
    const url = `${this.fflogsUrl}v1/report/events/${code}?translate=${
      translate ? 1 : 0
    }&api_key=${
      this.apiKey
    }&start=${start}&end=${end}&actorinstance=${instance}&filter=${filter}`;
    return this.httpClient.get<CorrectReportEventsResponse>(url);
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

    const f = await this.getFight(code);
    const parser = new Parser(instance, f);

    // boss-only and translated requests return different events for the same fight;
    // older versions kept any of them under the bare code and instance, so those
    // entries are not read: the "v2:" prefix leaves them to expire
    const eventsKey =
      `v2:${code}:${instance}` + (options?.bossAttacksOnly ? ":boss" : "") + (translate ? "" : ":raw");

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
        let a: CorrectReportEventsResponse = null;

        do {
          a = await this.loadFightChunk(
            code,
            instance,
            (a && a?.nextPageTimestamp) || foundFight.start_time,
            foundFight.end_time,
            filter,
            translate
          )
            .pipe(debounceTime(500))
            .toPromise();

          const diff =
            (a.nextPageTimestamp || foundFight.end_time) -
            foundFight.start_time;
          const percentage =
            diff / (foundFight.end_time - foundFight.start_time);
          callBack(percentage);

          events.push(...a.events);
        } while (a && a.nextPageTimestamp && a.events.length > 0);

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
    const observable = this.httpClient
      .get<Zone[]>(`${this.fflogsUrl}v1/zones?api_key=${this.apiKey}`)
      .pipe(
        tap((x) => {
          this.storage.setObject("zones_cache", {
            key: "",
            data: x,
            timestamp: Date.now(),
          });
        })
      );
    return observable;
  }

  getParses(
    characterName: string,
    serverName: string,
    region: string
  ): Observable<Parse[]> {
    const url = `${this.fflogsUrl}v1/parses/character/${encodeURIComponent(
      characterName
    )}/${encodeURIComponent(serverName)}/${encodeURIComponent(
      region
    )}?api_key=${this.apiKey}`;
    const observable = this.httpClient.get<Parse[]>(url);
    return observable;
  }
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
