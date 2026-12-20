import { ActorType } from "./FFLogs";
import { isLive, toEvents, toReportFights, V2Report } from "./FFLogsV2";

// made-up report in the shape FFLogs v2 sends: no real names or codes
const report = (): V2Report => ({
  code: "AbCdEfGh12345678",
  title: "Test report",
  startTime: 1000,
  endTime: 900000,
  zone: { id: 1, name: "Test zone" },
  archiveStatus: { isArchived: false, isAccessible: true },
  fights: [
    {
      id: 1, encounterID: 10, name: "Boss", difficulty: 101, size: 8, kill: false,
      startTime: 1000, endTime: 61000, bossPercentage: 45.23, fightPercentage: 60.5, lastPhase: 2,
      friendlyPlayers: [1, 2], friendlyPets: [{ id: 4, gameID: 0, petOwner: 1 }],
      enemyNPCs: [{ id: 3, gameID: 900, instanceCount: 2, groupCount: 1 }, { id: 5, gameID: 901 }],
      enemyPets: [{ id: 6, gameID: 902 }],
    },
    { id: 2, encounterID: 0, name: "Trash", startTime: 70000, endTime: 80000, friendlyPlayers: [1] },
  ],
  masterData: {
    lang: "en",
    abilities: [
      { gameID: 100, name: "Attack", icon: "a.png", type: "128" },
      { gameID: 101, name: "Odd", icon: "b.png", type: "not a number" },
    ],
    actors: [
      { id: 1, gameID: 0, name: "Player A", type: "Player", subType: "WhiteMage", server: "World" },
      { id: 2, gameID: 0, name: "Player B", type: "Player", subType: "Paladin", server: "World" },
      { id: 3, gameID: 900, name: "Boss", type: "NPC", subType: "Boss" },
      { id: 4, gameID: 0, name: "Fairy", type: "Pet", subType: "Pet", petOwner: 1 },
      { id: 5, gameID: 901, name: "Add", type: "NPC", subType: "NPC" },
      { id: 6, gameID: 902, name: "Boss pet", type: "Pet", subType: "Pet", petOwner: 3 },
      { id: 7, gameID: 0, name: "Unlisted pet", type: "Pet", subType: "Pet", petOwner: 2 },
    ],
  },
  phases: [{ encounterID: 10, phases: [{ id: 2, name: "Phase 2" }, { id: 1, name: "Phase 1" }] }],
});

describe("toReportFights", () => {
  it("gives the fights as v1 did, the percentages times 100", () => {
    const fights = toReportFights(report()).fights;

    expect(fights[0]).toEqual({
      id: 1, boss: 10, name: "Boss", zoneID: 1, zoneName: "Test zone", start_time: 1000, end_time: 61000,
      difficulty: 101, size: 8, kill: false, bossPercentage: 4523, fightPercentage: 6050,
      lastPhaseForPercentageDisplay: 2,
    });
    expect(fights[1]).toEqual({ id: 2, boss: 0, name: "Trash", zoneID: 1, zoneName: "Test zone", start_time: 70000, end_time: 80000 });
  });

  it("gives players their job as type and the fights they were in", () => {
    const friendlies = toReportFights(report()).friendlies;

    expect(friendlies.map(f => [f.id, f.type, f.fights.map(i => i.id)])).toEqual([
      [1, "WhiteMage", [1, 2]],
      [2, "Paladin", [1]],
    ]);
  });

  it("keeps a player's server when the report gives it", () => {
    const friendlies = toReportFights(report()).friendlies;

    expect(friendlies.map(f => f.server)).toEqual(["World", "World"]);
    expect(toReportFights(report()).enemies.every(e => !("server" in e))).toBe(true);
  });

  it("counts a pet as the party's when a fight lists it or a player owns it", () => {
    const result = toReportFights(report());

    expect(result.friendlyPets.map(p => [p.id, p.petOwner])).toEqual([[4, 1], [7, 2]]);
    expect(result.enemyPets.map(p => p.id)).toEqual([6]);
    expect(result.friendlyIds).toEqual([1, 2, 4, 7]);
  });

  it("tells the boss from other enemies and keeps their instances", () => {
    const enemies = toReportFights(report()).enemies;

    expect(enemies.map(e => [e.id, e.guid, e.type])).toEqual([[3, 900, ActorType.BOSS], [5, 901, ActorType.NPC]]);
    expect(enemies[0].fights).toEqual([{ id: 1, instances: 2, groups: 1 }]);
    expect(enemies[1].fights).toEqual([{ id: 1 }]);
  });

  it("orders the phase names by their id", () => {
    expect(toReportFights(report()).phases).toEqual([{ boss: 10, phases: ["Phase 1", "Phase 2"] }]);
  });

  it("copes with the lists FFLogs leaves out", () => {
    const result = toReportFights({ code: "x", title: "", startTime: 0, endTime: 0, fights: null, masterData: null, phases: null });

    expect(result.fights).toEqual([]);
    expect(result.friendlies).toEqual([]);
    expect(result.phases).toEqual([]);
    expect(result.zone).toBe(0);
  });

  it("counts only a public report as public", () => {
    for (const [visibility, isPrivate] of [["public", false], ["private", true], ["unlisted", true], [undefined, true]] as const) {
      expect(toReportFights({ ...report(), visibility }).private).toBe(isPrivate);
    }
  });

  it("marks a report archived only when its events cannot be read", () => {
    const archived = { ...report(), archiveStatus: { isArchived: true, isAccessible: false } };
    const readable = { ...report(), archiveStatus: { isArchived: true, isAccessible: true } };

    expect(toReportFights(archived).archived).toBe(true);
    expect(toReportFights(readable).archived).toBe(false);
  });
});

describe("isLive", () => {
  it("is true while a fight is still being logged", () => {
    const live = report();
    live.fights[1].inProgress = true;

    expect(isLive(toReportFights(report()))).toBe(false);
    expect(isLive(toReportFights(live))).toBe(true);
  });
});

describe("toEvents", () => {
  const translated = () => toReportFights(report());

  it("names the ability and says which side source and target are on", () => {
    const [event] = toEvents([{ timestamp: 2000, type: "cast", sourceID: 3, targetID: 1, abilityGameID: 100, fight: 1 }], translated());

    expect(event).toMatchObject({
      timestamp: 2000, type: "cast", sourceID: 3, targetID: 1, fight: 1,
      ability: { guid: 100, name: "Attack", type: 128, abilityIcon: "a.png" },
      sourceIsFriendly: false, targetIsFriendly: true,
    });
  });

  it("gives an unknown ability an empty name and type 0", () => {
    const [unknown, odd] = toEvents([
      { timestamp: 1, type: "cast", sourceID: 3, abilityGameID: 555 },
      { timestamp: 2, type: "cast", sourceID: 3, abilityGameID: 101 },
    ], translated());

    expect((unknown as any).ability).toEqual({ guid: 555, name: "", type: 0, abilityIcon: "" });
    expect((odd as any).ability.type).toBe(0);
  });

  it("leaves out the ability of an event without one", () => {
    const [event] = toEvents([{ timestamp: 1, type: "death", targetID: 1 }], translated());

    expect((event as any).ability).toBeUndefined();
    expect(event.sourceIsFriendly).toBe(false);
    expect(event.targetIsFriendly).toBe(true);
  });

  it("names the ability that killed in a death, and none for a death without one", () => {
    const [death, unnamed, without] = toEvents([
      { timestamp: 1, type: "death", targetID: 1, abilityGameID: 0, killingAbilityGameID: 100 },
      { timestamp: 2, type: "death", targetID: 1, killingAbilityGameID: 555 },
      { timestamp: 3, type: "death", targetID: 1, killingAbilityGameID: 0 },
    ], translated()) as any[];

    expect(death.killingAbility).toEqual({ guid: 100, name: "Attack" });
    expect(unnamed.killingAbility).toEqual({ guid: 555, name: "" });
    expect(without.killingAbility).toBeUndefined();
  });

  it("passes on the HP of source and target as it comes, and a shield's absorb as it is", () => {
    const sourceResources = { hitPoints: 50, maxHitPoints: 100 };
    const targetResources = { hitPoints: 70, maxHitPoints: 80 };
    const [event] = toEvents([
      { timestamp: 1, type: "damage", sourceID: 3, targetID: 1, abilityGameID: 100, absorb: 5, sourceResources, targetResources },
    ], translated()) as any[];

    expect(event.sourceResources).toBe(sourceResources);
    expect(event.targetResources).toBe(targetResources);
    expect(event.absorb).toBe(5);
  });
});
