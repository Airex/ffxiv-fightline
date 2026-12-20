import { parseArgs } from "./args";

describe("parseArgs", () => {
  it("checks every job in all four languages into job-guide-check unless told otherwise", () => {
    expect(parseArgs([])).toEqual({
      command: "check",
      jobs: [],
      langs: ["en", "de", "fr", "ja"],
      cached: false,
      since: undefined,
      sinceSeconds: undefined,
      out: "job-guide-check",
    });
  });

  it("shows the help", () => {
    expect(parseArgs(["help"])).toEqual({ command: "help" });
    expect(parseArgs(["--help"])).toEqual({ command: "help" });
  });

  it("reads the jobs, the languages with English always read, --cached, --since and --out", () => {
    expect(parseArgs(["--jobs", "war, sch", "--langs=de", "--cached", "--since", "2026-12-16", "--out", "x"])).toEqual({
      command: "check",
      jobs: ["WAR", "SCH"],
      langs: ["en", "de"],
      cached: true,
      since: "2026-12-16",
      sinceSeconds: 1797379200,
      out: "x",
    });
  });

  it("refuses what it does not know", () => {
    expect(() => parseArgs(["--langs", "cn"])).toThrow('--langs takes en, de, fr, ja, not "cn"');
    expect(() => parseArgs(["--since", "16.12.2026"])).toThrow("--since takes a day");
    expect(() => parseArgs(["--since", "2026-02-30"])).toThrow("--since takes a day");
    expect(() => parseArgs(["--force"])).toThrow("--force is not an option");
    expect(() => parseArgs(["--jobs"])).toThrow("--jobs needs a value");
    expect(() => parseArgs(["WAR"])).toThrow('"WAR" is not an option');
    expect(() => parseArgs(["--out", "a", "--out", "b"])).toThrow("--out is given more than once");
  });
});
