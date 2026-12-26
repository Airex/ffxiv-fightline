import { PublishRotationRequest } from "../../src/core/RotationGallery";
import { run } from "./cli";

const answer = (status: number, body?: unknown) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? "" : JSON.stringify(body)),
  }) as unknown as Response;

/** The site: signs in, keeps what is published, and refuses what it is told to. */
function site(options: { refuse?: (request: PublishRotationRequest) => Response | null; signIn?: Response; list?: Response } = {}) {
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
  const rotations: PublishRotationRequest[] = [];
  const fetcher = async (url: string, init: RequestInit): Promise<Response> => {
    const path = url.replace("https://site.example", "");
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: init.method, path, body });
    if (path === "/api/token/createToken") {
      return options.signIn || answer(200, { token: "jwt" });
    }
    if (path === "/api/rotations/list?list=mine&page=0") {
      return options.list || answer(200, { items: rotations.map((r) => ({ ...r, removed: null })), total: rotations.length, page: 0, pageSize: 24 });
    }
    if (path.startsWith("/api/rotations/item/")) {
      const rotation = rotations.find((r) => path.endsWith("/" + r.id));
      return answer(200, { rotation, data: rotation.data });
    }
    if (path === "/api/rotations/publish") {
      const refusal = options.refuse?.(body);
      if (refusal) {
        return refusal;
      }
      rotations.push({ ...body, id: "id" + rotations.length });
      return answer(200, {});
    }
    return answer(404);
  };
  return { fetcher: fetcher as unknown as typeof fetch, calls, rotations };
}

const ACCOUNT = { FTL_USER: "Importer", FTL_PASSWORD: "s3cret" };
const PUBLISH = ["publish", "--site", "https://site.example", "--jobs", "DRK,NIN"];

async function start(argv: string[], env: Record<string, string>, fetcher?: typeof fetch) {
  const out: string[] = [];
  const errors: string[] = [];
  const code = await run(argv, env, { log: (text) => void out.push(text), error: (text) => void errors.push(text) }, { fetch: fetcher });
  return { code, out, errors };
}

describe("the script", () => {
  it("prints the help", async () => {
    const { code, out } = await start(["help"], {});

    expect(code).toBe(0);
    expect(out[0]).toContain("publish --site");
  });

  it("answers 2 for a command line it cannot read", async () => {
    const { code, errors } = await start(["publish"], ACCOUNT);

    expect(code).toBe(2);
    expect(errors).toEqual(["publish needs the site: --site https://...", 'Run it with "help" for the commands and their options']);
  });
});

describe("list", () => {
  it("prints the rotations, without an account and without the site", async () => {
    const { fetcher, calls } = site();

    const { code, out, errors } = await start(["list", "--jobs", "DRK,BRD"], {}, fetcher);

    expect(code).toBe(0);
    expect(errors).toEqual([]);
    expect(calls).toEqual([]);
    expect(out).toHaveLength(5);
    expect(out[0]).toMatch(/^DRK {2}Standard opener +GCD 2\.50 +\d+\.\d potency a second +\d+ s {2}3 before the pull, \d+ after$/);
    expect(out[1]).toMatch(/^BRD .* GCD 2\.48 /);
    expect(out[4]).toBe("4 rotations");
  });
});

describe("publish", () => {
  it("publishes what the site has not, and nothing the second time", async () => {
    const { fetcher, calls } = site();

    const first = await start(PUBLISH, ACCOUNT, fetcher);

    expect(first).toEqual({
      code: 0,
      errors: [],
      out: [
        "3 rotations for https://site.example as Importer",
        "NIN Standard, Kunai's Bane after the 3rd GCD: made",
        "NIN Standard, Kunai's Bane after the 4th GCD: made",
        "DRK Standard opener: made",
        "Done: 3 made, 0 changed, 0 skipped, 0 failed",
      ],
    });
    expect(calls.map((c) => c.path)).toEqual([
      "/api/token/createToken", "/api/rotations/list?list=mine&page=0",
      "/api/rotations/publish", "/api/rotations/publish", "/api/rotations/publish",
    ]);
    // the password goes to the site's sign-in and nowhere else
    expect(calls.filter((c) => JSON.stringify(c.body || {}).includes("s3cret"))).toHaveLength(1);

    calls.length = 0;
    const second = await start(PUBLISH, ACCOUNT, fetcher);

    expect(second.code).toBe(0);
    expect(second.out[1]).toBe("NIN Standard, Kunai's Bane after the 3rd GCD: skipped");
    expect(second.out[4]).toBe("Done: 0 made, 0 changed, 3 skipped, 0 failed");
    expect(calls.filter((c) => c.path === "/api/rotations/publish")).toEqual([]);
  });

  it("publishes nothing on a dry run", async () => {
    const { fetcher, calls, rotations } = site();
    await start(PUBLISH, ACCOUNT, fetcher);
    rotations.splice(1, 1);
    rotations[0].description = "Another";
    calls.length = 0;

    const { code, out } = await start([...PUBLISH, "--dry-run"], ACCOUNT, fetcher);

    expect(code).toBe(0);
    expect(out).toEqual([
      "3 rotations for https://site.example as Importer (dry run: nothing is published)",
      "NIN Standard, Kunai's Bane after the 3rd GCD: would be changed",
      "NIN Standard, Kunai's Bane after the 4th GCD: would be made",
      "DRK Standard opener: skipped",
      "Done: 1 would be made, 1 would be changed, 1 skipped, 0 failed",
    ]);
    expect(calls.filter((c) => c.path === "/api/rotations/publish")).toEqual([]);
  });

  it("answers 1 when a rotation was refused, after the rest", async () => {
    const { fetcher } = site({ refuse: (r) => (r.title.includes("4th") ? answer(400, { error: "title" }) : null) });

    const { code, out, errors } = await start(PUBLISH, ACCOUNT, fetcher);

    expect(code).toBe(1);
    expect(errors).toEqual(["NIN Standard, Kunai's Bane after the 4th GCD: failed: The site did not take it: title"]);
    expect(out[out.length - 1]).toBe("Done: 2 made, 0 changed, 0 skipped, 1 failed");
  });

  it("answers 1 when it cannot sign in, read the account's list or fit the new ones", async () => {
    const refused = await start(PUBLISH, ACCOUNT, site({ signIn: answer(401) }).fetcher);
    expect(refused).toEqual({ code: 1, out: [], errors: ["The site refused the account's name or password"] });

    const unread = site({ list: answer(500) });
    expect(await start(PUBLISH, ACCOUNT, unread.fetcher)).toMatchObject({ code: 1, errors: ["The site answered 500"] });

    const items = Array.from({ length: 48 }, (_, i) => ({ id: "r" + i, job: "PLD", title: "Mine " + i, removed: null }));
    const full = site({ list: answer(200, { items, total: 48, page: 0, pageSize: 48 }) });
    const { code, errors } = await start(PUBLISH, ACCOUNT, full.fetcher);
    expect(code).toBe(1);
    expect(errors[0]).toContain("has 48 published rotations and 3 would be added");
    expect(full.calls.some((c) => c.path === "/api/rotations/publish")).toBe(false);
  });

  it("names the variable that is missing, and takes no site that is not https", async () => {
    const { fetcher, calls } = site();

    const noUser = await start(PUBLISH, { FTL_PASSWORD: "s3cret" }, fetcher);
    expect(noUser).toEqual({ code: 2, out: [], errors: ["FTL_USER is not set in the environment"] });
    const noPassword = await start(PUBLISH, { FTL_USER: "Importer" }, fetcher);
    expect(noPassword).toEqual({ code: 2, out: [], errors: ["FTL_PASSWORD is not set in the environment"] });
    const plain = await start(["publish", "--site", "http://site.example"], ACCOUNT, fetcher);
    expect(plain).toEqual({ code: 1, out: [], errors: ["The site's address must start with https://"] });
    expect(calls).toEqual([]);
  });
});
