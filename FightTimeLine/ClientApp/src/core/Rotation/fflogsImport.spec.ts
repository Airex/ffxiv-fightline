import type { BaseEventFields, ProcessedReportFightsResponse } from "../FFLogs";
import { ROTATION_JOB_NAMES } from "./jobNames";
import { loadRotationJob } from "./jobs";
import { importRotation, RotationImportSource } from "./fflogsImport";
import { gcdTime, speedForGcd } from "./formulas";
import { POTION, RotationJob } from "./model";
import { simulate } from "./simulate";
import { cleanRotation } from "./storage";
import { DRK as A, exampleOf } from "./testing";

// the report's ids of the actors of the made-up pull
const PLAYER = 1;
const SCHOLAR = 2;
const ASTROLOGIAN = 3;
const DANCER = 4;
const DRAGOON = 5;
const OTHER = 6;
const BOSS = 50;
const ADD = 51;
const FIGHT = 7;
const START = 1_000_000;
const SPRINT = 3;
const MEDICATED = 1_000_049;

type Event = BaseEventFields & Record<string, unknown>;

/** An event of the pull `at` seconds after it starts, by the imported player unless `source` says. */
function event(type: string, at: number, ability: number, extra: Partial<Event> = {}, name = ""): Event {
  return {
    type,
    timestamp: START + Math.round(at * 1000),
    sourceID: PLAYER,
    targetID: BOSS,
    sourceIsFriendly: true,
    targetIsFriendly: false,
    ability: { guid: ability, name, type: 0, abilityIcon: "" },
    ...extra,
  } as Event;
}

const cast = (at: number, ability: number, extra: Partial<Event> = {}, name = "") => event("cast", at, ability, extra, name);
const begin = (at: number, ability: number) => event("begincast", at, ability);

/** A report with one pull of `seconds`, and a party: names are placeholders, no one's own. */
function report(seconds: number, options: { kill?: boolean; hp?: number; private?: boolean; player?: string } = {}): ProcessedReportFightsResponse & { private?: boolean } {
  const friend = (id: number, type: string, name: string) => ({ id, guid: 100 + id, name, type, fights: [{ id: FIGHT }] });
  return {
    title: "Report",
    owner: "",
    start: Date.UTC(2026, 11, 14, 20, 0, 0) - START,
    end: 0,
    zone: 1,
    lang: "en",
    processing: false,
    fights: [{
      id: FIGHT, boss: 101, name: "Test Boss", zoneID: 1, zoneName: "Zone", start_time: START, end_time: START + seconds * 1000,
      kill: options.kill ?? true, ...(options.hp !== undefined ? { bossPercentage: options.hp } : {}),
    }],
    friendlies: [
      friend(PLAYER, options.player ?? "DarkKnight", "Player One"),
      friend(SCHOLAR, "Scholar", "Player Two"),
      friend(ASTROLOGIAN, "Astrologian", "Player Three"),
      friend(DANCER, "Dancer", "Player Four"),
      friend(DRAGOON, "Dragoon", "Player Five"),
      friend(OTHER, "Warrior", "Player Six"),
    ],
    friendlyPets: [],
    enemies: [],
    enemyPets: [],
    phases: [],
    private: options.private ?? false,
  } as unknown as ProcessedReportFightsResponse & { private?: boolean };
}

describe("rotation import from an FFLogs log", () => {
  let job: RotationJob;
  const source = (events: Event[], extra: Partial<RotationImportSource> = {}): RotationImportSource => ({
    report: report(120), fight: FIGHT, player: PLAYER, events, job, ...extra,
  });

  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  describe("the steps", () => {
    it("keeps the order of the casts and holds each step to when it was pressed", () => {
      const result = importRotation(source([
        cast(0.62, A.hardSlash),
        cast(1.4, A.edge),
        // a cast with a cast time: pressed at its begincast, in the order of its cast
        begin(3.12, A.syphon),
        cast(4.6, A.syphon),
        cast(4.9, A.carve),
        cast(5.6, A.souleater),
      ]));
      expect(result.doc.steps).toEqual([
        { a: A.hardSlash, t: 0.62 }, { a: A.edge, t: 1.4 }, { a: A.syphon, t: 3.12 }, { a: A.carve, t: 4.9 }, { a: A.souleater, t: 5.6 },
      ]);
      expect(result.doc.loopStart).toBe(5);
      expect(result.steps).toBe(5);
    });

    it("makes no step of a cast that was begun and not finished", () => {
      const result = importRotation(source([cast(0.5, A.hardSlash), begin(3, A.unmend), begin(3.6, A.syphon), cast(4.2, A.syphon)]));
      expect(result.doc.steps).toEqual([{ a: A.hardSlash, t: 0.5 }, { a: A.syphon, t: 3.6 }]);
    });

    it("leaves out what the job's model does not have, and counts it by name", () => {
      const result = importRotation(source([
        cast(0.5, A.hardSlash), cast(1, SPRINT, {}, "Sprint"), cast(3, A.syphon), cast(40, SPRINT, {}, "Sprint"), cast(80, SPRINT, {}, "Sprint"), cast(90, 9999, {}, "Limit Break"),
      ]));
      expect(result.doc.steps.map((s) => s.a)).toEqual([A.hardSlash, A.syphon]);
      expect(result.skipped).toEqual([{ id: SPRINT, name: "Sprint", count: 3 }, { id: 9999, name: "Limit Break", count: 1 }]);
    });

    it("takes an id the model does not have for the model's action of the same name", () => {
      const result = importRotation(source([cast(0.5, 123456, {}, "Hard Slash")]));
      expect(result.doc.steps).toEqual([{ a: A.hardSlash, t: 0.5 }]);
      expect(result.skipped).toEqual([]);
    });

    it("finds the potion by its cast, or by the Medicated status it gives", () => {
      const potion = job.potions[0];
      const byCast = importRotation(source([cast(0.5, A.hardSlash), cast(10, 1_000_000 + potion.id), event("applybuff", 10.1, MEDICATED, { targetID: PLAYER })]));
      expect(byCast.doc.steps).toEqual([{ a: A.hardSlash, t: 0.5 }, { a: POTION, t: 10 }]);
      const byName = importRotation(source([cast(10, 4, {}, potion.name.en)]));
      expect(byName.doc.steps).toEqual([{ a: POTION, t: 10 }]);
      const byStatus = importRotation(source([cast(0.5, A.hardSlash), event("applybuff", 20, MEDICATED, { targetID: PLAYER }), cast(21, A.syphon)]));
      expect(byStatus.doc.steps).toEqual([{ a: A.hardSlash, t: 0.5 }, { a: POTION, t: 20 }, { a: A.syphon, t: 21 }]);
      const named = importRotation(source([event("applybuff", 20, 77, { targetID: PLAYER }, "Medicated")]));
      expect(named.doc.steps).toEqual([{ a: POTION, t: 20 }]);
      expect(byStatus.potionEstimated).toBe(false);
    });

    it("puts what came before the pull there, a precast at its begincast", () => {
      const result = importRotation(source([
        cast(-3, A.tbn), cast(-1.04, A.unmend), cast(-40, A.rampart),
        // a cast begun before the pull whose end the log has after it
        begin(-0.5, A.hardSlash), cast(0.2, A.hardSlash), cast(2.7, A.syphon),
      ]));
      expect(result.doc.prepull).toEqual([{ a: A.tbn, at: -3 }, { a: A.unmend, at: -1.04 }, { a: A.hardSlash, at: -0.5 }]);
      expect(result.doc.steps).toEqual([{ a: A.syphon, t: 2.7 }]);
    });

    it("puts a potion that was on the player at the pull where the job's opener drinks it, and says the time is a guess", () => {
      const info = event("combatantinfo", 0, 0, { auras: [{ ability: MEDICATED, name: "Medicated", icon: "", source: PLAYER, stacks: 1 }] });
      const result = importRotation(source([info, cast(0.5, A.hardSlash)]));
      const usual = job.def.openers[0].prepull.find((s) => s.a === POTION).at;
      expect(result.doc.prepull).toEqual([{ a: POTION, at: usual }]);
      expect(result.potionEstimated).toBe(true);
    });

    it("plays the casts as the steps of the job's model: the mudras of a ninjutsu hold it", async () => {
      const ninja = await loadRotationJob("NIN");
      const raiton = 2267;
      const result = importRotation({
        ...source([cast(10, 2259), cast(10.52, 2261), cast(11.1, raiton)]),
        report: report(120, { player: "Ninja" }), job: ninja,
      });
      expect(result.doc.steps).toEqual([{ a: raiton, t: 10 }]);
      expect(result.skipped).toEqual([]);
    });
  });

  describe("the settings", () => {
    it("lasts as long as the pull, within what a rotation can be", () => {
      expect(importRotation({ ...source([]), report: report(312.46) }).doc.settings.fight).toBe(312.5);
      expect(importRotation({ ...source([]), report: report(4) }).doc.settings.fight).toBe(10);
      expect(importRotation({ ...source([]), report: report(4000) }).doc.settings.fight).toBe(1800);
    });

    it("marks the time every enemy the player hit could not be targeted", () => {
      const down = [
        cast(1, A.hardSlash), event("targetabilityupdate", 100, 0, { sourceID: BOSS, targetID: undefined, targetable: 0 }),
        event("targetabilityupdate", 130, 0, { sourceID: BOSS, targetID: undefined, targetable: 1 }),
        event("targetabilityupdate", 200, 0, { sourceID: BOSS, targetID: undefined, targetable: 0 }),
      ];
      expect(importRotation({ ...source(down), report: report(240) }).doc.settings.downtime).toEqual([[100, 130], [200, 240]]);
      // an add the player hit that can always be targeted: no time without a target
      expect(importRotation({ ...source([...down, cast(2, A.edge, { targetID: ADD })]), report: report(240) }).doc.settings.downtime).toEqual([]);
      expect(importRotation(source([cast(1, A.hardSlash)])).doc.settings.downtime).toEqual([]);
    });

    it("takes the stats of the player who logged, but the weapon's damage", () => {
      const info = event("combatantinfo", 0, 0, {
        auras: [], strength: 5000, dexterity: 400, determination: 2400, criticalHit: 3100, directHit: 1500, skillSpeed: 650, spellSpeed: 420, tenacity: 900,
      });
      const result = importRotation(source([info, cast(0.5, A.hardSlash)]));
      expect(result.doc.settings.stats).toEqual({
        weaponDamage: job.def.defaultStats.weaponDamage, mainStat: 5000, determination: 2400, criticalHit: 3100, directHit: 1500, speed: 650, tenacity: 900,
      });
      expect(result.statsFromLog).toBe(true);
      expect(result.speedEstimated).toBe(false);
    });

    it("works the speed out from the time between weaponskills when the log has no stats", () => {
      const casts: Event[] = [event("combatantinfo", 0, 0, { auras: [] })];
      const combo = [A.hardSlash, A.syphon, A.souleater];
      for (let i = 0; i < 12; i++) {
        casts.push(cast(0.3 + i * 2.45, combo[i % 3]));
        if (i % 2) {
          casts.push(cast(0.3 + i * 2.45 + 0.7, A.edge));
        }
      }
      const result = importRotation(source(casts));
      expect(result.statsFromLog).toBe(false);
      expect(result.speedEstimated).toBe(true);
      expect(result.doc.settings.stats.speed).toBe(speedForGcd(2.45));
      expect(gcdTime(2.5, result.doc.settings.stats.speed)).toBe(2.45);
      // too few weaponskills to tell: the job's speed
      const few = importRotation(source([cast(0.3, A.hardSlash), cast(2.75, A.syphon)]));
      expect(few.speedEstimated).toBe(false);
      expect(few.doc.settings.stats.speed).toBe(job.def.defaultStats.speed);
    });

    it("sets the party's buffs from the other players' uses of them", () => {
      const chain = 7436;
      const result = importRotation({
        ...source([
          cast(0.5, A.hardSlash),
          // Chain Stratagem: on time, then 7 s late, then 5 s before its rhythm
          cast(8, chain, { sourceID: SCHOLAR, targetID: BOSS }), cast(128, chain, { sourceID: SCHOLAR }), cast(255, chain, { sourceID: SCHOLAR }),
          cast(370, chain, { sourceID: SCHOLAR }),
          // a card for the player, and one for someone else
          cast(4, 37023, { sourceID: ASTROLOGIAN, targetID: PLAYER, targetIsFriendly: true }),
          cast(64, 37023, { sourceID: ASTROLOGIAN, targetID: OTHER, targetIsFriendly: true }),
          // the dancer's partner is the player: Devilment is for them
          cast(-10, 16006, { sourceID: DANCER, targetID: PLAYER, targetIsFriendly: true }),
          cast(7.2, 16011, { sourceID: DANCER, targetID: DANCER, targetIsFriendly: true }),
          cast(127.2, 16011, { sourceID: DANCER, targetID: DANCER, targetIsFriendly: true }),
        ]),
        report: report(480),
      });
      const party = result.doc.settings.party;
      expect(party.find((b) => b.buff === "SCH.chain")).toEqual({ buff: "SCH.chain", first: 8, delays: [0, 0, 7, 0] });
      expect(party.find((b) => b.buff === "AST.balance")).toEqual({ buff: "AST.balance", first: 4 });
      expect(party.find((b) => b.buff === "DNC.devilment")).toEqual({ buff: "DNC.devilment", first: 7.2 });
      // a job of the pull whose buff no one used: off; a job that was not there: left out
      expect(party.find((b) => b.buff === "DRG.litany")).toEqual({ buff: "DRG.litany", first: 5.6, off: true });
      expect(party.find((b) => b.buff === "BRD.voice")).toBeUndefined();
      expect(result.buffs).toEqual([
        { key: "SCH.chain", uses: 4, early: 1 }, { key: "DNC.devilment", uses: 2, early: 0 }, { key: "AST.balance", uses: 1, early: 0 },
      ]);
    });

    it("leaves a dancer's buffs off when the player was not the partner, and takes the player who used a buff most", () => {
      const result = importRotation({
        ...source([
          cast(-10, 16006, { sourceID: DANCER, targetID: OTHER }),
          cast(7.2, 16011, { sourceID: DANCER }),
          cast(8, 7436, { sourceID: SCHOLAR }),
          cast(10, 7436, { sourceID: OTHER }), cast(130, 7436, { sourceID: OTHER }),
        ]),
        report: report(240),
      });
      expect(result.doc.settings.party.find((b) => b.buff === "DNC.devilment").off).toBe(true);
      expect(result.doc.settings.party.find((b) => b.buff === "SCH.chain")).toEqual({ buff: "SCH.chain", first: 10 });
    });

    it("leaves the buffs the player's own job gives to the job's model", async () => {
      const scholar = await loadRotationJob("SCH");
      const result = importRotation({
        ...source([cast(8, 7436, { sourceID: OTHER })]),
        report: report(120, { player: "Scholar" }), job: scholar,
      });
      expect(result.doc.settings.party.some((b) => b.buff === "SCH.chain")).toBe(false);
    });
  });

  describe("the rotation", () => {
    it("is named by the boss, the outcome and the day, never by the character", () => {
      expect(importRotation(source([])).doc.name).toBe("Test Boss · Kill · 2026-12-14");
      const wipe = importRotation({ ...source([]), report: report(120, { kill: false, hp: 4567 }), words: { kill: "Sieg", wipe: "Wipe" } });
      expect(wipe.doc.name).toBe("Test Boss · Wipe 45.6% · 2026-12-14");
      expect(JSON.stringify(wipe.doc)).not.toContain("Player");
    });

    it("says whether the report is public, and keeps that with the rotation", () => {
      const hidden = importRotation({ ...source([]), report: report(120, { private: true }) });
      expect(hidden.privateReport).toBe(true);
      expect(hidden.doc.fromPrivateReport).toBe(true);
      const open = importRotation(source([]));
      expect(open.privateReport).toBe(false);
      expect(open.doc.fromPrivateReport).toBeUndefined();
    });

    it("is a rotation as storage keeps it", () => {
      const result = importRotation({
        ...source([
          cast(-1, A.unmend), cast(0.512, A.hardSlash), cast(1.2, A.edge), cast(3.01, A.syphon), cast(8, 7436, { sourceID: SCHOLAR }),
          event("targetabilityupdate", 60, 0, { sourceID: BOSS, targetable: 0 }), event("targetabilityupdate", 70, 0, { sourceID: BOSS, targetable: 1 }),
        ]),
        report: report(200, { private: true }),
      });
      expect(cleanRotation(JSON.parse(JSON.stringify(result.doc)), job)).toEqual(result.doc);
    });

    it("does not find a pull the report does not have", () => {
      expect(() => importRotation({ ...source([]), fight: 99 })).toThrow();
    });
  });

  // A log made of each job's usual opener, every step at the time the simulation plays it: the
  // import gives the opener back, and it plays as well as the opener does.
  describe.each(ROTATION_JOB_NAMES as string[])("a log of %s's opener", (code) => {
    it("comes back as the opener", async () => {
      const own = await loadRotationJob(code);
      // played a little faster than the job's usual speed: the import finds that speed again
      const haste = own.def.haste || 0;
      const base = exampleOf(own);
      const opener = { ...base, settings: { ...base.settings, stats: { ...base.settings.stats, speed: speedForGcd(Math.round((gcdTime(2.5, base.settings.stats.speed, haste) - 0.05) * 100) / 100, haste) } } };
      const gcd = gcdTime(2.5, opener.settings.stats.speed, haste);
      const played = simulate(own, opener);
      const events: Event[] = [];
      for (const placed of played.placed) {
        if (!placed.action || placed.pass > 0) {
          continue;
        }
        const action = placed.action;
        const id = action.id === POTION ? 1_000_000 + own.potions[0].id : action.id;
        if (action.spec.recastOf && action.fixed && code === "NIN") {
          // the mudras, then the ninjutsu as it lands
          events.push(cast(placed.at, 2259), cast(placed.at + 0.5, 2261));
          events.push(cast(placed.at + placed.cast, id));
        } else if (code === "DNC" && (action.id === 15997 || action.id === 15998)) {
          // a dance and its steps
          events.push(cast(placed.at, id));
          const steps = action.id === 15997 ? 2 : 4;
          for (let i = 0; i < steps; i++) {
            events.push(cast(placed.at + 1.5 + i, 15999 + i));
          }
        } else if (placed.cast > 0) {
          events.push(begin(placed.at, id), cast(placed.at + placed.cast, id));
        } else {
          events.push(cast(placed.at, id));
        }
      }
      const result = importRotation({
        report: report(Math.ceil(played.end) + 5, { player: Object.keys(PLAYER_TYPES).find((t) => PLAYER_TYPES[t] === code) }),
        fight: FIGHT, player: PLAYER, events, job: own,
      });
      const ids = (part: "prepull" | "main") => played.placed.filter((p) => p.pass === 0 && (p.part === "prepull") === (part === "prepull") && p.action).map((p) => p.action.id);
      expect(result.doc.prepull.map((s) => s.a)).toEqual(ids("prepull"));
      expect(result.doc.steps.map((s) => s.a)).toEqual(ids("main"));
      expect(result.skipped).toEqual([]);
      const again = simulate(own, result.doc);
      expect(again.errors).toBeLessThanOrEqual(played.errors);
      if (result.speedEstimated) {
        expect(gcdTime(2.5, result.doc.settings.stats.speed, haste)).toBe(gcd);
      }
    });
  });
});

const PLAYER_TYPES: Record<string, string> = {
  Paladin: "PLD", Warrior: "WAR", DarkKnight: "DRK", Gunbreaker: "GNB", WhiteMage: "WHM", Scholar: "SCH", Astrologian: "AST",
  Sage: "SGE", Monk: "MNK", Dragoon: "DRG", Ninja: "NIN", Samurai: "SAM", Reaper: "RPR", Viper: "VPR", Bard: "BRD",
  Machinist: "MCH", Dancer: "DNC", BlackMage: "BLM", Summoner: "SMN", RedMage: "RDM", Pictomancer: "PCT",
};
