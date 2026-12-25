import {
  accessOfFight,
  accessProblemOf,
  accessViewOnly,
  fightViewOnly,
  inviteEnded,
  inviteHoursLeft,
  inviteLink,
  inviteTokenOf,
  IPlanAccess,
} from "./PlanAccess";

const access = (over: Partial<IPlanAccess> = {}): IPlanAccess =>
  ({ editorsOnly: true, owner: "Alice", role: "none", canEdit: false, saved: true, ...over });

describe("PlanAccess", () => {
  describe("whether a plan is view-only", () => {
    it("follows what the server answers", () => {
      expect(accessViewOnly(access())).toBe(true);
      expect(accessViewOnly(access({ canEdit: true, role: "editor" }))).toBe(false);
    });

    it("is never so for a plan that is not saved, nor before anything is known", () => {
      expect(accessViewOnly(access({ saved: false }))).toBe(false);
      expect(accessViewOnly(null)).toBe(false);
      expect(accessViewOnly(undefined)).toBe(false);
    });

    it("reads it from a loaded plan", () => {
      const fight = { id: "f1", userName: "Alice", isDraft: false };
      expect(fightViewOnly({ ...fight, editorsOnly: true, canEdit: false, role: "none" })).toBe(true);
      expect(fightViewOnly({ ...fight, editorsOnly: true, canEdit: true, role: "editor" })).toBe(false);
      expect(fightViewOnly({ ...fight, isDraft: true, canEdit: false })).toBe(false);
    });

    // a new plan, an older server and the mock do not send the fields
    it("lets the user change a plan that says nothing of it", () => {
      expect(fightViewOnly({ id: "f1", userName: "Alice", isDraft: false })).toBe(false);
      expect(fightViewOnly({ id: "f1", userName: "Alice" })).toBe(false);
      expect(fightViewOnly({ id: "", userName: "", canEdit: false })).toBe(false);
      expect(fightViewOnly(null)).toBe(false);
    });
  });

  it("knows the owner and the role a loaded plan gives, and what it leaves out", () => {
    expect(accessOfFight({ id: "f1", userName: "Alice", isDraft: false, editorsOnly: true, canEdit: false, role: "none" }))
      .toEqual(access());
    expect(accessOfFight({ id: "f1", userName: "Alice", isDraft: false }))
      .toEqual({ editorsOnly: false, owner: "Alice", role: "none", canEdit: true, saved: true });
    expect(accessOfFight(undefined)).toEqual({ editorsOnly: false, owner: null, role: "none", canEdit: true, saved: false });
  });

  it("reads the problem the server gives", () => {
    expect(accessProblemOf({ status: 404, error: { problem: "userNotFound" } })).toBe("userNotFound");
    expect(accessProblemOf({ status: 500, error: "Server error" })).toBeNull();
    expect(accessProblemOf(null)).toBeNull();
  });

  describe("an invite link", () => {
    it("is the plan's address with the token after the #, and gives it back", () => {
      const link = inviteLink("https://site", "3F2A9C", "a+b/c=");
      expect(link).toBe("https://site/3f2a9c#invite=a%2Bb%2Fc%3D");
      expect(inviteTokenOf(new URL(link).hash)).toBe("a+b/c=");
    });

    it("is read with the # or without, beside other values", () => {
      expect(inviteTokenOf("#invite=abc")).toBe("abc");
      expect(inviteTokenOf("invite=abc")).toBe("abc");
      expect(inviteTokenOf("#x=1&invite=abc&y=2")).toBe("abc");
    });

    it("is none in any other address", () => {
      ["", "#", "#invite=", "#noinvite=abc", "#fight=3", "#invite=%", null, undefined].forEach((fragment) =>
        expect(inviteTokenOf(fragment)).toBeNull()
      );
    });

    it("ends at its time, and counts the hour begun as a whole one", () => {
      const now = Date.parse("2026-12-25T10:00:00Z");
      const until = (expireDate: string) => ({ expireDate });
      expect(inviteHoursLeft(until("2026-12-26T10:00:00Z"), now)).toBe(24);
      expect(inviteHoursLeft(until("2026-12-26T08:30:00Z"), now)).toBe(23);
      expect(inviteHoursLeft(until("2026-12-25T10:05:00Z"), now)).toBe(1);
      expect(inviteEnded(until("2026-12-25T10:05:00Z"), now)).toBe(false);
      expect(inviteEnded(until("2026-12-25T10:00:00Z"), now)).toBe(true);
      expect(inviteHoursLeft(until("2026-12-25T09:00:00Z"), now)).toBe(0);
      expect(inviteEnded(until("nonsense"), now)).toBe(true);
    });
  });
});
