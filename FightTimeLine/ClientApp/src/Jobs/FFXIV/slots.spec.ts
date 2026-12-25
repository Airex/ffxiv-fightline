import Effects from "../../core/Defensives/effects";
import { isLevelInRange } from "../../core/Defensives/functions";
import type { BaseEventFields } from "../../core/FFLogs";
import { AbilityType, IAbility, IAbilityEffect, IJob, Role, SupportedLanguages } from "../../core/Models";
import { AllowOverlapStrategy, BaseOverlapStrategy } from "../../core/Overlap";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";
import { protectionOf, SLOTS, STAND_INS, weakestFirst } from "./slots";

const registry = new FFXIVJobRegistryService();
const LEVELS = [100, 90, 80, 70];
const standInsOf = (slot: IJob) => Object.values(slot.abilities).filter((a) => a.standIn);
const groupsOf = (a: IAbility): readonly string[] => (typeof a.counterpart === "string" ? [a.counterpart] : a.counterpart || []);

afterEach(() => registry.setLevel(100));

describe("the role slots", () => {
  it("have the role actions of their jobs, and a stand-in for each kind of ability all of them have", () => {
    const names = Object.fromEntries(registry.getSlots().map((s) => [s.name, Object.keys(s.abilities).sort()]));
    expect(names).toEqual({
      Tank: [
        "Ally mitigation", "Invulnerability", "Major cooldown", "Medicine", "Party mitigation", "Provoke", "Rampart", "Reprisal",
        "Second cooldown", "Shirk", "Short cooldown",
      ],
      "Pure healer": [
        "Ally mitigation", "Ally shield", "Lucid Dreaming", "Major healing cooldown", "Major party mitigation", "Medicine",
        "Party mitigation", "Surecast", "Swiftcast",
      ],
      "Barrier healer": [
        "Ally mitigation", "Ally shield", "Lucid Dreaming", "Major healing cooldown", "Major party mitigation", "Medicine",
        "Party mitigation", "Party shield", "Surecast", "Swiftcast",
      ],
      Melee: ["Feint", "Medicine"],
      Ranged: ["Medicine", "Party mitigation"],
      Caster: ["Addle", "Lucid Dreaming", "Medicine", "Surecast", "Swiftcast"],
    });
  });

  it("have no ability that can be ended by hand, though what some are counted as can", () => {
    const counted = registry.getSlots().flatMap((s) => standInsOf(s).map((a) => a.standIn.countedAs));
    expect(counted.map((c) => c?.ability)).toEqual(expect.arrayContaining(["Collective Unconscious"]));
    for (const slot of registry.getSlots()) {
      for (const a of Object.values(slot.abilities)) {
        expect(a.settings.map((s) => s.name), a.name).not.toContain("endsAfter");
        expect(a.settings.map((s) => s.name), a.name).toContain("note");
      }
    }
  });

  it("have the same abilities at every level, so that a saved use is always of one there is", () => {
    const names = () => registry.getSlots().map((s) => Object.keys(s.abilities).sort());
    const at100 = names();
    for (const level of [50, 60, ...LEVELS]) {
      registry.setLevel(level);
      expect(names()).toEqual(at100);
    }
  });

  it("stand for the jobs of their role, each job by one slot", () => {
    expect(SLOTS.flatMap((s) => s.jobs).sort()).toEqual(registry.getJobs().map((j) => j.name).sort());
    for (const slot of registry.getSlots()) {
      expect(slot.slot.jobs.map((name) => registry.getJob(name).role)).toEqual(slot.slot.jobs.map(() => slot.role));
      expect(Object.values(SupportedLanguages).every((l) => slot.translation[l] && slot.fullNameTranslation[l])).toBe(true);
      expect([slot.pets, slot.stances, slot.traits]).toEqual([undefined, undefined, undefined]);
    }
    expect(registry.getJob("Barrier healer").role).toBe(Role.Healer);
  });

  it("take the role actions as the jobs have them at the level", () => {
    for (const level of LEVELS) {
      registry.setLevel(level);
      for (const slot of registry.getSlots()) {
        const first = registry.getJob(slot.slot.jobs[0]);
        Object.values(slot.abilities).filter((a) => !a.standIn).forEach((a) => expect(a).toEqual(first.abilities[a.name]));
      }
    }
    expect(groupsOf(registry.getAbilityForJob("Melee", "Feint"))).toEqual(["dps.roleMit", "dps.partyMit"]);
  });
});

describe("the stand-ins", () => {
  const longest = (a: IAbility) => Math.max(0, ...(a.statuses || []).map((s) => s.duration));
  // the counted as, the recast and the charges of each; "-" before the name: not there at the level yet.
  // A change of the job data that changes a line here changes what plans with slots count
  const TABLE: Record<number, Record<string, Record<string, string>>> = {
    100: {
      Tank: {
        "Major cooldown": "WAR Damnation 120", "Short cooldown": "WAR Bloodwhetting 30", "Second cooldown": "DRK Dark Mind 90",
        Invulnerability: "PLD Hallowed Ground 420", "Party mitigation": "DRK Dark Missionary 90", "Ally mitigation": "DRK Oblation 60",
      },
      "Pure healer": {
        "Major party mitigation": "AST Neutral Sect 120", "Party mitigation": "AST Collective Unconscious 60", "Ally mitigation": "AST Exaltation 60",
        "Ally shield": "AST Celestial Intersection 30 2x30", "Major healing cooldown": "AST Macrocosmos 180",
      },
      "Barrier healer": {
        "Major party mitigation": "SCH Expedient 120", "Party mitigation": "SGE Kerachole 30", "Ally mitigation": "SCH Protraction 60",
        "Party shield": "SCH Concitation 30", "Ally shield": "SCH Adloquium 30", "Major healing cooldown": "SCH Seraphism 180",
      },
      Ranged: { "Party mitigation": "DNC Shield Samba 90" },
    },
    90: {
      Tank: {
        "Major cooldown": "GNB Nebula 120", "Short cooldown": "WAR Bloodwhetting 30", "Second cooldown": "DRK Dark Mind 90",
        Invulnerability: "PLD Hallowed Ground 420", "Party mitigation": "DRK Dark Missionary 90", "Ally mitigation": "DRK Oblation 60",
      },
      "Pure healer": {
        "Major party mitigation": "AST Neutral Sect 120", "Party mitigation": "AST Collective Unconscious 60", "Ally mitigation": "AST Exaltation 60",
        "Ally shield": "AST Celestial Intersection 30 2x30", "Major healing cooldown": "AST Macrocosmos 180",
      },
      "Barrier healer": {
        "Major party mitigation": "SCH Expedient 120", "Party mitigation": "SGE Kerachole 30", "Ally mitigation": "SCH Protraction 60",
        "Party shield": "SGE Eukrasian Prognosis 30", "Ally shield": "SCH Adloquium 30", "Major healing cooldown": "- none 180",
      },
      Ranged: { "Party mitigation": "DNC Shield Samba 90" },
    },
    80: {
      Tank: {
        "Major cooldown": "GNB Nebula 120", "Short cooldown": "WAR Raw Intuition 30", "Second cooldown": "DRK Dark Mind 90",
        Invulnerability: "PLD Hallowed Ground 420", "Party mitigation": "DRK Dark Missionary 90", "Ally mitigation": "- PLD Intervention 25",
      },
      "Pure healer": {
        "Major party mitigation": "AST Neutral Sect 120", "Party mitigation": "AST Collective Unconscious 60", "Ally mitigation": "- none 60",
        "Ally shield": "AST Celestial Intersection 30", "Major healing cooldown": "- none 180",
      },
      "Barrier healer": {
        "Major party mitigation": "- SGE Holos 120", "Party mitigation": "SGE Kerachole 30", "Ally mitigation": "- SGE Taurochole 45",
        "Party shield": "SGE Eukrasian Prognosis 30", "Ally shield": "SCH Adloquium 30", "Major healing cooldown": "- none 180",
      },
      Ranged: { "Party mitigation": "DNC Shield Samba 120" },
    },
    70: {
      Tank: {
        "Major cooldown": "GNB Nebula 120", "Short cooldown": "WAR Raw Intuition 30", "Second cooldown": "DRK Dark Mind 90",
        Invulnerability: "PLD Hallowed Ground 420", "Party mitigation": "DRK Dark Missionary 90", "Ally mitigation": "- PLD Intervention 25",
      },
      "Pure healer": {
        "Major party mitigation": "- none 120", "Party mitigation": "AST Collective Unconscious 60", "Ally mitigation": "- none 60",
        "Ally shield": "- WHM Divine Benison 30", "Major healing cooldown": "- none 180",
      },
      "Barrier healer": {
        "Major party mitigation": "- none 120", "Party mitigation": "SGE Kerachole 30", "Ally mitigation": "- SGE Taurochole 45",
        "Party shield": "SGE Eukrasian Prognosis 30", "Ally shield": "SCH Adloquium 30", "Major healing cooldown": "- none 180",
      },
      Ranged: { "Party mitigation": "DNC Shield Samba 120" },
    },
  };

  it.each(LEVELS)("are counted as the weakest, with the longest recast, at level %i", (level) => {
    registry.setLevel(level);
    const line = (a: IAbility) =>
      [
        isLevelInRange([a.levelAcquired, a.levelRemoved], level) ? "" : "-",
        a.standIn.countedAs ? `${a.standIn.countedAs.job} ${a.standIn.countedAs.ability}` : "none",
        a.cooldown,
        a.charges ? `${a.charges.count}x${a.charges.cooldown}` : "",
      ].join(" ").trim();
    const found = Object.fromEntries(
      registry.getSlots().filter((s) => standInsOf(s).length).map((s) => [s.name, Object.fromEntries(standInsOf(s).map((a) => [a.name, line(a)]))])
    );
    expect(found).toEqual(TABLE[level]);
  });

  it.each(LEVELS)("have no member that protects less, takes longer or ends earlier at level %i, and take what it does from the weakest", (level) => {
    registry.setLevel(level);
    for (const slot of registry.getSlots()) {
      for (const a of standInsOf(slot)) {
        const members = a.standIn.for.map((f) => ({ job: f.job, ability: registry.getAbilityForJob(f.job, f.ability) }));
        const counted = a.standIn.countedAs && registry.getAbilityForJob(a.standIn.countedAs.job, a.standIn.countedAs.ability);
        members.forEach(({ ability }) => {
          expect(protectionOf(ability)).toBeGreaterThanOrEqual(protectionOf(counted));
          expect(a.cooldown).toBeGreaterThanOrEqual(ability.charges?.cooldown ?? ability.cooldown);
          expect(longest(ability)).toBeGreaterThanOrEqual(longest(a));
          expect(groupsOf(ability)).toContain(a.standIn.group);
        });
        if (counted) {
          expect(protectionOf(a)).toBe(protectionOf(counted));
          // the same statuses, some of them cut short
          expect(a.statuses.map((s) => ({ ...s, duration: 0 }))).toEqual((counted.statuses || []).map((s) => ({ ...s, duration: 0 })));
          expect([a.abilityType, a.potency, a.gcd, a.invuln, a.bossDebuff, a.requiresBossTarget]).toEqual([
            counted.abilityType, counted.potency, counted.gcd, counted.invuln, counted.bossDebuff, counted.requiresBossTarget,
          ]);
          // a stand-in cannot be ended by hand, whatever it is counted as
          expect(a.settings.map((s) => s.name)).toEqual(counted.settings.map((s) => s.name).filter((n) => n !== "endsAfter"));
          expect(a.overlapStrategy).toBeInstanceOf(counted.gcd ? AllowOverlapStrategy : BaseOverlapStrategy);
        } else {
          expect([a.statuses, a.standIn.for]).toEqual([[], []]);
          expect(a.abilityType).toBeTruthy();
        }
      }
    }
  });

  it("last only as long as the member that ends first", () => {
    const lasts = (slot: string, name: string) => registry.getAbilityForJob(slot, name).statuses.map((s) => s.duration).sort((a, b) => b - a);
    // Bloodwhetting's 20, 8 and 4 s, as long as The Blackest Night's 7
    expect(lasts("Tank", "Short cooldown")).toEqual([7, 7, 4]);
    // Oblation's 10 s, as long as the 8 of the others
    expect(lasts("Tank", "Ally mitigation")).toEqual([8]);
    expect(lasts("Tank", "Second cooldown")).toEqual([10]);
    expect(lasts("Tank", "Party mitigation")).toEqual([15]);
    // Celestial Intersection's 30 s, as long as Divine Benison's 15
    expect(lasts("Pure healer", "Ally shield")).toEqual([15]);
    expect(lasts("Barrier healer", "Ally mitigation")).toEqual([10]);
    registry.setLevel(80);
    expect(lasts("Tank", "Short cooldown")).toEqual([6]);
  });

  it("leave the statuses of the jobs as they are", () => {
    const durations = () =>
      registry.getJobs().map((j) => Object.values(j.abilities).map((a) => [a.name, (a.statuses || []).map((s) => s.duration).sort((x, y) => x - y)]));
    const own = new Set(registry.getJobs().flatMap((j) => Object.values(j.abilities)).flatMap((a) => a.statuses || []));
    const before = durations();
    for (const level of [70, 100]) {
      registry.setLevel(level);
      for (const a of registry.getSlots().flatMap(standInsOf)) {
        a.statuses.forEach((s) => expect(own.has(s)).toBe(false));
      }
    }
    expect(durations()).toEqual(before);
    const of = (job: string, ability: string) => registry.getAbilityForJob(job, ability).statuses.map((s) => s.duration).sort((x, y) => x - y);
    expect([of("WAR", "Bloodwhetting"), of("DRK", "Oblation"), of("AST", "Celestial Intersection")]).toEqual([[4, 8, 20], [10], [30]]);
  });

  it("come with the level all jobs of the slot have one", () => {
    const from = (slot: string, name: string) => registry.getAbilityForJob(slot, name).levelAcquired;
    expect(from("Tank", "Ally mitigation")).toBe(82);
    expect(from("Tank", "Short cooldown")).toBe(70);
    expect(from("Barrier healer", "Major healing cooldown")).toBe(100);
    expect(from("Ranged", "Party mitigation")).toBe(62);
    for (const level of [...LEVELS, 82, 86]) {
      registry.setLevel(level);
      for (const slot of registry.getSlots()) {
        for (const a of standInsOf(slot).filter((s) => s.levelAcquired <= level)) {
          expect([level, a.name, a.standIn.for.map((f) => f.job)]).toEqual([level, a.name, [...slot.slot.jobs]]);
        }
      }
    }
  });

  it("are none for a kind only some of the jobs have", () => {
    const groups = (slot: string) => standInsOf(registry.getJob(slot)).map((a) => a.standIn.group);
    expect(groups("Tank")).not.toContain("tank.heal");
    expect(groups("Barrier healer")).not.toContain("healer.singleShield");
    expect(groups("Pure healer")).not.toContain("healer.gcdPartyShield");
    expect(STAND_INS["tank.heal"]).toBeUndefined();
  });

  it("have names of their own in a slot, in every language, and none a role action has", () => {
    for (const slot of registry.getSlots()) {
      for (const language of Object.values(SupportedLanguages)) {
        const names = Object.values(slot.abilities).map((a) => a.translation[language]);
        expect(names.filter((n, i) => !n || names.indexOf(n) !== i)).toEqual([]);
      }
    }
  });

  it("are found in no log, and have no id, note or follow-up of an ability", () => {
    for (const slot of registry.getSlots()) {
      for (const a of standInsOf(slot)) {
        expect([a.xivDbId, a.formerNames, a.source, a.note, a.followUp, a.relatedAbilities]).toEqual(Array(6).fill(undefined));
        expect(a.detectStrategy.deps).toEqual({ abilities: [], buffs: [] });
        for (const type of ["cast", "applybuff", "removebuff"]) {
          const event = { type, timestamp: 1, sourceID: 1, targetID: 1, ability: { guid: NaN, name: a.name } } as unknown as BaseEventFields;
          expect(a.detectStrategy.process(event)).toBeNull();
        }
      }
    }
  });

  it("stand for their group first, then the others all members have", () => {
    expect(groupsOf(registry.getAbilityForJob("Ranged", "Party mitigation"))).toEqual(["ranged.party", "dps.partyMit"]);
    // Heart of Corundum is in both of these groups, the other tanks' abilities are not
    expect(groupsOf(registry.getAbilityForJob("Tank", "Short cooldown"))).toEqual(["tank.short"]);
    expect(groupsOf(registry.getAbilityForJob("Tank", "Ally mitigation"))).toEqual(["tank.ally"]);
  });

  it("can be used on another player where the ability they are counted as can", () => {
    const targeted = (slot: string, name: string) => registry.getAbilityForJob(slot, name).settings.some((s) => s.name === "target");
    expect(targeted("Tank", "Ally mitigation")).toBe(true);
    expect(targeted("Barrier healer", "Ally shield")).toBe(true);
    expect(targeted("Tank", "Party mitigation")).toBe(false);
    // counted as Celestial Intersection from 74, as Divine Benison below: both are put on a party member
    expect(targeted("AST", "Celestial Intersection")).toBe(true);
    for (const level of [100, 90, 80, 70]) {
      registry.setLevel(level);
      expect([level, targeted("Pure healer", "Ally shield")]).toEqual([level, true]);
    }
  });
});

describe("the weakest of a kind", () => {
  const score = (job: string, ability: string) => protectionOf(registry.getAbilityForJob(job, ability));

  it("is judged by mitigation against the damage type it does least against, shields and more max HP", () => {
    // 10% against magic, 5% against physical
    expect(score("DRK", "Dark Missionary")).toBe(5);
    // two of 15% at once
    expect(score("PLD", "Holy Sheltron")).toBeCloseTo(27.75, 6);
    expect(score("DRK", "The Blackest Night")).toBe(25);
    // 40% and 20% more HP, worth a sixth
    expect(score("GNB", "Great Nebula")).toBeCloseTo(40 + 100 / 6, 5);
    // 40%, and a shield of a heal of 1000 potency
    expect(score("PLD", "Guardian")).toBe(50);
    expect(score("AST", "Macrocosmos")).toBe(0);
  });

  const withStatuses = (name: string, statuses: IAbility["statuses"], more: Partial<IAbility> = {}) =>
    ({ job: name, ability: { name, cooldown: 1, levelAcquired: 1, abilityType: AbilityType.SelfDefense, statuses, ...more } as IAbility });
  const order = (...members: ReturnType<typeof withStatuses>[]) => members.sort(weakestFirst).map((m) => m.ability.name);

  it("counts a shield that is a share of a heal by the potency of the heal", () => {
    expect([score("WHM", "Divine Benison"), score("AST", "Celestial Intersection")]).toEqual([5, 4]);
    // the potency of the effect, else of its status, else of the ability, as the calculation takes it
    const shield = () => Effects.shieldFromHeal.solo(150);
    const of = (statuses: IAbility["statuses"], more?: Partial<IAbility>) => protectionOf(withStatuses("a", statuses, more).ability);
    expect(of([{ duration: 10, effects: [shield()] }], { potency: 200 })).toBe(3);
    expect(of([{ duration: 10, potency: 400, effects: [shield()] }], { potency: 200 })).toBe(6);
    expect(of([{ duration: 10, potency: 400, effects: [Object.assign(shield(), { potency: 600 })] }], { potency: 200 })).toBe(9);
    // without one it only decides between equals
    expect(of([{ duration: 10, effects: [shield()] }])).toBe(1.5);
  });

  it("is of two alike the one that raises healing less, done or received", () => {
    const heals = (name: string, effect: IAbilityEffect, duration = 20) => withStatuses(name, [{ duration, effects: [effect] }]);
    expect(order(heals("a", Effects.healingIncrease.self(20)), withStatuses("b", [{ duration: 30 }]))).toEqual(["b", "a"]);
    expect(order(heals("a", Effects.incomingHealingIncrease.solo(20), 5), heals("b", Effects.healingIncrease.party(10)))).toEqual(["b", "a"]);
    // what protects more is not weaker for it
    expect(order(heals("a", Effects.mitigation.solo(1)), heals("b", Effects.healingIncrease.self(20)))).toEqual(["b", "a"]);
  });

  it("is then the one that ends first, then the first by name", () => {
    const made = (name: string, ...durations: number[]) => withStatuses(name, durations.map((duration) => ({ duration })));
    expect(order(made("a", 20), made("b", 10))).toEqual(["b", "a"]);
    expect(order(made("b", 10), made("a", 10))).toEqual(["a", "b"]);
    // drawing an ability sorts its statuses: the order they are in does not count
    expect(order(made("a", 20, 4), made("b", 10, 8))).toEqual(["a", "b"]);
  });
});
