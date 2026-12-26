import { PublishedRotation, PublishRotationRequest } from "../../src/core/RotationGallery";
import { SiteError } from "../fflogs-seed/site";
import { OpenerRotation } from "./openers";
import { NoRoomError, PublishResult, publishRotations, RotationSite } from "./publish";

const item = (job: string, title = "Standard opener", change: Partial<OpenerRotation> = {}): OpenerRotation => ({
  request: {
    id: null,
    title,
    description: "From a chart",
    job,
    level: 100,
    data: JSON.stringify({ v: 1, job, name: title, steps: [{ a: 1 }], settings: { stats: { speed: 420 } } }),
    preview: '{"v":1,"before":[],"steps":[["a.png",1]]}',
    pps: 474.9,
    gcd: 250,
    opener: 31,
    loop: 0,
    buffs: false,
  },
  before: 0,
  after: 1,
  unusable: 0,
  readable: true,
  ...change,
});

/** A rotation as the site has it after it was published. */
const kept = (id: string, { request }: OpenerRotation, change: Partial<PublishedRotation> = {}) => ({
  rotation: { ...request, id, removed: null, ...change } as unknown as PublishedRotation,
  data: request.data,
});

function site(mine: { rotation: PublishedRotation; data: string }[] = [], refuse: (request: PublishRotationRequest) => SiteError | null = () => null) {
  const sent: PublishRotationRequest[] = [];
  const read: string[] = [];
  const fake: RotationSite = {
    myPublishedRotations: async () => mine.map((r) => r.rotation),
    publishedRotation: async (id) => {
      read.push(id);
      return mine.find((r) => r.rotation.id === id);
    },
    publishRotation: async (request) => {
      sent.push(request);
      const refusal = refuse(request);
      if (refusal) {
        throw refusal;
      }
      return {} as PublishedRotation;
    },
  };
  return { fake, sent, read };
}

const outcomes = (results: PublishResult[]) => results.map((r) => [r.job, r.outcome]);

describe("publishRotations", () => {
  it("makes the ones the account has not, the last first, so that the list leads with the first job", async () => {
    const { fake, sent } = site();

    const results = await publishRotations(fake, [item("PLD"), item("BRD", "A"), item("BRD", "B")], { dryRun: false });

    expect(sent.map((r) => [r.id, r.job, r.title])).toEqual([[null, "BRD", "B"], [null, "BRD", "A"], [null, "PLD", "Standard opener"]]);
    expect(sent[2]).toEqual(item("PLD").request);
    expect(outcomes(results)).toEqual([["BRD", "made"], ["BRD", "made"], ["PLD", "made"]]);
  });

  it("puts one in place of the account's own of the same job and title", async () => {
    const own = item("DRK");
    const { fake, sent } = site([kept("other-job", item("PLD")), kept("other-title", item("DRK", "Mine")), kept("own", own, { pps: 700 })]);

    const results = await publishRotations(fake, [own], { dryRun: false });

    expect(outcomes(results)).toEqual([["DRK", "changed"]]);
    expect(sent).toEqual([{ ...own.request, id: "own" }]);
  });

  it("leaves one alone that is as it was, however the server wrote its JSON", async () => {
    const own = item("DRK");
    const { fake, sent, read } = site([
      {
        ...kept("own", own, { pps: own.request.pps + 1e-12 }),
        data: '{ "settings": { "stats": { "speed": 420.0 } }, "steps": [{ "a": 1 }], "name": "Standard opener", "job": "DRK", "v": 1 }',
      },
    ]);

    const results = await publishRotations(fake, [own], { dryRun: false });

    expect(outcomes(results)).toEqual([["DRK", "none"]]);
    expect(read).toEqual(["own"]);
    expect(sent).toEqual([]);
  });

  it.each<[string, Partial<PublishedRotation>]>([
    ["description", { description: null }],
    ["row of icons", { preview: '{"v":1,"before":[],"steps":[["b.png",1]]}' }],
    ["potency a second", { pps: 474.90001 }],
    ["GCD", { gcd: 249 }],
    ["opener", { opener: 30 }],
    ["loop", { loop: 60 }],
    ["party buffs", { buffs: true }],
  ])("updates one whose %s differs", async (_, change) => {
    const { fake, sent } = site([kept("own", item("DRK"), change)]);

    expect(outcomes(await publishRotations(fake, [item("DRK")], { dryRun: false }))).toEqual([["DRK", "changed"]]);
    expect(sent.map((r) => r.id)).toEqual(["own"]);
  });

  it("updates one that is listed the same but holds another rotation", async () => {
    const { fake, sent } = site([{ ...kept("own", item("DRK")), data: item("DRK").request.data.replace("420", "500") }]);

    expect(outcomes(await publishRotations(fake, [item("DRK")], { dryRun: false }))).toEqual([["DRK", "changed"]]);
    expect(sent.map((r) => r.id)).toEqual(["own"]);
  });

  it("makes a new one in place of one a moderator removed", async () => {
    const { fake, sent } = site([kept("gone", item("DRK"), { removed: { reason: "Copied", date: "2026-12-26T00:00:00Z" } })]);

    expect(outcomes(await publishRotations(fake, [item("DRK")], { dryRun: false }))).toEqual([["DRK", "made"]]);
    expect(sent.map((r) => r.id)).toEqual([null]);
  });

  it("does not guess between two of the account's own, and goes on", async () => {
    const { fake, sent } = site([kept("one", item("DRK")), kept("two", item("DRK"))]);

    const results = await publishRotations(fake, [item("PLD"), item("DRK")], { dryRun: false });

    expect(results).toEqual([
      { job: "DRK", title: "Standard opener", outcome: "failed", reason: "the account has 2 published rotations of this job and title" },
      { job: "PLD", title: "Standard opener", outcome: "made" },
    ]);
    expect(sent.map((r) => r.job)).toEqual(["PLD"]);
  });

  it("does not send one with an ability that cannot be used, or with a row of icons that cannot be read", async () => {
    const { fake, sent } = site();

    const results = await publishRotations(
      fake, [item("PLD"), item("WAR", "A", { unusable: 1 }), item("WAR", "B", { readable: false })], { dryRun: false }
    );

    expect(results.map((r) => r.reason)).toEqual(["its row of icons cannot be read", "1 of its abilities cannot be used as placed", undefined]);
    expect(sent.map((r) => r.job)).toEqual(["PLD"]);
  });

  describe("with the most an account may have", () => {
    const many = (count: number) => Array.from({ length: count }, (_, i) => kept("r" + i, item("PLD", "Mine " + i)));

    it("publishes up to 50", async () => {
      const { fake, sent } = site(many(48));
      await publishRotations(fake, [item("PLD"), item("DRK")], { dryRun: false });
      expect(sent).toHaveLength(2);
    });

    it.each([false, true])("publishes nothing when the new ones do not fit (dry run: %s)", async (dryRun) => {
      // one of the 49 is to be updated: it is left too
      const { fake, sent } = site([...many(48), kept("own", item("SAM"), { pps: 1 })]);

      const run = publishRotations(fake, [item("PLD"), item("DRK"), item("SAM")], { dryRun });

      await expect(run).rejects.toThrow(NoRoomError);
      await expect(run).rejects.toThrow("The account has 49 published rotations and 2 would be added, but 50 are the most");
      expect(sent).toEqual([]);
    });

    it("still updates those of a full account", async () => {
      const { fake, sent } = site([...many(49), kept("own", item("SAM"), { pps: 1 })]);
      await publishRotations(fake, [item("SAM")], { dryRun: false });
      expect(sent.map((r) => r.id)).toEqual(["own"]);
    });
  });

  it("publishes nothing on a dry run, and still says what it would do", async () => {
    const { fake, sent } = site([kept("a", item("PLD")), kept("b", item("DRK"), { gcd: 240 })]);

    const results = await publishRotations(fake, [item("PLD"), item("DRK"), item("SAM")], { dryRun: true });

    expect(outcomes(results)).toEqual([["SAM", "made"], ["DRK", "changed"], ["PLD", "none"]]);
    expect(sent).toEqual([]);
  });

  it("goes on after one the site refuses, and tells each as it is done", async () => {
    const { fake } = site([], (r) => (r.job === "DRK" ? new SiteError("The site did not take it: title", 400, "title") : null));
    const report = jest.fn();

    const results = await publishRotations(fake, [item("PLD"), item("DRK"), item("SAM")], { dryRun: false, report });

    expect(outcomes(results)).toEqual([["SAM", "made"], ["DRK", "failed"], ["PLD", "made"]]);
    expect(results[1].reason).toBe("The site did not take it: title");
    expect(report.mock.calls.map(([result]) => result)).toEqual(results);
  });

  it.each([
    ["the site cannot be reached", new SiteError("The site could not be reached: ECONNREFUSED")],
    ["the token is no longer taken", new SiteError("The site no longer takes the token", 401)],
  ])("does not try the rest when %s", async (_, error) => {
    const { fake, sent } = site([], () => error);

    const results = await publishRotations(fake, [item("PLD"), item("DRK")], { dryRun: false });

    expect(sent).toHaveLength(1);
    expect(results.map((r) => r.reason)).toEqual([error.message, "not tried"]);
  });

  it("stops when the account's own rotations cannot be read", async () => {
    const { fake, sent } = site();
    fake.myPublishedRotations = async () => {
      throw new SiteError("The site answered 500", 500);
    };

    await expect(publishRotations(fake, [item("PLD")], { dryRun: false })).rejects.toThrow("The site answered 500");
    expect(sent).toEqual([]);
  });
});
