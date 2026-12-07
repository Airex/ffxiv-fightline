import { DetectStrategies } from "./AbilityDetectors";
import * as FF from "./FFLogs";

describe("DetectStrategies.byName", () => {
  const cast = (guid: number, name: string) =>
    ({ type: "cast", timestamp: 5000, ability: { guid, name } } as unknown as FF.BaseEventFields);

  it("detects an ability by its name", () => {
    const detector = DetectStrategies.byName(["7531"], ["Rampart"]);

    expect(detector.process(cast(1, "Rampart"))).toEqual({ offset: 5000, name: "Rampart" });
  });

  it("detects an ability by an id written as a string in the job data", () => {
    const detector = DetectStrategies.byName(["7531"], ["Rampart"]);

    // FFLogs sends the id as a number, and the name in the language of the report
    expect(detector.process(cast(7531, "Rempart"))).toEqual({ offset: 5000, name: "Rampart" });
  });

  it("detects an ability by an id written as a number in the job data", () => {
    const detector = DetectStrategies.byName([36920], ["Guardian"]);

    expect(detector.process(cast(36920, "Gardien"))).toEqual({ offset: 5000, name: "Guardian" });
  });

  it("does not detect another ability", () => {
    const detector = DetectStrategies.byName(["7531"], ["Rampart"]);

    expect(detector.process(cast(7535, "Reprisal"))).toBeNull();
  });
});
