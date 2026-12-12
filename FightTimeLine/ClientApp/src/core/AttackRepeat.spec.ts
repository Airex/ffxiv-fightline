import {
  formatSeconds,
  parseSeconds,
  repeatOf,
  repeatProblem,
  REPEAT_LIMITS,
  spanOf,
  suggestRepeat,
} from "./AttackRepeat";
import { LAST_SECOND } from "./AttackSequences";
import { DamageType, IBossAbility } from "./Models";

const attack = (name: string, offset: string, more: Partial<IBossAbility> = {}): IBossAbility =>
  ({ name, offset, type: DamageType.Magical, ...more }) as IBossAbility;

const placed = (attacks: IBossAbility[]) => attacks.map((a) => `${a.offset} ${a.name}`);

describe("AttackRepeat", () => {
  describe("repeatOf", () => {
    it("adds one attack several times, evenly spaced", () => {
      const result = repeatOf([attack("Gigaflare", "00:50")], { kind: "every", interval: 20, count: 3 });

      expect(placed(result.attacks)).toEqual(["01:10 Gigaflare", "01:30 Gigaflare", "01:50 Gigaflare"]);
      expect(result.starts).toEqual([70, 90, 110]);
      expect(result.dropped).toBe(0);
      expect(result.existing).toBe(0);
    });

    it("keeps the time between the attacks of each run, whatever order they are given in", () => {
      const picked = [attack("Akh Morn", "00:30"), attack("Akh Rhai", "00:20"), attack("Gigaflare", "00:50")];

      const result = repeatOf(picked, { kind: "every", interval: 60, count: 2 });

      expect(placed(result.attacks)).toEqual([
        "01:20 Akh Rhai", "01:30 Akh Morn", "01:50 Gigaflare",
        "02:20 Akh Rhai", "02:30 Akh Morn", "02:50 Gigaflare",
      ]);
    });

    it("adds one run with its first attack at a time, also before the attacks picked", () => {
      const picked = [attack("Akh Rhai", "05:00"), attack("Akh Morn", "05:10")];

      expect(placed(repeatOf(picked, { kind: "at", time: 30 }).attacks)).toEqual(["00:30 Akh Rhai", "00:40 Akh Morn"]);
      expect(repeatOf(picked, { kind: "at", time: 30 }).starts).toEqual([30]);
    });

    it("adds an attack as another one of it starts: without what is told for each attack on its own", () => {
      const picked = [attack("Akh Morn", "00:30", { rawDamage: 320000, tags: ["Share"], color: "red", syncSettings: "rule", pinned: true, notHealed: ["j"], fflogsData: {} as any })];

      const [added] = repeatOf(picked, { kind: "at", time: 90 }).attacks;

      expect(added).toEqual({ name: "Akh Morn", type: DamageType.Magical, tags: ["Share"], rawDamage: 320000, color: "red", offset: "01:30" });
    });

    it("leaves out what would come after the end of the timeline, and the runs that add nothing", () => {
      const picked = [attack("Akh Rhai", "59:00"), attack("Akh Morn", "59:30")];

      const result = repeatOf(picked, { kind: "every", interval: 40, count: 3 });

      expect(placed(result.attacks)).toEqual(["59:40 Akh Rhai"]);
      expect(result.starts).toEqual([59 * 60 + 40]);
      expect(result.dropped).toBe(5);
    });

    it("does not add again what the plan has in that second", () => {
      const picked = [attack("Gigaflare", "00:50")];
      const others = [attack("Gigaflare", "01:10"), attack("gigaflare ", "01:50", { rawDamage: 1 }), attack("Gigaflare", "01:30", { type: DamageType.Physical })];

      const result = repeatOf(picked, { kind: "every", interval: 20, count: 3 }, others);

      // the one at 01:30 is another attack of that name: a physical one
      expect(placed(result.attacks)).toEqual(["01:30 Gigaflare"]);
      expect(result.existing).toBe(2);
      expect(result.starts).toEqual([90]);
    });

    it("does not add an attack twice in one second when runs land on each other", () => {
      const picked = [attack("Tick", "00:10"), attack("Tick", "00:20")];

      const result = repeatOf(picked, { kind: "every", interval: 10, count: 2 });

      expect(placed(result.attacks)).toEqual(["00:30 Tick", "00:40 Tick"]);
      expect(result.existing).toBe(2);
    });

    it("adds nothing for no attacks, or attacks without a name", () => {
      expect(repeatOf([], { kind: "at", time: 10 }).attacks).toEqual([]);
      expect(repeatOf([attack(" ", "00:10")], { kind: "at", time: 20 }).attacks).toEqual([]);
    });
  });

  describe("repeatProblem", () => {
    const one = [attack("Gigaflare", "00:50")];

    it("asks for a time between runs and for how many", () => {
      expect(repeatProblem(one, { kind: "every", interval: 0, count: 1 })).toBe("intervalRequired");
      expect(repeatProblem(one, { kind: "every", interval: 1.5, count: 1 })).toBe("intervalRequired");
      expect(repeatProblem(one, { kind: "every", interval: 20, count: 0 })).toBe("countRequired");
      expect(repeatProblem(one, { kind: "every", interval: 20, count: REPEAT_LIMITS.count + 1 })).toBe("tooManyRuns");
      expect(repeatProblem(one, { kind: "every", interval: 20, count: REPEAT_LIMITS.count })).toBeNull();
    });

    it("asks for a time on the timeline that is not where the attacks are", () => {
      expect(repeatProblem(one, { kind: "at", time: -1 })).toBe("timeRequired");
      expect(repeatProblem(one, { kind: "at", time: LAST_SECOND + 1 })).toBe("timeRequired");
      expect(repeatProblem(one, { kind: "at", time: 50 })).toBe("sameTime");
      expect(repeatProblem(one, { kind: "at", time: 51 })).toBeNull();
    });

    it("says when nothing would be added, and why", () => {
      const late = [attack("Enrage", "59:59")];

      expect(repeatProblem(late, { kind: "every", interval: 10, count: 2 })).toBe("nothingFits");
      expect(repeatProblem(one, { kind: "every", interval: 20, count: 1 }, [attack("Gigaflare", "01:10")])).toBe("allThere");
    });

    it("bounds how many attacks one repeat adds", () => {
      const many = Array.from({ length: 20 }, (_, i) => attack("Attack " + i, "00:" + String(10 + i)));

      expect(repeatProblem(many, { kind: "every", interval: 60, count: 26 })).toBe("tooManyAttacks");
      expect(repeatProblem(many, { kind: "every", interval: 60, count: 25 })).toBeNull();
    });
  });

  describe("suggestRepeat", () => {
    it("reads the time between runs from the attack before of the same kind", () => {
      const suggested = suggestRepeat([attack("Gigaflare", "01:10")], [attack("Gigaflare", "00:50"), attack("Akh Morn", "01:00")]);

      expect(suggested).toEqual({ kind: "every", interval: 20, count: 1, fromPlan: true });
    });

    it("reads it from the one after when there is none before", () => {
      const suggested = suggestRepeat([attack("Gigaflare", "00:50")], [attack("Gigaflare", "01:35")]);

      expect(suggested.interval).toBe(45);
      expect(suggested.fromPlan).toBe(true);
      // the run at 01:35 is in the plan: two runs add the one after it
      expect(suggested.count).toBe(2);
    });

    it("suggests as many runs as it takes to add something the plan does not have", () => {
      const first = [attack("Gigaflare", "00:50")];

      // the plan has the next two already: the third run is the first that is new
      expect(suggestRepeat(first, [attack("Gigaflare", "01:10"), attack("Gigaflare", "01:30")])).toEqual({ kind: "every", interval: 20, count: 3, fromPlan: true });
      // nothing new fits before the end of the timeline: one run, and the dialog says why not
      expect(suggestRepeat([attack("Enrage", "59:50")], []).count).toBe(1);
    });

    it("takes the first attack picked for a run of several, when the run fits in that time", () => {
      const picked = [attack("Akh Rhai", "02:00"), attack("Akh Morn", "02:10"), attack("Gigaflare", "02:30")];

      expect(suggestRepeat(picked, [attack("Akh Rhai", "01:00")]).interval).toBe(60);
      // the run takes 30 seconds: one that came 20 seconds before says nothing of the next run
      expect(suggestRepeat(picked, [attack("Akh Rhai", "01:40")])).toEqual({ kind: "every", interval: 40, count: 1, fromPlan: false });
    });

    it("does not take an attack of the same name that is another attack", () => {
      const suggested = suggestRepeat([attack("Akh Morn", "01:10")], [attack("Akh Morn", "00:50", { type: DamageType.Physical })]);

      expect(suggested).toEqual({ kind: "every", interval: 30, count: 1, fromPlan: false });
    });

    it("lets runs follow each other with 10 seconds between them otherwise", () => {
      expect(suggestRepeat([attack("A", "00:10"), attack("B", "00:22")], []).interval).toBe(25);
      expect(suggestRepeat([], []).interval).toBe(30);
    });
  });

  it("measures from the first attack to the last", () => {
    expect(spanOf([attack("B", "00:50"), attack("A", "00:20")])).toBe(30);
    expect(spanOf([attack("A", "00:20")])).toBe(0);
    expect(spanOf([])).toBe(0);
  });

  describe("times as they are typed and shown", () => {
    it("reads minutes and seconds, or seconds", () => {
      expect(parseSeconds("1:10")).toBe(70);
      expect(parseSeconds(" 01.05 ")).toBe(65);
      expect(parseSeconds("70")).toBe(70);
      expect(parseSeconds("0")).toBe(0);
    });

    it("reads nothing else", () => {
      expect(parseSeconds("")).toBeNull();
      expect(parseSeconds("abc")).toBeNull();
      expect(parseSeconds("1:75")).toBeNull();
      expect(parseSeconds("-5")).toBeNull();
      expect(parseSeconds("1:2:3")).toBeNull();
      expect(parseSeconds("12345")).toBeNull();
    });

    it("shows a length of time", () => {
      expect(formatSeconds(70)).toBe("1:10");
      expect(formatSeconds(5)).toBe("0:05");
      expect(formatSeconds(0)).toBe("0:00");
      expect(formatSeconds(-3)).toBe("0:00");
    });
  });
});
