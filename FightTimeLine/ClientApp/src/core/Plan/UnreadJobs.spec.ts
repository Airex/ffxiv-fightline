import { IJobSerializeData } from "../SerializeController";
import { jobsWithUnread, noUnreadJobs, UnreadJobs, unreadJobNames, withoutUnreadJob } from "./UnreadJobs";

const job = (id: string, name?: unknown, order = 0) => ({ id, name, order }) as any as IJobSerializeData;
const use = (id: string, jobId: string) => ({ id, job: jobId, name: "x", start: "00:10", settings: "[]" });
const unreadOf = (jobs: IJobSerializeData[], savedOrder: string[] = []): UnreadJobs => ({ jobs, abilities: [], savedOrder });

describe("unreadJobNames", () => {
  it("names each job once, in the order read", () => {
    const unread = unreadOf([job("a", "XYZ"), job("b", "QQQ"), job("c", "XYZ")]);

    expect(unreadJobNames(unread)).toEqual(["XYZ", "QQQ"]);
  });

  it("gives ? for a name that is missing or no text", () => {
    const unread = unreadOf([job("a"), job("b", 42), job("c", "  "), job("d", null)]);

    expect(unreadJobNames(unread)).toEqual(["?"]);
  });

  it("trims a name and cuts it at 16 characters", () => {
    const unread = unreadOf([job("a", "  ABCDEFGHIJKLMNOPQRSTUVWXYZ  ")]);

    expect(unreadJobNames(unread)).toEqual(["ABCDEFGHIJKLMNOP"]);
  });

  it("is empty for none", () => {
    expect(unreadJobNames(noUnreadJobs())).toEqual([]);
  });
});

describe("withoutUnreadJob", () => {
  it("removes the job and only its uses, keeps the rows as saved, and leaves the one given as it was", () => {
    const unread: UnreadJobs = {
      jobs: [job("a", "XYZ"), job("b", "QQQ")],
      abilities: [use("1", "a"), use("2", "b"), use("3", "a")],
      savedOrder: ["w", "a", "b"],
    };
    const before = JSON.stringify(unread);

    const after = withoutUnreadJob(unread, "a");

    expect(after.jobs.map((j) => j.id)).toEqual(["b"]);
    expect(after.abilities.map((a) => a.id)).toEqual(["2"]);
    expect(after.savedOrder).toEqual(["w", "a", "b"]);
    expect(JSON.stringify(unread)).toBe(before);
  });

  it("gives a new one each time", () => {
    expect(noUnreadJobs()).not.toBe(noUnreadJobs());
  });
});

describe("jobsWithUnread", () => {
  // the orders of the page are a counter: what Save gets for the known jobs is in no simple order
  const war = () => job("war", "WAR", 1700);
  const drg = () => job("drg", "DRG", 1900);
  const whm = () => job("whm", "WHM", 1800);
  const ids = (jobs: IJobSerializeData[]) => jobs.map((j) => j.id);

  it("gives the jobs given, as they are, when there is no unread job", () => {
    const known = [drg(), war()];

    expect(jobsWithUnread(known, noUnreadJobs())).toBe(known);
  });

  it("puts an unread job back between the two it was between", () => {
    const unread = unreadOf([job("xyz", "XYZ", 2)], ["war", "xyz", "whm", "drg"]);

    expect(ids(jobsWithUnread([drg(), war(), whm()], unread))).toEqual(["war", "xyz", "whm", "drg"]);
  });

  it("keeps an unread job first, and one last", () => {
    const first = unreadOf([job("xyz", "XYZ")], ["xyz", "war", "drg"]);
    const last = unreadOf([job("xyz", "XYZ")], ["war", "drg", "xyz"]);

    expect(ids(jobsWithUnread([war(), drg()], first))).toEqual(["xyz", "war", "drg"]);
    expect(ids(jobsWithUnread([war(), drg()], last))).toEqual(["war", "drg", "xyz"]);
  });

  it("keeps two unread jobs in a row in their order", () => {
    const unread = unreadOf([job("x1", "XYZ"), job("x2", "QQQ")], ["war", "x1", "x2", "drg"]);

    expect(ids(jobsWithUnread([war(), drg()], unread))).toEqual(["war", "x1", "x2", "drg"]);
  });

  it("puts an unread job after the one before, when the job above it was removed since", () => {
    const unread = unreadOf([job("xyz", "XYZ")], ["war", "whm", "xyz", "drg"]);

    expect(ids(jobsWithUnread([war(), drg()], unread))).toEqual(["war", "xyz", "drg"]);
  });

  it("leaves a job added since where its order puts it among the known ones", () => {
    const unread = unreadOf([job("xyz", "XYZ")], ["war", "xyz", "drg"]);
    const added = job("nin", "NIN", 1750);

    expect(ids(jobsWithUnread([drg(), added, war()], unread))).toEqual(["war", "xyz", "nin", "drg"]);
  });

  it("puts an unread job that cannot be placed at the end", () => {
    const unread = unreadOf([{ name: "XYZ", order: 0 } as any, job("qqq", "QQQ")], ["war", "drg"]);

    expect(jobsWithUnread([war(), drg()], unread).map((j) => j.name)).toEqual(["WAR", "DRG", "XYZ", "QQQ"]);
  });

  it("orders the rows 100, 200, 300 and leaves the jobs given as they were", () => {
    const known = [drg(), war()];
    const xyz = { id: "xyz", name: "XYZ", order: 5, stats: { hp: 1 }, extra: "kept" } as any as IJobSerializeData;
    const unread = unreadOf([xyz], ["war", "xyz", "drg"]);
    const before = JSON.stringify({ known, unread });

    const result = jobsWithUnread(known, unread);

    expect(result.map((j) => j.order)).toEqual([100, 200, 300]);
    expect(result[1]).toEqual({ ...xyz, order: 200 });
    expect(JSON.stringify({ known, unread })).toBe(before);
    expect(ids(known)).toEqual(["drg", "war"]);
  });
});
