import { Role } from "../../core/Models";
import { createMember, createParty, setMemberJob } from "../../core/Parties";
import {
  memberKey,
  membersByParty,
  partyChoices,
  differsFromDefault,
  sameNumbers,
  sameStats,
  shownEstimate,
  statGroups,
  statKeys,
  toStats,
  toValues,
} from "./character.model";

describe("character model", () => {
  it("groups the stats by what the plan does with them", () => {
    expect(statGroups(Role.Healer).map((g) => g.id)).toEqual(["survival", "healing", "other"]);
    expect(statKeys(statGroups(Role.Healer))).toEqual([
      "hp", "attackMagicPotency", "weaponDamage", "determination", "criticalHit", "directHit",
    ]);
  });

  // only a tank's tenacity changes its heals
  it("asks for tenacity from tanks only", () => {
    expect(statKeys(statGroups(Role.Tank))).toContain("tenacity");
    [Role.Healer, Role.Melee, Role.Range, Role.Caster].forEach((r) =>
      expect(statKeys(statGroups(r))).not.toContain("tenacity"));
  });

  it("starts a stat that is not set as an empty field", () => {
    expect(toValues({ hp: 100 }, ["hp", "determination"])).toEqual({ hp: 100, determination: null });
  });

  it("removes a stat whose field is emptied and keeps the stats the form leaves out", () => {
    const fields = statGroups(Role.Melee).flatMap((g) => g.fields);
    const stats = toStats({ hp: null, determination: 2000 }, fields, { hp: 5, tenacity: 615 });

    expect(stats).toEqual({ tenacity: 615, determination: 2000 });
  });

  it("rounds down and keeps a value within its limits", () => {
    const fields = statGroups(Role.Tank).flatMap((g) => g.fields);
    const stats = toStats({ hp: 120000.7, weaponDamage: 5000, determination: -3 }, fields, {});

    expect(stats.hp).toBe(120000);
    expect(stats.weaponDamage).toBe(999);
    expect(stats.determination).toBe(0);
  });

  it("does not change the stats it is given", () => {
    const previous = { hp: 1 };
    toStats({ hp: 2 }, [{ key: "hp", max: 10 }], previous);
    expect(previous).toEqual({ hp: 1 });
  });

  it("takes a missing stat and one that is not set as the same", () => {
    expect(sameStats({ hp: 1, tenacity: undefined }, { hp: 1 })).toBe(true);
    expect(sameStats({ hp: 1 }, { hp: 2 })).toBe(false);
    expect(sameStats({ hp: 1 }, { hp: 1, determination: 3 })).toBe(false);
  });

  it("takes the same numbers from another gear set as other stats", () => {
    const gear = { page: "bis|war|current", set: 1, name: "2.50" };
    expect(sameStats({ hp: 1, gear }, { gear: { ...gear }, hp: 1 })).toBe(true);
    expect(sameStats({ hp: 1, gear }, { hp: 1 })).toBe(false);
    expect(sameStats({ hp: 1, gear }, { hp: 1, gear: { ...gear, edited: true } })).toBe(false);
    expect(sameNumbers({ hp: 1, gear }, { hp: 1 })).toBe(true);
    expect(sameNumbers({ hp: 1, gear }, { hp: 2, gear })).toBe(false);
  });

  it("compares a field with its role default only when there is one", () => {
    expect(differsFromDefault({ hp: 1 }, { hp: 2 }, "hp")).toBe(true);
    expect(differsFromDefault({ hp: 2 }, { hp: 2 }, "hp")).toBe(false);
    expect(differsFromDefault({ tenacity: 5 }, {}, "tenacity")).toBe(false);
  });

  it("shows no estimate for stats that do not give one", () => {
    expect(shownEstimate(1744)).toBe(1744);
    expect(shownEstimate(NaN)).toBeNull();
    expect(shownEstimate(0)).toBeNull();
    expect(shownEstimate(-20)).toBeNull();
  });

  describe("party members", () => {
    const ann = setMemberJob(createMember("Ann", "WHM", { hp: 1 }), "SCH", { hp: 2 }, "manual");
    const bob = createMember("Bob", "WAR");
    const a = createParty("Static", [ann, bob]);
    const b = createParty("Static", [createMember("ann", "AST")]);

    it("offers every member, with their stats for the job", () => {
      const choices = partyChoices({ version: 1, parties: [a, b] }, "SCH", "Ann");

      expect(choices.members.map((m) => [m.name, m.stats])).toEqual([["Ann", { hp: 2 }], ["Bob", undefined], ["ann", undefined]]);
      expect(choices.linked).toEqual({ partyId: a.id, memberId: ann.id });
    });

    it("offers nothing without members", () => {
      expect(partyChoices({ version: 1, parties: [createParty("Empty")] }, "WHM")).toBeUndefined();
    });

    it("groups by party, keeping parties of one name apart", () => {
      const groups = membersByParty(partyChoices({ version: 1, parties: [a, b] }, "WHM").members);
      expect(groups.map((g) => [g.party, g.members.length])).toEqual([["Static", 2], ["Static", 1]]);
    });

    it("keys a member by party and member", () => {
      expect(memberKey({ partyId: "p", memberId: "m" })).toBe("p/m");
      expect(memberKey(undefined)).toBeNull();
    });
  });
});
