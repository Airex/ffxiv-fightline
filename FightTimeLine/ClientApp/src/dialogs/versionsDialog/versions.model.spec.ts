import { IPlanVersion } from "../../core/PlanVersions";
import { newestFirst, olderFirst, ownerHintKey, problemKey } from "./versions.model";

const v = (id: string, createDate: string): IPlanVersion => ({ id, name: id, automatic: false, createDate, userName: "Alice" });

describe("the versions dialog's model", () => {
  it("says why the user cannot make versions, and nothing to the owner", () => {
    expect(ownerHintKey("owner")).toBeNull();
    expect(ownerHintKey("signedOut")).toBe("versions.dialog.signedOut");
    expect(ownerHintKey("notSaved")).toBe("versions.dialog.notSaved");
    expect(ownerHintKey("notOwner")).toBe("versions.dialog.notOwner");
  });

  it("says why the server refused a version, and a plain failure for the rest", () => {
    expect(problemKey("tooManyVersions")).toBe("versions.dialog.error.tooManyVersions");
    expect(problemKey("nameTooLong")).toBe("versions.dialog.error.nameTooLong");
    expect(problemKey(null)).toBe("versions.dialog.error.failed");
  });

  it("compares the older version as A, whichever was ticked first", () => {
    const older = v("old", "2026-12-01T10:00:00Z");
    const newer = v("new", "2026-12-02T10:00:00Z");
    expect(olderFirst(newer, older)).toEqual({ a: older, b: newer });
    expect(olderFirst(older, newer)).toEqual({ a: older, b: newer });
  });

  it("lists the newest first", () => {
    const list = [v("a", "2026-12-01T10:00:00Z"), v("c", "2026-12-03T10:00:00Z"), v("b", "2026-12-02T10:00:00Z")];
    expect(newestFirst(list).map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
});
