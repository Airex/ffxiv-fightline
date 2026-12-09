import { Utils, axisLabel, startOffsetConst } from "./Utils";

describe("Utils.time", () => {
  const zeroTestDate = new Date(startOffsetConst);
  const negativeTestDate = new Date(startOffsetConst - (3 * 60 + 12) * 1000);
  const testDate = new Date(startOffsetConst + (3 * 60 + 12) * 1000);
  const testDateBefore = new Date(startOffsetConst + (2 * 60 + 10) * 1000);
  const testDateAfter = new Date(startOffsetConst + (5 * 60 + 20) * 1000);

  beforeEach(() => {});

  it("should format time correctly without sign", async () => {
    expect(Utils.formatTime(testDate)).toEqual("03:12");
  });
  it("should format time correctly with positive sign", async () => {
    expect(Utils.formatTime(new Date(2021, 1, 1, 0, 3, 12), true)).toEqual(
      "+03:12"
    );
  });
  it("should format time correctly with negative sign", async () => {
    expect(Utils.formatTime(negativeTestDate, true)).toEqual("-03:12");
  });
  it("should format negative time correctly without sign", async () => {
    expect(Utils.formatTime(negativeTestDate)).toEqual("-03:12");
  });

  it("should return correct time difference with negative result", async () => {
    expect(Utils.offsetDiff("3:10", "3:12")).toEqual("-00:02");
  });

  it("should return empty string for equal time values", async () => {
    expect(Utils.offsetDiff("3:10", "3:10")).toEqual("");
  });

  it("should return correct time difference with positive result", async () => {
    expect(Utils.offsetDiff("3:12", "3:10")).toEqual("+00:02");
  });
});

describe("axisLabel", () => {
  it("writes whole minutes as m:00 and the seconds between alone", () => {
    expect(axisLabel(0, "second")).toBe("0:00");
    expect(axisLabel(10_000, "second")).toBe("10");
    expect(axisLabel(60_000, "second")).toBe("1:00");
    expect(axisLabel(125_000, "second")).toBe("5");
  });

  it("marks the time before the pull with a minus", () => {
    expect(axisLabel(-10_000, "second")).toBe("-10");
    expect(axisLabel(-30_000, "second")).toBe("-30");
  });

  it("writes every tick as minutes when zoomed out", () => {
    expect(axisLabel(5 * 60_000, "minute")).toBe("5:00");
    expect(axisLabel(-60_000, "minute")).toBe("-1:00");
  });

  it("leaves scales the plan never zooms to to vis", () => {
    expect(axisLabel(3_600_000, "hour")).toBeUndefined();
  });

  it("is what the timeline format writes under a tick", () => {
    const at = (ms: number) => new Date(startOffsetConst + ms);
    expect(Utils.format().minorLabels(at(60_000), "second", 1)).toBe("1:00");
    expect(Utils.format().minorLabels(at(-20_000), "second", 1)).toBe("-20");
  });
});
