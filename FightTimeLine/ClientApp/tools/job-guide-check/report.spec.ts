import { JobResult } from "./compare";
import { GuideRow } from "./guide";
import { counts, day, markdown, Outcome, summary } from "./report";

const DEC_16 = 1797408000;
const row = { key: "pve_action__31" } as GuideRow;

const war: JobResult = {
  job: "WAR",
  findings: [
    { job: "WAR", ability: "Damnation", what: "level", ours: "90", guide: "92" },
    { job: "WAR", ability: "Damnation", what: "duration", ours: "10s", guide: "15s" },
    { job: "WAR", ability: "Holmgang", what: "mitigation", ours: "100%", guide: "none", note: "our value from https://example.org/a|b" },
  ],
  missing: [{ job: "WAR", ability: "Medicine", level: 1 }],
  matched: [
    { ability: "Damnation", row },
    { ability: "Holmgang", row },
    { ability: "Rampart", row },
  ],
  aliases: [{ ours: "Old Name", guide: "New Name" }],
};
const sch: JobResult = { job: "SCH", findings: [], missing: [], matched: [{ ability: "Sacred Soil", row }], aliases: [] };

const outcome = (over: Partial<Outcome> = {}): Outcome => ({
  date: "2026-12-20",
  newest: DEC_16,
  langs: ["en", "de"],
  results: [war, sch],
  updated: [
    { job: "WAR", ability: "Damnation", date: DEC_16, differs: true },
    { job: "SCH", ability: "Sacred Soil", date: DEC_16, differs: false },
  ],
  problems: [],
  ...over,
});

describe("the report", () => {
  it("writes a Unix time as its day", () => {
    expect(day(DEC_16)).toBe("2026-12-16");
  });

  it("counts the jobs, abilities compared, those that differ, those not found and those updated", () => {
    expect(counts(outcome())).toEqual({ jobs: 2, compared: 4, differ: 2, findings: 3, notFound: 1, updated: 2, problems: 0 });
  });

  it("is Markdown with the dates, Differs as a table per job, Not in the guide, Updated and Aliases", () => {
    expect(markdown(outcome())).toBe(
      [
        "# Job guide check",
        "",
        "Run on 2026-12-20. Newest update marked in the guides: 2026-12-16. Languages: en, de.",
        "",
        "2 jobs, 4 abilities compared: 2 differ (3 findings), 1 not in the guide, 2 marked as updated.",
        "",
        "Each finding is to be checked by hand against the guide: the check reads text, and a value can be written in a way it does not recognise.",
        "",
        "## Differs",
        "",
        "### WAR",
        "",
        "| Ability | What | Ours | Guide |",
        "| --- | --- | --- | --- |",
        "| Damnation | level | 90 | 92 |",
        "| Damnation | duration | 10s | 15s |",
        "| Holmgang | mitigation | 100% | none (our value from https://example.org/a\\|b) |",
        "",
        "## Known differences",
        "",
        "None.",
        "",
        "## Not in the guide",
        "",
        "| Job | Ability | Level |",
        "| --- | --- | ---: |",
        "| WAR | Medicine | 1 |",
        "",
        "## Marked as updated by the guide (2026-12-16)",
        "",
        "| Job | Ability | Date | Differs |",
        "| --- | --- | --- | --- |",
        "| WAR | Damnation | 2026-12-16 | yes |",
        "| SCH | Sacred Soil | 2026-12-16 | no |",
        "",
        "## Aliases used",
        "",
        "| Job | Ours | Guide |",
        "| --- | --- | --- |",
        "| WAR | Old Name | New Name |",
        "",
      ].join("\n")
    );
  });

  it("says Nothing for empty lists, lists the pages not read, and names the day given with --since", () => {
    const text = markdown(
      outcome({
        results: [sch],
        updated: [],
        since: "2026-12-01",
        problems: [{ url: "https://de.finalfantasyxiv.com/jobguide/scholar/", message: "HTTP 503" }],
      })
    );

    expect(text).toContain("## Pages not read\n\n- https://de.finalfantasyxiv.com/jobguide/scholar/: HTTP 503\n");
    expect(text).toContain("## Differs\n\nNothing.\n");
    expect(text).toContain("## Not in the guide\n\nNothing.\n");
    expect(text).toContain("## Marked as updated by the guide (since 2026-12-01)\n\nNothing.\n");
    expect(text).toContain("## Aliases used\n\nNone.\n");
  });

  describe("with the known list", () => {
    const known = outcome({
      known: [{ job: "PLD", ability: "Holy Sheltron", what: "recast", ours: "30s", guide: "5s", why: "Oath Gauge | 2 charges" }],
      unused: [{ job: "SCH", ability: "Energy Drain", what: "recast", ours: "3s", guide: "1s", why: "Aetherflow" }],
    });

    it("lists the known differences with their reason, and the entries no longer needed", () => {
      const text = markdown(known);

      expect(text).toContain("2 marked as updated, 1 known difference, 1 known entry no longer needed.");
      expect(text).toContain(
        [
          "## Known differences",
          "",
          "| Job | Ability | What | Ours | Guide | Why |",
          "| --- | --- | --- | --- | --- | --- |",
          "| PLD | Holy Sheltron | recast | 30s | 5s | Oath Gauge \\| 2 charges |",
          "",
          "## Known entries no longer needed",
          "",
          "| Job | Ability | What | Ours | Guide |",
          "| --- | --- | --- | --- | --- |",
          "| SCH | Energy Drain | recast | 3s | 1s |",
          "",
          "## Not in the guide",
        ].join("\n")
      );
    });

    it("counts them on the console and prints the entries no longer needed", () => {
      const lines = summary(known, "/work/job-guide-check/report.md");

      expect(lines[0]).toBe(
        "2 jobs, 4 abilities compared: 2 differ (3 findings), 1 not in the guide, 2 marked as updated (2026-12-16), 1 known difference, 1 known entry no longer needed"
      );
      expect(lines).toContain("  no longer needed: SCH Energy Drain: recast ours 3s, guide 1s");
      expect(lines.join("\n")).not.toContain("Holy Sheltron");
    });
  });

  it("sums up on the console with the lines of Differs and where the report is", () => {
    expect(summary(outcome(), "/work/job-guide-check/report.md")).toEqual([
      "2 jobs, 4 abilities compared: 2 differ (3 findings), 1 not in the guide, 2 marked as updated (2026-12-16)",
      "  WAR Damnation: level ours 90, guide 92",
      "  WAR Damnation: duration ours 10s, guide 15s",
      "  WAR Holmgang: mitigation ours 100%, guide none (our value from https://example.org/a|b)",
      "Report: /work/job-guide-check/report.md",
    ]);
  });
});
