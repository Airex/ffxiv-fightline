import { knownAttacks } from "../../core/AttackLibrary";
import { DamageType, IBossAbility } from "../../core/Models";
import { knownSequences } from "../../core/AttackSequences";
import { attackOf, emptyNewAttack, knownAt, QUICK_LIMIT, quickRows, QuickRow, SEQUENCE_LIMIT } from "./quickAttack.model";

const attack = (name: string, offset: string, more: Partial<IBossAbility> = {}): IBossAbility =>
  ({ name, offset, type: DamageType.Magical, ...more } as IBossAbility);

describe("quickAttack.model", () => {
  const plan = [
    attack("Akh Morn", "01:00", { rawDamage: 100000, tags: ["AoE"] }),
    attack("Akh Morn", "05:00", { rawDamage: 150000, tags: ["AoE"] }),
    attack("Gigaflare", "02:00"),
  ];
  const known = knownAttacks(plan);
  const names = (rows: QuickRow[]) =>
    rows.map((r) => (r.kind === "known" ? r.known.name : r.kind === "sequence" ? "~" + r.sequence.name : "+" + r.name));
  const sequences = knownSequences(
    ["Opening", "Adds", "Giga loop", "Enrage"].map((name, i) => ({ id: "s" + i, name, attacks: [{ at: 0, attack: { name: "Akh Morn" } }] })),
    []
  );

  describe("quickRows", () => {
    it("offers the plan's attacks only while nothing is typed", () => {
      expect(names(quickRows(known, ""))).toEqual(["Akh Morn", "Gigaflare"]);
      expect(names(quickRows(known, "   "))).toEqual(["Akh Morn", "Gigaflare"]);
    });

    it("offers the first sequences after the plan's attacks while nothing is typed", () => {
      expect(names(quickRows(known, "", QUICK_LIMIT, sequences))).toEqual(["Akh Morn", "Gigaflare", "~Adds", "~Enrage", "~Giga loop"]);
      expect(SEQUENCE_LIMIT).toBe(3);
    });

    it("offers the sequences whose name fits after the attacks that fit, before the new attack", () => {
      expect(names(quickRows(known, "giga", QUICK_LIMIT, sequences))).toEqual(["Gigaflare", "~Giga loop", "+giga"]);
      expect(names(quickRows(known, "open", QUICK_LIMIT, sequences))).toEqual(["~Opening", "+open"]);
      expect(names(quickRows(known, "zzz", QUICK_LIMIT, sequences))).toEqual(["+zzz"]);
    });

    it("offers the attacks that fit, then a new attack with the name typed", () => {
      expect(names(quickRows(known, "giga"))).toEqual(["Gigaflare", "+giga"]);
    });

    it("offers a new attack even when the plan has the name: it can differ from that one", () => {
      expect(names(quickRows(known, " Akh Morn "))).toEqual(["Akh Morn", "+Akh Morn"]);
    });

    it("offers only the new attack when no attack fits, and nothing on an empty plan", () => {
      expect(names(quickRows(known, "Twin"))).toEqual(["+Twin"]);
      expect(quickRows([], "")).toEqual([]);
    });

    it("lists no more of the plan's attacks than the limit", () => {
      expect(names(quickRows(known, "", 1))).toEqual(["Akh Morn"]);
    });
  });

  describe("attackOf", () => {
    it("is the plan's attack again at the time, written as mm:ss", () => {
      const [row] = quickRows(known, "akh");
      expect(attackOf(row, "4:37", emptyNewAttack())).toEqual({
        name: "Akh Morn",
        type: DamageType.Magical,
        tags: ["AoE"],
        rawDamage: 150000,
        offset: "04:37",
      });
    });

    it("is a new raidwide with the type and raw damage of the form", () => {
      const row: QuickRow = { kind: "new", name: "Twin" };
      const form = { ...emptyNewAttack(), type: DamageType.Physical, rawDamage: 90000.4 };
      expect(attackOf(row, "00:20", form)).toEqual({
        name: "Twin",
        offset: "00:20",
        type: DamageType.Physical,
        tags: ["AoE"],
        hitPattern: "raidwide",
        rawDamage: 90000,
      });
    });

    it("stores who a new targeted attack hits, once each, with the tag older versions read", () => {
      const row: QuickRow = { kind: "new", name: "Buster" };
      const form = { ...emptyNewAttack(), hit: { pattern: "targeted" as const, targets: ["@target", "@target", "j1"] } };
      expect(attackOf(row, "00:20", form)).toEqual({
        name: "Buster",
        offset: "00:20",
        type: DamageType.Magical,
        tags: ["Tank Buster"],
        hitPattern: "targeted",
        hitTargets: ["@target", "j1"],
      });
    });

    it("forgets the picks of a new raidwide and a raw damage of nothing", () => {
      const row: QuickRow = { kind: "new", name: "Wide" };
      const form = { ...emptyNewAttack(), hit: { pattern: "raidwide" as const, targets: ["j1"] }, rawDamage: 0 };
      const result = attackOf(row, "00:20", form);
      expect(result.hitTargets).toBeUndefined();
      expect(result.rawDamage).toBeUndefined();
    });
  });

  describe("knownAt", () => {
    it("takes the values an attack has at the time", () => {
      expect(knownAt(plan, "2:00").find((k) => k.name === "Akh Morn").attack.rawDamage).toBe(100000);
      expect(knownAt(plan, "06:00").find((k) => k.name === "Akh Morn").attack.rawDamage).toBe(150000);
    });

    it("adds what the picked catalogs have and the plan lacks", () => {
      const catalogs = [{ id: "c1", name: "Alice's", attacks: [{ name: "Twin" }, { name: "Gigaflare", type: DamageType.Magical }] }];

      expect(knownAt(plan, "2:00", catalogs).map((k) => [k.name, k.catalog])).toEqual([
        ["Akh Morn", undefined], ["Gigaflare", undefined], ["Twin", "Alice's"],
      ]);
    });

    it("lists the attacks as at the end for a time that is not one", () => {
      expect(knownAt(plan, "soon").find((k) => k.name === "Akh Morn").attack.rawDamage).toBe(150000);
    });
  });

  it("takes a row of a sequence for a new attack with its name, where one attack is asked for", () => {
    const [row] = quickRows([], "", QUICK_LIMIT, sequences).filter((r) => r.kind === "sequence");

    expect(attackOf(row, "01:30", emptyNewAttack())).toEqual(expect.objectContaining({ name: "Adds", offset: "01:30" }));
  });
});
