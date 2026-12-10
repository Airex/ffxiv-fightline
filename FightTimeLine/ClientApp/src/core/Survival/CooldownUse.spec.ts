import { aoe, boss, damage, job, jobs, play } from "../../tests/testFunctions";
import { startOffsetConst } from "../Utils";
import { cooldownUse, cooldownUsesOfJob, isCounted } from "./CooldownUse";

afterEach(() => {
  localStorage.clear();
});

const at = (seconds: number) => startOffsetConst + seconds * 1000;

/** The data cooldownUse reads, for an ability of `cooldown` seconds, used at these seconds. */
function fake(cooldown: number, useSeconds: number[], lastAttack: number, charges?: { count: number; initialCount?: number }) {
  const ability = {
    id: "ab",
    job: { id: "job" },
    isStance: false,
    ability: { cooldown, charges: charges && { ...charges, cooldown }, levelAcquired: 1 },
  };
  const uses = useSeconds.map((s, i) => ({ id: "u" + i, startAsNumber: at(s) }));
  const holders = {
    bossAttacks: { getAll: () => [{ startAsNumber: at(lastAttack) }] },
    itemUsages: { getByAbility: () => [...uses] },
  };
  return cooldownUse(holders as never, ability as never);
}

describe("cooldown use", () => {
  it("counts the uses that fit from the pull to the last boss attack", () => {
    // 0, 60, ..., 300: six
    expect(fake(60, [0, 60, 120], 300)).toEqual(
      expect.objectContaining({ used: 3, possible: 6, drifted: [] })
    );
  });

  it("marks the use that pushes a later use out of the fight", () => {
    // ready at 60, used at 90: only 90, 150, 210, 270 are left, not 60 ... 300
    const use = fake(60, [0, 90, 150, 210, 270], 300);
    expect(use.possible).toBe(6);
    expect(use.drifted).toEqual([{ usageId: "u1", lost: 1 }]);
  });

  it("adds drifts up until one costs a use, and marks the use that tips it", () => {
    // a fight of 5:30 leaves 30 s to spare: 20 s late costs nothing, 20 s late again costs a use
    const use = fake(60, [0, 80, 160, 240], 330);
    expect(use.possible).toBe(6);
    expect(use.drifted).toEqual([{ usageId: "u2", lost: 1 }]);
  });

  it("counts the wait before the first use, but not the time after the last", () => {
    expect(fake(60, [45], 300).drifted).toEqual([{ usageId: "u0", lost: 1 }]);
    expect(fake(60, [0], 300).drifted).toEqual([]);
  });

  it("counts every charge, and loses time only while all charges are there", () => {
    // two charges of 60 s: 2 + 300 / 60 = 7
    expect(fake(60, [], 300, { count: 2 }).possible).toBe(7);
    // both spent at once at 0: the first comes back at 60 and is used at 70 with one still
    // coming back, so nothing is lost
    expect(fake(60, [0, 0, 70], 300, { count: 2 }).drifted).toEqual([]);
    // one charge kept unused for 90 s while both are there: 60 s of it, from 0 to 60, ... lost
    expect(fake(60, [60], 300, { count: 2 }).drifted).toEqual([{ usageId: "u0", lost: 1 }]);
  });

  it("starts the fight at the first use when that is before the pull, and ends it at the last use when that is later", () => {
    expect(fake(60, [-20, 40], 300).possible).toBe(6);
    expect(fake(60, [0, 400], 300).possible).toBe(7);
  });

  it("has nothing to count without boss attacks", () => {
    const p = play(job("WAR"), jobs.WAR("0:10", "Rampart"));
    expect(cooldownUse(p.holders, p.holders.abilities.getByParentAndAbility("WAR", "Rampart"))).toBeUndefined();
  });
});

describe("cooldown use of a job", () => {
  it("lists the job's abilities with a cooldown, in order, with the plan's uses", () => {
    const p = play(
      job("WAR"),
      boss("5:00", "Raidwide", damage(10000), aoe),
      jobs.WAR("0:00", "Rampart"),
      jobs.WAR("2:00", "Rampart")
    );
    const uses = cooldownUsesOfJob(p.holders, "WAR");
    const name = (id: string) => p.holders.abilities.get(id).ability.name;
    const rampart = uses.find((u) => name(u.abilityId) === "Rampart");
    // 90 s: 0:00, 1:30, 3:00, 4:30
    expect(rampart).toEqual(expect.objectContaining({ used: 2, possible: 4 }));
    // ready at 1:30, used at 2:00: 30 s late, which costs nothing yet
    expect(rampart.drifted).toEqual([]);
    expect(uses.every((u) => p.holders.abilities.get(u.abilityId).ability.cooldown >= 3)).toBe(true);
    expect(uses.map((u) => name(u.abilityId))).not.toContain("Primal Wrath");
  });

  it("leaves out spells of the global cooldown, follow-ups and abilities above the plan's level", () => {
    const ability = (a: Record<string, unknown>) => ({ isStance: false, ability: { cooldown: 60, levelAcquired: 1, ...a } }) as never;
    expect(isCounted(ability({}), 100)).toBe(true);
    expect(isCounted(ability({ cooldown: 2.5 }), 100)).toBe(false);
    expect(isCounted(ability({ followUp: { of: "Temperance", window: 30 } }), 100)).toBe(false);
    expect(isCounted(ability({ levelAcquired: 92 }), 90)).toBe(false);
  });
});
