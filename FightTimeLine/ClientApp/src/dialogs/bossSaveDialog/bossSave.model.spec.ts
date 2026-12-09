import { contentsOf, MAX_NAME_LENGTH, nameProblem, sameNameAs, suggestName } from "./bossSave.model";

describe("bossSave.model", () => {
  describe("nameProblem", () => {
    it("wants a name of at most the maximum length", () => {
      expect(nameProblem("")).toBe("required");
      expect(nameProblem("   ")).toBe("required");
      expect(nameProblem("x".repeat(MAX_NAME_LENGTH + 1))).toBe("tooLong");
      expect(nameProblem("  " + "x".repeat(MAX_NAME_LENGTH) + "  ")).toBeNull();
      expect(nameProblem("Clean kill")).toBeNull();
    });
  });

  describe("sameNameAs", () => {
    it("finds the template with the name, whatever its case and spaces", () => {
      expect(sameNameAs(" clean KILL ", ["Prog", "Clean kill"])).toBe("Clean kill");
      expect(sameNameAs("Clean kill 2", ["Clean kill"])).toBeNull();
      expect(sameNameAs("", [""])).toBeNull();
    });
  });

  describe("suggestName", () => {
    it("is the boss's name when the user has no template of that name", () => {
      expect(suggestName("Black Cat", ["Prog"])).toBe("Black Cat");
    });

    it("takes the first free number", () => {
      expect(suggestName("Black Cat", ["black cat", "Black Cat 2", "Black Cat 4"])).toBe("Black Cat 3");
    });

    it("has a name without a boss", () => {
      expect(suggestName("", [])).toBe("Template");
    });
  });

  describe("contentsOf", () => {
    it("counts the attacks and phases and finds the last attack", () => {
      const data = JSON.stringify({
        attacks: [
          { id: "1", ability: { name: "A", offset: "09:05" } },
          { id: "2", ability: { name: "B", offset: "10:30" } },
          { id: "3", ability: { name: "C", offset: "02:00" } },
        ],
        downTimes: [{ id: "d", start: "01:00", end: "01:30" }],
      });

      expect(contentsOf(data)).toEqual({ attacks: 3, phases: 1, last: "10:30" });
    });

    it("is empty for an empty boss or one it cannot read", () => {
      for (const data of [undefined, null, "", "not json", "{}", JSON.stringify({ attacks: [], downTimes: [] })]) {
        expect(contentsOf(data)).toEqual({ attacks: 0, phases: 0, last: null });
      }
    });
  });
});
