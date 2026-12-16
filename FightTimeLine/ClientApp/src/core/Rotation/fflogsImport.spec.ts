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
const AUTO_ATTACK = 7;
const AUTO_SHOT = 8;

/** FFLogs's id of the cast of a potion, the item `item`: 33,554,432 + its id, and 1,000,000 more for high quality. */
const potionCast = (item: number, hq = true) => 33_554_432 + (hq ? 1_000_000 : 0) + item;

type Event = BaseEventFields & Record<string, unknown>;

/** The steps as the import makes them: each one the log's. */
const fromLog = <T extends object>(steps: T[]) => steps.map((s) => ({ ...s, log: true }));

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
      expect(result.doc.steps).toEqual(fromLog([
        { a: A.hardSlash, t: 0.62 }, { a: A.edge, t: 1.4 }, { a: A.syphon, t: 3.12 }, { a: A.carve, t: 4.9 }, { a: A.souleater, t: 5.6 },
      ]));
      expect(result.doc.loopStart).toBe(5);
      expect(result.steps).toBe(5);
    });

    it("makes no step of a cast that was begun and not finished", () => {
      const result = importRotation(source([cast(0.5, A.hardSlash), begin(3, A.unmend), begin(3.6, A.syphon), cast(4.2, A.syphon)]));
      expect(result.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }, { a: A.syphon, t: 3.6 }]));
    });

    it("leaves out what the job's model does not have, and counts it by name", () => {
      const result = importRotation(source([
        cast(0.5, A.hardSlash), cast(1, SPRINT, {}, "Sprint"), cast(3, A.syphon), cast(40, SPRINT, {}, "Sprint"), cast(80, SPRINT, {}, "Sprint"), cast(90, 9999, {}, "Limit Break"),
      ]));
      expect(result.doc.steps.map((s) => s.a)).toEqual([A.hardSlash, A.syphon]);
      expect(result.skipped).toEqual([{ id: SPRINT, name: "Sprint", count: 3 }, { id: 9999, name: "Limit Break", count: 1 }]);
    });

    it("leaves out the auto-attacks without counting them", () => {
      const result = importRotation(source([
        cast(0.3, AUTO_ATTACK, {}, "Attack"), cast(0.5, A.hardSlash), cast(2.9, AUTO_ATTACK, {}, "Attack"), cast(3, A.syphon), cast(5.4, AUTO_SHOT, {}, "Shot"),
      ]));
      expect(result.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }, { a: A.syphon, t: 3 }]));
      expect(result.skipped).toEqual([]);
    });

    it("takes an id the model does not have for the model's action of the same name", () => {
      const result = importRotation(source([cast(0.5, 123456, {}, "Hard Slash")]));
      expect(result.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }]));
      expect(result.skipped).toEqual([]);
    });

    it("makes one step of a press the log has twice, the second time by another id of the same name", () => {
      // Star Prism, Pneuma, Quadruple Technical Finish: a second cast of another id, 0.5 to 1.3 s after
      const result = importRotation(source([cast(0.5, A.hardSlash), cast(1.3, 123456, {}, "Hard Slash"), cast(3, A.syphon)]));
      expect(result.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }, { a: A.syphon, t: 3 }]));
      expect(result.skipped).toEqual([]);
      // later than 1.5 s, or after a cast by an id the model does not have: a press of its own, taken by its name
      const later = importRotation(source([cast(0.5, A.hardSlash), cast(2.1, 123456, {}, "Hard Slash")]));
      expect(later.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }, { a: A.hardSlash, t: 2.1 }]));
      const byName = importRotation(source([cast(0.5, 123456, {}, "Hard Slash"), cast(1.3, 123457, {}, "Hard Slash")]));
      expect(byName.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }, { a: A.hardSlash, t: 1.3 }]));
    });

    it("makes no step of Horoscope's second press, nor counts it as left out, however late it comes", async () => {
      const astrologian = await loadRotationJob("AST");
      const [horoscope, second, fallMalefic] = [16557, 16558, 25871];
      // 16558 is a heal the model leaves out: by its name it would be taken for Horoscope
      expect(astrologian.byId.has(second)).toBe(false);
      expect(astrologian.byId.get(horoscope).name.en).toBe("Horoscope");
      const result = importRotation({
        ...source([cast(0.5, fallMalefic), cast(1.2, horoscope, {}, "Horoscope"), cast(3, fallMalefic), cast(9.4, second, {}, "Horoscope"), cast(10.5, fallMalefic)]),
        report: report(120, { player: "Astrologian" }), job: astrologian,
      });
      // (the first Fall Malefic, whose end came before its cast time could run, is cast before the pull)
      expect([...result.doc.prepull, ...result.doc.steps].map((s) => s.a)).toEqual([fallMalefic, horoscope, fallMalefic, fallMalefic]);
      expect(result.skipped).toEqual([]);
    });

    it("finds the potion by its cast, or by the Medicated status it gives", () => {
      const potion = job.potions[0];
      // Medicated comes about 0.6 s after the cast: the step is held to the cast
      const byCast = importRotation(source([cast(0.5, A.hardSlash), cast(10, potionCast(potion.id)), event("applybuff", 10.6, MEDICATED, { targetID: PLAYER })]));
      expect(byCast.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }, { a: POTION, t: 10 }]));
      expect(byCast.skipped).toEqual([]);
      const normal = importRotation(source([cast(10, potionCast(potion.id, false)), event("applybuff", 10.6, MEDICATED, { targetID: PLAYER })]));
      expect(normal.doc.steps).toEqual(fromLog([{ a: POTION, t: 10 }]));
      // a potion of another main stat, drunk by mistake, is the potion still
      const intelligence = 49237;
      expect(job.potions.some((p) => p.id === intelligence)).toBe(false);
      const other = importRotation(source([cast(10, potionCast(intelligence))]));
      expect(other.doc.steps).toEqual(fromLog([{ a: POTION, t: 10 }]));
      expect(other.skipped).toEqual([]);
      // Medicated 3 s or less after a cast is that potion's; later, it is one of its own
      const late = importRotation(source([cast(10, potionCast(potion.id)), event("applybuff", 12.9, MEDICATED, { targetID: PLAYER }), event("applybuff", 100, MEDICATED, { targetID: PLAYER })]));
      expect(late.doc.steps).toEqual(fromLog([{ a: POTION, t: 10 }, { a: POTION, t: 100 }]));
      const byName = importRotation(source([cast(10, 4, {}, potion.name.en)]));
      expect(byName.doc.steps).toEqual(fromLog([{ a: POTION, t: 10 }]));
      const byStatus = importRotation(source([cast(0.5, A.hardSlash), event("applybuff", 20, MEDICATED, { targetID: PLAYER }), cast(21, A.syphon)]));
      expect(byStatus.doc.steps).toEqual(fromLog([{ a: A.hardSlash, t: 0.5 }, { a: POTION, t: 20 }, { a: A.syphon, t: 21 }]));
      const named = importRotation(source([event("applybuff", 20, 77, { targetID: PLAYER }, "Medicated")]));
      expect(named.doc.steps).toEqual(fromLog([{ a: POTION, t: 20 }]));
      expect(byStatus.potionEstimated).toBe(false);
    });

    it("puts what came before the pull there, a precast at its begincast", () => {
      const result = importRotation(source([
        cast(-3, A.tbn), cast(-1.04, A.unmend), cast(-40, A.rampart),
        // a cast begun before the pull whose end the log has after it
        begin(-0.5, A.hardSlash), cast(0.2, A.hardSlash), cast(2.7, A.syphon),
      ]));
      expect(result.doc.prepull).toEqual(fromLog([{ a: A.tbn, at: -3 }, { a: A.unmend, at: -1.04 }, { a: A.hardSlash, at: -0.5 }]));
      expect(result.doc.steps).toEqual(fromLog([{ a: A.syphon, t: 2.7 }]));
    });

    // FFLogs sends nothing from before the pull: an action begun then has only its end in the log
    describe("an action at the start whose beginning the log does not have", () => {
      const FIRE_III = 152;
      const BLIZZARD_III = 154;
      const HIGH_THUNDER = 36986;
      const FIRE_IV = 3577;

      it("puts a spell whose end came before its cast time could run where the job's opener casts it", async () => {
        const blackMage = await loadRotationJob("BLM");
        const usual = blackMage.def.openers[0].prepull.find((s) => s.a === FIRE_III).at;
        const result = importRotation({
          ...source([cast(0, FIRE_III), cast(0.67, HIGH_THUNDER), begin(1.5, FIRE_IV), cast(4, FIRE_IV)]),
          report: report(120, { player: "BlackMage" }), job: blackMage,
        });
        expect(result.doc.prepull).toEqual(fromLog([{ a: FIRE_III, at: usual }]));
        expect(result.doc.steps).toEqual(fromLog([{ a: HIGH_THUNDER, t: 0.67 }, { a: FIRE_IV, t: 1.5 }]));
      });

      it("puts one the job's opener does not cast before the pull at its end less its cast time as it plays", async () => {
        const blackMage = await loadRotationJob("BLM");
        expect(blackMage.def.openers.some((o) => o.prepull.some((s) => s.a === BLIZZARD_III))).toBe(false);
        const result = importRotation({
          ...source([cast(0.2, BLIZZARD_III), cast(0.9, HIGH_THUNDER)]),
          report: report(120, { player: "BlackMage" }), job: blackMage,
        });
        expect(result.doc.prepull.map((s) => s.a)).toEqual([BLIZZARD_III]);
        const placed = simulate(blackMage, result.doc).placed.find((p) => p.part === "prepull");
        expect(placed.cast).toBeGreaterThan(0);
        expect(result.doc.prepull[0].at).toBeCloseTo(0.2 - placed.cast, 2);
        expect(result.doc.steps).toEqual(fromLog([{ a: HIGH_THUNDER, t: 0.9 }]));
      });

      it("leaves a spell where the log has it when it is not the first cast, or its cast time could have run", async () => {
        const redMage = await loadRotationJob("RDM");
        const veraero = 25856;
        const verthunder = 25855;
        // Verthunder III made instant by Dualcast: no begincast, but Veraero III's end came first
        const result = importRotation({
          ...source([cast(0.02, AUTO_ATTACK, {}, "Attack"), cast(0.05, veraero), cast(0.7, verthunder)]),
          report: report(120, { player: "RedMage" }), job: redMage,
        });
        const usual = redMage.def.openers[0].prepull.find((s) => s.a === veraero).at;
        expect(result.doc.prepull).toEqual(fromLog([{ a: veraero, at: usual }]));
        expect(result.doc.steps).toEqual(fromLog([{ a: verthunder, t: 0.7 }]));
        // made instant by Swiftcast after the pull: later than its cast time could have run from it
        const blackMage = await loadRotationJob("BLM");
        const swift = importRotation({ ...source([cast(4, FIRE_III)]), report: report(120, { player: "BlackMage" }), job: blackMage });
        expect(swift.doc.prepull).toEqual([]);
        expect(swift.doc.steps).toEqual(fromLog([{ a: FIRE_III, t: 4 }]));
      });

      it("starts a ninjutsu whose mudras are not in the log the mudras' time before it lands", async () => {
        const ninja = await loadRotationJob("NIN");
        const suiton = 2271;
        const kassatsu = 2264;
        const spinningEdge = 2240;
        const raiton = 2267;
        // Suiton's three mudras take 1.5 s: begun before the pull, it goes there
        const before = importRotation({
          ...source([cast(0.2, AUTO_ATTACK, {}, "Attack"), cast(0.45, suiton), cast(1.07, kassatsu), cast(1.92, spinningEdge)]),
          report: report(120, { player: "Ninja" }), job: ninja,
        });
        expect(before.doc.prepull).toEqual(fromLog([{ a: suiton, at: -1.05 }]));
        expect(before.doc.steps).toEqual(fromLog([{ a: kassatsu, t: 1.07 }, { a: spinningEdge, t: 1.92 }]));
        // Raiton's two take 1 s: begun after the pull, it is held to then
        const after = importRotation({
          ...source([cast(2.1, raiton), cast(2.9, spinningEdge)]),
          report: report(120, { player: "Ninja" }), job: ninja,
        });
        expect(after.doc.prepull).toEqual([]);
        expect(after.doc.steps).toEqual(fromLog([{ a: raiton, t: 1.1 }, { a: spinningEdge, t: 2.9 }]));
      });

      it("starts it earlier when the log's later uses of its charges need it, as late as they allow", async () => {
        const ninja = await loadRotationJob("NIN");
        const suiton = 2271;
        const raiton = 2267;
        const [ten, chi] = [2259, 2261];
        const raitonAt = (at: number) => [cast(at, ten), cast(at + 0.5, chi), cast(at + 1, raiton)];
        const log = (second: number) =>
          importRotation({ ...source([cast(0.45, suiton), ...raitonAt(5), ...raitonAt(second)]), report: report(120, { player: "Ninja" }), job: ninja });
        // Two charges, 20 s each. From -1.05 the charge Suiton spends is back at 18.95, and Raiton at 5
        // takes the other: one at 17.02 comes 1.93 s too soon. Its charge is ready (within the log's
        // precision of 0.05 s) from a start at -2.93 or earlier; on the grid of 0.05 s, -2.95.
        const needs = log(17.02);
        expect(needs.doc.prepull).toEqual(fromLog([{ a: suiton, at: -2.95 }]));
        const played = simulate(ninja, needs.doc);
        expect(played.placed.filter((p) => p.overruled)).toEqual([]);
        // with the start the log's end tells, the second Raiton would have been used before its charge was back
        const estimate = simulate(ninja, { ...needs.doc, prepull: [{ a: suiton, at: -1.05, log: true }] });
        expect(estimate.placed.filter((p) => p.overruled).map((p) => [p.action.id, p.overruled.code])).toEqual([[raiton, "notReady"]]);
        // a later Raiton finds its charge with the start of the estimate: it stays
        expect(log(25).doc.prepull).toEqual(fromLog([{ a: suiton, at: -1.05 }]));
      });
    });

    describe("what the job's opener does before the pull, which a step of the log needs", () => {
      const CLOSED_POSITION = 16006;
      const STANDARD_STEP = 15997;
      const DOUBLE_STANDARD_FINISH = 16192;
      const CASCADE = 15989;

      it("adds the opener's steps before the pull up to the one that gives the status: a Dancer's Standard Step", async () => {
        const dancer = await loadRotationJob("DNC");
        const opener = dancer.def.openers[0].prepull;
        expect(opener.slice(0, 2)).toEqual([{ a: CLOSED_POSITION, at: -16 }, { a: STANDARD_STEP, at: -15 }]);
        const result = importRotation({
          ...source([cast(0, DOUBLE_STANDARD_FINISH), cast(1.6, CASCADE), cast(4.1, CASCADE)]),
          report: report(120, { player: "Dancer" }), job: dancer,
        });
        // up to Standard Step, at the opener's times: not its Peloton nor its potion
        expect(result.doc.prepull).toEqual(fromLog([{ a: CLOSED_POSITION, at: -16 }, { a: STANDARD_STEP, at: -15 }]));
        expect(simulate(dancer, result.doc).placed.filter((p) => p.overruled)).toEqual([]);
        // the log gives it itself: nothing is added
        const danced = importRotation({
          ...source([cast(-15, STANDARD_STEP), cast(0, DOUBLE_STANDARD_FINISH), cast(1.6, CASCADE)]),
          report: report(120, { player: "Dancer" }), job: dancer,
        });
        expect(danced.doc.prepull).toEqual(fromLog([{ a: STANDARD_STEP, at: -15 }]));
      });

      it("adds them as late as the log needs, all later by the same amount: Standard Step for Double Standard Finish at 0.27 s", async () => {
        const dancer = await loadRotationJob("DNC");
        const result = importRotation({
          ...source([cast(0.27, DOUBLE_STANDARD_FINISH), cast(1.9, CASCADE), cast(4.4, CASCADE)]),
          report: report(120, { player: "Dancer" }), job: dancer,
        });
        // at the opener's -15 s its 15 s are over at 0: from -14.85 they last to 0.15, which a step of the
        // log 0.12 s later still finds (LOG_STATUS_SLACK); Closed Position keeps its second before it
        expect(result.doc.prepull).toEqual(fromLog([{ a: CLOSED_POSITION, at: -15.85 }, { a: STANDARD_STEP, at: -14.85 }]));
        expect(simulate(dancer, result.doc).placed.filter((p) => p.overruled)).toEqual([]);
        // at the opener's times the model would refuse Double Standard Finish
        const atOpener = simulate(dancer, { ...result.doc, prepull: [{ a: CLOSED_POSITION, at: -16, log: true }, { a: STANDARD_STEP, at: -15, log: true }] });
        expect(atOpener.placed.filter((p) => p.overruled).map((p) => [p.action.id, p.overruled.code])).toEqual([[DOUBLE_STANDARD_FINISH, "status"]]);
      });

      it("keeps the opener's times when no later time helps: they would run into the log's own step before the pull", async () => {
        const dancer = await loadRotationJob("DNC");
        const potion = potionCast(dancer.potions[0].id);
        // Double Standard Finish at 1 s needs Standard Step after -14.15; the log's potion at -14.2 leaves it no room
        const result = importRotation({
          ...source([cast(-14.2, potion), cast(1, DOUBLE_STANDARD_FINISH), cast(2.6, CASCADE)]),
          report: report(120, { player: "Dancer" }), job: dancer,
        });
        expect(result.doc.prepull).toEqual(fromLog([{ a: CLOSED_POSITION, at: -16 }, { a: STANDARD_STEP, at: -15 }, { a: POTION, at: -14.2 }]));
      });

      it("adds a Samurai's Meikyo Shisui, which grants the Tendo that Tendo Setsugekka needs, before the log's own steps there", async () => {
        const samurai = await loadRotationJob("SAM");
        const [meikyo, gekko, kasha, yukikaze, tendoSetsugekka] = [7499, 7481, 7482, 7480, 36966];
        const potion = potionCast(samurai.potions[0].id);
        const result = importRotation({
          ...source([cast(-1, potion), cast(0.5, gekko), cast(2.6, kasha), cast(4.7, yukikaze), begin(6.8, tendoSetsugekka), cast(8.1, tendoSetsugekka)]),
          report: report(120, { player: "Samurai" }), job: samurai,
        });
        expect(result.doc.prepull).toEqual(fromLog([{ a: meikyo, at: -14 }, { a: POTION, at: -1 }]));
        expect(simulate(samurai, result.doc).placed.filter((p) => p.overruled)).toEqual([]);
        // Yukikaze at 6.42 s: from the opener's -14 s Meikyo Shisui is over at 6, and Yukikaze out of
        // it grants no Setsu for Tendo Setsugekka. From -13.55 it lasts to 6.45.
        const late = importRotation({
          ...source([cast(-1, potion), cast(0.5, gekko), cast(2.6, kasha), cast(6.42, yukikaze), begin(8.5, tendoSetsugekka), cast(9.8, tendoSetsugekka)]),
          report: report(120, { player: "Samurai" }), job: samurai,
        });
        expect(late.doc.prepull).toEqual(fromLog([{ a: meikyo, at: -13.55 }, { a: POTION, at: -1 }]));
        expect(simulate(samurai, late.doc).placed.filter((p) => p.overruled)).toEqual([]);
      });

      it("adds the job's own action that grants it when no opener gives it before the pull: a Reaper's Soulsow before Harpe", async () => {
        const reaper = await loadRotationJob("RPR");
        const [soulsow, harvestMoon, slice, harpe] = [24387, 24388, 24373, 24386];
        expect(reaper.def.openers.some((o) => o.prepull.some((s) => s.a === soulsow))).toBe(false);
        const harpeAt = reaper.def.openers[0].prepull.find((s) => s.a === harpe).at;
        // Harpe cast before the pull (its end alone in the log), at the opener's time; Soulsow, instant
        // before the pull, 0.1 s before it
        const result = importRotation({
          ...source([cast(0.1, harpe), cast(0.8, slice), cast(3.3, harvestMoon)]),
          report: report(120, { player: "Reaper" }), job: reaper,
        });
        expect(result.doc.prepull).toEqual(fromLog([{ a: soulsow, at: harpeAt - 0.1 }, { a: harpe, at: harpeAt }]));
        expect(simulate(reaper, result.doc).placed.filter((p) => p.overruled)).toEqual([]);
        // nothing before the pull: it ends 0.1 s before the pull
        const alone = importRotation({
          ...source([cast(0.5, slice), cast(3, harvestMoon)]),
          report: report(120, { player: "Reaper" }), job: reaper,
        });
        expect(alone.doc.prepull).toEqual(fromLog([{ a: soulsow, at: -0.1 }]));
        expect(simulate(reaper, alone.doc).placed.filter((p) => p.overruled)).toEqual([]);
      });
    });

    it("puts a potion that was on the player at the pull where the job's opener drinks it, and says the time is a guess", () => {
      const info = event("combatantinfo", 0, 0, { auras: [{ ability: MEDICATED, name: "Medicated", icon: "", source: PLAYER, stacks: 1 }] });
      const result = importRotation(source([info, cast(0.5, A.hardSlash)]));
      const usual = job.def.openers[0].prepull.find((s) => s.a === POTION).at;
      expect(result.doc.prepull).toEqual(fromLog([{ a: POTION, at: usual }]));
      expect(result.potionEstimated).toBe(true);
    });

    it("plays the casts as the steps of the job's model: the mudras of a ninjutsu hold it", async () => {
      const ninja = await loadRotationJob("NIN");
      const raiton = 2267;
      const result = importRotation({
        ...source([cast(10, 2259), cast(10.52, 2261), cast(11.1, raiton)]),
        report: report(120, { player: "Ninja" }), job: ninja,
      });
      expect(result.doc.steps).toEqual(fromLog([{ a: raiton, t: 10 }]));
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
      // the stats are the log's, not a gear set's
      expect("gear" in result.doc.settings).toBe(false);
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
        const id = action.id === POTION ? potionCast(own.potions[0].id) : action.id;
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
      // every step is the log's, used as the player used it
      expect(again.errors).toBe(0);
      expect([...result.doc.prepull, ...result.doc.steps].every((s) => s.log === true)).toBe(true);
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
