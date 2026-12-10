// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import "../../tests/testFunctions";
import { BossAttacksCollector, ICollectorContext, sumHits } from "./FFLogsCollectors";
import { Command } from "../UndoRedo";
import { IBossAbility } from "../Models";
import * as FF from "../FFLogs";

/** A boss hit on target `target` at `ms`, of `damage` unmitigated (`amount` taken). */
const hit = (target: number, ms: number, damage: number, name = "Blow", maxHp = 100000): FF.AbilityEvent =>
  ({
    type: "damage",
    timestamp: ms,
    sourceIsFriendly: false,
    targetIsFriendly: true,
    targetID: target,
    ability: { name, guid: 1, type: FF.AbilityType.PHYSICAL_DIRECT },
    amount: Math.round(damage * 0.8),
    unmitigatedAmount: damage,
    mitigated: Math.round(damage * 0.2),
    multiplier: 0.8,
    hitType: 1,
    targetResources: { maxHitPoints: maxHp },
  }) as unknown as FF.AbilityEvent;

describe("sumHits", () => {
  it("adds up the hits on each target and counts them", () => {
    const found = sumHits([hit(1, 0, 1000), hit(1, 300, 2000), hit(2, 300, 500)]);

    expect(found.get(1)).toEqual(
      expect.objectContaining({ hits: 2, unmitigated: 3000, amount: 2400, mitigated: 600, multiplier: 0.8 })
    );
    expect(found.get(2)).toEqual(expect.objectContaining({ hits: 1, unmitigated: 500 }));
  });

  it("leaves out the casts", () => {
    const cast = { ...hit(1, 0, 0), type: "cast" } as unknown as FF.AbilityEvent;

    expect(sumHits([cast]).size).toBe(0);
  });
});

describe("BossAttacksCollector", () => {
  const players = [1, 2, 3, 4].map((id) => ({ id, rid: "job" + id }));

  const importAttacks = (events: FF.AbilityEvent[]): IBossAbility[] => {
    let next = 0;
    const context = {
      parser: { players, fight: { start_time: 0 } },
      idgen: { getNextId: () => "a" + ++next },
      commands: [] as Command[],
    } as unknown as ICollectorContext;
    const collector = new BossAttacksCollector(context);
    events.forEach((e) => collector.collect(e));
    collector.process();
    return (context.commands[0].serialize().params.commands as { attack: IBossAbility }[]).map((c) => c.attack);
  };

  // FFLogs sends one event per hit: before, the last hit on a player was kept and the damage was one hit's
  it("makes one attack of the hits within a second, with each player's hits added up", () => {
    const found = importAttacks([hit(1, 0, 20000), hit(1, 300, 20000), hit(1, 600, 20000)]);

    expect(found.length).toBe(1);
    expect(found[0].rawDamage).toBe(60000);
    expect(found[0].fflogsData.job1).toEqual(expect.objectContaining({ unmitigated: 60000, hits: 3 }));
  });

  it("keeps hits more than a second apart as separate attacks", () => {
    const found = importAttacks([hit(1, 0, 20000), hit(1, 2000, 20000)]);

    expect(found.map((a) => a.offset)).toEqual(["00:00", "00:02"]);
    expect(found.every((a) => a.rawDamage === 20000)).toBe(true);
    expect(found[0].fflogsData.job1.hits).toBeUndefined();
  });

  // the AoE tag counted hits: three quick hits on the tank made a tank buster an AoE
  it("tags an attack by the players it hits, not by its hits", () => {
    const buster = importAttacks([hit(1, 0, 50000), hit(1, 200, 50000), hit(1, 400, 50000)]);
    const raidwide = importAttacks([hit(1, 0, 20000), hit(2, 0, 20000), hit(3, 0, 20000), hit(4, 0, 20000)]);

    expect(buster[0].tags).toEqual(["Tank Buster"]);
    expect(raidwide[0].tags).toEqual(["AoE"]);
  });

  it("finds a tank buster whose hits add up to most of the tank's HP", () => {
    const found = importAttacks([hit(1, 0, 45000), hit(1, 300, 45000)]);

    expect(found[0].tags).toContain("Tank Buster");
  });
});
