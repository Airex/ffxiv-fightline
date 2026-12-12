import { TranslateService } from "@ngx-translate/core";
import { knownAttacks } from "../../core/AttackLibrary";
import { DamageType, IBossAbility } from "../../core/Models";
import { KnownAttackComponent } from "./knownAttack.component";

describe("KnownAttackComponent", () => {
  const translate = {
    instant: (key: string, params?: Record<string, unknown>) =>
      key === "knownAttack.hitWho" ? `${params.pattern}: ${params.who}` : key.split(".").pop(),
  } as unknown as TranslateService;

  const row = (attack: Partial<IBossAbility>) => {
    const c = new KnownAttackComponent(translate);
    c.known = knownAttacks([{ name: "Akh Morn", offset: "01:00", type: DamageType.Magical, ...attack } as IBossAbility])[0];
    c.players = [
      { id: "j1", name: "Paladin" },
      { id: "j2", name: "White Mage" },
    ];
    return c;
  };

  it("shows the damage type, a raidwide and the raw damage in short", () => {
    const c = row({ rawDamage: 120000 });

    expect(c.icon).toBe("fire");
    expect(c.hit).toBe("raidwide");
    expect(c.damage).toBe("120k");
  });

  it("shows no raw damage when the attack has none", () => {
    expect(row({ type: DamageType.Physical }).damage).toBeNull();
    expect(row({ type: DamageType.Physical }).icon).toBe("aim");
    expect(row({ type: DamageType.None }).icon).toBe("minus-circle");
  });

  it("names who a targeted attack hits: groups, players, and how many more", () => {
    expect(row({ hitPattern: "targeted", hitTargets: ["@target"] }).hit).toBe("targeted: target");
    expect(row({ hitPattern: "stack", hitTargets: ["@tanks", "j1", "j2"] }).hit).toBe("stack: tanks, Paladin +1");
  });

  it("leaves out a player the plan no longer has", () => {
    expect(row({ hitPattern: "targeted", hitTargets: ["gone", "j2"] }).hit).toBe("targeted: White Mage");
    expect(row({ hitPattern: "targeted", hitTargets: ["gone"] }).hit).toBe("targeted");
  });

  it("names a group of a catalog attack without the plan's players", () => {
    const c = row({ hitPattern: "stack", hitTargets: ["@healers"] });
    c.players = [];

    expect(c.hit).toBe("stack: healers");
  });

  it("reads the hit of an attack from before hit patterns from its tags", () => {
    expect(row({ tags: ["Tank Buster"] }).hit).toBe("targeted: target");
  });
});
