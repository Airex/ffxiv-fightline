import { IAttackCatalogSummary } from "../../core/AttackCatalogs";
import { DamageType, IBossAbility } from "../../core/Models";
import {
  copyOf,
  draftFromPlan,
  draftOf,
  filterCatalogs,
  sameDraft,
  saveProblem,
  toCatalog,
  toCatalogRows,
  uniqueName,
} from "./attackCatalogs.model";

const summary = (id: string, name: string, more: Partial<IAttackCatalogSummary> = {}): IAttackCatalogSummary => ({
  id, name, owner: "Alice", isPrivate: false, game: "ffxiv", ref: 93, attackCount: 3, mine: false, canRemove: false, ...more,
});

describe("attackCatalogs.model", () => {
  describe("toCatalogRows", () => {
    it("lists the user's own first, then the others, each by name, and says which are picked", () => {
      const rows = toCatalogRows(
        [summary("1", "Zeta"), summary("2", "Mine B", { mine: true, canRemove: true, owner: "Bob", isPrivate: true }), summary("3", "Alpha"), summary("4", "Mine A", { mine: true, owner: "Bob" })],
        ["3", "2"]
      );

      expect(rows.map((r) => [r.name, r.mine, r.picked])).toEqual([
        ["Mine A", true, false],
        ["Mine B", true, true],
        ["Alpha", false, true],
        ["Zeta", false, false],
      ]);
      expect(rows[1]).toEqual(expect.objectContaining({ isPrivate: true, canRemove: true, attackCount: 3, owner: "Bob" }));
    });

    it("says how many sequences a catalog has, none for a server that does not tell", () => {
      const rows = toCatalogRows([summary("a", "With", { sequenceCount: 2 }), summary("b", "Without")], []);

      expect(rows.map((r) => r.sequenceCount)).toEqual([2, 0]);
    });

    it("takes a list that is not there, or has entries without an id, for what it has", () => {
      expect(toCatalogRows(null, [])).toEqual([]);
      expect(toCatalogRows([summary("", "No id"), null], [])).toEqual([]);
    });
  });

  it("finds catalogs by name or owner", () => {
    const rows = toCatalogRows([summary("1", "Bahamut"), summary("2", "Twintania", { owner: "Bob" })], []);

    expect(filterCatalogs(rows, " baha ").map((r) => r.name)).toEqual(["Bahamut"]);
    expect(filterCatalogs(rows, "BOB").map((r) => r.name)).toEqual(["Twintania"]);
    expect(filterCatalogs(rows, "")).toEqual(rows);
    expect(filterCatalogs(rows, "none")).toEqual([]);
  });

  it("names a catalog as none of the others is named", () => {
    expect(uniqueName(" Bahamut ", [])).toBe("Bahamut");
    expect(uniqueName("Bahamut", ["bahamut"])).toBe("Bahamut 2");
    expect(uniqueName("Bahamut", ["Bahamut", "Bahamut 2 "])).toBe("Bahamut 3");
  });

  describe("drafts", () => {
    const plan: IBossAbility[] = [
      { name: "Akh Morn", offset: "01:00", type: DamageType.Magical },
      { name: "Akh Morn", offset: "02:00", type: DamageType.Magical },
      { name: "Gigaflare", offset: "03:00", type: DamageType.Magical },
    ];

    it("makes a private catalog of the plan's attacks, the user's own, not saved yet", () => {
      const draft = draftFromPlan("Bahamut", ["Bahamut"], plan);

      expect(draft).toEqual(expect.objectContaining({ name: "Bahamut 2", isPrivate: true, mine: true }));
      expect(draft.id).toBeUndefined();
      expect(draft.attacks.map((a) => a.name)).toEqual(["Akh Morn", "Gigaflare"]);
    });

    it("copies somebody's catalog as the user's own, private, without its id", () => {
      const theirs = draftOf({ id: "7", name: "Bahamut", owner: "Alice", isPrivate: false, game: "ffxiv", ref: 93, mine: false, attacks: [{ name: "Akh Morn" }] });

      const copy = copyOf(theirs, ["Bahamut"]);

      expect(copy).toEqual({ name: "Bahamut 2", isPrivate: true, owner: "", mine: true, attacks: [{ name: "Akh Morn" }], sequences: [] });
      copy.attacks.push({ name: "Twin" });
      expect(theirs.attacks).toHaveLength(1);
    });

    it("takes the plan's sequences into a catalog made of the plan, without the plan's players", () => {
      const opening = { id: "s1", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai", hitPattern: "targeted" as const, hitTargets: ["@target", "job-1"] } }, { at: 10, attack: { name: "Akh Morn" } }] };

      const draft = draftFromPlan("Bahamut", [], plan, [opening]);

      expect(draft.sequences).toEqual([
        { name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai", hitPattern: "targeted", hitTargets: ["@target"] } }, { at: 10, attack: { name: "Akh Morn", hitPattern: "raidwide" } }] },
      ]);
      expect(draftFromPlan("Bahamut", [], plan).sequences).toEqual([]);
    });

    it("reads and copies a catalog with its sequences, and sends them", () => {
      const sequences = [{ name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Rhai" } }] }];
      const theirs = draftOf({ id: "7", name: "Bahamut", owner: "Alice", isPrivate: false, game: "ffxiv", ref: 93, mine: false, attacks: [], sequences });

      const copy = copyOf(theirs, []);
      copy.sequences.push({ name: "Adds", attacks: [] });

      expect(theirs.sequences).toEqual(sequences);
      expect(theirs.sequences).not.toBe(sequences);
      expect(toCatalog(theirs, "ffxiv", 93).sequences).toEqual(sequences);
      expect(draftOf({ name: "Old", isPrivate: false, game: "ffxiv", ref: 93, attacks: [] }).sequences).toEqual([]);
    });

    it("tells a draft that would be saved the same from one that would not", () => {
      const a = draftOf({ id: "7", name: "Bahamut", isPrivate: false, game: "ffxiv", ref: 93, attacks: [{ name: "Akh Morn" }] });

      expect(sameDraft(a, { ...a, name: " Bahamut " })).toBe(true);
      expect(sameDraft(a, { ...a, name: "Bahamut Prime" })).toBe(false);
      expect(sameDraft(a, { ...a, isPrivate: true })).toBe(false);
      expect(sameDraft(a, { ...a, attacks: [] })).toBe(false);
      expect(sameDraft(a, { ...a, sequences: [{ name: "Opening", attacks: [] }] })).toBe(false);
      expect(sameDraft(a, null)).toBe(false);
      expect(sameDraft(null, null)).toBe(true);
    });

    it("sends the name trimmed, the boss, and the id of a catalog that has one", () => {
      const draft = draftFromPlan("Bahamut", [], plan);

      expect(toCatalog({ ...draft, name: " Bahamut " }, "ffxiv", 93)).toEqual({
        name: "Bahamut", isPrivate: true, game: "ffxiv", ref: 93, attacks: draft.attacks, sequences: [],
      });
      expect(toCatalog({ ...draft, id: "7" }, "ffxiv", 93).id).toBe("7");
    });
  });

  it("says why a save failed: the server's reason when the dialog knows it", () => {
    expect(saveProblem({ status: 400, error: { problem: "tooManyCatalogs" } })).toBe("tooManyCatalogs");
    expect(saveProblem({ status: 400, error: { problem: "sequenceTooLong" } })).toBe("sequenceTooLong");
    expect(saveProblem({ status: 400, error: { problem: "somethingNew" } })).toBe("failed");
    expect(saveProblem({ status: 400, error: { problem: 5 } })).toBe("failed");
    expect(saveProblem({ status: 401 })).toBe("signIn");
    expect(saveProblem({ status: 500 })).toBe("failed");
    expect(saveProblem(null)).toBe("failed");
  });
});
