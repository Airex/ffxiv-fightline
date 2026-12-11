import { MitigationForAttack } from "../Defensives/types";
import { damageRows, hpPercent, signedAmount } from "./DamageTaken";

const hit = (values: Partial<MitigationForAttack>): MitigationForAttack => ({
  id: "WHM",
  name: "White Mage",
  icon: "whm.png",
  mitigation: 0.2,
  shield: 0,
  absorb: 0,
  hpIncrease: 0,
  maxHp: 60000,
  startHp: 60000,
  damage: 40000,
  hpLeft: 20000,
  ...values,
});

describe("Damage taken", () => {
  it("gives the plan's damage and HP left of each player hit", () => {
    const [row] = damageRows([hit({})]);

    expect(row).toEqual({
      id: "WHM",
      name: "White Mage",
      icon: "whm.png",
      maxHp: 60000,
      plan: { damage: 40000, hpLeft: 20000, dies: false },
    });
  });

  it("marks a hit that kills, also at exactly 0 HP", () => {
    const rows = damageRows([hit({ hpLeft: -3200 }), hit({ id: "PLD", hpLeft: 0 })]);

    expect(rows.map((r) => r.plan!.dies)).toEqual([true, true]);
  });

  it("has no numbers for a player with no HP, but keeps what FFLogs logged", () => {
    const [row] = damageRows(
      [hit({ maxHp: undefined, damage: undefined, hpLeft: undefined, startHp: undefined })],
      { WHM: { amount: 30000, absorbed: 5000, unmitigated: 50000 } }
    );

    expect(row.plan).toBeUndefined();
    expect(row.pull).toBeUndefined();
    expect(row.logged).toBe(35000);
  });

  it("works the pull's hit out from the player's own logged unmitigated damage", () => {
    // 45 000 unmitigated, 20% mitigation: 36 000; from 60 000 HP with a 5 000 shield
    const [row] = damageRows([hit({ absorb: 5000 })], {
      WHM: { amount: 31000, absorbed: 5000, unmitigated: 45000 },
    });

    expect(row.plan).toEqual({ damage: 40000, hpLeft: 20000, dies: false });
    expect(row.pull!.damage).toBeCloseTo(36000);
    expect(row.pull!.hpLeft).toBeCloseTo(29000);
    expect(row.pull!.dies).toBe(false);
    expect(row.logged).toBe(36000);
  });

  it("starts the pull's hit from the HP the plan starts it from, when not healed before", () => {
    const [row] = damageRows([hit({ startHp: 30000, notHealed: true })], {
      WHM: { amount: 40000, unmitigated: 50000 },
    });

    // 50 000 * 0.8 = 40 000 against 30 000 HP
    expect(row.pull!.hpLeft).toBeCloseTo(-10000);
    expect(row.pull!.dies).toBe(true);
  });

  it("has no pull line for a player the pull did not hit, or an attack added by hand", () => {
    const rows = damageRows([hit({}), hit({ id: "PLD" })], { PLD: { amount: 0, unmitigated: 0 } });
    expect(rows.map((r) => r.pull)).toEqual([undefined, undefined]);
    expect(rows[0].logged).toBeUndefined();

    expect(damageRows([hit({})])[0].pull).toBeUndefined();
  });

  it("writes amounts short and signed, and HP left as a percent", () => {
    expect(signedAmount(55100)).toBe("55k");
    expect(signedAmount(-3200)).toBe("-3.2k");
    expect(signedAmount(-0.2)).toBe("0");
    expect(hpPercent(20000, 60000)).toBe(33);
    expect(hpPercent(-3000, 60000)).toBe(-5);
    expect(hpPercent(100, 0)).toBe(0);
  });
});
