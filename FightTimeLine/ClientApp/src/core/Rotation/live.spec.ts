// the project has no @types/node: what this spec uses of Node, declared in this module only
declare const __dirname: string;
declare function require(id: string): any;
const { readdirSync, readFileSync } = require("fs");
const { join } = require("path");
import { warningsOf } from "../../pages/rotation/rotation.view";
import { jobOfFFLogsType } from "../FFLogsJobs";
import { toEvents, toReportFights, V2Event, V2Report } from "../FFLogsV2";
import { releaseHolds } from "./edit";
import { importRotation, RotationImport } from "./fflogsImport";
import { ROTATION_JOB_NAMES } from "./jobNames";
import { loadRotationJob } from "./jobs";
import { POTION, RotationJob } from "./model";
import { ownBuffs, PARTY_BUFFS } from "./partyBuffs";
import { PlacedStep, SimResult, simulate } from "./simulate";

/*
  Real pulls, one for each job: anonymised kills of public FFLogs reports (tools/rotation-live).
  The log always wins: an import plays with no error and no warning, each step where the log has
  it. Once its holds are released the steps are the planner's again, judged by the job's model.
*/

interface LiveFixture {
  about: string;
  job: string;
  encounter: { id: number; name: string };
  fight: number;
  player: number;
  report: V2Report;
  events: V2Event[];
}

const DIR = join(__dirname, "live");
const read = (job: string): LiveFixture => JSON.parse(readFileSync(join(DIR, `${job}.json`), "utf8"));
/** FFLogs counts the items used from this id on: a potion's cast. */
const ITEM_BASE = 33554432;
/** Jobs whose fights turn on effects that come by chance: released, the model cannot follow them. */
const PROC_JOBS = ["BRD", "DNC", "RDM"];
/**
 * The most steps of each job's pull that the model would refuse (`PlacedStep.overruled`) for
 * another reason than a proc (`procOf`): a mismatch of the model or of the import. Each batch of
 * fixes from real logs lowers them, down to none; none ever goes up.
 */
const OVERRULED_LIMIT: Record<string, number> = {
  PLD: 0, WAR: 0, DRK: 0, GNB: 0,
  // AST: the second press of Horoscope (16558, 7.6 to 8.8 s after the first), taken for Horoscope by its name
  WHM: 0, SCH: 0, AST: 3, SGE: 0,
  // MNK: Fire's Reply 20.11 s after Riddle of Fire (its status has no delay on logs: it outlasts its 20 s).
  // SAM: Kenki from Tengentsu when hit (24 of the 25 on this kill), which the model cannot know, and
  // Meikyo Shisui before the pull at the opener's -14 s, which leaves Yukikaze at 6.42 s out of it.
  // RPR: Soulsow before the pull, which no opener of the model casts.
  MNK: 1, DRG: 0, NIN: 0, SAM: 25, RPR: 1, VPR: 0,
  // DNC: Standard Step before the pull at the opener's -15 s is over at 0, before Double Standard Finish at 0.27 s
  BRD: 0, MCH: 0, DNC: 1,
  BLM: 0, SMN: 0, RDM: 0, PCT: 0,
};

/**
 * A step the model refused only for an effect it counts at its average rate, as it comes by chance:
 * a status that a grant with a chance gives, a gauge that a gain or a status's tick with a chance
 * fills, or a critical hit (`Gain.onCritical`, a Monk's Chakra: the fixture plays at the job's
 * default stats, which crit less than the player's gear), or a recast that such a tick shortens.
 */
function procOf(job: RotationJob): (p: PlacedStep) => boolean {
  const statuses = new Set(job.actions.flatMap((a) => [...a.grant, ...a.comboGrant]).filter((g) => (g.proc ?? -1) >= 0).map((g) => g.status));
  const gains = [
    ...job.actions.flatMap((a) => [...a.gain, ...a.comboGain]),
    ...job.statuses.flatMap((s) => [...s.onGcdGain, ...(s.tickProc >= 0 ? s.tickGain : [])]),
  ];
  const resources = new Set(gains.filter((g) => g.proc >= 0 || g.onCritical || job.statuses.some((s) => s.tickProc >= 0 && s.tickGain.includes(g))).map((g) => g.resource));
  const recasts = new Set(job.statuses.filter((s) => s.tickProc >= 0).flatMap((s) => s.tickReduce.map((r) => r.cd)));
  return (p) => {
    const why = p.overruled;
    return (
      (why?.code === "status" && !why.not && statuses.has(why.status)) ||
      (why?.code === "resource" && resources.has(why.resource)) ||
      (why?.code === "notReady" && recasts.has(p.action.cd))
    );
  };
}

describe("live FFLogs pulls", () => {
  it("has one for each job of the planner, anonymised", () => {
    const files: string[] = readdirSync(DIR).filter((f: string) => f.endsWith(".json"));
    expect(files.map((f) => f.slice(0, -5)).sort()).toEqual([...ROTATION_JOB_NAMES].sort());
    for (const job of ROTATION_JOB_NAMES) {
      const fixture = read(job);
      expect(fixture.about).toContain("anonymised from a public FFLogs report");
      // no code, title or date of the report
      expect([fixture.report.code, fixture.report.title, fixture.report.startTime]).toEqual(["", "", 0]);
      // each actor by an id, a type and a job, and nothing else: no name, no server
      for (const actor of fixture.report.masterData.actors) {
        expect(Object.keys(actor).sort()).toEqual(["id", "subType", "type"]);
      }
      for (const e of fixture.events) {
        expect(["abilityGameID", "auras", "sourceID", "targetID", "targetable", "timestamp", "type"]).toEqual(expect.arrayContaining(Object.keys(e)));
      }
    }
  });

  describe.each(ROTATION_JOB_NAMES as string[])("of %s", (code) => {
    let fixture: LiveFixture;
    let job: RotationJob;
    let imported: RotationImport;
    let result: SimResult;

    beforeAll(async () => {
      fixture = read(code);
      job = await loadRotationJob(code);
      const report = toReportFights(fixture.report);
      imported = importRotation({ report, fight: fixture.fight, player: fixture.player, events: toEvents(fixture.events, report), job });
      result = simulate(job, imported.doc);
    });

    it("plays as the log has it, with no error and no warning", () => {
      expect(result.errors).toBe(0);
      expect(warningsOf(result, job, imported.doc)).toEqual([]);
      // every step placed, the fight not over before one of them
      expect(result.placed.length).toBe(imported.doc.prepull.length + imported.doc.steps.length);
      expect(result.placed.every((p) => p.ok && p.action)).toBe(true);
      // each step where the log has it
      const drift = result.placed
        .filter((p) => p.part !== "prepull" && imported.doc.steps[p.index].t !== undefined)
        .map((p) => p.at - imported.doc.steps[p.index].t);
      expect(drift.length).toBeGreaterThan(100);
      expect(drift.reduce((sum, d) => sum + Math.abs(d), 0) / drift.length).toBeLessThan(0.05);
    });

    it("finds the potions and the party's buffs", () => {
      const casts = fixture.events.filter((e) => e.type === "cast" && e.sourceID === fixture.player && e.abilityGameID >= ITEM_BASE).length;
      const potions = [...imported.doc.prepull, ...imported.doc.steps].filter((s) => s.a === POTION).length;
      expect(potions).toBeGreaterThan(0);
      expect(potions).toBeGreaterThanOrEqual(casts);
      // the party's buffs of the jobs that were there are set, and on
      const present = new Set(
        fixture.report.masterData.actors
          .filter((a) => a.type === "Player" && a.id !== fixture.player)
          .map((a) => jobOfFFLogsType(a.subType)?.jobName)
      );
      const own = ownBuffs(job);
      const expected = PARTY_BUFFS.filter((b) => present.has(b.job) && !b.single && !own.includes(b.key));
      expect(expected.length).toBeGreaterThan(0);
      for (const def of expected) {
        const setting = imported.doc.settings.party.find((b) => b.buff === def.key);
        expect(setting).toBeDefined();
        expect(setting.off).toBeUndefined();
      }
    });

    it("is refused by the model for procs only, or for no more steps than its limit", () => {
      const overruled = result.placed.filter((p) => p.overruled);
      const proc = procOf(job);
      const procs = overruled.filter(proc).length;
      const others = overruled.filter((p) => !proc(p));
      const counts = `${code}: ${others.length} overruled for no proc (limit ${OVERRULED_LIMIT[code]}), ${procs} for procs; ` +
        others.map((p) => `${p.action.name.en} at ${p.at.toFixed(2)} (${p.overruled.code})`).join(", ");
      expect({ counts, within: others.length <= OVERRULED_LIMIT[code] }).toEqual({ counts, within: true });
    });

    if (PROC_JOBS.includes(code)) {
      it("is judged by the job's model once its holds are released", () => {
        const released = releaseHolds(imported.doc);
        expect(warningsOf(simulate(job, released), job, released).length).toBeGreaterThan(0);
      });
    }
  });
});
