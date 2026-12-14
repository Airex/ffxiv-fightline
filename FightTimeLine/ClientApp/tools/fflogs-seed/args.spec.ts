import { parseArgs, parseReport, UsageError } from "./args";

describe("parseArgs", () => {
  it("shows the help without a command", () => {
    expect(parseArgs([])).toEqual({ command: "help" });
    expect(parseArgs(["--help"])).toEqual({ command: "help" });
    expect(parseArgs(["collect", "--help"])).toEqual({ command: "help" });
  });

  it("reads what to collect, with five kills into fflogs-seed unless told otherwise", () => {
    expect(parseArgs(["collect", "--current"])).toEqual({
      command: "collect",
      current: true,
      all: false,
      zones: [],
      encounters: [],
      kills: 5,
      difficulty: undefined,
      reports: [],
      out: "fflogs-seed",
      force: false,
      wait: true,
    });
    expect(
      parseArgs(["collect", "--zones", "73,68", "--encounters=101", "--kills", "3", "--difficulty", "100", "--out", "x", "--force", "--no-wait"])
    ).toEqual(
      expect.objectContaining({ zones: [73, 68], encounters: [101], kills: 3, difficulty: 100, out: "x", force: true, wait: false })
    );
  });

  it("takes kills named by hand for one boss", () => {
    const args = parseArgs([
      "collect", "--encounters", "101",
      "--report", "https://www.fflogs.com/reports/mVCt9aDdzq2Q8BLJ?fight=18&type=damage-done",
      "--report", "vZjf27x1ha9CFM3n#36",
    ]);

    expect(args).toEqual(
      expect.objectContaining({
        reports: [
          { code: "mVCt9aDdzq2Q8BLJ", fightId: 18, duration: 0 },
          { code: "vZjf27x1ha9CFM3n", fightId: 36, duration: 0 },
        ],
      })
    );
  });

  it.each([
    [["collect"], "needs the bosses to read"],
    [["collect", "--current", "--kills", "0"], "--kills takes a number from 1 to 20"],
    [["collect", "--zones", "73;68"], "--zones takes ids"],
    [["collect", "--current", "--site", "https://x"], "--site is not an option of collect"],
    [["collect", "--current", "--report", "mVCt9aDdzq2Q8BLJ#18"], "--report is for one boss"],
    [["collect", "--encounters", "101,102", "--report", "mVCt9aDdzq2Q8BLJ#18"], "--report is for one boss"],
    [["collect", "--out"], "--out needs a value"],
    [["collect", "--current", "--password", "x"], "--password is not an option"],
    [["publish"], "publish needs the site"],
    [["publish", "--site", "https://x", "--only", "both"], "--only takes catalogs or templates"],
    [["publish", "--site", "https://x", "--site", "https://y"], "--site is given more than once"],
    [["publish", "--site", "https://x", "--force"], "--force is not an option of publish"],
    [["seed"], "is not a command"],
    [["collect", "current"], "is not an option"],
  ])("refuses %j", (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(UsageError);
    expect(() => parseArgs(argv)).toThrow(message);
  });

  it("reads where and how to publish", () => {
    expect(parseArgs(["publish", "--site", "https://localhost:5001"])).toEqual({
      command: "publish",
      site: "https://localhost:5001",
      out: "fflogs-seed",
      encounters: [],
      catalogs: true,
      templates: true,
      isPrivate: false,
      catalogName: "{boss} (FFLogs kills)",
      templateName: "{boss} (FFLogs kill)",
      dryRun: false,
    });
    expect(
      parseArgs(["publish", "--site=https://x", "--only", "templates", "--private", "--dry-run", "--template-name", "{zone}: {boss}", "--encounters", "101"])
    ).toEqual(
      expect.objectContaining({ catalogs: false, templates: true, isPrivate: true, dryRun: true, templateName: "{zone}: {boss}", encounters: [101] })
    );
  });
});

describe("parseReport", () => {
  it.each([
    ["https://www.fflogs.com/reports/mVCt9aDdzq2Q8BLJ?fight=18", 18],
    ["https://www.fflogs.com/reports/mVCt9aDdzq2Q8BLJ#fight=7&type=damage-done", 7],
    ["https://www.fflogs.com/reports/mVCt9aDdzq2Q8BLJ?type=casts&fight=3", 3],
    ["mVCt9aDdzq2Q8BLJ#12", 12],
    ["mVCt9aDdzq2Q8BLJ:12", 12],
  ])("reads %s", (value, fight) => {
    expect(parseReport(value)).toEqual({ code: "mVCt9aDdzq2Q8BLJ", fightId: fight, duration: 0 });
  });

  it.each([
    "https://www.fflogs.com/reports/mVCt9aDdzq2Q8BLJ",
    "https://www.fflogs.com/reports/mVCt9aDdzq2Q8BLJ?fight=last",
    "mVCt9aDdzq2Q8BLJ",
    "#18",
  ])("refuses %s, which names no fight", (value) => {
    expect(() => parseReport(value)).toThrow(UsageError);
  });
});
