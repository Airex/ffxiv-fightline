import { V2Event, V2Report } from "../../src/core/FFLogsV2";
import { anonymise, leftIn, LoadedKill } from "./anonymise";

describe("rotation-live: a kill made into a fixture", () => {
  // a made-up report: placeholder names, no one's own
  const report: V2Report = {
    code: "AbCdEf123456",
    title: "Weekly clears",
    startTime: 1_765_000_000_000,
    endTime: 1_765_000_900_000,
    visibility: "public",
    fights: [{ id: 7, encounterID: 103, name: "The Boss", kill: true, startTime: 50_000, endTime: 650_000, friendlyPlayers: [11, 12, 13] }],
    masterData: {
      lang: "en",
      abilities: [
        { gameID: 3617, name: "Hard Slash", icon: "a.png", type: "128" },
        { gameID: 7436, name: "Chain Stratagem", icon: "b.png", type: "1" },
        { gameID: 16006, name: "Closed Position", icon: "c.png", type: "1" },
        { gameID: 1000049, name: "Medicated", icon: "d.png", type: "1" },
        { gameID: 9999, name: "Unused", icon: "e.png", type: "1" },
        { gameID: 185, name: "Adloquium", icon: "f.png", type: "1" },
      ],
      actors: [
        { id: 11, gameID: 1, name: "Alpha Tester", type: "Player", subType: "DarkKnight", server: "Shardworld" },
        { id: 12, gameID: 2, name: "Beta Tester", type: "Player", subType: "Scholar", server: "Shardworld" },
        { id: 13, gameID: 3, name: "Gamma Tester", type: "Player", subType: "Dancer", server: "Otherworld" },
        { id: 40, gameID: 4, name: "Eos", type: "Pet", subType: "Pet", petOwner: 12 },
        { id: 90, gameID: 5, name: "The Boss", type: "NPC", subType: "Boss" },
      ],
    },
  };
  const event = (at: number, type: string, source: number, extra: Partial<V2Event> = {}): V2Event => ({ timestamp: 50_000 + at * 1000, type, fight: 7, sourceID: source, ...extra });
  const kill: LoadedKill = {
    report,
    fightId: 7,
    playerId: 11,
    events: [
      event(0, "combatantinfo", 11, {
        strength: 5000, gear: [{ id: 1 }],
        auras: [{ source: 11, ability: 1000049, stacks: 1, name: "Medicated" }, { source: 12, ability: 1000299, stacks: 1, name: "Galvanize" }],
      }),
      event(0, "combatantinfo", 12, { strength: 100, auras: [] }),
      event(0.6, "cast", 11, { targetID: 90, abilityGameID: 3617, sourceMarker: 1 }),
      event(1, "begincast", 12, { targetID: 11, abilityGameID: 185 }),
      event(2, "cast", 12, { targetID: 90, abilityGameID: 7436 }),
      event(3, "cast", 12, { targetID: 11, abilityGameID: 185 }),
      event(4, "cast", 13, { targetID: 11, abilityGameID: 16006 }),
      event(5, "applybuff", 11, { targetID: 11, abilityGameID: 1000049 }),
      event(6, "applybuff", 11, { targetID: 11, abilityGameID: 9999 }),
      event(100, "targetabilityupdate", 90, { targetable: 0 }),
    ],
  };

  it("keeps what the import reads, by new ids, with times from the pull", () => {
    const fixture = anonymise(kill, "DRK", new Set([7436, 16006]));
    expect(fixture.player).toBe(1);
    expect(fixture.about).toBe("The Boss · DRK · anonymised from a public FFLogs report");
    expect(fixture.events).toEqual([
      { timestamp: 0, type: "combatantinfo", sourceID: 1, auras: [{ source: 1, ability: 1000049, stacks: 1 }] },
      { timestamp: 600, type: "cast", sourceID: 1, targetID: 4, abilityGameID: 3617 },
      { timestamp: 2000, type: "cast", sourceID: 2, targetID: 4, abilityGameID: 7436 },
      { timestamp: 4000, type: "cast", sourceID: 3, targetID: 1, abilityGameID: 16006 },
      { timestamp: 5000, type: "applybuff", sourceID: 1, targetID: 1, abilityGameID: 1000049 },
      { timestamp: 100000, type: "targetabilityupdate", sourceID: 4, targetable: 0 },
    ]);
    expect(fixture.report.fights).toEqual([{ id: 1, encounterID: 103, name: "The Boss", kill: true, startTime: 0, endTime: 600_000, friendlyPlayers: [1, 2, 3] }]);
    expect(fixture.report.masterData.actors).toEqual([
      { id: 1, type: "Player", subType: "DarkKnight" }, { id: 2, type: "Player", subType: "Scholar" }, { id: 3, type: "Player", subType: "Dancer" },
      { id: 4, type: "NPC", subType: "Boss" },
    ]);
    expect(fixture.report.masterData.abilities.map((a) => a.gameID).sort((a, b) => a - b)).toEqual([3617, 7436, 16006, 1000049]);
  });

  it("leaves out names, servers, the report's code and title, and dates", () => {
    const text = JSON.stringify(anonymise(kill, "DRK", new Set([7436, 16006])));
    expect(leftIn(text, report)).toEqual([]);
    for (const word of ["Tester", "Shardworld", "Otherworld", "Eos", "AbCdEf", "Weekly", "1765", "strength", "gear"]) {
      expect(text).not.toContain(word);
    }
    // what would be told if one were left
    expect(leftIn(text + '"Beta Tester""Shardworld"', report)).toEqual(["Beta Tester", "Shardworld"]);
  });
});
