import { DEFAULT_DESCRIPTION, parseArgs, UsageError } from "./args";

describe("parseArgs", () => {
  it("shows the help without a command", () => {
    expect(parseArgs([])).toEqual({ command: "help" });
    expect(parseArgs(["help"])).toEqual({ command: "help" });
    expect(parseArgs(["--help"])).toEqual({ command: "help" });
    expect(parseArgs(["publish", "--help"])).toEqual({ command: "help" });
  });

  it("reads what to list: every job unless told otherwise, each once", () => {
    expect(parseArgs(["list"])).toEqual({ command: "list", jobs: [] });
    expect(parseArgs(["list", "--jobs", "DRK, SAM,DRK"])).toEqual({ command: "list", jobs: ["DRK", "SAM"] });
  });

  it("reads where and how to publish, with a description that names the source", () => {
    expect(parseArgs(["publish", "--site", "https://site.example"])).toEqual({
      command: "publish",
      site: "https://site.example",
      jobs: [],
      description: "The job's usual opener, after The Balance's opener chart. Open it in the planner and make it yours.",
      dryRun: false,
    });
    expect(
      parseArgs(["publish", "--site=https://site.example", "--jobs=BRD", "--description", " Mine ", "--dry-run"])
    ).toEqual({ command: "publish", site: "https://site.example", jobs: ["BRD"], description: "Mine", dryRun: true });
  });

  it("takes an empty description for none, and one of 500 characters", () => {
    const described = (...description: string[]) => parseArgs(["publish", "--site", "https://site.example", ...description]);

    expect(described("--description", "")).toEqual(expect.objectContaining({ description: "" }));
    expect(described("--description=")).toEqual(expect.objectContaining({ description: "" }));
    expect(described("--description", "x".repeat(500))).toEqual(expect.objectContaining({ description: "x".repeat(500) }));
    expect(DEFAULT_DESCRIPTION.length).toBeLessThanOrEqual(500);
  });

  it.each([
    [["publish"], "publish needs the site"],
    [["publish", "--site", "https://x", "--site", "https://y"], "--site is given more than once"],
    [["publish", "--site", "https://x", "--jobs", "DRK,XXX"], 'The rotation planner has no job "XXX"; it has PLD, WAR, DRK'],
    [["list", "--jobs", ""], "The rotation planner has no job"],
    [["publish", "--site", "https://x", "--description", "x".repeat(501)], "--description takes at most 500 characters, not 501"],
    [["publish", "--site", "https://x", "--password", "x"], "--password is not an option"],
    [["publish", "--site"], "--site needs a value"],
    [["publish", "--site", "--dry-run"], "--site needs a value"],
    [["list", "--site", "https://x"], "--site is not an option of list"],
    [["list", "--dry-run"], "--dry-run is not an option of list"],
    [["list", "DRK"], "is not an option"],
    [["seed"], "is not a command"],
  ])("refuses %j", (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(UsageError);
    expect(() => parseArgs(argv)).toThrow(message);
  });
});
