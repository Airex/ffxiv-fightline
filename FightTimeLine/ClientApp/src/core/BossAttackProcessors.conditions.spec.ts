import { factory, IProcessingContext } from "./BossAttackProcessors";
import * as FF from "./FFLogs";

// conditions of the boss attack sync settings, evaluated against FFLogs events
describe("BossAttackProcessors conditions", () => {
  const fightStart = 1234567; // FFLogs times are milliseconds from the start of the report
  const context: IProcessingContext = { startTime: fightStart, count: () => 0 };

  const eventAt = (seconds: number, extra: object = {}) =>
    ({
      timestamp: fightStart + seconds * 1000,
      type: "cast",
      sourceIsFriendly: false,
      ability: { name: "a", guid: 1 },
      ...extra,
    } as unknown as FF.AbilityEvent);

  describe("time", () => {
    const time = (offsetComparer: string, offset: string | number = "00:30") =>
      factory("time", { offset, offsetComparer });

    it.each([
      ["ge", 35, true],
      ["ge", 30, true],
      ["ge", 20, false],
      ["g", 30, false],
      ["g", 31, true],
      ["l", 20, true],
      ["l", 30, false],
      ["le", 30, true],
      ["e", 30, true],
      ["e", 31, false],
      ["ne", 31, true],
    ] as [string, number, boolean][])(
      "time of the event %s 00:30 for an event at %i s is %s",
      (comparer, seconds, expected) => {
        expect(time(comparer).process(eventAt(seconds), context)).toBe(expected);
      }
    );

    it("compares whole seconds, as offsets are entered as mm:ss", () => {
      const event = eventAt(30.4);
      expect(time("e").process(event, context)).toBe(true);
    });

    it("accepts the offset as a number of seconds", () => {
      expect(time("ge", 30).process(eventAt(35), context)).toBe(true);
      expect(time("ge", 30).process(eventAt(25), context)).toBe(false);
    });
  });

  describe("hp", () => {
    const withBossHp = (hitPoints: number) =>
      eventAt(10, { sourceResources: { hitPoints, maxHitPoints: 200 } });

    it("reads the comparer and the value the settings dialog stores", () => {
      const below50 = factory("hp", { hp: 50, hpComparer: "l" });

      expect(below50.process(withBossHp(80), context)).toBe(true); // 40%
      expect(below50.process(withBossHp(120), context)).toBe(false); // 60%
    });

    it("takes the boss from the target of a friendly event", () => {
      const below50 = factory("hp", { hp: 50, hpComparer: "l" });
      const event = eventAt(10, {
        sourceIsFriendly: true,
        sourceResources: { hitPoints: 100, maxHitPoints: 100 },
        targetResources: { hitPoints: 20, maxHitPoints: 200 },
      });

      expect(below50.process(event, context)).toBe(true);
    });

    it("does not match, and does not throw, when the event carries no HP", () => {
      const below50 = factory("hp", { hp: 50, hpComparer: "l" });

      expect(below50.process(eventAt(10), context)).toBe(false);
    });
  });

  it("does not match, and does not throw, when a condition has no comparer", () => {
    expect(factory("time", { offset: "00:30" }).process(eventAt(35), context)).toBe(false);
    expect(
      factory("hp", { hp: 50 }).process(
        eventAt(10, { sourceResources: { hitPoints: 10, maxHitPoints: 100 } }),
        context
      )
    ).toBe(false);
  });
});
