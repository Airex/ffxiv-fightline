import { addCheckpoint, addPhase, boss, play } from "../tests/testFunctions";
import { defaultView } from "./Models";
import { OUTSIDE_PHASES, PHASE_OPTION, phaseChoices, phaseOption, phaseSignature, pickedPhase, WHOLE_FIGHT } from "./TablePhase";
import { startOffsetConst, Utils } from "./Utils";

describe("the phases of a table", () => {
  afterEach(() => localStorage.clear());

  type Plan = ReturnType<typeof play>;
  const texts = (p: Plan) => phaseChoices(p.holders).map((c) => c.text);
  const pick = (p: Plan, id: string) => pickedPhase(p.holders, { [PHASE_OPTION]: id });
  const at = (offset: string) => Utils.getDateFromOffset(offset);
  const items = (p: Plan) => phaseOption(p.holders).options.items.map((i) => i.id);

  it("are listed by their start, then their end, whatever order they were made in", () => {
    const p = play();
    addPhase(p, "3:00", "4:00", "P3");
    addPhase(p, "1:00", "3:00", " P2 ");
    addPhase(p, "1:00", "2:00", "Adds");
    expect(texts(p)).toEqual(["Adds", "P2", "P3"]);
  });

  it("have their times for a name when they have no comment, as their side panel shows them", () => {
    const p = play();
    addPhase(p, "1:00", "2:30");
    expect(texts(p)).toEqual(["01:00–02:30"]);
  });

  it("are told by the clock of the plan, which restarts at a checkpoint", () => {
    const p = play();
    addCheckpoint(p, "5:30", "6:00");
    addPhase(p, "6:00", "7:00");
    const presenter = { view: defaultView(), checkpoints: () => [startOffsetConst + 360_000] };
    // a phase that ends at the checkpoint ends in the part before it
    expect(phaseChoices(p.holders, presenter).map((c) => c.text)).toEqual(["05:30–06:00", "00:00–01:00"]);
    presenter.view.checkpointClock = false;
    expect(phaseChoices(p.holders, presenter).map((c) => c.text)).toEqual(["05:30–06:00", "06:00–07:00"]);
  });

  it("get their start after the name when two have the same one", () => {
    const p = play();
    addPhase(p, "2:10", "2:40", "Adds");
    addPhase(p, "3:00", "4:00", "P2");
    addPhase(p, "5:10", "5:40", "Adds ");
    expect(texts(p)).toEqual(["Adds 02:10", "P2", "Adds 05:10"]);
  });

  describe("as an option", () => {
    it("is one choice that starts with the whole fight, shown while the plan has a phase", () => {
      const p = play(boss("0:30", "A"));
      const option = phaseOption(p.holders);
      expect(option).toMatchObject({ name: "ph", defaultValue: WHOLE_FIGHT, visible: false });
      expect(items(p)).toEqual([WHOLE_FIGHT]);

      const id = addPhase(p, "0:00", "1:00", "P1");
      expect(option.visible).toBe(true);
      expect(items(p)).toEqual([WHOLE_FIGHT, id]);
    });

    it("offers Outside phases last, only with an attack in no phase", () => {
      const p = play(boss("0:30", "A"));
      const id = addPhase(p, "0:00", "1:00", "P1");
      expect(items(p)).toEqual([WHOLE_FIGHT, id]);
      p.controller.attacks.addBossAttack(null, { offset: "1:01", name: "B" } as any);
      expect(items(p)).toEqual([WHOLE_FIGHT, id, OUTSIDE_PHASES]);
    });

    it("has a signature that changes with what it offers", () => {
      const p = play(boss("0:30", "A"));
      const id = addPhase(p, "0:00", "1:00", "P1");
      const first = phaseSignature(p.holders);
      expect(phaseSignature(p.holders)).toBe(first);
      p.controller.downtimes.setDownTimeComment(id, "Opener");
      expect(phaseSignature(p.holders)).not.toBe(first);
    });
  });

  describe("a time", () => {
    it("at the end of a phase is in the one that starts there", () => {
      const p = play();
      const p1 = pick(p, addPhase(p, "0:00", "1:00", "P1"));
      expect(p1.contains(at("1:00"))).toBe(true);

      const second = addPhase(p, "1:00", "2:00", "P2");
      const first = phaseChoices(p.holders)[0].id;
      const inFirst = (offset: string) => pick(p, first).contains(at(offset));
      const inSecond = (offset: string) => pick(p, second).contains(at(offset));
      expect([inFirst("0:00"), inFirst("0:59"), inFirst("1:00")]).toEqual([true, true, false]);
      expect([inSecond("0:59"), inSecond("1:00"), inSecond("1:59")]).toEqual([false, true, true]);
      // an enrage at the very end of the last phase
      expect([inSecond("2:00"), inSecond("2:01")]).toEqual([true, false]);
    });

    it("is cut to the second, as the tables show it", () => {
      const p = play();
      const id = addPhase(p, "0:10", "1:00", "P1");
      expect(pick(p, id).contains(startOffsetConst + 60_900)).toBe(true);
      expect(pick(p, id).contains(startOffsetConst + 61_000)).toBe(false);
      expect(pick(p, id).contains(startOffsetConst + 9_999)).toBe(false);
    });

    it("is in a phase drawn from its end to its start", () => {
      const p = play();
      const phase = pick(p, addPhase(p, "2:00", "1:00", "P1"));
      expect(phase.range).toEqual({ from: at("1:00").valueOf(), to: at("2:00").valueOf() });
      expect([phase.contains(at("0:59")), phase.contains(at("1:30"))]).toEqual([false, true]);
    });

    it("is in both of two phases that overlap", () => {
      const p = play();
      const one = addPhase(p, "0:00", "2:00", "P1");
      const adds = addPhase(p, "1:00", "3:00", "Adds");
      expect([pick(p, one), pick(p, adds)].map((x) => x.contains(at("1:30")))).toEqual([true, true]);
    });

    it("is outside the phases when none has it", () => {
      const p = play();
      addPhase(p, "1:00", "2:00", "P1");
      const outside = pick(p, OUTSIDE_PHASES);
      expect(outside).toMatchObject({ label: "tableview.phase.outside" });
      expect(outside.range).toBeUndefined();
      expect(["0:59", "1:00", "2:00", "2:01"].map((o) => outside.contains(at(o)))).toEqual([true, false, false, true]);
    });
  });

  it("are not picked for the whole fight, without the option and for a phase the plan does not have", () => {
    const p = play();
    const id = addPhase(p, "0:00", "1:00", "P1");
    expect(pick(p, id).label).toBe("P1");
    expect([pick(p, WHOLE_FIGHT), pick(p, "gone"), pickedPhase(p.holders, {}), pickedPhase(p.holders, undefined)]).toEqual(Array(4).fill(undefined));
    p.controller.downtimes.removeDownTime(id);
    expect([pick(p, id), pick(p, OUTSIDE_PHASES)]).toEqual([undefined, undefined]);
  });
});
