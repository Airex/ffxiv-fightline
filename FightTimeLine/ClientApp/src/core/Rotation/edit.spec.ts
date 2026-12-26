import {
  addPrepull, clearPart, dropOnto, hasHolds, hasNotes, History, insertStep, lastBeforeGcd, moveStep, prepullTime, releaseHold, releaseHolds, removePick, removeStep,
  setLoopStart, setNotes, setPrepullTime, setSettings, setStepNote, setStepOption, withLateWeave,
} from "./edit";
import { RotationDoc, RotationJob } from "./model";

const doc = (steps: number[], loopStart = steps.length): RotationDoc => ({
  v: 1, job: "DRK", name: "", prepull: [], steps: steps.map((a) => ({ a })), loopStart,
  settings: { fight: 600, stats: null, partyBonus: true, lock: 0.65, targets: 1, potion: 0, party: [], downtime: [] },
});
const ids = (d: RotationDoc) => d.steps.map((s) => s.a);

describe("rotation edits", () => {
  it("inserts into the opener or the loop at their border", () => {
    const base = doc([1, 2, 3, 4], 2);
    const intoOpener = insertStep(base, 2, { a: 9 });
    expect(ids(intoOpener)).toEqual([1, 2, 9, 3, 4]);
    expect(intoOpener.loopStart).toBe(3);
    const intoLoop = insertStep(base, 2, { a: 9 }, true);
    expect(ids(intoLoop)).toEqual([1, 2, 9, 3, 4]);
    expect(intoLoop.loopStart).toBe(2);
    expect(insertStep(base, 0, { a: 9 }).loopStart).toBe(3);
    expect(insertStep(base, 4, { a: 9 }).loopStart).toBe(2);
    expect(base.steps.length).toBe(4);
  });

  it("removes a step and keeps the loop where it was", () => {
    const base = doc([1, 2, 3, 4], 2);
    expect(removeStep(base, 0).loopStart).toBe(1);
    expect(removeStep(base, 3).loopStart).toBe(2);
    expect(ids(removeStep(base, 1))).toEqual([1, 3, 4]);
    expect(removeStep(base, 9)).toBe(base);
  });

  it("moves a step before the one it is dropped on", () => {
    const base = doc([1, 2, 3, 4, 5]);
    expect(ids(moveStep(base, 0, 3))).toEqual([2, 3, 1, 4, 5]);
    expect(ids(moveStep(base, 4, 1))).toEqual([1, 5, 2, 3, 4]);
    expect(ids(moveStep(base, 2, 2))).toEqual([1, 2, 3, 4, 5]);
    // out of the opener into the loop
    const looped = moveStep(doc([1, 2, 3, 4], 2), 0, 4, true);
    expect(ids(looped)).toEqual([2, 3, 4, 1]);
    expect(looped.loopStart).toBe(1);
  });

  describe("holds", () => {
    const heldDoc = (): RotationDoc => ({ ...doc([1, 2, 3, 4]), steps: [{ a: 1, t: 0.5 }, { a: 2, t: 2.1 }, { a: 3, t: 4.6 }, { a: 4 }] });

    it("drops the hold of a moved step and keeps the others'", () => {
      const moved = moveStep(heldDoc(), 1, 4);
      expect(moved.steps).toEqual([{ a: 1, t: 0.5 }, { a: 3, t: 4.6 }, { a: 4 }, { a: 2 }]);
    });

    it("adds steps without a hold, and keeps the others' when one is removed", () => {
      expect(insertStep(heldDoc(), 0, { a: 9, t: 3 }).steps[0]).toEqual({ a: 9 });
      expect(removeStep(heldDoc(), 0).steps).toEqual([{ a: 2, t: 2.1 }, { a: 3, t: 4.6 }, { a: 4 }]);
      expect(addPrepull(heldDoc(), { a: 9, t: 3 }, -1).prepull).toEqual([{ a: 9, at: -1 }]);
    });

    it("releases one hold, or all of them, and leaves the rotation it was given alone", () => {
      const base = heldDoc();
      expect(releaseHold(base, 1).steps).toEqual([{ a: 1, t: 0.5 }, { a: 2 }, { a: 3, t: 4.6 }, { a: 4 }]);
      expect(releaseHold(base, 3)).toBe(base);
      const released = releaseHolds(base);
      expect(released.steps).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }]);
      expect(hasHolds(released)).toBe(false);
      expect(hasHolds(base)).toBe(true);
      expect(releaseHolds(released)).toBe(released);
      expect(base.steps[0]).toEqual({ a: 1, t: 0.5 });
    });

    it("keeps holds through a step option change", () => {
      const d = setStepOption(heldDoc(), { part: "main", index: 1 }, "breaks", false, false);
      expect(d.steps[1]).toEqual({ a: 2, t: 2.1, o: { breaks: false } });
    });
  });

  // a step stops being the log's (`RotationStep.log`) when the user moves it, changes it or releases its hold
  describe("steps from a log", () => {
    const logDoc = (): RotationDoc => ({
      ...doc([1, 2, 3, 4]),
      prepull: [{ a: 8, at: -2, log: true }, { a: 9, at: -1, log: true }],
      steps: [{ a: 1, log: true }, { a: 2, t: 2.1, log: true }, { a: 3, t: 4.6, log: true }, { a: 4, t: 7, log: true }],
    });

    it("is no longer the log's once its hold is released, and the others still are", () => {
      const base = logDoc();
      expect(releaseHold(base, 1).steps).toEqual([{ a: 1, log: true }, { a: 2 }, { a: 3, t: 4.6, log: true }, { a: 4, t: 7, log: true }]);
      // a step of the log at the pull has no hold of its own, but is held to the log all the same
      expect(releaseHold(base, 0).steps[0]).toEqual({ a: 1 });
      expect(hasHolds({ ...doc([1]), steps: [{ a: 1, log: true }] })).toBe(true);
      const released = releaseHolds(base);
      expect(released.steps).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }]);
      expect(hasHolds(released)).toBe(false);
      // before the pull there is no hold to release
      expect(released.prepull).toEqual(base.prepull);
      expect(base.steps[1]).toEqual({ a: 2, t: 2.1, log: true });
    });

    it("is no longer the log's when moved, added again or changed; the steps left in place keep it", () => {
      expect(moveStep(logDoc(), 1, 4).steps).toEqual([{ a: 1, log: true }, { a: 3, t: 4.6, log: true }, { a: 4, t: 7, log: true }, { a: 2 }]);
      expect(insertStep(logDoc(), 0, { a: 9, t: 3, log: true }).steps[0]).toEqual({ a: 9 });
      expect(addPrepull(logDoc(), { a: 2, t: 2.1, log: true }, -1).prepull[2]).toEqual({ a: 2, at: -1 });
      const moved = setPrepullTime(logDoc(), 0, -3);
      expect(moved.prepull).toEqual([{ a: 8, at: -3 }, { a: 9, at: -1, log: true }]);
      // a changed option: the step keeps its hold, not its mark
      const changed = setStepOption(logDoc(), { part: "main", index: 1 }, "breaks", false, false);
      expect(changed.steps[1]).toEqual({ a: 2, t: 2.1, o: { breaks: false } });
      expect(setStepOption(logDoc(), { part: "prepull", index: 1 }, "breaks", false, false).prepull[1]).toEqual({ a: 9, at: -1, o: { breaks: false } });
      expect(removeStep(logDoc(), 0).steps.every((s) => s.log)).toBe(true);
    });
  });

  it("places steps before the pull by time, in tenths", () => {
    expect(prepullTime(-2.96)).toBe(-3);
    expect(prepullTime(4)).toBe(0);
    expect(prepullTime(-99)).toBe(-30);
    let d = addPrepull(doc([1]), { a: 7 }, -3.04);
    expect(d.prepull).toEqual([{ a: 7, at: -3 }]);
    d = setPrepullTime(d, 0, -1.26);
    expect(d.prepull[0].at).toBe(-1.3);
    expect(removePick(d, { part: "prepull", index: 0 }).prepull).toEqual([]);
    expect(ids(removePick(d, { part: "main", index: 0 }))).toEqual([]);
  });

  it("sets where the loop starts", () => {
    expect(setLoopStart(doc([1, 2, 3]), 1).loopStart).toBe(1);
    expect(setLoopStart(doc([1, 2, 3]), 99).loopStart).toBe(3);
    expect(setLoopStart(doc([1, 2, 3]), -4).loopStart).toBe(0);
  });

  it("stores a step option only when it is not the default", () => {
    let d = setStepOption(doc([1, 2]), { part: "main", index: 1 }, "breaks", false, false);
    expect(d.steps[1]).toEqual({ a: 2, o: { breaks: false } });
    d = setStepOption(d, { part: "main", index: 1 }, "breaks", true, true);
    expect(d.steps[1]).toEqual({ a: 2 });
    const before = setStepOption(addPrepull(doc([]), { a: 5 }, -3), { part: "prepull", index: 0 }, "breaks", false, false);
    expect(before.prepull[0]).toEqual({ a: 5, at: -3, o: { breaks: false } });
  });

  it("clears a part", () => {
    const base = addPrepull(doc([1, 2, 3, 4], 2), { a: 7 }, -1);
    expect(ids(clearPart(base, "opener"))).toEqual([3, 4]);
    expect(clearPart(base, "opener").loopStart).toBe(0);
    expect(ids(clearPart(base, "loop"))).toEqual([1, 2]);
    expect(clearPart(base, "prepull").prepull).toEqual([]);
    const all = clearPart(base, "all");
    expect([all.steps.length, all.prepull.length, all.loopStart]).toEqual([0, 0, 0]);
  });

  it("changes settings without touching the rest", () => {
    const base = doc([1]);
    const changed = setSettings(base, { fight: 300 });
    expect(changed.settings.fight).toBe(300);
    expect(changed.settings.lock).toBe(0.65);
    expect(base.settings.fight).toBe(600);
  });

  it("takes changes back and does them again", () => {
    const history = new History<number>(3);
    expect(history.canUndo).toBe(false);
    expect(history.undo(1)).toBe(1);
    history.record(1);
    history.record(2);
    expect(history.undo(3)).toBe(2);
    expect(history.canRedo).toBe(true);
    expect(history.redo(2)).toBe(3);
    expect(history.undo(3)).toBe(2);
    // a new change drops what could be done again
    history.record(2);
    expect(history.canRedo).toBe(false);
    [5, 6, 7, 8].forEach((v) => history.record(v));
    expect([history.undo(9), history.undo(8), history.undo(7), history.undo(6)]).toEqual([8, 7, 6, 6]);
    history.clear();
    expect(history.canUndo || history.canRedo).toBe(false);
  });
});

describe("a late weave set by a drop", () => {
  // 1 and 2 are GCDs, 7 and 8 abilities
  const job = { byId: new Map([1, 2, 7, 8].map((id) => [id, { id, gcd: id < 5 }])) } as unknown as RotationJob;

  it("is the last ability before a GCD, alone or the second of two, the loop's first step coming after its last", () => {
    const opener = doc([1, 7, 2, 7, 8, 1, 8]);
    // alone after the first GCD, the second of two after the second; the last step has nothing after it
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => lastBeforeGcd(opener, job, i))).toEqual([false, true, false, false, true, false, false]);
    // after the loop's last step comes its first, a GCD
    const looped = doc([1, 7, 2, 7], 2);
    expect(lastBeforeGcd(looped, job, 3)).toBe(true);
    // abilities first are not between two GCDs, however many
    expect(lastBeforeGcd(doc([7, 1]), job, 0)).toBe(false);
    expect(lastBeforeGcd(doc([7, 8, 1]), job, 1)).toBe(false);
  });

  it("sets the option only where it applies, takes it away otherwise, and leaves a GCD alone", () => {
    const base = doc([1, 7, 2, 7, 8, 1]);
    const late = withLateWeave(base, job, 1, true);
    expect(late.steps[1].o).toEqual({ late: true });
    expect(withLateWeave(late, job, 1, true)).toBe(late);
    expect(withLateWeave(late, job, 1, false).steps[1].o).toBeUndefined();
    // two abilities in the gap: not the first
    expect(withLateWeave(base, job, 3, true)).toBe(base);
    const stale = setStepOption(base, { part: "main", index: 3 }, "late", true, false);
    expect(withLateWeave(stale, job, 3, true).steps[3].o).toBeUndefined();
    // the second, the last before the GCD, and the flag of the first left as it is
    expect(withLateWeave(base, job, 4, true).steps[4].o).toEqual({ late: true });
    const both = withLateWeave(stale, job, 4, true);
    expect([both.steps[3].o, both.steps[4].o]).toEqual([{ late: true }, { late: true }]);
    expect(withLateWeave(both, job, 4, false).steps[3].o).toEqual({ late: true });
    // a GCD, a held step
    expect(withLateWeave(base, job, 0, true)).toBe(base);
    const held = { ...base, steps: base.steps.map((s, i) => (i === 1 ? { ...s, t: 1 } : s)) };
    expect(withLateWeave(held, job, 1, true)).toBe(held);
  });
});

describe("notes", () => {
  it("are set and taken away as text, and change nothing when they are the same", () => {
    const base = doc([1, 2]);
    const noted = setNotes(base, "## Why\r\n\r\nshort  \n");
    expect(noted).toEqual({ ...base, notes: "## Why\n\nshort" });
    expect(setNotes(noted, "## Why\n\nshort\n")).toBe(noted);
    expect(setNotes(base, " \n ")).toBe(base);
    const gone = setNotes(noted, "");
    expect(gone).toEqual(base);
    expect("notes" in gone).toBe(false);
  });

  it("on a step are set before the pull and after, and leave the step the log's", () => {
    const base: RotationDoc = { ...doc([1, 2]), prepull: [{ a: 7, at: -2 }] };
    base.steps[1] = { a: 2, t: 3, log: true, o: { x: true } };
    const noted = setStepNote(base, { part: "main", index: 1 }, " hold\n it ");
    expect(noted.steps).toEqual([{ a: 1 }, { a: 2, t: 3, log: true, o: { x: true }, n: "hold it" }]);
    expect(base.steps[1].n).toBeUndefined();
    expect(setStepNote(noted, { part: "main", index: 1 }, "hold it")).toBe(noted);
    expect("n" in setStepNote(noted, { part: "main", index: 1 }, "").steps[1]).toBe(false);
    expect(setStepNote(base, { part: "prepull", index: 0 }, "early").prepull).toEqual([{ a: 7, at: -2, n: "early" }]);
    // a step that is not there
    expect(setStepNote(base, { part: "main", index: 9 }, "x")).toBe(base);
  });

  it("on a step stay when its option or its hold changes", () => {
    const base = setStepNote(doc([1, 2]), { part: "main", index: 0 }, "keep");
    base.steps[0].t = 5;
    expect(setStepOption(base, { part: "main", index: 0 }, "x", true, false).steps[0]).toEqual({ a: 1, n: "keep", t: 5, o: { x: true } });
    expect(releaseHold(base, 0).steps[0]).toEqual({ a: 1, n: "keep" });
    expect(releaseHolds(base).steps[0]).toEqual({ a: 1, n: "keep" });
  });

  it("are something to read when there is a text or a note on any ability", () => {
    const base: RotationDoc = { ...doc([1]), prepull: [{ a: 7, at: -2 }] };
    expect(hasNotes(base)).toBe(false);
    expect(hasNotes(setNotes(base, "x"))).toBe(true);
    expect(hasNotes(setStepNote(base, { part: "main", index: 0 }, "x"))).toBe(true);
    expect(hasNotes(setStepNote(base, { part: "prepull", index: 0 }, "x"))).toBe(true);
  });
});

describe("a drop", () => {
  // 1 and 2 are GCDs, 7 and 8 abilities
  const job = { byId: new Map([1, 2, 7, 8].map((id) => [id, { id, gcd: id < 5 }])) } as unknown as RotationJob;
  const main = (index: number, wantsLate = false, intoLoop = false) => ({ part: "main" as const, index, intoLoop, wantsLate });

  it("from the bar goes in front of the step it is dropped on, into the opener or the loop", () => {
    const base = doc([1, 2, 1, 2], 2);
    const dropped = dropOnto(base, job, "bar", { id: 8 }, main(1));
    expect(ids(dropped.doc)).toEqual([1, 8, 2, 1, 2]);
    expect(dropped.select).toEqual({ part: "main", index: 1 });
    expect(dropped.doc.loopStart).toBe(3);
    expect(dropOnto(base, job, "bar", { id: 8 }, main(2, false, true)).doc.loopStart).toBe(2);
  });

  it("of a step moves it forward and back, the steps between closing up", () => {
    const base = doc([1, 7, 2, 8, 1]);
    const later = dropOnto(base, job, { part: "main", index: 1 }, null, main(4));
    expect(ids(later.doc)).toEqual([1, 2, 8, 7, 1]);
    // it was in front of the step at 4, which is at 3 once it is out: it is at 3
    expect(later.select).toEqual({ part: "main", index: 3 });
    const earlier = dropOnto(base, job, { part: "main", index: 3 }, null, main(0));
    expect(ids(earlier.doc)).toEqual([8, 1, 7, 2, 1]);
    expect(earlier.select).toEqual({ part: "main", index: 0 });
    // where it is: the same steps
    expect(ids(dropOnto(base, job, { part: "main", index: 1 }, null, main(1)).doc)).toEqual(ids(base));
  });

  it("brings a step from before the pull with its options, and takes one there", () => {
    const base: RotationDoc = { ...doc([1, 2]), prepull: [{ a: 7, at: -2, o: { x: true } }, { a: 8, at: -1 }] };
    const brought = dropOnto(base, job, { part: "prepull", index: 0 }, null, main(1));
    expect(brought.doc.steps).toEqual([{ a: 1 }, { a: 7, o: { x: true } }, { a: 2 }]);
    expect(brought.doc.prepull).toEqual([{ a: 8, at: -1 }]);
    expect(brought.select).toEqual({ part: "main", index: 1 });
    const plain = dropOnto(base, job, { part: "prepull", index: 1 }, null, main(0));
    expect(plain.doc.steps[0]).toEqual({ a: 8 });

    const taken = dropOnto(base, job, { part: "main", index: 0 }, null, { part: "prepull", at: -0.66 });
    expect(ids(taken.doc)).toEqual([2]);
    expect(taken.doc.prepull[2]).toEqual({ a: 1, at: -0.7 });
    expect(taken.select).toEqual({ part: "prepull", index: 2 });
    // from the bar too
    expect(dropOnto(base, job, "bar", { id: 7 }, { part: "prepull", at: -3 }).doc.prepull[2]).toEqual({ a: 7, at: -3 });
    // one before the pull dragged along it changes its time only
    const moved = dropOnto(base, job, { part: "prepull", index: 1 }, null, { part: "prepull", at: -4 });
    expect(moved.doc.prepull).toEqual([{ a: 7, at: -2, o: { x: true } }, { a: 8, at: -4 }]);
    expect(moved.select).toEqual({ part: "prepull", index: 1 });
  });

  it("keeps the note of a step, wherever it is taken", () => {
    const base: RotationDoc = { ...doc([1, 7, 2]), prepull: [{ a: 8, at: -1, n: "early" }] };
    base.steps[1] = { a: 7, n: "weave it", t: 4, log: true };
    expect(dropOnto(base, job, { part: "main", index: 1 }, null, main(3)).doc.steps[2]).toEqual({ a: 7, n: "weave it" });
    expect(dropOnto(base, job, { part: "main", index: 1 }, null, { part: "prepull", at: -2 }).doc.prepull[1]).toEqual({ a: 7, n: "weave it", at: -2 });
    expect(dropOnto(base, job, { part: "prepull", index: 0 }, null, main(1)).doc.steps[1]).toEqual({ a: 8, n: "early" });
    expect(dropOnto(base, job, { part: "prepull", index: 0 }, null, { part: "prepull", at: -4 }).doc.prepull[0]).toEqual({ a: 8, n: "early", at: -4 });
  });

  it("weaves an ability late when it asks to and is the last before a GCD, and not in front of another", () => {
    const base = doc([1, 2, 7, 1]);
    // alone between 1 and 2
    const lone = dropOnto(base, job, "bar", { id: 8 }, main(1, true));
    expect(lone.doc.steps[1]).toEqual({ a: 8, o: { late: true } });
    expect(dropOnto(base, job, "bar", { id: 8 }, main(1)).doc.steps[1]).toEqual({ a: 8 });
    // in the gap of 7: behind it, the last before the GCD, it is woven late; in front of it, not
    const behind = dropOnto(base, job, "bar", { id: 8 }, main(3, true));
    expect(ids(behind.doc)).toEqual([1, 2, 7, 8, 1]);
    expect(behind.doc.steps[3]).toEqual({ a: 8, o: { late: true } });
    const front = dropOnto(base, job, "bar", { id: 8 }, main(2, true));
    expect(ids(front.doc)).toEqual([1, 2, 8, 7, 1]);
    expect(front.doc.steps[2]).toEqual({ a: 8 });
    // a step moved within its own gap to the right half: woven late; back to the left half: early
    const own = doc([1, 7, 2]);
    const late = dropOnto(own, job, { part: "main", index: 1 }, null, main(1, true));
    expect(late.doc.steps[1]).toEqual({ a: 7, o: { late: true } });
    expect(dropOnto(late.doc, job, { part: "main", index: 1 }, null, main(1)).doc.steps[1]).toEqual({ a: 7 });
    // a GCD is never woven
    expect(dropOnto(own, job, "bar", { id: 2 }, main(1, true)).doc.steps[1]).toEqual({ a: 2 });
  });
});
