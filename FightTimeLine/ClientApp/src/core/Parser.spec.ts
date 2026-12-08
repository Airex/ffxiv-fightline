import "../tests/testFunctions";
import { mostCommon, Parser } from "./Parser";
import { ReportFightsResponse } from "./FFLogs";

describe("Parser.playerMaxHp", () => {
  const report = {
    fights: [{ id: 1 }],
    friendlies: [
      { id: 10, guid: 100, name: "Tank Player", type: "Warrior", fights: [{ id: 1 }] },
      { id: 11, guid: 101, name: "Heal Player", type: "WhiteMage", fights: [{ id: 1 }] },
    ],
    friendlyPets: [],
    enemies: [{ id: 50, guid: 500 }],
  } as unknown as ReportFightsResponse;

  const hit = (targetID: number, maxHitPoints: number) =>
    ({ type: "damage", sourceID: 50, targetID, targetResources: { hitPoints: 1, maxHitPoints } });

  const parse = (events: object[]) => {
    const parser = new Parser(1, report);
    parser.setEvents(events as any);
    return parser.playerMaxHp();
  };

  it("reads each player's max HP from the hits they take", () => {
    const hp = parse([hit(10, 120000), hit(11, 80000)]);

    expect(hp.get(10)).toBe(120000);
    expect(hp.get(11)).toBe(80000);
  });

  it("reads the HP of a player's own casts", () => {
    const hp = parse([{ type: "cast", sourceID: 11, sourceResources: { hitPoints: 1, maxHitPoints: 81000 } }]);

    expect(hp.get(11)).toBe(81000);
  });

  // Thrill of Battle raises a Warrior's max HP by a fifth for a while
  it("takes the max HP seen most often, not the highest", () => {
    const hp = parse([hit(10, 120000), hit(10, 144000), hit(10, 120000)]);

    expect(hp.get(10)).toBe(120000);
  });

  it("leaves out enemies and players without HP", () => {
    const hp = parse([{ type: "cast", sourceID: 50, sourceResources: { maxHitPoints: 9e6 } }, hit(11, 0)]);

    expect(hp.has(50)).toBe(false);
    expect(hp.has(11)).toBe(false);
  });

  it("finds the most common value, the higher of a tie", () => {
    expect(mostCommon([1, 2, 2])).toBe(2);
    expect(mostCommon([3, 1])).toBe(3);
    expect(mostCommon([])).toBeUndefined();
  });
});
