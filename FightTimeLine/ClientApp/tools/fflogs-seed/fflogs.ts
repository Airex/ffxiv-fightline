import { V2EventsPage, V2Report } from "../../src/core/FFLogsV2";
import { RankedKill, RankingsPage } from "./seed";

/*
 * FFLogs' v2 API with the client's own token (client credentials): public data only, so a
 * private report is never read. Calls are made one at a time, with a pause between them, and
 * the hour's points are watched: the script waits for them rather than run into the limit.
 * Nothing FFLogs answers is kept on disk as it came (its answers say "no-cache").
 */

export const FFLOGS_BASE_URL = "https://www.fflogs.com";

/** FFLogs' points for the hour. */
export interface RateLimit {
  limitPerHour: number;
  pointsSpentThisHour: number;
  /** Seconds until the points are given back. */
  pointsResetIn: number;
}

export class FFLogsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FFLogsError";
  }
}

/**
 * FFLogs answered, with an error and no data: about what was asked for (a report it does not
 * have), not about the connection. The script goes on with the next thing.
 */
export class FFLogsAnswerError extends FFLogsError {
  constructor(message: string) {
    super(message);
    this.name = "FFLogsAnswerError";
  }
}

/** The points are spent and the script was told not to wait for them. */
export class OutOfPointsError extends FFLogsError {
  constructor(public readonly resetIn: number) {
    super(`FFLogs' points for the hour are spent; they come back in ${Math.ceil(resetIn / 60)} min`);
    this.name = "OutOfPointsError";
  }
}

export interface FFLogsClientOptions {
  clientId: string;
  clientSecret: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (text: string) => void;
  /** Milliseconds between two calls. */
  pause?: number;
}

const MAX_TRIES = 4;
const REQUEST_TIMEOUT_MS = 60_000;

export class FFLogsClient {
  private token: string | undefined;
  private lastCall = 0;
  /** How many calls of the API were made. */
  calls = 0;

  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly log: (text: string) => void;
  private readonly pause: number;

  constructor(private readonly options: FFLogsClientOptions) {
    this.baseUrl = (options.baseUrl || FFLOGS_BASE_URL).replace(/\/+$/, "");
    this.fetch = options.fetch || ((input, init) => fetch(input, init));
    this.sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.log = options.log || (() => undefined);
    this.pause = options.pause ?? 250;
  }

  /** The "data" of a GraphQL answer. Waits and asks again when FFLogs says to slow down. */
  async query<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    let failure = "FFLogs did not answer";
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      let response: Response;
      try {
        response = await this.send(query, variables);
      } catch (error) {
        if (error instanceof FFLogsError) {
          throw error;
        }
        failure = "FFLogs could not be reached: " + (error instanceof Error ? error.message : String(error));
        await this.sleep(5000 * attempt);
        continue;
      }
      if (response.status === 429) {
        const wait = retryAfter(response.headers.get("retry-after"));
        failure = "FFLogs answered 429 (too many requests)";
        this.log(`FFLogs asks to slow down; waiting ${Math.ceil(wait / 1000)} s`);
        await this.sleep(wait);
        continue;
      }
      if (response.status === 401) {
        // the token ran out or was dropped: once more with a new one
        failure = "FFLogs refused the token";
        this.token = undefined;
        continue;
      }
      if (response.status >= 500) {
        failure = `FFLogs answered ${response.status}`;
        await this.sleep(5000 * attempt);
        continue;
      }
      if (!response.ok) {
        throw new FFLogsError(`FFLogs answered ${response.status}`);
      }
      const body = (await response.json()) as { data?: T; errors?: { message?: string }[] };
      if (!body || !body.data) {
        throw new FFLogsAnswerError(body?.errors?.[0]?.message || "FFLogs answered without data");
      }
      // with data, an error is about a part of it (a report FFLogs does not show comes as null)
      return body.data;
    }
    throw new FFLogsError(failure);
  }

  private async send(query: string, variables: Record<string, unknown>): Promise<Response> {
    const token = await this.getToken();
    const since = Date.now() - this.lastCall;
    if (since < this.pause) {
      await this.sleep(this.pause - since);
    }
    this.lastCall = Date.now();
    this.calls++;
    return this.fetch(this.baseUrl + "/api/v2/client", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  private async getToken(): Promise<string> {
    if (this.token) {
      return this.token;
    }
    const { clientId, clientSecret } = this.options;
    const response = await this.fetch(this.baseUrl + "/oauth/token", {
      method: "POST",
      headers: {
        Authorization: "Basic " + btoa(clientId + ":" + clientSecret),
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      // never the answer's text: it could repeat what was sent
      throw new FFLogsError(`FFLogs refused the client's id and secret (${response.status})`);
    }
    const body = (await response.json()) as { access_token?: string };
    if (!body?.access_token) {
      throw new FFLogsError("FFLogs gave no token");
    }
    this.token = body.access_token;
    return this.token;
  }

  async rateLimit(): Promise<RateLimit> {
    const data = await this.query<{ rateLimitData: RateLimit }>(
      "query { rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }"
    );
    return data.rateLimitData;
  }

  /**
   * Makes sure the hour has `needed` points left: waits for the points to come back, or throws
   * OutOfPointsError when told not to wait.
   */
  async reserve(needed: number, wait: boolean): Promise<RateLimit> {
    let rate = await this.rateLimit();
    while (rate.limitPerHour - rate.pointsSpentThisHour < needed) {
      if (!wait) {
        throw new OutOfPointsError(rate.pointsResetIn);
      }
      const seconds = Math.max(1, rate.pointsResetIn) + 5;
      this.log(
        `FFLogs' points for the hour are nearly spent (${Math.round(rate.pointsSpentThisHour)} of ${rate.limitPerHour}); ` +
          `waiting ${Math.ceil(seconds / 60)} min for them to come back`
      );
      await this.sleep(seconds * 1000);
      rate = await this.rateLimit();
    }
    return rate;
  }
}

/** Milliseconds to wait from a Retry-After header: seconds or a date; a minute without one. */
export function retryAfter(header: string | null, now: number = Date.now()): number {
  const fallback = 60_000;
  if (!header) {
    return fallback;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return Math.min(Math.max(seconds, 1), 3600) * 1000;
  }
  const date = Date.parse(header);
  return Number.isNaN(date) ? fallback : Math.min(Math.max(date - now, 1000), 3600_000);
}

// ---------------------------------------------------------------- what the script asks

/** A zone with its bosses, as the app's boss list needs it. */
export interface SeedZone {
  id: number;
  name: string;
  frozen: boolean;
  encounters: { id: number; name: string }[];
  brackets: { min: number; max: number; bucket: number; type: string } | null;
  difficulties: { id: number; name: string; sizes: number[] }[];
}

const ZONES = `
  query {
    worldData {
      zones {
        id name frozen
        encounters { id name }
        brackets { min max bucket type }
        difficulties { id name sizes }
      }
    }
  }`;

const RANKINGS = `
  query ($id: Int!, $difficulty: Int!, $page: Int!) {
    worldData {
      encounter(id: $id) {
        fightRankings(metric: speed, difficulty: $difficulty, page: $page)
      }
    }
  }`;

// No names of players, no title: the attacks need neither. Unlisted reports are not asked for.
const REPORT = `
  query ($code: String!, $fight: Int!) {
    reportData {
      report(code: $code, allowUnlisted: false) {
        code startTime endTime visibility
        zone { id name }
        archiveStatus { isArchived isAccessible }
        fights(fightIDs: [$fight], translate: true) {
          id encounterID name difficulty size kill startTime endTime
          friendlyPlayers
          friendlyPets { id gameID petOwner }
          enemyNPCs { id gameID instanceCount groupCount petOwner }
          enemyPets { id gameID petOwner }
        }
        masterData(translate: true) {
          lang
          abilities { gameID name icon type }
          actors { id gameID type subType petOwner }
        }
      }
    }
  }`;

const EVENTS = `
  query ($code: String!, $fight: Int!, $start: Float, $end: Float, $filter: String) {
    reportData {
      report(code: $code, allowUnlisted: false) {
        events(fightIDs: [$fight], startTime: $start, endTime: $end, filterExpression: $filter,
               translate: true, includeResources: true, limit: 10000) {
          data nextPageTimestamp
        }
      }
    }
  }`;

/** What collecting reads of FFLogs: the real API, or a stand-in in a spec. */
export interface FFLogsSource {
  zones(): Promise<SeedZone[]>;
  rankings(encounter: number, difficulty: number, page: number): Promise<RankingsPage>;
  /** The report with that one fight; null for a report that is not found or not public. */
  report(code: string, fight: number): Promise<V2Report | null>;
  events(code: string, fight: number, start: number, end: number, filter: string): Promise<V2EventsPage>;
}

/** A JSON scalar of the schema: an object, or the same as a string of JSON. */
function json(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** The kills of a page of fight rankings; rows without a report or a fight are left out. */
export function rankingsPageOf(value: unknown): RankingsPage {
  const page = json(value) as { hasMorePages?: unknown; rankings?: unknown } | null;
  const rows = Array.isArray(page?.rankings) ? page.rankings : [];
  const kills: RankedKill[] = [];
  rows.forEach((row: { duration?: unknown; report?: { code?: unknown; fightID?: unknown } }) => {
    const code = row?.report?.code;
    const fightId = row?.report?.fightID;
    if (typeof code === "string" && isReportCode(code) && Number.isInteger(fightId) && (fightId as number) > 0) {
      kills.push({ code, fightId: fightId as number, duration: typeof row.duration === "number" ? row.duration : 0 });
    }
  });
  return { kills, hasMore: page?.hasMorePages === true };
}

/** A report's code as FFLogs writes them: letters and digits. */
export const isReportCode = (code: string): boolean => /^[A-Za-z0-9]{8,40}$/.test(code);

export class FFLogsApiSource implements FFLogsSource {
  constructor(private readonly client: FFLogsClient) {}

  async zones(): Promise<SeedZone[]> {
    const data = await this.client.query<{ worldData: { zones: SeedZone[] | null } }>(ZONES);
    return (data.worldData?.zones || []).map((zone) => ({
      id: zone.id,
      name: zone.name,
      frozen: !!zone.frozen,
      encounters: zone.encounters || [],
      brackets: zone.brackets || null,
      difficulties: zone.difficulties || [],
    }));
  }

  async rankings(encounter: number, difficulty: number, page: number): Promise<RankingsPage> {
    const data = await this.client.query<{ worldData: { encounter: { fightRankings: unknown } | null } }>(RANKINGS, {
      id: encounter,
      difficulty,
      page,
    });
    return rankingsPageOf(data.worldData?.encounter?.fightRankings);
  }

  async report(code: string, fight: number): Promise<V2Report | null> {
    const data = await this.client.query<{ reportData: { report: V2Report | null } | null }>(REPORT, { code, fight });
    return data.reportData?.report || null;
  }

  async events(code: string, fight: number, start: number, end: number, filter: string): Promise<V2EventsPage> {
    const data = await this.client.query<{ reportData: { report: { events: V2EventsPage | null } | null } | null }>(
      EVENTS,
      { code, fight, start, end, filter }
    );
    return data.reportData?.report?.events || { data: [], nextPageTimestamp: null };
  }
}
