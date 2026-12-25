import "../tests/testFunctions";
import { BOSS_AUTO_ATTACKS, mostCommon, Parser, reportStatsFilter } from "./Parser";
import { ReportFightsResponse } from "./FFLogs";
import { FFXIVJobRegistryService } from "../services/jobregistry-ffxiv.service";

describe("the filter of the report statistics", () => {
  const registry = new FFXIVJobRegistryService();
  const report = (enemies: object[]) =>
    ({
      fights: [{ id: 1 }, { id: 2 }, { id: 3 }],
      friendlies: [{ id: 10, guid: 100, name: "Tank Player", type: "Warrior", fights: [{ id: 1 }, { id: 2 }] }],
      friendlyPets: [],
      enemies,
    }) as unknown as ReportFightsResponse;
  const enemies = [
    { id: 50, guid: 500, fights: [{ id: 1 }] },
    // the same enemy again, as another actor of the report
    { id: 51, guid: 500, fights: [{ id: 2 }] },
    { id: 52, guid: 501, fights: [{ id: 2 }] },
    { id: 53, guid: 502, fights: [{ id: 3 }] },
  ];
  const oneLine = (filter: string) => filter.replace(/\s+/g, " ");

  it("asks for the casts of the enemies of the fights asked for, without the auto-attacks", () => {
    const filter = oneLine(reportStatsFilter(registry, report(enemies), [1, 2]));

    expect(filter).toContain("type in ('cast') and source.id in (500,501)");
    // in the group the auto-attacks are left out of, which ends before the deaths
    expect(filter.indexOf("source.id in (500,501)")).toBeLessThan(filter.indexOf(`ability.id not in (${BOSS_AUTO_ATTACKS})`));
    expect(filter.indexOf(`ability.id not in (${BOSS_AUTO_ATTACKS})`)).toBeLessThan(filter.indexOf("type in ('death')"));
    expect(filter.split("(").length).toBe(filter.split(")").length);
    expect(oneLine(reportStatsFilter(registry, report(enemies), [1]))).toContain("type in ('cast') and source.id in (500)");
  });

  it("has no such part when no fight names an enemy", () => {
    const filter = oneLine(reportStatsFilter(registry, report([enemies[3]]), [1, 2]));

    expect(filter).not.toContain("type in ('cast') and");
    expect(filter.split("(").length).toBe(filter.split(")").length);
  });
});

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
