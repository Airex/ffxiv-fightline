import { addCheckpoint, boss, play } from "../tests/testFunctions";
import {
  checkpointsOf,
  checkpointTimes,
  clockWith,
  lastCheckpoint,
  nextCheckpoint,
  partsBetween,
  partStart,
  planClock,
  resetsOf,
  runningClock,
  samePart,
} from "./Checkpoints";
import { defaultView, IAbility, IView } from "./Models";
import { startOffsetConst, Utils } from "./Utils";

const at = (offset: string) => Utils.getDateFromOffset(offset).valueOf();
const phase = (start: string, end: string, checkpoint = true) => ({
  start: Utils.getDateFromOffset(start),
  end: Utils.getDateFromOffset(end),
  checkpoint,
});

afterEach(() => localStorage.clear());

describe("the checkpoints of a plan", () => {
  it("are the ends of the phases with the switch, in order and each once", () => {
    expect(checkpointTimes([phase("9:00", "10:00"), phase("5:00", "6:13"), phase("5:30", "6:13"), phase("1:00", "2:00", false)])).toEqual([
      at("6:13"),
      at("10:00"),
    ]);
  });

  it("are the later end of a phase drawn from its end to its start", () => {
    expect(checkpointTimes([phase("6:13", "5:00")])).toEqual([at("6:13")]);
  });

  it("count for nothing at or before the pull", () => {
    expect(checkpointTimes([phase("-0:20", "-0:10"), phase("-0:10", "0:00")])).toEqual([]);
  });

  it("are cut to the second, as the plan is saved", () => {
    const dragged = { ...phase("5:00", "6:13"), end: new Date(at("6:13") + 640) };
    expect(checkpointTimes([dragged])).toEqual([at("6:13")]);
  });

  it("are read from the phases as they are", () => {
    const p = play(boss("0:10", "Hit"));
    expect(checkpointsOf(p.holders)).toEqual([]);

    const id = addCheckpoint(p, "5:00", "6:13");
    expect(checkpointsOf(p.holders)).toEqual([at("6:13")]);

    p.controller.downtimes.setDownTimeCheckpoint(id, false);
    expect(checkpointsOf(p.holders)).toEqual([]);
    expect(checkpointsOf(undefined)).toEqual([]);
  });
});

describe("the parts of the fight", () => {
  const two = [at("6:00"), at("12:00")];

  it("begin at the pull and at each checkpoint; the checkpoint's own time is in the part after it", () => {
    expect([partStart(two, at("5:59")), partStart(two, at("6:00")), partStart(two, at("13:00"))]).toEqual([
      startOffsetConst,
      at("6:00"),
      at("12:00"),
    ]);
    expect(partStart(two, at("-0:10"))).toBe(startOffsetConst);
    expect([lastCheckpoint(two, at("5:59")), lastCheckpoint(two, at("12:00"))]).toEqual([undefined, at("12:00")]);
  });

  it("find the next checkpoint after a time, not the one at it", () => {
    expect([nextCheckpoint(two, at("0:00")), nextCheckpoint(two, at("6:00")), nextCheckpoint(two, at("12:00"))]).toEqual([
      at("6:00"),
      at("12:00"),
      undefined,
    ]);
  });

  it("tell two times on the two sides of a checkpoint apart", () => {
    expect(samePart(two, at("1:00"), at("5:59"))).toBe(true);
    expect(samePart(two, at("5:59"), at("6:00"))).toBe(false);
    expect(samePart(two, at("6:00"), at("11:59"))).toBe(true);
    expect(samePart([], at("1:00"), at("20:00"))).toBe(true);
  });

  it("split a stretch of time, each to its last moment", () => {
    expect(partsBetween(two, at("1:00"), at("13:00"))).toEqual([
      { from: at("1:00"), to: at("6:00") - 1 },
      { from: at("6:00"), to: at("12:00") - 1 },
      { from: at("12:00"), to: at("13:00") },
    ]);
    expect(partsBetween(two, at("1:00"), at("5:00"))).toEqual([{ from: at("1:00"), to: at("5:00") }]);
  });

  it("do not reset an ability that keeps its recast", () => {
    expect(resetsOf(two, { name: "Rampart" } as IAbility)).toBe(two);
    expect(resetsOf(two, { name: "Potion", keepsRecastAtCheckpoint: true } as IAbility)).toEqual([]);
  });
});

describe("the clock", () => {
  const clock = clockWith([at("6:13"), at("12:00")]);

  it("starts again at each checkpoint", () => {
    expect(["-0:05", "0:20", "6:12", "6:13", "6:33", "12:01"].map((o) => clock.at(at(o)))).toEqual([
      "-00:05",
      "00:20",
      "06:12",
      "00:00",
      "00:20",
      "00:01",
    ]);
  });

  it("tells what ends at a checkpoint in the part it ends", () => {
    expect([clock.end(at("6:12")), clock.end(at("6:13")), clock.end(at("6:14")), clock.end(at("12:00"))]).toEqual([
      "06:12",
      "06:13",
      "00:01",
      "05:47",
    ]);
  });

  it("gives a written time back as it is where it did not restart", () => {
    expect([clock.offset("0:20"), clock.offset("6:33"), clock.offset("")]).toEqual(["0:20", "00:20", ""]);
  });

  it("has a hint only for a time after a checkpoint", () => {
    expect([clock.since("6:33"), clock.since("6:13"), clock.since("5:00"), clock.since("6:"), clock.since(null)]).toEqual([
      "00:20",
      "00:00",
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("runs on with the View option off, and starts again by default and in a view kept from before it", () => {
    const checkpoints = () => [at("6:13")];
    const shown = (view: Partial<IView> | undefined) => planClock({ view: view as IView, checkpoints }).at(at("6:33"));

    expect(shown(defaultView())).toBe("00:20");
    expect(shown({ buffmap: true })).toBe("00:20");
    expect(shown({ ...defaultView(), checkpointClock: false })).toBe("06:33");
  });

  it("is the running one in a plan without a checkpoint, or without a plan", () => {
    expect(planClock({ view: defaultView(), checkpoints: () => [] })).toBe(runningClock);
    expect(planClock(undefined)).toBe(runningClock);
  });
});
