import {
  AttackSequence,
  catalogSequenceOf,
  isKnownSequence,
  knownSequences,
  LAST_SECOND,
  missingSequences,
  normalizeSequence,
  normalizeSequences,
  offsetOf,
  placeSequence,
  sameSequence,
  secondsOf,
  sequenceKey,
  sequenceLength,
  sequenceNamed,
  sequenceOf,
  sequenceProblem,
  SEQUENCE_LIMITS,
  suggestSequences,
  withCatalogSequence,
  withSequence,
} from "./AttackSequences";
import { DamageType, IBossAbility } from "./Models";

const attack = (name: string, offset: string, more: Partial<IBossAbility> = {}): IBossAbility =>
  ({ name, offset, type: DamageType.Magical, ...more }) as IBossAbility;

const opening = (id = "s1", name = "Opening"): AttackSequence => ({
  id,
  name,
  attacks: [
    { at: 0, attack: { name: "Akh Rhai", type: DamageType.Physical, hitPattern: "targeted", hitTargets: ["@target", "job-1"] } },
    { at: 10, attack: { name: "Akh Morn", type: DamageType.Magical } },
    { at: 30, attack: { name: "Gigaflare", type: DamageType.Magical, rawDamage: 120000 } },
  ],
});

describe("AttackSequences", () => {
  describe("times", () => {
    it("reads a time of the plan as seconds from the pull, and back", () => {
      expect(secondsOf("01:30")).toBe(90);
      expect(secondsOf("")).toBe(0);
      expect(offsetOf(90)).toBe("01:30");
      expect(secondsOf(offsetOf(LAST_SECOND))).toBe(LAST_SECOND);
    });
  });

  describe("sequenceOf", () => {
    it("keeps the attacks in the order of their time, counted from the first one", () => {
      const sequence = sequenceOf("s", "  Limit Cut ", [
        attack("Gigaflare", "02:40"),
        attack("Akh Rhai", "02:10", { syncSettings: "rule", pinned: true, notHealed: ["job-1"], fflogsData: {} as any }),
        attack("Akh Morn", "02:20", { rawDamage: 320000, tags: ["Share"], color: "red", description: "stack" }),
      ]);

      expect(sequence.id).toBe("s");
      expect(sequence.name).toBe("Limit Cut");
      expect(sequence.attacks.map((a) => `${a.at} ${a.attack.name}`)).toEqual(["0 Akh Rhai", "10 Akh Morn", "30 Gigaflare"]);
      // what an attack is, not what is told for each attack of a plan on its own
      expect(sequence.attacks[0].attack).toEqual({ name: "Akh Rhai", type: DamageType.Magical });
      expect(sequence.attacks[1].attack).toEqual({ name: "Akh Morn", type: DamageType.Magical, tags: ["Share"], rawDamage: 320000, color: "red", description: "stack" });
      expect("offset" in sequence.attacks[0].attack).toBe(false);
    });

    it("leaves out attacks without a name, and is empty without attacks", () => {
      expect(sequenceOf("s", "x", [attack(" ", "00:10"), attack("Akh Morn", "00:20")]).attacks).toEqual([
        { at: 0, attack: { name: "Akh Morn", type: DamageType.Magical } },
      ]);
      expect(sequenceOf("s", "x", []).attacks).toEqual([]);
    });
  });

  it("is as long as from its first attack to its last", () => {
    expect(sequenceLength(opening())).toBe(30);
    expect(sequenceLength({ attacks: [] })).toBe(0);
  });

  describe("placeSequence", () => {
    it("puts the first attack at the second and the others as far after it as they are", () => {
      const placed = placeSequence(opening(), 125);

      expect(placed.dropped).toBe(0);
      expect(placed.attacks.map((a) => `${a.offset} ${a.name}`)).toEqual(["02:05 Akh Rhai", "02:15 Akh Morn", "02:35 Gigaflare"]);
      expect(placed.attacks[2].rawDamage).toBe(120000);
    });

    it("gives each place its own copy of an attack", () => {
      const sequence = opening();

      const placed = placeSequence(sequence, 0);
      placed.attacks[0].hitTargets.push("job-9");

      expect(sequence.attacks[0].attack.hitTargets).toEqual(["@target", "job-1"]);
    });

    it("leaves out what would come after the end of the timeline, and counts it", () => {
      const placed = placeSequence(opening(), LAST_SECOND - 15);

      expect(placed.attacks.map((a) => a.name)).toEqual(["Akh Rhai", "Akh Morn"]);
      expect(placed.dropped).toBe(1);
    });
  });

  describe("sequenceProblem", () => {
    it("asks for a name of a fitting length and for attacks", () => {
      expect(sequenceProblem("  ", [1])).toBe("nameRequired");
      expect(sequenceProblem("a".repeat(SEQUENCE_LIMITS.name + 1), [1])).toBe("nameTooLong");
      expect(sequenceProblem("Opening", [])).toBe("attacksRequired");
      expect(sequenceProblem("Opening", new Array(SEQUENCE_LIMITS.attacks + 1).fill(1))).toBe("tooManyAttacks");
      expect(sequenceProblem("Opening", new Array(SEQUENCE_LIMITS.attacks).fill(1))).toBeNull();
    });
  });

  describe("the sequences of a plan", () => {
    it("finds a sequence by its name, whatever its case", () => {
      const list = [opening("a", "Opening"), opening("b", "Adds")];

      expect(sequenceNamed(list, " adds ")).toBe(list[1]);
      expect(sequenceNamed(list, "")).toBeUndefined();
      expect(sequenceNamed(list, "Enrage")).toBeUndefined();
    });

    it("adds a new sequence at the end", () => {
      const list = [opening("a", "Opening")];

      expect(withSequence(list, opening("b", "Adds")).map((s) => s.id)).toEqual(["a", "b"]);
      expect(list).toHaveLength(1);
    });

    it("puts a changed sequence in its own place", () => {
      const list = [opening("a", "Opening"), opening("b", "Adds"), opening("c", "Enrage")];

      const result = withSequence(list, { ...opening("b", "Adds phase"), attacks: [] });

      expect(result.map((s) => `${s.id} ${s.name}`)).toEqual(["a Opening", "b Adds phase", "c Enrage"]);
    });

    it("lets a new sequence take the place of the one that has its name", () => {
      const list = [opening("a", "Opening"), opening("b", "Adds")];

      expect(withSequence(list, opening("x", "opening")).map((s) => s.id)).toEqual(["x", "b"]);
    });

    it("drops the other sequence when a sequence is renamed to its name", () => {
      const list = [opening("a", "Opening"), opening("b", "Adds"), opening("c", "Enrage")];

      expect(withSequence(list, opening("c", "Opening")).map((s) => `${s.id} ${s.name}`)).toEqual(["b Adds", "c Opening"]);
    });

    it("tells whether two sequences are the same", () => {
      const changedTime = opening();
      changedTime.attacks[1].at = 11;
      const changedAttack = opening();
      changedAttack.attacks[2].attack.rawDamage = 1;

      expect(sameSequence(opening(), opening())).toBe(true);
      expect(sameSequence(opening(), opening("s1", "Other"))).toBe(false);
      expect(sameSequence(opening(), changedTime)).toBe(false);
      expect(sameSequence(opening(), changedAttack)).toBe(false);
    });
  });

  describe("reading what was saved", () => {
    it("reads sequences that are whole", () => {
      const saved = JSON.parse(JSON.stringify([opening("a"), opening("b", "Adds")]));

      expect(normalizeSequences(saved)).toEqual([opening("a"), opening("b", "Adds")]);
    });

    it("is none for what is not a list", () => {
      expect(normalizeSequences(undefined)).toEqual([]);
      expect(normalizeSequences(null)).toEqual([]);
      expect(normalizeSequences("sequences")).toEqual([]);
      expect(normalizeSequences({})).toEqual([]);
    });

    it("drops what is not a sequence: no id, no name, no attacks, an id twice", () => {
      const saved = [
        null,
        "text",
        { name: "No id", attacks: opening().attacks },
        { id: "n", name: " ", attacks: opening().attacks },
        { id: "e", name: "Empty", attacks: [] },
        { id: "u", name: "Unnamed attacks", attacks: [{ at: 0, attack: { name: " " } }, { at: 1 }, null] },
        opening("a"),
        opening("a", "Again"),
      ];

      expect(normalizeSequences(saved).map((s) => `${s.id} ${s.name}`)).toEqual(["a Opening"]);
    });

    it("keeps of an attack only what an attack is, and puts times in order from 0", () => {
      const read = normalizeSequence({
        id: "a",
        name: "  Odd  ",
        owner: "Mallory",
        attacks: [
          { at: 50.4, attack: { name: "Late", offset: "09:00", fflogsData: {}, pinned: true, syncSettings: "x" } },
          { at: "20", attack: { name: "Early", type: DamageType.Physical } },
          { at: "soon", attack: { name: "Unknown time" } },
          { at: 9e9, attack: { name: "Far" } },
        ],
      });

      expect(read).toEqual({
        id: "a",
        name: "Odd",
        attacks: [
          { at: 0, attack: { name: "Unknown time" } },
          { at: 20, attack: { name: "Early", type: DamageType.Physical } },
          { at: 50, attack: { name: "Late" } },
          { at: LAST_SECOND, attack: { name: "Far" } },
        ],
      });
    });

    it("bounds how many sequences and attacks are read", () => {
      const many = Array.from({ length: SEQUENCE_LIMITS.sequences + 5 }, (_, i) => opening("s" + i, "Sequence " + i));
      const long = { id: "l", name: "Long", attacks: Array.from({ length: SEQUENCE_LIMITS.attacks + 5 }, (_, i) => ({ at: i, attack: { name: "A" + i } })) };

      expect(normalizeSequences(many)).toHaveLength(SEQUENCE_LIMITS.sequences);
      expect(normalizeSequence(long).attacks).toHaveLength(SEQUENCE_LIMITS.attacks);
    });
  });

  describe("sequences and catalogs", () => {
    it("keeps a sequence in a catalog without the plan's players", () => {
      const kept = catalogSequenceOf(opening());

      expect(kept.name).toBe("Opening");
      expect(kept.attacks.map((a) => a.at)).toEqual([0, 10, 30]);
      expect(kept.attacks[0].attack.hitTargets).toEqual(["@target"]);
      expect("id" in kept).toBe(false);
    });

    it("tells sequences apart by their attacks and times, not by their name", () => {
      const renamed = catalogSequenceOf(opening("x", "Other name"));
      const later = catalogSequenceOf(opening());
      later.attacks[2].at = 31;

      expect(sequenceKey(renamed)).toBe(sequenceKey(catalogSequenceOf(opening())));
      expect(sequenceKey(later)).not.toBe(sequenceKey(catalogSequenceOf(opening())));
    });

    it("puts a sequence into a catalog in place of the one that has its name, or at the end", () => {
      const a = catalogSequenceOf(opening("a", "Opening"));
      const b = catalogSequenceOf(opening("b", "Adds"));
      const again = { ...catalogSequenceOf(opening("c", "opening")), attacks: [] };

      expect(withCatalogSequence([a], b)).toEqual([a, b]);
      expect(withCatalogSequence([a, b], again)).toEqual([again, b]);
    });

    it("lists the sequences a catalog lacks: not the ones it has under any name, nor those whose name it has", () => {
      const has = catalogSequenceOf(opening("a", "Opening"));
      const same = catalogSequenceOf(opening("b", "Same run, other name"));
      const named = { name: "opening", attacks: [{ at: 0, attack: { name: "Other" } }] };
      const fresh = { name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }] };

      expect(missingSequences([has], [same, named, fresh])).toEqual([fresh]);
    });
  });

  describe("knownSequences", () => {
    const source = (id: string, name: string, ...sequences: AttackSequence[]) => ({ id, name, sequences: sequences.map(catalogSequenceOf) });

    it("lists the plan's sequences by name, then those of the catalogs", () => {
      const other: AttackSequence = { id: "o", name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }] };

      const known = knownSequences([opening("b", "Zeta"), opening("a", "Alpha")], [source("c1", "Alice's", other)]);

      expect(known.map((k) => `${k.name}|${k.catalog || ""}`)).toEqual(["Alpha|", "Zeta|", "Adds|Alice's"]);
      expect(known[0].key).toBe("sequence:a");
      expect(known[2].key).toBe("sequence:c1:0");
      // as the catalog keeps it: it says who is hit, also for a raidwide
      expect(known[2].sequence.attacks).toEqual([{ at: 0, attack: { name: "Add spawn", hitPattern: "raidwide" } }]);
    });

    it("leaves out a catalog's sequence that the plan has, and one two catalogs have", () => {
      // the plan's one hits a player too: a catalog keeps groups only, and it is still the same run
      const known = knownSequences([opening()], [source("c1", "Alice's", opening("x", "Their opening")), source("c2", "Bob's", opening("y", "Opening")), source("c3", "Empty")]);

      expect(known.map((k) => k.name)).toEqual(["Opening"]);
    });

    it("tells a sequence from an attack of the palette", () => {
      const [sequence] = knownSequences([opening()], []);

      expect(isKnownSequence(sequence)).toBe(true);
      expect(isKnownSequence({ key: "k", name: "Akh Morn", count: 1, attack: attack("Akh Morn", "00:10") })).toBe(false);
      expect(isKnownSequence(null)).toBe(false);
    });
  });

  describe("suggestSequences", () => {
    const known = knownSequences([opening("a", "Opening"), opening("b", "Adds phase"), opening("c", "Second opening"), opening("d", "Enrage")], []);

    it("offers the first ones while nothing is typed", () => {
      expect(suggestSequences(known, " ", 2).map((k) => k.name)).toEqual(["Adds phase", "Enrage"]);
    });

    it("puts a name that starts with what is typed before one that has it in a word, and leaves out the rest", () => {
      expect(suggestSequences(known, "op").map((k) => k.name)).toEqual(["Opening", "Second opening"]);
      expect(suggestSequences(known, "PHA").map((k) => k.name)).toEqual(["Adds phase"]);
      expect(suggestSequences(known, "nrag").map((k) => k.name)).toEqual(["Enrage"]);
      expect(suggestSequences(known, "xyz")).toEqual([]);
    });
  });
});
