import { FFXIVJobRegistryService } from "../services/jobregistry-ffxiv.service";
import { jobs, play, slots } from "../tests/testFunctions";
import { canChangeTo, CarriedUses, carryUses, CounterpartChoices, counterpartsOf } from "./JobChange";
import { AbilityType, IAbility, IJob, TimeOffset } from "./Models";
import { Utils } from "./Utils";

const registry = new FFXIVJobRegistryService();
const at = (level: number) => registry.setLevel(level);
const job = (name: string) => registry.getJob(name);

/** The counterparts from one job to another at the level: the name, or null for none. */
function pairs(from: string, to: string, level = 100): Record<string, string | null> {
  at(level);
  return Object.fromEntries([...counterpartsOf(job(from), job(to), level)].map(([name, c]) => [name, c.ability?.name ?? null]));
}

afterEach(() => {
  at(100);
  localStorage.clear();
});

describe("canChangeTo", () => {
  const targets = (name: string) => registry.getJobs().filter((j) => canChangeTo(job(name), j)).map((j) => j.name).sort();

  it("offers a tank the other tanks and a healer the other healers", () => {
    expect(targets("WAR")).toEqual(["DRK", "GNB", "PLD"]);
    expect(targets("SCH")).toEqual(["AST", "SGE", "WHM"]);
  });

  it("offers any DPS every other DPS", () => {
    const dps = ["BLM", "BRD", "DNC", "DRG", "MCH", "MNK", "NIN", "PCT", "RDM", "RPR", "SAM", "SMN", "VPR"];
    for (const name of ["MNK", "BRD", "BLM"]) {
      expect(targets(name)).toEqual(dps.filter((d) => d !== name));
    }
  });
});

describe("counterparts by their named groups", () => {
  // each line is one group: the ability of each job, none where it has none
  const TANKS = [
    { WAR: "Damnation", PLD: "Guardian", DRK: "Shadowed Vigil", GNB: "Great Nebula" },
    { WAR: "Holmgang", PLD: "Hallowed Ground", DRK: "Living Dead", GNB: "Superbolide" },
    { WAR: "Shake It Off", PLD: "Divine Veil", DRK: "Dark Missionary", GNB: "Heart of Light" },
    { WAR: "Bloodwhetting", PLD: "Holy Sheltron", DRK: "The Blackest Night", GNB: "Heart of Corundum" },
    { WAR: "Thrill of Battle", PLD: "Bulwark", DRK: "Dark Mind", GNB: "Camouflage" },
    { WAR: "Equilibrium", PLD: null, DRK: null, GNB: "Aurora" },
  ];
  const HEALERS = [
    { WHM: "Temperance", AST: "Neutral Sect", SCH: "Expedient", SGE: "Holos" },
    { WHM: "Plenary Indulgence", AST: "Collective Unconscious", SCH: "Sacred Soil", SGE: "Kerachole" },
    { WHM: "Aquaveil", AST: "Exaltation", SCH: "Protraction", SGE: "Taurochole" },
    { WHM: "Divine Benison", AST: "Celestial Intersection", SCH: null, SGE: "Haima" },
    { WHM: null, AST: null, SCH: "Concitation", SGE: "Eukrasian Prognosis II" },
    { WHM: null, AST: null, SCH: "Adloquium", SGE: "Eukrasian Diagnosis" },
    { WHM: "Liturgy of the Bell", AST: "Macrocosmos", SCH: "Seraphism", SGE: "Philosophia" },
  ];
  const ordered = (names: string[]) => names.flatMap((a) => names.filter((b) => b !== a).map((b) => [a, b]));

  it.each(ordered(["WAR", "PLD", "DRK", "GNB"]))("gives the tank table from %s to %s", (from, to) => {
    const found = pairs(from, to);
    TANKS.filter((line) => line[from]).forEach((line) => expect([line[from], found[line[from]]]).toEqual([line[from], line[to]]));
  });

  it("gives what protects another player its own counterpart, and the Gunbreaker's one ability its first", () => {
    const allies = { WAR: "Nascent Flash", PLD: "Intervention", DRK: "Oblation" };
    ordered(Object.keys(allies)).forEach(([from, to]) => expect(pairs(from, to)[allies[from]]).toBe(allies[to]));
    // two abilities of the old job share a counterpart
    const toGnb = pairs("WAR", "GNB");
    expect([toGnb["Bloodwhetting"], toGnb["Nascent Flash"]]).toEqual(["Heart of Corundum", "Heart of Corundum"]);
    expect(pairs("GNB", "WAR")["Heart of Corundum"]).toBe("Bloodwhetting");
  });

  it.each([80, 90])("takes the abilities the jobs have at level %i", (level) => {
    const major = { WAR: "Vengeance", PLD: "Sentinel", DRK: "Shadow Wall", GNB: "Nebula" };
    ordered(Object.keys(major)).forEach(([from, to]) => {
      const found = pairs(from, to, level);
      expect(found[major[from]]).toBe(major[to]);
      // an ability of a higher level is neither asked about nor given
      expect(Object.keys(found)).not.toContain("Damnation");
      expect(Object.values(found)).not.toContain("Guardian");
    });
    const short =
      level === 80
        ? { WAR: "Raw Intuition", PLD: "Sheltron", DRK: "The Blackest Night", GNB: "Heart of Stone" }
        : { WAR: "Bloodwhetting", PLD: "Holy Sheltron", DRK: "The Blackest Night", GNB: "Heart of Corundum" };
    ordered(Object.keys(short)).forEach(([from, to]) => expect(pairs(from, to, level)[short[from]]).toBe(short[to]));
  });

  it.each(ordered(["WHM", "AST", "SCH", "SGE"]))("gives the healer table from %s to %s", (from, to) => {
    const found = pairs(from, to);
    HEALERS.filter((line) => line[from]).forEach((line) => expect([line[from], found[line[from]]]).toEqual([line[from], line[to]]));
  });

  it("makes Feint and Addle each other's, and the party mitigation of a ranged job theirs, both ways", () => {
    expect(pairs("SAM", "BLM")["Feint"]).toBe("Addle");
    expect(pairs("PCT", "NIN")["Addle"]).toBe("Feint");
    const party = { BRD: "Troubadour", MCH: "Tactician", DNC: "Shield Samba" };
    for (const level of [70, 80, 90, 100]) {
      for (const [ranged, mitigation] of Object.entries(party)) {
        expect([ranged, level, pairs("DRG", ranged, level)["Feint"], pairs("RDM", ranged, level)["Addle"]]).toEqual([ranged, level, mitigation, mitigation]);
        expect([ranged, level, pairs(ranged, "DRG", level)[mitigation], pairs(ranged, "RDM", level)[mitigation]]).toEqual([ranged, level, "Feint", "Addle"]);
      }
    }
  });

  it("makes the party mitigation of the ranged jobs each other's", () => {
    const party = { BRD: "Troubadour", MCH: "Tactician", DNC: "Shield Samba" };
    ordered(Object.keys(party)).forEach(([from, to]) => expect(pairs(from, to)[party[from]]).toBe(party[to]));
  });
});

describe("counterparts of a role slot", () => {
  const TANK = {
    "Major cooldown": { WAR: "Damnation", PLD: "Guardian", DRK: "Shadowed Vigil", GNB: "Great Nebula" },
    "Short cooldown": { WAR: "Bloodwhetting", PLD: "Holy Sheltron", DRK: "The Blackest Night", GNB: "Heart of Corundum" },
    "Second cooldown": { WAR: "Thrill of Battle", PLD: "Bulwark", DRK: "Dark Mind", GNB: "Camouflage" },
    Invulnerability: { WAR: "Holmgang", PLD: "Hallowed Ground", DRK: "Living Dead", GNB: "Superbolide" },
    "Party mitigation": { WAR: "Shake It Off", PLD: "Divine Veil", DRK: "Dark Missionary", GNB: "Heart of Light" },
    "Ally mitigation": { WAR: "Nascent Flash", PLD: "Intervention", DRK: "Oblation", GNB: "Heart of Corundum" },
  };
  const TANK_80 = {
    ...TANK,
    "Major cooldown": { WAR: "Vengeance", PLD: "Sentinel", DRK: "Shadow Wall", GNB: "Nebula" },
    "Short cooldown": { WAR: "Raw Intuition", PLD: "Sheltron", DRK: "The Blackest Night", GNB: "Heart of Stone" },
    "Ally mitigation": undefined,
  };
  const HEALERS = {
    "Pure healer": {
      "Major party mitigation": { WHM: "Temperance", AST: "Neutral Sect" }, "Party mitigation": { WHM: "Plenary Indulgence", AST: "Collective Unconscious" },
      "Ally mitigation": { WHM: "Aquaveil", AST: "Exaltation" }, "Ally shield": { WHM: "Divine Benison", AST: "Celestial Intersection" },
      "Major healing cooldown": { WHM: "Liturgy of the Bell", AST: "Macrocosmos" },
    },
    "Barrier healer": {
      "Major party mitigation": { SCH: "Expedient", SGE: "Holos" }, "Party mitigation": { SCH: "Sacred Soil", SGE: "Kerachole" },
      "Ally mitigation": { SCH: "Protraction", SGE: "Taurochole" }, "Party shield": { SCH: "Concitation", SGE: "Eukrasian Prognosis II" },
      "Ally shield": { SCH: "Adloquium", SGE: "Eukrasian Diagnosis" }, "Major healing cooldown": { SCH: "Seraphism", SGE: "Philosophia" },
    },
  };
  type Line = Record<string, string>;
  /** From the slot to the job each stand-in goes to the job's ability, and from the job back to the first stand-in it is of. */
  const bothWays = (slot: string, table: Record<string, Line | undefined>, level = 100) => {
    const names = new Set(Object.values(table).filter((l) => !!l).flatMap((line) => Object.keys(line)));
    for (const name of names) {
      const [to, back] = [pairs(slot, name, level), pairs(name, slot, level)];
      Object.entries(table).forEach(([standIn, line]) => expect([name, standIn, to[standIn]]).toEqual([name, standIn, line?.[name]]));
      Object.entries(table).filter(([, line]) => !!line).forEach(([, line]) => {
        const first = Object.entries(table).find(([, l]) => l?.[name] === line[name])[0];
        expect([name, line[name], back[line[name]]]).toEqual([name, line[name], first]);
      });
    }
  };
  const roleActions = { Rampart: "Rampart", Reprisal: "Reprisal", Provoke: "Provoke", Shirk: "Shirk", Medicine: "Medicine" };

  it("are the tank's own abilities of each kind, and back", () => {
    bothWays("Tank", TANK);
    bothWays("Tank", TANK_80, 80);
    for (const level of [80, 100]) {
      for (const tank of ["WAR", "PLD", "DRK", "GNB"]) {
        expect(pairs("Tank", tank, level)).toMatchObject(roleActions);
        expect(pairs(tank, "Tank", level)).toMatchObject(roleActions);
      }
    }
    // one ability for two stand-ins; back it is the short one
    const toGnb = pairs("Tank", "GNB");
    expect([toGnb["Short cooldown"], toGnb["Ally mitigation"]]).toEqual(["Heart of Corundum", "Heart of Corundum"]);
    expect(pairs("GNB", "Tank")["Heart of Corundum"]).toBe("Short cooldown");
  });

  it("are none for what a slot has nothing of", () => {
    for (const level of [70, 80, 90, 100]) {
      expect(pairs("WAR", "Tank", level)["Equilibrium"]).toBeNull();
      expect(pairs("GNB", "Tank", level)["Aurora"]).toBeNull();
      const pld = pairs("PLD", "Tank", level);
      expect([pld["Passage of Arms"], pld["Cover"], pld["Fight or Flight"]]).toEqual([null, null, null]);
      expect(Object.values(pairs("Tank", "PLD", level)).filter((n) => n === "Passage of Arms" || n === "Cover")).toEqual([]);
    }
  });

  it("are the healer's own abilities of each kind, and back", () => {
    bothWays("Pure healer", HEALERS["Pure healer"]);
    bothWays("Barrier healer", HEALERS["Barrier healer"]);
    // to the healers of the other kind too, as far as those have the kind
    expect(pairs("Pure healer", "SCH")).toMatchObject({ "Major party mitigation": "Expedient", Swiftcast: "Swiftcast" });
    // the Scholar has none of the kind: counted as Celestial Intersection, which also heals, it is paired by the numbers
    expect(pairs("Pure healer", "SCH")["Ally shield"]).toBe("Excogitation");
    expect(pairs("Pure healer", "SGE")["Ally shield"]).toBe("Haima");
    expect(pairs("Barrier healer", "WHM")).toMatchObject({ "Party mitigation": "Plenary Indulgence", "Party shield": null, "Ally shield": null });
  });

  it("are the stand-ins of the same kind from one healer slot to the other", () => {
    const shared = ["Major party mitigation", "Party mitigation", "Ally mitigation", "Major healing cooldown"];
    const same = Object.fromEntries(shared.map((n) => [n, n]));
    // the two "Ally shield"s go by their name, though one is a GCD
    expect(pairs("Pure healer", "Barrier healer")).toMatchObject({ ...same, "Ally shield": "Ally shield" });
    expect(pairs("Barrier healer", "Pure healer")).toMatchObject({ ...same, "Ally shield": "Ally shield", "Party shield": null });
  });

  it("keep the party mitigation of a DPS, whichever slot or job it is", () => {
    const party = { BRD: "Troubadour", MCH: "Tactician", DNC: "Shield Samba" };
    for (const level of [70, 80, 90, 100]) {
      for (const [name, own] of Object.entries(party)) {
        expect([pairs("Ranged", name, level)["Party mitigation"], pairs(name, "Ranged", level)[own]]).toEqual([own, "Party mitigation"]);
        expect([pairs("Melee", name, level)["Feint"], pairs("Caster", name, level)["Addle"]]).toEqual([own, own]);
        expect([pairs(name, "Melee", level)[own], pairs(name, "Caster", level)[own]]).toEqual(["Feint", "Addle"]);
      }
      expect([pairs("Ranged", "Melee", level)["Party mitigation"], pairs("Ranged", "SAM", level)["Party mitigation"]]).toEqual(["Feint", "Feint"]);
      expect([pairs("Ranged", "Caster", level)["Party mitigation"], pairs("Ranged", "PCT", level)["Party mitigation"]]).toEqual(["Addle", "Addle"]);
      expect([pairs("Melee", "Ranged", level)["Feint"], pairs("BLM", "Ranged", level)["Addle"]]).toEqual(["Party mitigation", "Party mitigation"]);
      expect(pairs("Melee", "Caster", level)["Feint"]).toBe("Addle");
    }
  });
});

describe("counterparts by name", () => {
  it("keeps an ability both jobs have, whatever it does", () => {
    for (const a of registry.getJobs()) {
      for (const b of registry.getJobs().filter((j) => canChangeTo(a, j))) {
        counterpartsOf(a, b, 100).forEach((c, name) => {
          if (b.abilities[name]) {
            expect([a.name, b.name, name, c.ability.name, c.rule]).toEqual([a.name, b.name, name, name, "same"]);
          }
        });
      }
    }
    expect(pairs("WAR", "PLD")).toMatchObject({ Rampart: "Rampart", Reprisal: "Reprisal", Provoke: "Provoke", Shirk: "Shirk", Medicine: "Medicine" });
    expect(pairs("BLM", "SMN")).toMatchObject({ Addle: "Addle", Swiftcast: "Swiftcast" });
  });

  it("gives damage and damage buffs nothing else", () => {
    const damage = AbilityType.Damage | AbilityType.SelfDamageBuff | AbilityType.PartyDamageBuff | AbilityType.Utility | AbilityType.Enmity;
    for (const a of registry.getJobs()) {
      for (const b of registry.getJobs().filter((j) => canChangeTo(a, j))) {
        counterpartsOf(a, b, 100).forEach((c, name) => {
          if ((a.abilities[name].abilityType & ~damage) === 0) {
            expect([name, ["same", "none"].includes(c.rule)]).toEqual([name, true]);
          }
        });
      }
    }
    const found = pairs("WAR", "PLD");
    expect([found["Inner Release"], found["Upheaval"]]).toEqual([null, null]);
    expect(pairs("DRG", "BRD")["Battle Litany"]).toBeNull();
  });
});

describe("counterparts by the data", () => {
  const TANK_JOBS = ["WAR", "PLD", "DRK", "GNB"];

  it("leaves Passage of Arms and Cover without one, and gives neither to another tank", () => {
    for (const level of [70, 80, 90, 100]) {
      for (const other of TANK_JOBS.filter((t) => t !== "PLD")) {
        const away = pairs("PLD", other, level);
        expect([away["Passage of Arms"], away["Cover"]]).toEqual([null, null]);
        const back = Object.values(pairs(other, "PLD", level));
        expect(back).not.toContain("Passage of Arms");
        expect(back).not.toContain("Cover");
      }
    }
  });

  it("pairs only within a kind and a reach, with a score of 0.6 or more, each ability once", () => {
    const def = AbilityType.SelfDefense | AbilityType.PartyDefense | AbilityType.SelfShield | AbilityType.PartyShield | AbilityType.TargetDefense;
    const heal = AbilityType.Healing | AbilityType.PartyHealing;
    const buff = AbilityType.HealingBuff | AbilityType.PartyHealingBuff;
    let seen = 0;
    for (const level of [70, 80, 90, 100]) {
      at(level);
      for (const a of registry.getJobs()) {
        for (const b of registry.getJobs().filter((j) => canChangeTo(a, j))) {
          const all = [...counterpartsOf(a, b, level)];
          const byData = all.filter(([, c]) => c.rule === "data");
          const byName = new Set(all.filter(([, c]) => c.rule === "same" || c.rule === "group").map(([, c]) => c.ability.name));
          const given = byData.map(([, c]) => c.ability.name);
          expect(new Set(given).size).toBe(given.length);
          expect(given.filter((name) => byName.has(name))).toEqual([]);
          for (const [name, { ability: y, score }] of byData) {
            seen++;
            const x = a.abilities[name];
            const both = (types: number) => !!(x.abilityType & types) && !!(y.abilityType & types);
            // a healing buff that heals nothing itself stands for another such one only
            const buffOnly = (a: IAbility) => !!(a.abilityType & buff) && !(a.abilityType & heal);
            expect([name, y.name, !!x.invuln === !!y.invuln, !!x.gcd === !!y.gcd, !!x.followUp === !!y.followUp, both(def) || both(heal) || (buffOnly(x) && buffOnly(y)), score >= 0.6])
              .toEqual([name, y.name, true, true, true, true, true]);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(50);
  });

  it("gives a follow-up the follow-up of its parent's counterpart, and none without", () => {
    expect(pairs("WHM", "AST")["Divine Caress"]).toBe("Sun Sign");
    expect(pairs("AST", "WHM")["Sun Sign"]).toBe("Divine Caress");
    // Expedient, the counterpart of Temperance, opens nothing
    expect(pairs("WHM", "SCH")["Divine Caress"]).toBeNull();
  });

  // jobs made for the rules, where the data of the game has no such case
  const ability = (name: string, more: Partial<IAbility>): IAbility => ({ name, cooldown: 60, abilityType: AbilityType.SelfDefense, levelAcquired: 1, ...more });
  const made = (name: string, ...abilities: IAbility[]) => ({ name, role: 0, abilities: Object.fromEntries(abilities.map((a) => [a.name, a])) } as IJob);
  const one = (a: Partial<IAbility>, b: Partial<IAbility>) => counterpartsOf(made("A", ability("a", a)), made("B", ability("b", b)), 100).get("a");

  it("never pairs an invulnerability with anything else, nor one's own with another player's", () => {
    expect(one({}, {}).ability.name).toBe("b");
    expect(one({ invuln: true }, {}).ability).toBeNull();
    expect(one({ invuln: true }, { invuln: true }).ability.name).toBe("b");
    expect(one({ invuln: true }, { invuln: true, abilityType: AbilityType.TargetDefense }).ability).toBeNull();
  });

  it("keeps GCDs, reaches, and defensives, heals and healing buffs apart", () => {
    expect(one({ gcd: true }, {}).ability).toBeNull();
    expect(one({}, { abilityType: AbilityType.PartyDefense }).ability).toBeNull();
    expect(one({}, { abilityType: AbilityType.Healing }).ability).toBeNull();
    expect(one({ abilityType: AbilityType.Healing }, { abilityType: AbilityType.Healing }).ability.name).toBe("b");
    expect(one({ abilityType: AbilityType.HealingBuff }, { abilityType: AbilityType.HealingBuff }).ability.name).toBe("b");
    // Tetragrammaton heals, Recitation makes the next heal stronger: neither is pressed for the other
    expect(one({ abilityType: AbilityType.Healing }, { abilityType: AbilityType.HealingBuff }).ability).toBeNull();
    expect(one({ abilityType: AbilityType.HealingBuff }, { abilityType: AbilityType.Healing }).ability).toBeNull();
    // one that heals and also makes heals stronger (Asylum) is a heal
    expect(one({ abilityType: AbilityType.PartyHealing | AbilityType.PartyHealingBuff }, { abilityType: AbilityType.PartyHealing }).ability.name).toBe("b");
    expect(one({}, { followUp: { of: "x", window: 10 } }).ability).toBeNull();
    expect(one({ abilityType: AbilityType.Damage }, { abilityType: AbilityType.Damage }).ability).toBeNull();
  });

  it("weighs the recast, the effect, its value and its length", () => {
    // 0.15 + 0.45 + 0.2 + 0.1 * 0.7 + 0.1: alike in all, with no mitigation to compare
    expect(one({}, {}).score).toBeCloseTo(0.97, 6);
    expect(one({ cooldown: 0 }, { cooldown: 0 }).score).toBeCloseTo(0.97, 6);
    // half the recast, and one of the two without a status: 0.15 + 0.225 + 0.2 + 0.07
    expect(one({ cooldown: 30, statuses: [{ duration: 10 }] }, {}).score).toBeCloseTo(0.645, 6);
    // a quarter of the recast is too little
    expect(one({ cooldown: 15, statuses: [{ duration: 10 }] }, {}).ability).toBeNull();
  });

  it("takes the most alike first, and of two alike the first by name", () => {
    const from = made("A", ability("a2", { cooldown: 60 }), ability("a1", { cooldown: 60 }), ability("a3", { cooldown: 90 }));
    const to = made("B", ability("b90", { cooldown: 90 }), ability("b60", { cooldown: 60 }));
    const found = counterpartsOf(from, to, 100);
    expect(["a1", "a2", "a3"].map((n) => found.get(n).ability?.name ?? null)).toEqual(["b60", null, "b90"]);
  });
});

describe("carryUses", () => {
  type Placed = (data: any) => any;
  /** What the uses of the job become with the counterparts of the rules, or with these. */
  const carry = (from: string, to: string, uses: Placed[], choices?: CounterpartChoices): CarriedUses => {
    const { holders } = play(...uses);
    return carryUses(holders.itemUsages.getAll(), job(to), choices || pairs(from, to));
  };
  const carried = (r: CarriedUses) => r.carried.map((c) => `${c.use.offset} ${c.ability}`);
  const left = (r: CarriedUses) => r.leftOut.map((l) => `${l.use.offset} ${l.use.ability.ability.name} ${l.reason}`);

  it("carries each use to its counterpart at the same time, and leaves out those without one", () => {
    const r = carry("PLD", "WAR", [jobs.PLD("0:10", "Guardian"), jobs.PLD("0:05", "Rampart"), jobs.PLD("0:20", "Passage of Arms")]);
    expect(carried(r)).toEqual(["00:05 Rampart", "00:10 Damnation"]);
    expect(left(r)).toEqual(["00:20 Passage of Arms noCounterpart"]);
  });

  it("leaves out what a longer recast has no room for", () => {
    const holmgangs = [jobs.WAR("0:10", "Holmgang"), jobs.WAR("4:40", "Holmgang")];
    const r = carry("WAR", "PLD", holmgangs);
    expect(carried(r)).toEqual(["00:10 Hallowed Ground"]);
    expect(left(r)).toEqual(["04:40 Holmgang doesNotFit"]);
    // the use left out takes no recast: one after it fits
    expect(carried(carry("WAR", "PLD", [...holmgangs, jobs.WAR("8:50", "Holmgang")]))).toEqual(["00:10 Hallowed Ground", "08:50 Hallowed Ground"]);
  });

  it("counts the charges of a counterpart that has them", () => {
    // Oblation has two charges, one back every 60 s; Nascent Flash comes back every 25 s
    const times: TimeOffset[] = ["0:10", "0:35", "1:00", "1:25"];
    const r = carry("WAR", "DRK", times.map((t) => jobs.WAR(t, "Nascent Flash")));
    expect(carried(r)).toEqual(["00:10 Oblation", "00:35 Oblation", "01:25 Oblation"]);
    expect(left(r)).toEqual(["01:00 Nascent Flash doesNotFit"]);
  });

  it("counts the recast abilities share", () => {
    // Bloodwhetting and Nascent Flash share a recast; Holy Sheltron and Intervention do not
    const r = carry("PLD", "WAR", [jobs.PLD("0:10", "Holy Sheltron"), jobs.PLD("0:20", "Intervention"), jobs.PLD("0:40", "Intervention")]);
    expect(carried(r)).toEqual(["00:10 Bloodwhetting", "00:40 Nascent Flash"]);
    expect(left(r)).toEqual(["00:20 Intervention doesNotFit"]);
  });

  it("counts it at level 80 too, where Nascent Flash shares it with Raw Intuition", () => {
    const r = carry("PLD", "WAR", [jobs.PLD("0:10", "Sheltron"), jobs.PLD("0:20", "Intervention")], pairs("PLD", "WAR", 80));
    expect(carried(r)).toEqual(["00:10 Raw Intuition"]);
  });

  it("puts the uses of two abilities on one counterpart in time order", () => {
    const r = carry("WAR", "GNB", [jobs.WAR("0:45", "Bloodwhetting"), jobs.WAR("0:10", "Nascent Flash"), jobs.WAR("1:15", "Nascent Flash")]);
    expect(carried(r)).toEqual(["00:10 Heart of Corundum", "00:45 Heart of Corundum", "01:15 Heart of Corundum"]);
    const all = { Bloodwhetting: "Rampart", "Nascent Flash": "Rampart" };
    expect(carried(carry("WAR", "GNB", [jobs.WAR("0:45", "Bloodwhetting"), jobs.WAR("0:10", "Nascent Flash")], all))).toEqual(["00:10 Rampart"]);
  });

  it("carries a follow-up only in the window of a carried use of its parent, and once a window", () => {
    const caress = (...times: TimeOffset[]) => [jobs.WHM("0:10", "Temperance"), ...times.map((t) => jobs.WHM(t, "Divine Caress"))];
    expect(carried(carry("WHM", "AST", caress("0:20")))).toEqual(["00:10 Neutral Sect", "00:20 Sun Sign"]);
    expect(left(carry("WHM", "AST", caress("0:20", "0:30")))).toEqual(["00:30 Divine Caress doesNotFit"]);
    expect(left(carry("WHM", "AST", caress("0:50")))).toEqual(["00:50 Divine Caress doesNotFit"]);
    // the parent is not carried: nothing opens the window
    expect(carried(carry("WHM", "AST", caress("0:20"), { "Divine Caress": "Sun Sign" }))).toEqual([]);
    // at the same time the parent goes first, whichever was placed first
    const together = [jobs.WHM("0:10", "Divine Caress"), jobs.WHM("0:10", "Temperance")];
    expect(carried(carry("WHM", "AST", together))).toEqual(["00:10 Neutral Sect", "00:10 Sun Sign"]);
  });

  it("leaves out a use before the pull on a counterpart that needs the boss", () => {
    const r = carry("DRK", "PLD", [jobs.DRK("-0:05" as TimeOffset, "The Blackest Night"), jobs.DRK("-0:05" as TimeOffset, "Shadowed Vigil")]);
    expect(carried(r)).toEqual(["-00:05 Guardian"]);
  });

  it("carries the note and the target, and another setting only where the counterpart has it", () => {
    const settings = (...list: [string, unknown][]) => (_: any, __: any, use: any) => ({ ...use, settings: list.map(([name, value]) => ({ name, value })) });
    const kept = (r: CarriedUses) => r.carried.map((c) => c.settings);
    const all = settings(["note", "for the buster"], ["target", "WHM"], ["autoPlan", true]);
    expect(kept(carry("WAR", "PLD", [jobs.WAR("0:10", "Nascent Flash", all)]))).toEqual([
      [{ name: "note", value: "for the buster" }, { name: "target", value: "WHM" }],
    ]);
    // Bloodwhetting is for its user alone
    expect(kept(carry("GNB", "WAR", [jobs.GNB("0:10", "Heart of Corundum", all)]))).toEqual([[{ name: "note", value: "for the buster" }]]);
    const critical = settings(["target", "WAR"], ["critical", true]);
    expect(kept(carry("SCH", "SGE", [jobs.SCH("0:10", "Adloquium", critical)]))).toEqual([
      [{ name: "target", value: "WAR" }, { name: "critical", value: true }],
    ]);
    expect(kept(carry("PLD", "WAR", [jobs.PLD("0:10", "Divine Veil", settings(["activation", 5]))]))).toEqual([null]);
    expect(kept(carry("PLD", "WAR", [jobs.PLD("0:10", "Rampart")]))).toEqual([null]);
  });

  it("carries a slot's stand-ins by the recasts of the job, and the job's by those of the slot", () => {
    const r = carry("Tank", "GNB", [slots.Tank("0:10", "Short cooldown"), slots.Tank("0:20", "Ally mitigation"), slots.Tank("0:45", "Short cooldown")]);
    // both go to Heart of Corundum, which comes back every 25 s
    expect(carried(r)).toEqual(["00:10 Heart of Corundum", "00:45 Heart of Corundum"]);
    expect(left(r)).toEqual(["00:20 Ally mitigation doesNotFit"]);
    // Bloodwhetting every 25 s; the slot's stand-in as the slowest of its kind, 30 s
    const back = carry("WAR", "Tank", [jobs.WAR("0:10", "Bloodwhetting"), jobs.WAR("0:36", "Bloodwhetting"), jobs.WAR("1:05", "Bloodwhetting")]);
    expect(carried(back)).toEqual(["00:10 Short cooldown", "01:05 Short cooldown"]);
  });

  it("does not touch the uses it is given", () => {
    const { holders } = play(jobs.WAR("0:10", "Holmgang"));
    const before = Utils.clone(holders.itemUsages.getAll().map((u) => ({ id: u.id, at: u.offset, settings: u.settings })));
    carryUses(holders.itemUsages.getAll(), job("PLD"), pairs("WAR", "PLD"));
    expect(holders.itemUsages.getAll().map((u) => ({ id: u.id, at: u.offset, settings: u.settings }))).toEqual(before);
  });
});
