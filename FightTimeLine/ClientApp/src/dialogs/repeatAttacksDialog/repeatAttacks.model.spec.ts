import { clockWith } from "../../core/Checkpoints";
import { DamageType, IBossAbility } from "../../core/Models";
import { startOffsetConst } from "../../core/Utils";
import { formProblem, previewOf, PREVIEW_STARTS, RepeatAttacksData, RepeatForm, ruleOf, sinceOf, startForm, subjectOf } from "./repeatAttacks.model";

const attack = (name: string, offset: string, more: Partial<IBossAbility> = {}): IBossAbility =>
  ({ name, offset, type: DamageType.Magical, ...more }) as IBossAbility;

const data = (attacks: IBossAbility[], others: IBossAbility[] = []): RepeatAttacksData => ({ attacks, others });

const form = (more: Partial<RepeatForm> = {}): RepeatForm => ({ kind: "every", interval: "0:20", count: 3, time: "05:00", ...more });

describe("repeatAttacks.model", () => {
  describe("startForm", () => {
    it("starts with the time between runs that the plan shows, and one run", () => {
      const start = startForm(data([attack("Gigaflare", "01:10")], [attack("Gigaflare", "00:50")]));

      expect(start).toEqual({ form: { kind: "every", interval: "0:20", count: 1, time: "01:30" }, fromPlan: true });
    });

    it("starts with as many runs as add something, and the one run where the first new one would start", () => {
      const start = startForm(data([attack("Gigaflare", "00:50")], [attack("Gigaflare", "01:10")]));

      expect(start.form).toEqual({ kind: "every", interval: "0:20", count: 2, time: "01:30" });
    });

    it("starts with runs that follow each other when the plan shows nothing", () => {
      const start = startForm(data([attack("Akh Rhai", "02:10"), attack("Akh Morn", "02:00")]));

      // 10 seconds long, then 10 seconds between the runs; the one run would start where the next begins
      expect(start).toEqual({ form: { kind: "every", interval: "0:20", count: 1, time: "02:20" }, fromPlan: false });
    });
  });

  it("says the time since the checkpoint beside a typed time after one", () => {
    const plan = { ...data([attack("Gigaflare", "01:10")]), sinceCheckpoint: clockWith([startOffsetConst + 240_000]).since };
    expect(["5:00", "270", "3:59", "x"].map((time) => sinceOf(form({ kind: "at", time }), plan))).toEqual(["01:00", "00:30", undefined, undefined]);
    expect(sinceOf(form(), data([attack("Gigaflare", "01:10")]))).toBeUndefined();
  });

  describe("ruleOf", () => {
    it("reads what is typed", () => {
      expect(ruleOf(form({ interval: "1:10", count: 4 }))).toEqual({ kind: "every", interval: 70, count: 4 });
      expect(ruleOf(form({ interval: "70", count: 2.4 }))).toEqual({ kind: "every", interval: 70, count: 2 });
      expect(ruleOf(form({ kind: "at", time: "4:30" }))).toEqual({ kind: "at", time: 270 });
    });

    it("is none where a time is not one", () => {
      expect(ruleOf(form({ interval: "soon" }))).toBeNull();
      expect(ruleOf(form({ kind: "at", time: "" }))).toBeNull();
    });

    it("has no runs for a count that is empty", () => {
      expect(ruleOf(form({ count: null }))).toEqual({ kind: "every", interval: 20, count: 0 });
    });
  });

  describe("formProblem", () => {
    const one = data([attack("Gigaflare", "00:50")], [attack("Gigaflare", "01:10")]);

    it("names the field that is not filled in as it has to be", () => {
      expect(formProblem(form({ interval: "x" }), one)).toBe("intervalRequired");
      expect(formProblem(form({ interval: "0" }), one)).toBe("intervalRequired");
      expect(formProblem(form({ count: null }), one)).toBe("countRequired");
      expect(formProblem(form({ count: 99 }), one)).toBe("tooManyRuns");
      expect(formProblem(form({ kind: "at", time: "x" }), one)).toBe("timeRequired");
      expect(formProblem(form({ kind: "at", time: "0:50" }), one)).toBe("sameTime");
    });

    it("knows of the plan's other attacks: what is there already is not added", () => {
      expect(formProblem(form({ count: 1 }), one)).toBe("allThere");
      expect(formProblem(form({ count: 2 }), one)).toBeNull();
    });
  });

  describe("previewOf", () => {
    it("says how many attacks are added, when the runs start and what is left out", () => {
      const picked = data([attack("Akh Rhai", "00:20"), attack("Akh Morn", "00:30")], [attack("Akh Rhai", "01:20")]);

      expect(previewOf(form({ interval: "1:00", count: 2 }), picked)).toEqual({
        attacks: 3,
        runs: 2,
        starts: ["01:20", "02:20"],
        more: 0,
        dropped: 0,
        existing: 1,
      });
    });

    it("lists the first starts and counts the rest", () => {
      const preview = previewOf(form({ interval: "0:10", count: PREVIEW_STARTS + 4 }), data([attack("Tick", "00:10")]));

      expect(preview.starts).toHaveLength(PREVIEW_STARTS);
      expect(preview.starts[0]).toBe("00:20");
      expect(preview.more).toBe(4);
      expect(preview.attacks).toBe(PREVIEW_STARTS + 4);
    });

    it("counts what would come after the end of the timeline", () => {
      const preview = previewOf(form({ interval: "0:30", count: 3 }), data([attack("Late", "59:00")]));

      expect(preview).toEqual(expect.objectContaining({ attacks: 1, runs: 1, starts: ["59:30"], dropped: 2 }));
    });

    it("is none while there is a problem", () => {
      expect(previewOf(form({ interval: "x" }), data([attack("Tick", "00:10")]))).toBeNull();
      expect(previewOf(form({ count: 0 }), data([attack("Tick", "00:10")]))).toBeNull();
    });
  });

  describe("subjectOf", () => {
    it("names one attack and its time", () => {
      expect(subjectOf([attack("Gigaflare", "00:50")])).toEqual({ count: 1, name: "Gigaflare", from: "00:50", to: "00:50", span: "0:00" });
    });

    it("says from when to when several attacks are", () => {
      expect(subjectOf([attack("Akh Morn", "01:30"), attack("Akh Rhai", "00:20")])).toEqual({
        count: 2,
        name: "Akh Rhai",
        from: "00:20",
        to: "01:30",
        span: "1:10",
      });
    });
  });
});
