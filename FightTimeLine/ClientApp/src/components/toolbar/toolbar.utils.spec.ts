import { TOOLBAR_LANGUAGES, initialsOf, latestChangeDate } from "./toolbar.utils";

describe("latestChangeDate", () => {
  it("returns the newest d.m.yyyy date regardless of order", () => {
    expect(latestChangeDate([{ date: "16.12.2025" }, { date: "7.12.2026" }, { date: "31.8.2024" }]))
      .toEqual(new Date(2026, 11, 7));
  });

  it("skips malformed entries and returns null when nothing is left", () => {
    expect(latestChangeDate([{ date: "soon" }, { date: "1.2.2020" }])).toEqual(new Date(2020, 1, 1));
    expect(latestChangeDate([{ date: "soon" }])).toBeNull();
    expect(latestChangeDate([])).toBeNull();
  });
});

describe("initialsOf", () => {
  it("takes the first letters of up to two name parts", () => {
    expect(initialsOf("tapko wild")).toBe("TW");
    expect(initialsOf("raid.leader")).toBe("RL");
    expect(initialsOf("solo")).toBe("S");
  });

  it("falls back to a question mark for empty names", () => {
    expect(initialsOf("")).toBe("?");
    expect(initialsOf(null)).toBe("?");
    expect(initialsOf("   ")).toBe("?");
  });
});

describe("TOOLBAR_LANGUAGES", () => {
  it("covers every language the app ships translations for", () => {
    expect(TOOLBAR_LANGUAGES.map(l => l.code).sort()).toEqual(["cn", "de", "en", "fr", "ja"]);
  });
});
