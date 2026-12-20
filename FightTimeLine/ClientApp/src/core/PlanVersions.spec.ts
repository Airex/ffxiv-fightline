import {
  beforeRestoreName,
  CURRENT_VERSION,
  MAX_VERSION_NAME_LENGTH,
  parseVersionDiffParams,
  versionNameProblem,
  versionPlan,
  versionProblemOf,
  versionsOwner,
} from "./PlanVersions";

describe("PlanVersions", () => {
  it("takes a name of 1 to 100 letters, without the spaces around it", () => {
    expect(versionNameProblem("  ")).toBe("nameRequired");
    expect(versionNameProblem(undefined)).toBe("nameRequired");
    expect(versionNameProblem(" " + "a".repeat(MAX_VERSION_NAME_LENGTH) + " ")).toBeNull();
    expect(versionNameProblem("a".repeat(MAX_VERSION_NAME_LENGTH + 1))).toBe("nameTooLong");
  });

  it("reads the problem the server gives", () => {
    expect(versionProblemOf({ status: 409, error: { problem: "tooManyVersions", message: "..." } })).toBe("tooManyVersions");
    expect(versionProblemOf({ status: 500, error: "Server error" })).toBeNull();
    expect(versionProblemOf(null)).toBeNull();
  });

  describe("who keeps versions", () => {
    const saved = { id: "f1", userName: "Alice", isDraft: false };

    it("is the owner of a saved plan, whatever the case of the name", () => {
      expect(versionsOwner(saved, "alice")).toBe("owner");
    });

    it("is not someone else, nor someone not signed in", () => {
      expect(versionsOwner(saved, "Bob")).toBe("notOwner");
      expect(versionsOwner(saved, "")).toBe("signedOut");
      expect(versionsOwner(saved, null)).toBe("signedOut");
    });

    it("is nobody for a plan that is not saved, or saved by nobody signed in", () => {
      expect(versionsOwner({ ...saved, isDraft: true }, "Alice")).toBe("notSaved");
      expect(versionsOwner({ ...saved, isDraft: undefined }, "Alice")).toBe("notSaved");
      expect(versionsOwner({ ...saved, id: "" }, "Alice")).toBe("notSaved");
      expect(versionsOwner({ ...saved, userName: "anonymous" }, "anonymous")).toBe("notOwner");
    });
  });

  it("cuts the name of the version kept before a restore to the longest name", () => {
    expect(beforeRestoreName(" Before restoring v1 ")).toBe("Before restoring v1");
    const long = beforeRestoreName("Before restoring " + "x".repeat(200));
    expect(long.length).toBe(MAX_VERSION_NAME_LENGTH);
    expect(long.endsWith("…")).toBe(true);
  });

  it("reads the plan a version keeps, and nothing from what is no plan", () => {
    expect(versionPlan('{"jobs":[]}')).toEqual({ jobs: [] });
    ["", "[1]", "42", "{broken", null, undefined].forEach((data) => expect(versionPlan(data as string)).toBeUndefined());
  });

  it("reads the two sides of a Version differences link", () => {
    expect(parseVersionDiffParams("0f8fad5b-d9cb-469f-a165-70867728950e", CURRENT_VERSION)).toEqual({
      a: "0f8fad5b-d9cb-469f-a165-70867728950e",
      b: CURRENT_VERSION,
    });
    expect(parseVersionDiffParams("a1", "b2")).toEqual({ a: "a1", b: "b2" });
    expect(parseVersionDiffParams(CURRENT_VERSION, "b2")).toBeUndefined();
    expect(parseVersionDiffParams("a1", null)).toBeUndefined();
    expect(parseVersionDiffParams("a1", "<script>")).toBeUndefined();
  });
});
