import { IPlanAccess, IPlanEditor, IPlanInvite } from "../../core/PlanAccess";
import { editorsByName, liveInvites, shareProblemKey, shareSections } from "./share.model";

const access = (over: Partial<IPlanAccess> = {}): IPlanAccess =>
  ({ editorsOnly: true, owner: "Alice", role: "none", canEdit: false, saved: true, ...over });

describe("the share dialog's model", () => {
  describe("what it shows", () => {
    it("lets the owner switch, manage the editors and make invite links", () => {
      expect(shareSections(access({ role: "owner", canEdit: true }), "Alice")).toEqual({
        choice: "switch", editors: "manage", invites: true, leave: false, lineKey: null,
      });
    });

    it("shows an editor the choice and the editors, and lets them leave", () => {
      expect(shareSections(access({ role: "editor", canEdit: true }), "Bob")).toEqual({
        choice: "shown", editors: "shown", invites: false, leave: true, lineKey: null,
      });
    });

    it("tells anyone else in one line who can change the plan, or what to do first", () => {
      const lineOf = (a: IPlanAccess | null, user: string | null) => {
        const { lineKey, ...rest } = shareSections(a, user);
        expect(rest).toEqual({ choice: null, editors: null, invites: false, leave: false });
        return lineKey;
      };
      expect(lineOf(access(), "Carol")).toBe("dialog.share.viewer");
      expect(lineOf(access(), null)).toBe("dialog.share.viewer");
      expect(lineOf(access({ editorsOnly: false, canEdit: true }), "Carol")).toBe("dialog.share.open");
      expect(lineOf(access({ editorsOnly: false, canEdit: true }), null)).toBe("dialog.share.signedOut");
      expect(lineOf(access({ editorsOnly: false, canEdit: true, owner: null }), "Carol")).toBe("dialog.share.notSaved");
      expect(lineOf(access({ role: "owner", canEdit: true, saved: false }), "Alice")).toBe("dialog.share.notSaved");
      expect(lineOf(null, "Alice")).toBe("dialog.share.notSaved");
      expect(lineOf(null, null)).toBe("dialog.share.signedOut");
    });
  });

  it("says why the server refused a change, and a plain failure for the rest", () => {
    expect(shareProblemKey("userNotFound")).toBe("dialog.share.error.userNotFound");
    expect(shareProblemKey("isOwner")).toBe("dialog.share.error.isOwner");
    expect(shareProblemKey("tooManyEditors")).toBe("dialog.share.error.tooManyEditors");
    expect(shareProblemKey("tooManyInvites")).toBe("dialog.share.error.tooManyInvites");
    expect(shareProblemKey("notSaved")).toBe("dialog.share.notSaved");
    expect(shareProblemKey(null)).toBe("dialog.share.error.failed");
  });

  it("lists the editors by name, each once", () => {
    const e = (userName: string): IPlanEditor => ({ userName, addedDate: "2026-12-25T10:00:00Z" });
    expect(editorsByName([e("carol"), e("Bob"), e("bob")]).map((x) => x.userName)).toEqual(["Bob", "carol"]);
  });

  it("lists the invite links that still work, the last made first", () => {
    const now = Date.parse("2026-12-25T10:00:00Z");
    const invite = (id: string, createDate: string, expireDate: string): IPlanInvite => ({ id, createDate, expireDate });
    const list = [
      invite("ended", "2026-12-24T09:00:00Z", "2026-12-25T09:00:00Z"),
      invite("older", "2026-12-24T12:00:00Z", "2026-12-25T12:00:00Z"),
      invite("newer", "2026-12-25T09:00:00Z", "2026-12-26T09:00:00Z"),
    ];
    expect(liveInvites(list, now).map((i) => i.id)).toEqual(["newer", "older"]);
  });
});
