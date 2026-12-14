import {
  FFLogsAnswerError,
  FFLogsApiSource,
  FFLogsClient,
  FFLogsError,
  isReportCode,
  OutOfPointsError,
  rankingsPageOf,
  retryAfter,
} from "./fflogs";

interface Call {
  url: string;
  authorization: string;
  body: string;
}

/** An answer of FFLogs, as far as the client reads one. */
const answer = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: async () => body,
  }) as unknown as Response;

/** A client whose calls are answered in turn by `answers`; the token is asked for as it would be. */
function client(answers: (Response | Error)[], pause = 0) {
  const calls: Call[] = [];
  const slept: number[] = [];
  const logged: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    calls.push({ url, authorization: headers.Authorization, body: String(init.body) });
    if (url.endsWith("/oauth/token")) {
      return answer(200, { access_token: "token" + calls.filter((c) => c.url.endsWith("/oauth/token")).length });
    }
    const next = answers.shift();
    if (!next) {
      throw new Error("no answer left");
    }
    if (next instanceof Error) {
      throw next;
    }
    return next;
  }) as unknown as typeof fetch;
  const made = new FFLogsClient({
    clientId: "id",
    clientSecret: "secret",
    fetch: fetcher,
    sleep: async (ms) => void slept.push(ms),
    log: (text) => void logged.push(text),
    pause,
  });
  return { made, calls, slept, logged, api: () => calls.filter((c) => !c.url.endsWith("/oauth/token")) };
}

describe("FFLogsClient", () => {
  it("asks for a token once, with the client's id and secret, and sends it with each call", async () => {
    const { made, calls } = client([answer(200, { data: { a: 1 } }), answer(200, { data: { a: 2 } })]);

    expect(await made.query("query { a }")).toEqual({ a: 1 });
    expect(await made.query("query { a }", { x: 1 })).toEqual({ a: 2 });

    expect(calls.map((c) => c.url)).toEqual([
      "https://www.fflogs.com/oauth/token",
      "https://www.fflogs.com/api/v2/client",
      "https://www.fflogs.com/api/v2/client",
    ]);
    expect(calls[0].authorization).toBe("Basic " + btoa("id:secret"));
    expect(calls[1].authorization).toBe("Bearer token1");
    expect(JSON.parse(calls[2].body)).toEqual({ query: "query { a }", variables: { x: 1 } });
    expect(made.calls).toBe(2);
  });

  it("waits as long as FFLogs says when it asks to slow down, then asks again", async () => {
    const { made, slept, logged } = client([answer(429, {}, { "retry-after": "7" }), answer(200, { data: { a: 1 } })]);

    expect(await made.query("query { a }")).toEqual({ a: 1 });
    expect(slept).toEqual([7000]);
    expect(logged[0]).toContain("7 s");
  });

  it("asks for a new token when FFLogs refuses the one it has", async () => {
    const { made, api } = client([answer(401), answer(200, { data: { a: 1 } })]);

    expect(await made.query("query { a }")).toEqual({ a: 1 });
    expect(api().map((c) => c.authorization)).toEqual(["Bearer token1", "Bearer token2"]);
  });

  it("tries again when FFLogs fails or cannot be reached, and gives up after a few times", async () => {
    const ok = client([answer(502), new Error("socket hang up"), answer(200, { data: { a: 1 } })]);
    expect(await ok.made.query("query { a }")).toEqual({ a: 1 });

    const down = client([answer(500), answer(500), answer(500), answer(500), answer(200, { data: {} })]);
    await expect(down.made.query("query { a }")).rejects.toThrow(FFLogsError);
    expect(down.api().length).toBe(4);
  });

  it("says so when FFLogs answers with an error and no data", async () => {
    const { made } = client([answer(200, { errors: [{ message: "This report does not exist." }] })]);

    await expect(made.query("query { a }")).rejects.toThrow(new FFLogsAnswerError("This report does not exist."));
  });

  it("keeps the data when FFLogs adds an error about a part of it", async () => {
    const { made } = client([answer(200, { data: { report: null }, errors: [{ message: "No access" }] })]);

    expect(await made.query("query { a }")).toEqual({ report: null });
  });

  it("does not ask again for what FFLogs refuses outright", async () => {
    const { made, api } = client([answer(400), answer(200, { data: {} })]);

    await expect(made.query("query { a }")).rejects.toThrow("FFLogs answered 400");
    expect(api().length).toBe(1);
  });

  it("leaves time between two calls", async () => {
    const { made, slept } = client([answer(200, { data: {} }), answer(200, { data: {} })], 60_000);

    await made.query("query { a }");
    await made.query("query { a }");

    expect(slept.length).toBe(1);
    expect(slept[0]).toBeGreaterThan(59_000);
  });

  const rate = (spent: number, resetIn = 600) =>
    answer(200, { data: { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: spent, pointsResetIn: resetIn } } });

  it("goes on while the hour has the points asked for", async () => {
    const { made, slept } = client([rate(3500)]);

    await made.reserve(80, true);

    expect(slept).toEqual([]);
  });

  it("waits for the points to come back when the hour's are nearly spent", async () => {
    const { made, slept, logged } = client([rate(3550, 600), rate(1)]);

    const left = await made.reserve(80, true);

    expect(slept).toEqual([605_000]);
    expect(logged[0]).toContain("11 min");
    expect(left.pointsSpentThisHour).toBe(1);
  });

  it("stops instead when told not to wait", async () => {
    const { made, slept } = client([rate(3550, 600)]);

    await expect(made.reserve(80, false)).rejects.toThrow(OutOfPointsError);
    expect(slept).toEqual([]);
  });
});

describe("retryAfter", () => {
  it("reads seconds or a date, and waits a minute without either", () => {
    expect(retryAfter("30")).toBe(30_000);
    expect(retryAfter(null)).toBe(60_000);
    expect(retryAfter("soon")).toBe(60_000);
    expect(retryAfter("Sat, 12 Dec 2026 12:00:10 GMT", Date.parse("2026-12-12T12:00:00Z"))).toBe(10_000);
    // never longer than an hour, whatever the header says
    expect(retryAfter("86400")).toBe(3_600_000);
  });
});

describe("rankingsPageOf", () => {
  const rows = {
    page: 1,
    hasMorePages: true,
    count: 3,
    rankings: [
      { duration: 464744, report: { code: "mVCt9aDdzq2Q8BLJ", fightID: 18 }, server: { name: "x" } },
      { duration: 470000, report: { code: "bad code!", fightID: 2 } },
      { duration: 480000, report: null },
    ],
  };

  it("reads the kills of a page, whether it comes as an object or as a string of JSON", () => {
    const expected = { kills: [{ code: "mVCt9aDdzq2Q8BLJ", fightId: 18, duration: 464744 }], hasMore: true };

    expect(rankingsPageOf(rows)).toEqual(expected);
    expect(rankingsPageOf(JSON.stringify(rows))).toEqual(expected);
  });

  it("has no kills for what is not a page", () => {
    expect(rankingsPageOf(null)).toEqual({ kills: [], hasMore: false });
    expect(rankingsPageOf("not json")).toEqual({ kills: [], hasMore: false });
    expect(rankingsPageOf({ page: 64, hasMorePages: false, count: 0, rankings: [] })).toEqual({ kills: [], hasMore: false });
  });
});

describe("isReportCode", () => {
  it("takes letters and digits only", () => {
    expect(isReportCode("mVCt9aDdzq2Q8BLJ")).toBe(true);
    expect(isReportCode("a:1")).toBe(false);
    expect(isReportCode("../etc")).toBe(false);
  });
});

describe("FFLogsApiSource", () => {
  it("asks for one fight of a report, public reports only, and no names of players", async () => {
    const { made, api } = client([answer(200, { data: { reportData: { report: null } } })]);

    expect(await new FFLogsApiSource(made).report("mVCt9aDdzq2Q8BLJ", 18)).toBeNull();

    const sent = JSON.parse(api()[0].body) as { query: string; variables: unknown };
    expect(sent.variables).toEqual({ code: "mVCt9aDdzq2Q8BLJ", fight: 18 });
    expect(sent.query).toContain("allowUnlisted: false");
    expect(sent.query).toContain("actors { id gameID type subType petOwner }");
    expect(sent.query).not.toContain("title");
  });

  it("asks for the speed ranking of a boss at a difficulty, by page", async () => {
    const { made, api } = client([
      answer(200, { data: { worldData: { encounter: { fightRankings: { hasMorePages: false, rankings: [] } } } } }),
    ]);

    expect(await new FFLogsApiSource(made).rankings(101, 101, 3)).toEqual({ kills: [], hasMore: false });

    const sent = JSON.parse(api()[0].body) as { query: string; variables: unknown };
    expect(sent.variables).toEqual({ id: 101, difficulty: 101, page: 3 });
    expect(sent.query).toContain("metric: speed");
  });
});
