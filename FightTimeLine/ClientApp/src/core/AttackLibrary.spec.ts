import { attackKey, copiesOf, definitionOf, knownAttacks, placeKnown, suggestAttacks, withName } from "./AttackLibrary";
import { DamageType, IBossAbility } from "./Models";

const attack = (name: string, offset: string, more: Partial<IBossAbility> = {}): IBossAbility =>
  ({ name, offset, type: DamageType.Magical, ...more } as IBossAbility);

describe("AttackLibrary", () => {
  describe("attackKey", () => {
    it("is the same for one attack at two times, whatever its raw damage, colour and notes", () => {
      const a = attack("Akh Morn", "01:00", { rawDamage: 118432, color: "red", description: "first" });
      const b = attack("akh morn ", "05:00", { rawDamage: 121034, tags: ["Party"] });
      expect(attackKey(a)).toBe(attackKey(b));
    });

    it("tells attacks with one name apart by type, hit, source and whether the boss can be targeted", () => {
      const base = attack("Akh Morn", "01:00");
      const others = [
        attack("Akh Morn", "01:00", { type: DamageType.Physical }),
        attack("Akh Morn", "01:00", { hitPattern: "stack", hitTargets: ["@tanks"] }),
        attack("Akh Morn", "01:00", { hitPattern: "targeted", hitTargets: ["@target"] }),
        attack("Akh Morn", "01:00", { source: "Bahamut Prime" }),
        attack("Akh Morn", "01:00", { untargetable: true }),
      ];
      const keys = [base, ...others].map(attackKey);
      expect(new Set(keys).size).toBe(keys.length);
    });

    it("reads the hit of an attack from before hit patterns from its tags", () => {
      expect(attackKey(attack("Buster", "01:00", { tags: ["Tank Buster"] }))).toBe(
        attackKey(attack("Buster", "02:00", { hitPattern: "targeted", hitTargets: ["@target"] }))
      );
    });
  });

  describe("definitionOf", () => {
    it("keeps what the attack is and leaves out what is told for each one", () => {
      const def = definitionOf({
        name: "Akh Morn",
        offset: "03:12",
        type: DamageType.Magical,
        tags: ["AoE", "Party"],
        hitPattern: "raidwide",
        source: "Bahamut",
        rawDamage: 120000,
        untargetable: true,
        color: "red",
        description: "Shield it",
        syncSettings: "{}",
        syncDowntime: "d1",
        syncPreDowntime: "d2",
        notHealed: ["j1"],
        pinned: true,
        fflogsAttackSource: "damage",
        fflogsData: {} as never,
      });
      expect(def).toEqual({
        name: "Akh Morn",
        type: DamageType.Magical,
        tags: ["AoE", "Party"],
        hitPattern: "raidwide",
        source: "Bahamut",
        rawDamage: 120000,
        untargetable: true,
        color: "red",
        description: "Shield it",
      });
    });

    it("keeps an unaspected type and drops what is empty", () => {
      const def = definitionOf(
        attack("Calm", "00:10", { type: DamageType.None, tags: [], rawDamage: 0, color: null, untargetable: false })
      );
      expect(def).toEqual({ name: "Calm", type: DamageType.None });
    });

    it("gives copies, so the new attack does not share its tags with the old one", () => {
      const old = attack("Akh Morn", "01:00", { tags: ["Party"] });
      const def = definitionOf(old);
      def.tags.push("Late");
      expect(old.tags).toEqual(["Party"]);
    });
  });

  describe("knownAttacks", () => {
    it("lists each attack once with how many there are, the most first, then by name", () => {
      const known = knownAttacks([
        attack("Gigaflare", "00:30"),
        attack("Akh Morn", "01:00"),
        attack("Akh Morn", "02:00"),
        attack("Blaze", "02:30"),
      ]);
      expect(known.map((k) => [k.name, k.count])).toEqual([
        ["Akh Morn", 2],
        ["Blaze", 1],
        ["Gigaflare", 1],
      ]);
    });

    it("leaves out attacks without a name", () => {
      expect(knownAttacks([attack("", "00:10"), attack("  ", "00:20"), { offset: "00:30" } as IBossAbility])).toEqual([]);
    });

    it("lists two attacks with one name and another hit as two", () => {
      const known = knownAttacks([
        attack("Akh Morn", "01:00"),
        attack("Akh Morn", "02:00", { hitPattern: "stack", hitTargets: ["@tanks"] }),
      ]);
      expect(known.map((k) => k.name)).toEqual(["Akh Morn", "Akh Morn"]);
      expect(known[0].key).not.toBe(known[1].key);
    });

    it("takes the values of the latest one at or before the time", () => {
      const attacks = [
        attack("Akh Morn", "01:00", { rawDamage: 100000 }),
        attack("Akh Morn", "05:00", { rawDamage: 150000 }),
        attack("Akh Morn", "09:00", { rawDamage: 200000 }),
      ];
      expect(knownAttacks(attacks, "06:00")[0].attack.rawDamage).toBe(150000);
      expect(knownAttacks(attacks, "05:00")[0].attack.rawDamage).toBe(150000);
      expect(knownAttacks(attacks, "12:00")[0].attack.rawDamage).toBe(200000);
    });

    it("takes the first one after the time when there is none before it", () => {
      const attacks = [attack("Akh Morn", "05:00", { rawDamage: 150000 }), attack("Akh Morn", "09:00", { rawDamage: 200000 })];
      expect(knownAttacks(attacks, "01:00")[0].attack.rawDamage).toBe(150000);
    });

    it("takes the last one of all when no time is asked for", () => {
      const attacks = [attack("Akh Morn", "09:00", { rawDamage: 200000 }), attack("Akh Morn", "05:00", { rawDamage: 150000 })];
      expect(knownAttacks(attacks)[0].attack.rawDamage).toBe(200000);
    });

    it("puts first what came right after the attack before the time, and says after which", () => {
      // Rhai, Morn, Giga, then Rhai again: Morn is next
      const attacks = [
        attack("Akh Rhai", "01:00"),
        attack("Akh Morn", "01:10"),
        attack("Gigaflare", "01:30"),
        attack("Gigaflare", "02:00"),
        attack("Gigaflare", "02:30"),
        attack("Akh Rhai", "03:00"),
      ];
      const known = knownAttacks(attacks, "03:10");
      expect(known.map((k) => k.name)).toEqual(["Akh Morn", "Gigaflare", "Akh Rhai"]);
      expect(known[0].after).toBe("Akh Rhai");
      expect(known[1].after).toBeUndefined();
    });

    it("foresees the attack itself when it repeats", () => {
      const attacks = [attack("Auto", "00:10"), attack("Auto", "00:13"), attack("Other", "00:14"), attack("Auto", "00:16")];
      const known = knownAttacks(attacks, "00:19");
      // after Auto came Auto once and Other once: the one the plan has most of is first
      expect(known.map((k) => [k.name, k.after])).toEqual([
        ["Auto", "Auto"],
        ["Other", "Auto"],
      ]);
    });

    it("does not count what is after the time, nor attacks of the same second as a sequence", () => {
      const attacks = [
        attack("Akh Rhai", "01:00"),
        attack("Twin", "01:00"),
        attack("Akh Rhai", "03:00"),
        attack("Late", "04:00"),
      ];
      // before 03:10 is the second Rhai; after the first Rhai came... the second Rhai
      const known = knownAttacks(attacks, "03:10");
      expect(known.find((k) => k.name === "Late").after).toBeUndefined();
      expect(known.find((k) => k.name === "Twin").after).toBeUndefined();
      expect(known[0].name).toBe("Akh Rhai");
    });

    it("foresees nothing before the first attack", () => {
      const known = knownAttacks([attack("Akh Morn", "01:00"), attack("Akh Morn", "02:00")], "00:10");
      expect(known[0].after).toBeUndefined();
    });
  });

  describe("suggestAttacks", () => {
    const known = knownAttacks([
      attack("Morn Afah", "00:10"),
      attack("Morn Afah", "00:20"),
      attack("Morn Afah", "00:30"),
      attack("Akh Morn", "01:00"),
      attack("Akh Morn", "01:10"),
      attack("Armor Break", "02:00"),
      attack("Mornless", "03:00"),
    ]);

    it("offers them all, in their order, when nothing is typed", () => {
      expect(suggestAttacks(known, "").map((k) => k.name)).toEqual(["Morn Afah", "Akh Morn", "Armor Break", "Mornless"]);
      expect(suggestAttacks(known, "  ", 2).map((k) => k.name)).toEqual(["Morn Afah", "Akh Morn"]);
    });

    it("puts names that start with the text first, then words that do, then names that contain it", () => {
      expect(suggestAttacks(known, "mor").map((k) => k.name)).toEqual(["Morn Afah", "Mornless", "Akh Morn", "Armor Break"]);
    });

    it("offers nothing when no name fits", () => {
      expect(suggestAttacks(known, "zz")).toEqual([]);
    });
  });

  describe("withName", () => {
    it("finds every known attack with the name, whatever its capitals", () => {
      const known = knownAttacks([
        attack("Akh Morn", "01:00"),
        attack("Akh Morn", "02:00", { type: DamageType.Physical }),
        attack("Akh Morn II", "03:00"),
      ]);
      expect(withName(known, " akh morn ").length).toBe(2);
      expect(withName(known, "akh")).toEqual([]);
      expect(withName(known, "")).toEqual([]);
    });
  });

  describe("copiesOf", () => {
    it("gives the ids of each attack's copies in the order of the fight, by what the attack is", () => {
      const morn = attack("Akh Morn", "05:00");
      const copies = copiesOf([
        { id: "late", attack: morn },
        { id: "early", attack: attack("Akh Morn", "01:00", { rawDamage: 5 }) },
        { id: "stack", attack: attack("Akh Morn", "02:00", { hitPattern: "stack", hitTargets: ["@tanks"] }) },
        { id: "none", attack: attack(" ", "03:00") },
      ]);

      expect(copies.get(attackKey(morn))).toEqual(["early", "late"]);
      expect([...copies.values()]).toEqual([["early", "late"], ["stack"]]);
    });
  });

  describe("placeKnown", () => {
    it("is the attack again at the time, without its sync rule and FFLogs data", () => {
      const [known] = knownAttacks([
        attack("Akh Morn", "01:00", { rawDamage: 100000, tags: ["AoE"], syncSettings: "{}", pinned: true }),
      ]);
      expect(placeKnown(known, "04:37")).toEqual({
        name: "Akh Morn",
        type: DamageType.Magical,
        tags: ["AoE"],
        rawDamage: 100000,
        offset: "04:37",
      });
    });
  });
});
