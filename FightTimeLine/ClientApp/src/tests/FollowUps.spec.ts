import { boss, damage, jobs, play } from "./testFunctions";

// Follow-up abilities. Windows from the official job guides, Patch 7.5: Divine Grace (Temperance) and
// Suntouched (Neutral Sect) last 30 s, the Seraph 22 s
describe("Follow-up abilities", () => {
  const followUps = (...data: Parameters<typeof play>) =>
    play(...data, boss("5:00", "test", damage(1000)))
      .warnings()
      .filter((w) => w.id.startsWith("follow_up_"))
      .map((w) => w.message);

  it("Divine Caress within 30 s of Temperance: no warning", () => {
    expect(followUps(jobs.WHM("0:10", "Temperance"), jobs.WHM("0:39", "Divine Caress"))).toEqual([]);
  });

  it("Divine Caress with no Temperance before, or after its 30 s", () => {
    expect(followUps(jobs.WHM("0:10", "Divine Caress"))).toEqual(["Only within 30 s after Temperance @ 00:10"]);
    expect(followUps(jobs.WHM("0:10", "Temperance"), jobs.WHM("0:40", "Divine Caress"))).toEqual([
      "Only within 30 s after Temperance @ 00:40",
    ]);
  });

  it("Divine Caress before its Temperance", () => {
    expect(followUps(jobs.WHM("0:09", "Divine Caress"), jobs.WHM("0:10", "Temperance"))).toEqual([
      "Only within 30 s after Temperance @ 00:09",
    ]);
  });

  it("a second Divine Caress after the same Temperance", () => {
    expect(
      followUps(jobs.WHM("0:10", "Temperance"), jobs.WHM("0:12", "Divine Caress"), jobs.WHM("0:30", "Divine Caress"))
    ).toEqual(["Already used after Temperance @ 00:30"]);
  });

  it("one Divine Caress after each Temperance", () => {
    expect(
      followUps(
        jobs.WHM("0:10", "Temperance"),
        jobs.WHM("0:15", "Divine Caress"),
        jobs.WHM("2:10", "Temperance"),
        jobs.WHM("2:15", "Divine Caress")
      )
    ).toEqual([]);
  });

  it("Sun Sign: once within 30 s of Neutral Sect", () => {
    expect(followUps(jobs.AST("0:10", "Neutral Sect"), jobs.AST("0:30", "Sun Sign"))).toEqual([]);
    expect(followUps(jobs.AST("0:10", "Sun Sign"))).toEqual(["Only within 30 s after Neutral Sect @ 00:10"]);
    expect(
      followUps(jobs.AST("0:10", "Neutral Sect"), jobs.AST("0:12", "Sun Sign"), jobs.AST("0:30", "Sun Sign"))
    ).toEqual(["Already used after Neutral Sect @ 00:30"]);
  });

  it("Consolation: while the Seraph is out, as often as its charges allow", () => {
    expect(
      followUps(jobs.SCH("0:10", "Summon Seraph"), jobs.SCH("0:12", "Consolation"), jobs.SCH("0:31", "Consolation"))
    ).toEqual([]);
    expect(followUps(jobs.SCH("0:10", "Summon Seraph"), jobs.SCH("0:32", "Consolation"))).toEqual([
      "Only within 22 s after Summon Seraph @ 00:32",
    ]);
  });

  it("another job's parent does not count", () => {
    expect(followUps(jobs.AST("0:10", "Neutral Sect"), jobs.WHM("0:15", "Divine Caress"))).toEqual([
      "Only within 30 s after Temperance @ 00:15",
    ]);
  });
});
