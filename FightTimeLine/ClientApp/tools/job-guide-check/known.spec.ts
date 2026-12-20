import { JobResult } from "./compare";
import { GuideRow } from "./guide";
import { KNOWN, KnownDifference, splitKnown } from "./known";

const row = { key: "pve_action__10" } as GuideRow;
const result = (job: string, findings: JobResult["findings"]): JobResult => ({
  job,
  findings,
  missing: [],
  matched: findings.map((f) => ({ ability: f.ability, row })),
  aliases: [],
});

const sheltron: KnownDifference = {
  job: "PLD",
  ability: "Holy Sheltron",
  what: "recast",
  ours: "30s",
  guide: "5s",
  why: "Oath Gauge",
};
const finding = { job: "PLD", ability: "Holy Sheltron", what: "recast", ours: "30s", guide: "5s" };

describe("the known differences", () => {
  it("take a finding that matches an entry on job, ability, what, ours and guide out of Differs, with the reason", () => {
    const other = { job: "PLD", ability: "Bulwark", what: "level", ours: "50", guide: "52" };
    const split = splitKnown([result("PLD", [finding, other])], [sheltron]);

    expect(split.results[0].findings).toEqual([other]);
    expect(split.known).toEqual([{ ...finding, why: "Oath Gauge" }]);
    expect(split.unused).toEqual([]);
  });

  it("let a finding come back when either value changed, and list the entry as no longer needed", () => {
    for (const changed of [{ ...finding, ours: "25s" }, { ...finding, guide: "10s" }, { ...finding, what: "charges" }]) {
      const split = splitKnown([result("PLD", [changed])], [sheltron]);

      expect(split.results[0].findings).toEqual([changed]);
      expect(split.known).toEqual([]);
      expect(split.unused).toEqual([sheltron]);
    }
  });

  it("list an entry of a job compared that matched nothing, and none of a job not compared", () => {
    expect(splitKnown([result("PLD", [])], [sheltron]).unused).toEqual([sheltron]);
    expect(splitKnown([result("WAR", [])], [sheltron]).unused).toEqual([]);
  });

  it("leave the results given as they were", () => {
    const given = [result("PLD", [finding])];
    splitKnown(given, [sheltron]);

    expect(given[0].findings).toEqual([finding]);
  });

  it("each give a reason, and no two the same finding", () => {
    expect(KNOWN.filter((k) => !k.why.trim())).toEqual([]);
    const keys = KNOWN.map((k) => [k.job, k.ability, k.what, k.ours, k.guide].join("|"));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
