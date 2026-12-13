// the project has no @types/node: what this spec uses of Node, declared in this module only
declare const __dirname: string;
declare function require(id: string): any;
const { existsSync } = require("fs");
const { join } = require("path");
import { compileJob, loadRotationJob, ROTATION_JOBS } from "./index";
import { JobDef, POTION, RawJob, RotationJob } from "../model";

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
        job.actions.filter((a) => a.gcd).forEach((a) => expect(a.cd, a.name.en).toBe(-1));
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
