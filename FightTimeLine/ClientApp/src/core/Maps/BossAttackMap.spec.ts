import { DamageType, IBossAbility } from "../Models";
import { BossAttackMap } from "./BossAttackMap";

describe("BossAttackMap.isForFfLogs", () => {
  const attack = (patch: Partial<IBossAbility>): BossAttackMap =>
    new BossAttackMap({} as never, "a", {
      attack: { name: "Raidwide", offset: "00:10", type: DamageType.Magical, ...patch } as IBossAbility,
    });

  it("shows attacks timed from damage when the filter names no source", () => {
    expect(attack({ fflogsAttackSource: "damage" }).isForFfLogs(undefined)).toBe(true);
    expect(attack({ fflogsAttackSource: "cast" }).isForFfLogs(undefined)).toBe(false);
  });

  it("shows only the attacks of the chosen source, pinned ones and ones not imported", () => {
    expect(attack({ fflogsAttackSource: "cast" }).isForFfLogs("cast")).toBe(true);
    expect(attack({ fflogsAttackSource: "damage" }).isForFfLogs("cast")).toBe(false);
    expect(attack({ fflogsAttackSource: "damage", pinned: true }).isForFfLogs("cast")).toBe(true);
    expect(attack({}).isForFfLogs("cast")).toBe(true);
  });
});
