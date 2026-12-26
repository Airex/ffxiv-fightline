import { loadRotationJob, ROTATION_JOBS } from "../../src/core/Rotation/jobs";
import type { Opener, RotationDoc } from "../../src/core/Rotation/model";
import { openerProblem, OpenerRotation, openerRotations, openerTitle } from "./openers";

describe("openerTitle", () => {
  it("is the opener's name, or tells it from the job's others", () => {
    expect(openerTitle({ name: "Double Misery Opener" }, 1, 2)).toBe("Double Misery Opener");
    expect(openerTitle({}, 0, 1)).toBe("Standard opener");
    expect(openerTitle({}, 1, 3)).toBe("Opener 2");
  });
});

describe("openerRotations", () => {
  const openers: { job: string; opener: Opener; index: number; count: number }[] = [];
  let items: OpenerRotation[];

  beforeAll(async () => {
    for (const name of ROTATION_JOBS) {
      const { def } = await loadRotationJob(name);
      def.openers.forEach((opener, index) => openers.push({ job: name, opener, index, count: def.openers.length }));
    }
    items = await openerRotations("From a chart");
  });

  it("has every opener of every job, in the planner's order", () => {
    expect(items.map((i) => [i.request.job, i.request.title])).toEqual(
      openers.map((o) => [o.job, openerTitle(o.opener, o.index, o.count)])
    );
  });

  it("names no two of a job alike: a second run finds them by their title", () => {
    const names = items.map((i) => `${i.request.job} ${i.request.title}`);
    expect(new Set(names).size).toBe(names.length);
  });

  it("holds the whole opener, without a loop, under its title", () => {
    items.forEach((item, i) => {
      const { opener } = openers[i];
      const doc = JSON.parse(item.request.data) as RotationDoc;
      const name = `${item.request.job} ${item.request.title}`;
      expect(doc.steps.map((s) => s.a), name).toEqual(opener.steps);
      expect(doc.prepull, name).toEqual(opener.prepull);
      expect(doc.loopStart, name).toBe(opener.steps.length);
      expect(doc.name, name).toBe(item.request.title);
      expect(item.request, name).toMatchObject({ id: null, loop: 0, buffs: false });
      expect([item.before, item.after], name).toEqual([opener.prepull.length, opener.steps.length]);
    });
  });

  it("has only abilities that can be used, and a row of icons the page can read", () => {
    items.forEach((item) => {
      expect(openerProblem(item), `${item.request.job} ${item.request.title}`).toBeNull();
    });
  });

  it("sets the speed of an opener made for a GCD", () => {
    const made = items.map((item, i) => ({ item, gcd: openers[i].opener.gcd })).filter((it) => it.gcd);
    expect(made.length).toBeGreaterThan(0);
    made.forEach(({ item, gcd }) => expect(item.request.gcd, item.request.title).toBe(Math.round(gcd * 100)));
    expect(items.filter((i) => i.request.job === "BRD").map((i) => i.request.gcd)).toContain(248);
  });

  it("keeps to the jobs asked for, in the planner's order", async () => {
    const some = await openerRotations("", ["SAM", "DRK"]);
    expect([...new Set(some.map((i) => i.request.job))]).toEqual(["DRK", "SAM"]);
  });

  it("gives every rotation the description, and none for an empty one", async () => {
    expect(items.every((i) => i.request.description === "From a chart")).toBe(true);
    expect((await openerRotations("", ["BRD"])).map((i) => i.request.description)).toEqual([null, null, null]);
  });
});

describe("openerProblem", () => {
  it("says what keeps a rotation from being published", () => {
    expect(openerProblem({ unusable: 2, readable: true })).toBe("2 of its abilities cannot be used as placed");
    expect(openerProblem({ unusable: 0, readable: false })).toBe("its row of icons cannot be read");
    expect(openerProblem({ unusable: 0, readable: true })).toBeNull();
  });
});
