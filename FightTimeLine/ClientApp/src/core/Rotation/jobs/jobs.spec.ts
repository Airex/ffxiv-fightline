// the project has no @types/node: what this spec uses of Node, declared in this module only
declare const __dirname: string;
declare function require(id: string): any;
const { existsSync, readdirSync } = require("fs");
const { basename, dirname, join } = require("path");
import { compileJob, loadRotationJob, ROTATION_JOBS } from "./index";
import { ROTATION_JOB_NAMES } from "../jobNames";
import { emptyRotation, JobDef, POTION, RawJob, RotationJob } from "../model";
import { gcdTime, speedForGcd } from "../formulas";
import { simulate } from "../simulate";
import { statusIcon } from "../statusIcons";

/**
 * The potency a second an opener must pass: a burst, well over what the job averages. 400 for the
 * tanks and melee. A Bard's is lower by nature, as much of its damage is in its DoTs and songs and
 * its ranged trait raises damage outside potency: The Balance's three Bard openers make 325 to 329.
 * A Summoner's chart runs on for 37 seconds, through Titan's Topaz Rites, and a fifth of its
 * potency is its pets', which count less a point: The Balance's opener makes 391. A Red Mage's
 * three charts run for 43 to 48 seconds, well past the burst: they make 342 to 365. A Black Mage's
 * two run for 52 to 54 seconds, through the first Umbral Ice: they make 330 and 331. A healer deals
 * far less: The Balance's two White Mage charts make 283 each (four Glare III, or three Afflatus
 * Raptures and an Afflatus Misery, deal the same in the same time). The Balance's Scholar chart, in
 * both its orders, makes 201: Broil IV, Biolysis and six Energy Drains. The Balance's Astrologian
 * chart makes 193: the Balance and the Spear go to a party member and add nothing of its own. The
 * Balance's two Sage charts make 221 each: Dosis III, two Eukrasian Dosis III, two Phlegma III and Psyche.
 */
const OPENER_FLOOR: Record<string, number> = { BRD: 300, SMN: 370, RDM: 330, BLM: 310, WHM: 250, SCH: 180, AST: 170, SGE: 190 };

/**
 * What an opener may lose over a gauge's cap because its chart does: The Balance's Flare opener
 * of the Black Mage casts Flare at four Astral Souls, and Flare gives three.
 */
const OPENER_WASTE: Record<string, Record<string, number>> = { BLM: { souls: 1 } };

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
          // letter for letter: the site's server tells capitals apart, this machine may not
          expect(readdirSync(dirname(file)), `${action.name.en}: ${action.icon}`).toContain(basename(file));
        }
      });

      it("has an icon file for each status it draws, and for each count of one that stacks", () => {
        const raw: RawJob = require(`../data/${name}.json`);
        for (const status of job.statuses.filter((s) => !s.hidden)) {
          const row = raw.statuses.find((r) => r.id === status.raw);
          expect(status.icon, status.name.en).toBeTruthy();
          const icons = [status.icon];
          for (let count = 1; row && count <= row.maxStacks; count++) {
            icons.push(statusIcon(row, count));
          }
          for (const icon of icons) {
            const file = join(__dirname, "../../../", decodeURIComponent(icon));
            expect(existsSync(file), `${status.name.en}: ${icon}`).toBe(true);
            // letter for letter: the site's server tells capitals apart, this machine may not
            expect(readdirSync(dirname(file)), `${status.name.en}: ${icon}`).toContain(basename(file));
          }
        }
      });

      it("shows all its damage over time on the track, each by one status that lasts as long", () => {
        for (const action of job.actions.filter((a) => a.dot)) {
          // granted with the dot, only drawn for it, or granted by the action at the same moment (Salted Earth)
          const same = action.grant.find((g) => g.delay === (action.dot.delay ?? 0) && job.statuses[g.status].duration === action.dot.duration);
          const index = action.dotStatus >= 0 ? action.dotStatus : action.dotShows >= 0 ? action.dotShows : same?.status ?? -1;
          expect(index, `${action.name.en} names the status that shows its damage over time (dot.status or dot.shows)`).toBeGreaterThanOrEqual(0);
          expect(job.statuses[index].duration, action.name.en).toBe(action.dot.duration);
          expect(!!job.statuses[index].hidden, action.name.en).toBe(false);
          if (action.dotShows >= 0) {
            // only drawn: nothing grants it, needs it or spends it
            const named = job.actions.flatMap((a) => [
              ...[...a.grant, ...a.comboGrant].map((g) => g.status), ...a.requires.flatMap((r) => r.statuses), ...a.consume, ...a.when.map((w) => w.status), a.dotStatus,
            ]);
            expect(named, action.name.en).not.toContain(action.dotShows);
          }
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
        // (a ninjutsu is on the mudra's timer and takes its own time: NIN.spec.ts has those)
        for (const a of job.actions.filter((x) => x.gcd && !x.fixed)) {
          const own = raw.actions.find((r) => r.id === a.id).group !== 58;
          expect(a.cd >= 0, a.name.en).toBe(own);
          // (Vicewinder's 3 s are not in the game data: its model has them)
          expect(a.global, a.name.en).toBe(a.spec.global ?? (own ? 2.5 : a.recast));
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

      it("has usual openers that play as they are", () => {
        const openers = job.def.openers || [];
        expect(openers.length, "every job of the planner has its opener").toBeGreaterThan(0);
        // a job with several names each of them
        expect(new Set(openers.map((o) => o.name)).size).toBe(openers.length);
        openers.forEach((o) => expect(!!o.name, "named when there are several").toBe(openers.length > 1));
        for (const example of openers) {
          const doc = { ...emptyRotation(job), prepull: example.prepull.map((s) => ({ ...s })), steps: example.steps.map((a) => ({ a })) };
          doc.loopStart = doc.steps.length;
          // at the speed of the global cooldown it is made for, as picking it on the page sets it
          if (example.gcd) {
            const speed = speedForGcd(example.gcd, job.def.haste || 0);
            expect(speed, example.name).not.toBeNull();
            doc.settings = { ...doc.settings, stats: { ...doc.settings.stats, speed } };
            expect(gcdTime(2.5, speed, job.def.haste || 0), example.name).toBe(example.gcd);
          }
          const played = simulate(job, doc);
          const failed = played.placed.filter((p) => !p.ok).map((p) => `${example.name || ""} ${p.at.toFixed(2)} ${p.action?.name.en} ${JSON.stringify(p.error)}`);
          expect(failed).toEqual([]);
          // each step as the form of its button it names: an opener does not lean on another form
          const named = played.placed.map((p) => (p.part === "prepull" ? doc.prepull[p.index].a : doc.steps[p.index].a));
          expect(played.placed.map((p) => p.action?.id), example.name).toEqual(named);
          // no weaponskill late, and nothing lost over a gauge's cap
          expect(played.idle, example.name).toBeCloseTo(0, 6);
          // (a gauge that is full at the pull loses a little before its first use: a Monk's chakra)
          played.wasted.forEach((w, i) => {
            const resource = job.resources[i];
            expect(w, `${example.name || ""} ${resource.id}`).toBeLessThanOrEqual(
              (OPENER_WASTE[name]?.[resource.id] ?? 0) + (resource.start >= resource.max ? resource.max / 2 : 1e-6)
            );
          });
          // an opener is a burst: well over what the job averages
          expect(played.total.pps, example.name).toBeGreaterThan(OPENER_FLOOR[name] ?? 400);
        }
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
            const said = [`Combo Potency: ${number(action.comboPotency)}`, `Potency is increased to ${number(action.comboPotency)} when executed after`];
            expect(said.some((text) => tooltip.includes(text)), `${action.name.en} combo: ${said[0]}`).toBe(true);
          }
          // a positional: what the tooltip gives for the rear or the flank
          const side = action.spec.positional;
          if (side) {
            const where = side.side === "rear" ? "Rear" : "Flank";
            if (action.positional.potency !== action.potency) {
              expect(tooltip, `${action.name.en} ${side.side}`).toContain(`${number(action.positional.potency)} when executed from a target's ${side.side}`);
            }
            if (action.comboFrom && action.positional.combo !== action.comboPotency && action.positional.combo !== action.positional.potency) {
              expect(tooltip, `${action.name.en} ${side.side} combo`).toContain(`${where} Combo Potency: ${number(action.positional.combo)}`);
            }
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
              const status = job.statuses[variant.status].name.en;
              const said = [
                `${status} Potency: ${number(variant.potency)}`,
                `${status} Bonus: Potency is increased to ${number(variant.potency)}`,
                `Potency increases up to ${number(variant.potency)} as stacks of ${status}`,
                `Potencies are increased by ${variant.potency - (action.comboPotency || action.potency)} while under the effect of ${status}`,
              ];
              expect(said.some((text) => tooltip.includes(text)), `${action.name.en} under ${job.statuses[variant.status].id}: ${said[0]}`).toBe(true);
            }
          }
          if (action.critical && action.direct) {
            expect(tooltip, `${action.name.en} sure hit`).toContain("critical direct hit");
          } else if (action.critical) {
            expect(tooltip, `${action.name.en} sure critical hit`).toContain("Delivers a critical hit");
          }
          // a gauge cost the tooltip states (MP costs are not in tooltips)
          // or stacks of a status: the action needs that status then
          const cost = /([A-Z][A-Za-z' -]*?) Cost: (\d+)/.exec(tooltip);
          if (cost && !action.utility) {
            const spent = job.statuses.find((status) => status.name.en === cost[1]);
            if (spent) {
              expect(action.requires.some((r) => r.statuses.includes(spent.index)), `${action.name.en} needs ${cost[1]}`).toBe(true);
            } else {
              expect(action.cost.map((c) => c.amount), `${action.name.en} cost`).toContain(Number(cost[2]));
            }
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

  it("lists the same jobs, in the same order, for the pages that do not load the planner", () => {
    expect(ROTATION_JOB_NAMES).toEqual(ROTATION_JOBS);
  });

  it("rejects a job it has no data for", async () => {
    await expect(loadRotationJob("ZZZ")).rejects.toThrow("ZZZ");
  });
});
