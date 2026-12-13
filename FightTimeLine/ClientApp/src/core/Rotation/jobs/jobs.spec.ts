// the project has no @types/node: what this spec uses of Node, declared in this module only
declare const __dirname: string;
declare function require(id: string): any;
const { existsSync } = require("fs");
const { join } = require("path");
import { compileJob, loadRotationJob, ROTATION_JOBS } from "./index";
import { emptyRotation, JobDef, POTION, RawJob, RotationJob } from "../model";
import { simulate } from "../simulate";

/** Every job's model against the game data it was written from. */
describe("rotation jobs", () => {
  for (const name of ROTATION_JOBS) {
    describe(name, () => {
      let job: RotationJob;
      beforeAll(async () => {
        job = await loadRotationJob(name);
      });

      it("has an icon file for each action", () => {
        for (const action of job.actions) {
          const file = join(__dirname, "../../../", decodeURIComponent(action.icon));
          expect(existsSync(file), `${action.name.en}: ${action.icon}`).toBe(true);
        }
      });

      it("names every action and status in every language", () => {
        for (const item of [...job.actions, ...job.statuses, ...job.resources]) {
          for (const lang of ["en", "de", "fr", "ja", "cn"] as const) {
            expect(item.name[lang], `${item.name.en} ${lang}`).toBeTruthy();
          }
        }
      });

      it("has the potion, on its own recast", () => {
        const potion = job.byId.get(POTION);
        expect(potion.kind).toBe("item");
        expect(potion.recast).toBe(270);
        expect(job.statuses[potion.grant[0].status].potion).toBe(true);
        expect(job.potions[0].itemLevel).toBeGreaterThanOrEqual(job.potions[job.potions.length - 1].itemLevel);
      });

      it("puts actions that share a recast in the game on one timer", () => {
        const byGroup = new Map<number, number[]>();
        job.actions.filter((a) => a.cd >= 0).forEach((a) => byGroup.set(a.cd, [...(byGroup.get(a.cd) || []), a.id]));
        expect(byGroup.size).toBe(job.groups);
        // a weaponskill is on the global cooldown only, unless it has a recast of its own beside it
        const raw: RawJob = require(`../data/${name}.json`);
        for (const a of job.actions.filter((x) => x.gcd)) {
          const own = raw.actions.find((r) => r.id === a.id).group !== 58;
          expect(a.cd >= 0, a.name.en).toBe(own);
          expect(a.global, a.name.en).toBe(own ? 2.5 : a.recast);
        }
        job.actions.filter((a) => !a.gcd).forEach((a) => expect(a.global, a.name.en).toBe(0));
      });

      it("keeps each combo of the job apart", () => {
        for (const a of job.actions) {
          if (a.comboFrom) {
            expect(job.byId.get(a.comboFrom)?.chain, a.name.en).toBe(a.chain);
            expect(a.chain).toBeGreaterThanOrEqual(0);
          } else if (!a.comboStarter) {
            expect(a.chain, a.name.en).toBe(-1);
          }
        }
        expect(job.chainKeeps.length).toBe(new Set(job.actions.filter((a) => a.chain >= 0).map((a) => a.chain)).size);
      });

      it("has a usual opener that plays as it is", () => {
        const example = job.def.example;
        expect(example, "every job of the planner has its opener").toBeDefined();
        const doc = { ...emptyRotation(job), prepull: example.prepull.map((s) => ({ ...s })), steps: example.steps.map((a) => ({ a })) };
        doc.loopStart = doc.steps.length;
        const played = simulate(job, doc);
        const failed = played.placed.filter((p) => !p.ok).map((p) => `${p.at.toFixed(2)} ${p.action?.name.en} ${JSON.stringify(p.error)}`);
        expect(failed).toEqual([]);
        // no weaponskill late, and nothing lost over a gauge's cap
        expect(played.idle).toBeCloseTo(0, 6);
        played.wasted.forEach((w, i) => expect(w, job.resources[i].id).toBe(0));
        // an opener is a burst: well over what the job averages
        expect(played.total.pps).toBeGreaterThan(400);
      });

      it("uses the potency of the tooltip", () => {
        const raw: RawJob = require(`../data/${name}.json`);
        const number = (n: number) => n.toLocaleString("en-US");
        for (const action of job.actions) {
          const tooltip = raw.actions.find((a) => a.id === action.id)?.description;
          if (!tooltip) {
            continue;
          }
          if (action.potency) {
            expect(tooltip, `${action.name.en} potency`).toMatch(new RegExp(`potency of ${number(action.potency)}\\b`));
          }
          if (action.comboFrom && action.comboPotency !== action.potency) {
            expect(tooltip, `${action.name.en} combo`).toContain(`Combo Potency: ${number(action.comboPotency)}`);
          }
          if (action.dot) {
            expect(tooltip, `${action.name.en} tick`).toMatch(new RegExp(`potency of ${action.dot.potency}\\b|Potency: ${action.dot.potency}\\b`));
            expect(tooltip, `${action.name.en} duration`).toContain(`Duration: ${action.dot.duration}s`);
          }
          if (typeof action.targets === "number") {
            expect(tooltip, `${action.name.en} falloff`).toContain(`${action.targets}% less for all remaining enemies`);
          }
          for (const variant of action.when) {
            if (variant.potency) {
              expect(tooltip, `${action.name.en} under ${job.statuses[variant.status].id}`).toContain(`${job.statuses[variant.status].name.en} Potency: ${number(variant.potency)}`);
            }
          }
          if (action.critical && action.direct) {
            expect(tooltip, `${action.name.en} sure hit`).toContain("critical direct hit");
          }
          // a gauge cost the tooltip states (MP costs are not in tooltips)
          const cost = /Cost: (\d+)/.exec(tooltip);
          if (cost && !action.utility) {
            expect(action.cost.map((c) => c.amount), `${action.name.en} cost`).toContain(Number(cost[1]));
          }
        }
      });
    });
  }

  it("refuses a model that names what the game data does not have", () => {
    const raw: RawJob = { job: "X", version: "", statuses: [], actions: [] };
    const def = { job: "X", resources: [], statuses: [], actions: [{ id: 1 }] } as unknown as JobDef;
    expect(() => compileJob(def, raw, [])).toThrow("no action 1");
    expect(() => compileJob({ ...def, actions: [], statuses: [{ id: "s", raw: 5, duration: 1 }] }, raw, [])).toThrow("no status 5");
  });

  it("rejects a job it has no data for", async () => {
    await expect(loadRotationJob("ZZZ")).rejects.toThrow("ZZZ");
  });
});
