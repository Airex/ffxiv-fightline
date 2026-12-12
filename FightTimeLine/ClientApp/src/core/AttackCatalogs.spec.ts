import {
  CATALOG_PICKS_KEY,
  catalogAttackOf,
  catalogAttacksOf,
  catalogKey,
  catalogProblem,
  CatalogStore,
  ICatalogAttack,
  knownOf,
  loadPicks,
  MAX_PICKED,
  missingFrom,
  pickedFor,
  savePicks,
  withAttack,
  withCatalogs,
  withPick,
} from "./AttackCatalogs";
import { knownAttacks, placeKnown } from "./AttackLibrary";
import { DamageType, IBossAbility } from "./Models";

const attack = (name: string, offset: string, more: Partial<IBossAbility> = {}): IBossAbility =>
  ({ name, offset, type: DamageType.Magical, ...more } as IBossAbility);

const memory = (initial: Record<string, unknown> = {}): CatalogStore & { data: Record<string, unknown> } => {
  const data = { ...initial };
  return {
    data,
    getObject: <T>(key: string) => data[key] as T,
    setObject: (key: string, value: object) => {
      data[key] = JSON.parse(JSON.stringify(value));
    },
  };
};

describe("AttackCatalogs", () => {
  describe("catalogAttacksOf", () => {
    it("lists each attack once, in the order of the fight, with the values of its last one and no time", () => {
      const entries = catalogAttacksOf([
        attack("Gigaflare", "02:00", { rawDamage: 120000 }),
        attack("Akh Morn", "01:00", { rawDamage: 100000, tags: ["Party"], color: "red" }),
        attack("Akh Morn", "05:00", { rawDamage: 150000, tags: ["Party"] }),
      ]);

      expect(entries).toEqual([
        { name: "Akh Morn", type: DamageType.Magical, tags: ["Party"], rawDamage: 150000, hitPattern: "raidwide" },
        { name: "Gigaflare", type: DamageType.Magical, rawDamage: 120000, hitPattern: "raidwide" },
      ]);
    });

    it("keeps the groups an attack hits and leaves the plan's players out", () => {
      const [entry] = catalogAttacksOf([
        attack("Buster", "00:30", { hitPattern: "targeted", hitTargets: ["@target", "job-7"] }),
      ]);

      expect(entry.hitTargets).toEqual(["@target"]);
    });

    it("makes one attack of two that differed only in the players picked", () => {
      const entries = catalogAttacksOf([
        attack("Buster", "00:30", { hitPattern: "targeted", hitTargets: ["job-1"] }),
        attack("Buster", "01:30", { hitPattern: "targeted", hitTargets: ["job-2"] }),
      ]);

      expect(entries).toEqual([{ name: "Buster", type: DamageType.Magical, hitPattern: "targeted" }]);
    });

    it("tells who an attack from before hit patterns hits from its tags", () => {
      const [entry] = catalogAttacksOf([attack("Old Buster", "00:30", { tags: ["Tank Buster"] })]);

      expect(entry).toEqual(expect.objectContaining({ hitPattern: "targeted", hitTargets: ["@target"], tags: ["Tank Buster"] }));
    });

    it("leaves out attacks without a name, and what is told for each attack of a plan", () => {
      const entries = catalogAttacksOf([
        attack(" ", "00:10"),
        attack("Akh Morn", "01:00", { syncSettings: "{}", notHealed: ["job-1"], pinned: true, fflogsData: {} as never }),
      ]);

      expect(entries).toEqual([{ name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide" }]);
    });
  });

  describe("catalogAttackOf", () => {
    // what the attack dialog returns for an attack of a catalog: emptied fields as null, a time it did not show
    it("keeps what the attack is and drops its time, what was emptied and the players", () => {
      const entry = catalogAttackOf({
        name: " Akh Morn ", offset: "00:00", type: DamageType.Physical, tags: ["Party", "Share Damage"],
        hitPattern: "stack", hitTargets: ["@tanks", "job-7"], rawDamage: 180000,
        source: null, description: null, untargetable: null, color: null, syncSettings: null,
      });

      expect(entry).toEqual({
        name: "Akh Morn", type: DamageType.Physical, tags: ["Party", "Share Damage"],
        hitPattern: "stack", hitTargets: ["@tanks"], rawDamage: 180000,
      });
    });
  });

  describe("withAttack", () => {
    const morn: ICatalogAttack = { name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide", rawDamage: 100000 };
    const stack: ICatalogAttack = { name: "Akh Morn", type: DamageType.Magical, hitPattern: "stack", hitTargets: ["@tanks"] };
    const giga: ICatalogAttack = { name: "Gigaflare", type: DamageType.Magical, hitPattern: "raidwide" };

    it("puts a changed attack in its place", () => {
      const changed = { ...morn, rawDamage: 180000 };

      expect(withAttack([giga, morn, stack], changed, 1)).toEqual({ attacks: [giga, changed, stack], replaced: false });
    });

    it("adds a new attack at the end", () => {
      expect(withAttack([giga], morn)).toEqual({ attacks: [giga, morn], replaced: false });
    });

    it("keeps each attack once: one that becomes the same as another takes its place", () => {
      const nowRaidwide = { ...stack, hitPattern: "raidwide" as const, hitTargets: undefined, rawDamage: 150000 };

      const edited = withAttack([morn, giga, stack], nowRaidwide, 2);
      expect(edited).toEqual({ attacks: [giga, nowRaidwide], replaced: true });

      const added = withAttack([morn, giga], { ...morn, rawDamage: 1 });
      expect(added.replaced).toBe(true);
      expect(added.attacks.map((a) => [a.name, a.rawDamage])).toEqual([["Gigaflare", undefined], ["Akh Morn", 1]]);
    });

    it("does not change the list it is given", () => {
      const list = [morn, giga];

      withAttack(list, stack, 0);

      expect(list).toEqual([morn, giga]);
    });
  });

  describe("missingFrom", () => {
    const has: ICatalogAttack[] = [{ name: "Akh Morn", type: DamageType.Magical, hitPattern: "raidwide", rawDamage: 100000 }];

    it("is what the catalog lacks, whatever the raw damage of what it has", () => {
      const plan = catalogAttacksOf([attack("Akh Morn", "01:00", { rawDamage: 150000 }), attack("Gigaflare", "02:00")]);

      expect(missingFrom(has, plan).map((a) => a.name)).toEqual(["Gigaflare"]);
    });

    it("takes an attack with the name and another hit for another attack", () => {
      const plan = catalogAttacksOf([attack("Akh Morn", "01:00", { hitPattern: "stack", hitTargets: ["@tanks"] })]);

      expect(missingFrom(has, plan)).toHaveLength(1);
      expect(catalogKey(plan[0])).not.toBe(catalogKey(has[0]));
    });
  });

  describe("withCatalogs", () => {
    const known = knownAttacks([attack("Akh Morn", "01:00"), attack("Akh Morn", "02:00")]);
    const sources = [
      { id: "a", name: "Mine", attacks: [{ name: "Twin", type: DamageType.Physical }, { name: "Akh Morn", type: DamageType.Magical }] },
      { id: "b", name: "Alice's", attacks: [{ name: "Twin", type: DamageType.Physical }, { name: "Blaze", type: DamageType.Magical }, { name: " " }] },
    ];

    it("offers the plan's attacks first, then what the catalogs add, by name, each once", () => {
      const all = withCatalogs(known, sources);

      expect(all.map((k) => [k.name, k.count, k.catalog])).toEqual([
        ["Akh Morn", 2, undefined],
        ["Blaze", 0, "Alice's"],
        ["Twin", 0, "Mine"],
      ]);
    });

    it("gives an attack that is placed as the plan's own are", () => {
      const twin = withCatalogs(known, sources).find((k) => k.name === "Twin");

      expect(placeKnown(twin, "04:37")).toEqual({ name: "Twin", type: DamageType.Physical, offset: "04:37" });
    });

    it("changes nothing without catalogs", () => {
      expect(withCatalogs(known, [])).toEqual(known);
    });
  });

  it("lists the attacks of a catalog in its order, as attacks none of which is counted", () => {
    const listed = knownOf([{ name: "Twin", type: DamageType.Physical }, { name: "Akh Morn" }]);

    expect(listed.map((k) => [k.name, k.count, k.catalog])).toEqual([["Twin", 0, undefined], ["Akh Morn", 0, undefined]]);
    expect(listed[0].key).not.toBe(listed[1].key);
  });

  describe("catalogProblem", () => {
    const one: ICatalogAttack[] = [{ name: "Akh Morn" }];

    it("asks for a name of a length the server takes, and for attacks", () => {
      expect(catalogProblem("  ", one)).toBe("nameRequired");
      expect(catalogProblem("a".repeat(101), one)).toBe("nameTooLong");
      expect(catalogProblem("Bahamut", [])).toBe("attacksRequired");
      expect(catalogProblem("Bahamut", new Array(301).fill(one[0]))).toBe("tooManyAttacks");
      expect(catalogProblem(" Bahamut ", one)).toBeNull();
    });

    it("takes a catalog that has sequences and no attacks, and bounds how many sequences it has", () => {
      const sequence = { name: "Opening", attacks: [{ at: 0, attack: one[0] }] };

      expect(catalogProblem("Bahamut", [], [sequence])).toBeNull();
      expect(catalogProblem("Bahamut", one, new Array(51).fill(sequence))).toBe("tooManySequences");
      expect(catalogProblem("Bahamut", one, new Array(50).fill(sequence))).toBeNull();
    });
  });

  describe("the catalogs picked", () => {
    it("are kept by game and boss", () => {
      const store = memory();
      let picks = withPick(loadPicks(store), "ffxiv", 93, "a", true);
      picks = withPick(picks, "ffxiv", 93, "b", true);
      picks = withPick(picks, "ffxiv", 94, "c", true);
      savePicks(store, picks);

      const read = loadPicks(store);
      expect(pickedFor(read, "ffxiv", 93)).toEqual(["a", "b"]);
      expect(pickedFor(read, "ffxiv", 94)).toEqual(["c"]);
      expect(pickedFor(read, "other", 93)).toEqual([]);
      expect(pickedFor(read, "ffxiv", 0)).toEqual([]);
    });

    it("are picked once, and unpicked", () => {
      let picks = withPick({}, "ffxiv", 93, "a", true);
      picks = withPick(picks, "ffxiv", 93, "a", true);
      expect(pickedFor(picks, "ffxiv", 93)).toEqual(["a"]);

      picks = withPick(picks, "ffxiv", 93, "a", false);
      expect(picks).toEqual({});
    });

    it("are no more than can be read for a boss", () => {
      let picks = {};
      for (let i = 0; i < MAX_PICKED + 3; i++) {
        picks = withPick(picks, "ffxiv", 93, "c" + i, true);
      }

      expect(pickedFor(picks, "ffxiv", 93)).toHaveLength(MAX_PICKED);
    });

    it("are read from whatever the browser holds", () => {
      expect(loadPicks(memory())).toEqual({});
      expect(loadPicks(memory({ [CATALOG_PICKS_KEY]: "nonsense" }))).toEqual({});
      expect(loadPicks(memory({ [CATALOG_PICKS_KEY]: ["a"] }))).toEqual({});
      expect(loadPicks(memory({ [CATALOG_PICKS_KEY]: { "ffxiv:93": ["a", 5, "", "a", null], "ffxiv:94": "b", "ffxiv:95": [] } }))).toEqual({
        "ffxiv:93": ["a"],
      });
    });
  });
});
