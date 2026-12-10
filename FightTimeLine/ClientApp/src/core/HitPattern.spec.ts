import { Role } from "./Models";
import { hitOf, playersHit, sameHit, tagsForHit, templateTargets, withHit } from "./HitPattern";

describe("hitOf", () => {
  it("reads an attack saved before hit patterns from its tags, as they were read then", () => {
    expect(hitOf({ offset: "00:10", tags: ["AoE", "Tank Buster"] })).toEqual({ pattern: "raidwide", targets: [] });
    expect(hitOf({ offset: "00:10", tags: ["Tank Buster", "Share Damage"] })).toEqual({ pattern: "stack", targets: ["@tanks"] });
    expect(hitOf({ offset: "00:10", tags: ["Tank Buster"] })).toEqual({ pattern: "targeted", targets: ["@target"] });
    expect(hitOf({ offset: "00:10", tags: ["Other"] })).toEqual({ pattern: "raidwide", targets: [] });
    expect(hitOf({ offset: "00:10" })).toEqual({ pattern: "raidwide", targets: [] });
  });

  it("takes the stored hit over the tags", () => {
    expect(hitOf({ offset: "00:10", tags: ["AoE"], hitPattern: "targeted", hitTargets: ["j1"] }))
      .toEqual({ pattern: "targeted", targets: ["j1"] });
    // a raidwide picks nobody, whatever is left in the list
    expect(hitOf({ offset: "00:10", hitPattern: "raidwide", hitTargets: ["j1"] }).targets).toEqual([]);
  });
});

describe("sameHit", () => {
  it("does not mind the order of the picks", () => {
    expect(sameHit({ pattern: "stack", targets: ["a", "b"] }, { pattern: "stack", targets: ["b", "a"] })).toBe(true);
    expect(sameHit({ pattern: "stack", targets: ["a"] }, { pattern: "targeted", targets: ["a"] })).toBe(false);
  });
});

describe("tagsForHit", () => {
  it("sets the tag an older version reads the hit by, and keeps the others in their place", () => {
    expect(tagsForHit(["Raid", "Tank Buster", "AoE"], { pattern: "raidwide", targets: [] })).toEqual(["Raid", "AoE"]);
    expect(tagsForHit(["Raid"], { pattern: "stack", targets: ["j1"] })).toEqual(["Raid", "Share Damage"]);
    expect(tagsForHit(["AoE"], { pattern: "targeted", targets: ["j1", "@target"] })).toEqual(["Tank Buster"]);
    // no tag says "these players"
    expect(tagsForHit(["AoE", "Raid"], { pattern: "targeted", targets: ["j1"] })).toEqual(["Raid"]);
  });
});

describe("withHit", () => {
  it("stores the hit and takes away the picks of a raidwide", () => {
    const attack = withHit({ offset: "00:10", tags: ["Share Damage"], hitPattern: "stack", hitTargets: ["j1"] }, { pattern: "raidwide", targets: ["j1"] });

    expect(attack.hitPattern).toBe("raidwide");
    expect("hitTargets" in attack).toBe(false);
    expect(attack.tags).toEqual(["AoE"]);
  });
});

describe("templateTargets", () => {
  it("keeps the groups and leaves out the plan's players", () => {
    expect(templateTargets(["j1", "@tanks", "@target"])).toEqual(["@tanks", "@target"]);
    expect(templateTargets(["j1"])).toBeUndefined();
  });
});

describe("playersHit", () => {
  const players = [
    { id: "pld", role: Role.Tank },
    { id: "war", role: Role.Tank },
    { id: "whm", role: Role.Healer },
    { id: "mnk", role: Role.Melee },
    { id: "blm", role: Role.Caster },
  ];
  const hit = (pattern: "raidwide" | "targeted" | "stack", ...targets: string[]) =>
    [...playersHit({ pattern, targets }, players, "war")].sort();

  it("hits everyone with a raidwide", () => {
    expect(hit("raidwide")).toHaveLength(5);
  });

  it("hits the players and the members of the groups picked", () => {
    expect(hit("targeted", "whm", "@dps")).toEqual(["blm", "mnk", "whm"]);
    expect(hit("stack", "@tanks")).toEqual(["pld", "war"]);
    expect(hit("targeted", "@healers")).toEqual(["whm"]);
  });

  it("hits the boss's target when it is picked", () => {
    expect(hit("targeted", "@target")).toEqual(["war"]);
    expect([...playersHit({ pattern: "targeted", targets: ["@target"] }, players, undefined)]).toEqual([]);
  });

  it("hits nobody when nobody is picked, or only players the plan no longer has", () => {
    expect(hit("targeted")).toEqual([]);
    expect(hit("stack", "gone")).toEqual([]);
  });
});
