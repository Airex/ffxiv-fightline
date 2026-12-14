import { loadRotationJob } from "./index";
import { RawAction, RawJob, RotationDoc, RotationJob } from "../model";
import { simulate, SimResult } from "../simulate";
import { DRK as A, rotationOf } from "../testing";
import data from "../data/DRK.json";

/** What the Dark Knight model says beyond potency, against the tooltips it was read from. */
describe("Dark Knight rotation data", () => {
  let job: RotationJob;
  const raw = data as RawJob;
  const tooltip = (name: string): string => (raw.actions.find((a) => a.name.en === name) as RawAction).description;
  const action = (name: string) => job.actions.find((a) => a.name.en === name);
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id);

  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  it("keeps Darkside as Edge of Shadow's tooltip gives it", () => {
    const text = tooltip("Edge of Shadow");
    expect(text).toContain("Grants Darkside, increasing damage dealt by 10%");
    expect(text).toContain("Duration: 30s");
    expect(text).toContain("to a maximum of 60s");
    expect(status("darkside")).toMatchObject({ duration: 30, maxDuration: 60, damage: 1.1 });
    expect(tooltip("Shadowbringer")).toContain("Can only be executed while under the effect of Darkside");
    expect(action("Shadowbringer").requires[0].status).toBe(status("darkside").index);
    expect(action("Shadowbringer").charges).toBe(2);
  });

  it("gives Delirium and Blood Weapon three stacks for 15 seconds", () => {
    const text = tooltip("Delirium");
    expect(text).toContain("Grants 3 stacks of Delirium and Blood Weapon");
    expect(text).toContain("Each stack increases Blood Gauge by 10");
    expect(text.match(/Duration: 15s/g).length).toBe(2);
    expect(status("delirium")).toMatchObject({ stacks: 3, duration: 15 });
    expect(status("bloodWeapon")).toMatchObject({ stacks: 3, duration: 15 });
    expect(status("bloodWeapon").onGcdGain).toContainEqual(expect.objectContaining({ resource: resource("blood").index, amount: 10 }));
  });

  it("takes the Delirium weaponskills by the stacks left, not by the combo", () => {
    ["Scarlet Delirium", "Comeuppance", "Torcleaver"].forEach((name, i) => {
      expect(tooltip(name)).toContain("Can only be executed while under the effect of Delirium");
      expect(action(name).requires).toMatchObject([{ status: status("delirium").index, stacks: 3 - i, not: false }]);
      expect(action(name).comboFrom).toBe(0);
      expect(action(name).preservesCombo).toBe(true);
    });
  });

  it("costs and gives Blood Gauge as the tooltips say", () => {
    expect(tooltip("Bloodspiller")).toContain("Blood Gauge Cost: 50");
    expect(action("Bloodspiller").cost).toMatchObject([{ resource: resource("blood").index, amount: 50, freeWith: -1 }]);
    expect(tooltip("Souleater")).toContain("Combo Bonus: Increases Blood Gauge by 20");
    expect(action("Souleater").comboGain).toMatchObject([{ resource: resource("blood").index, amount: 20 }]);
    expect(action("Souleater").comboFrom).toBe(action("Syphon Strike").id);
    expect(action("Syphon Strike").comboFrom).toBe(action("Hard Slash").id);
    expect(action("Hard Slash").comboStarter).toBe(true);
  });

  it("lets Dark Arts pay for Edge of Shadow", () => {
    expect(tooltip("The Blackest Night")).toContain("Grants Dark Arts when barrier is completely absorbed");
    expect(tooltip("The Blackest Night")).toContain("Consume Dark Arts instead of MP to execute Edge of Shadow");
    expect(action("Edge of Shadow").cost[0].freeWith).toBe(status("darkArts").index);
    expect(action("The Blackest Night").grant[0]).toMatchObject({ status: status("darkArts").index, option: "breaks" });
  });

  it("has the shadow's hits and Scorn from Living Shadow's tooltip", () => {
    const text = tooltip("Living Shadow");
    expect(text).toContain("Simulacrum Attack Potency: 420");
    expect(text).toContain("Shadowbringer Potency: 570");
    expect(text).toContain("Disesteem Potency: 620");
    expect(text).toContain("Grants Scorn");
    expect(action("Living Shadow").hits.map((h) => h.potency)).toEqual([420, 570, 420, 420, 620]);
    expect(action("Living Shadow").pet).toBe(true);
    expect(tooltip("Disesteem")).toContain("Can only be executed while Scorn is active");
    expect(status("scorn").duration).toBe(30);
  });

  it("ties Salt and Darkness to Salted Earth", () => {
    expect(action("Salted Earth").dot).toEqual({ potency: 50, duration: 15, ground: true, delay: 0.76 });
    expect(action("Salt and Darkness").requires[0].status).toBe(status("saltedEarth").index);
    expect(action("Salt and Darkness").recast).toBe(20);
  });

  it("shortens Shadowstride's recast by 5 seconds with Unmend", () => {
    expect(tooltip("Unmend")).toContain("Additional Effect: Reduces the recast time of Shadowstride by 5 seconds");
    expect(tooltip("Shadowstride")).toContain("Maximum Charges: 2");
    expect(action("Unmend").reduce).toEqual([{ cd: action("Shadowstride").cd, seconds: 5 }]);
    expect(action("Shadowstride")).toMatchObject({ recast: 30, charges: 2 });
    // both charges spent, then a weaponskill or Unmend: the third Shadowstride is not ready yet, 5 s less so after Unmend
    const shadowstride = action("Shadowstride").id;
    const third = (gcd: number) => simulate(job, rotationOf(job, [A.hardSlash, shadowstride, shadowstride, gcd, shadowstride])).placed[4];
    const plain = third(A.syphon);
    const unmended = third(A.unmend);
    expect([plain.error.code, unmended.error.code]).toEqual(["notReady", "notReady"]);
    const wait = (p: typeof plain) => (p.error as { wait: number }).wait;
    expect(wait(plain) - wait(unmended)).toBeCloseTo(5, 6);
  });

  it("puts Salted Earth's patch down 0.76 s after the use, for 15 s: Salt and Darkness needs it", () => {
    expect(tooltip("Salted Earth")).toContain("Duration: 15s");
    expect(tooltip("Salt and Darkness")).toContain("standing in the corrupted patch of Salted Earth");
    expect(status("saltedEarth").duration).toBe(15);
    expect(action("Salted Earth").grant).toMatchObject([{ status: status("saltedEarth").index, delay: 0.76 }]);
    const base = rotationOf(job, [A.hardSlash, A.saltedEarth]);
    const salted = simulate(job, base).placed[1].at;
    /** Salt and Darkness held to `after` seconds after Salted Earth. */
    const saltAt = (after: number): SimResult => {
      const doc: RotationDoc = { ...base, steps: [...base.steps, { a: A.saltAndDarkness, t: +(salted + after).toFixed(2) }], loopStart: 3 };
      return simulate(job, doc);
    };
    const span = saltAt(15.5).spans.find((s) => s.status === status("saltedEarth").index);
    expect([span.from, span.to].map((t) => +(t - salted).toFixed(2))).toEqual([0.76, 15.76]);
    expect(saltAt(15.5).placed[2].ok).toBe(true);
    expect(saltAt(15.9).placed[2].error).toMatchObject({ code: "status", status: status("saltedEarth").index });
    expect(saltAt(0.5).placed[2].error).toMatchObject({ code: "status", status: status("saltedEarth").index });
    expect(saltAt(1).placed[2].ok).toBe(true);
  });

  it("starts Salted Earth's ticks with its patch, 0.76 s after the use", () => {
    expect(tooltip("Salted Earth")).toContain("Creates a patch of salted earth at your feet, dealing unaspected damage with a potency of 50 to any enemies who enter");
    const gcds = [A.syphon, A.souleater, A.hardSlash, A.syphon, A.souleater, A.hardSlash, A.syphon];
    const played = simulate(job, rotationOf(job, [A.hardSlash, A.saltedEarth, ...gcds]));
    const salted = played.placed[1].at;
    const ticks = played.events.filter((e) => e.kind === "dot" && e.src === 1).map((e) => +(e.at - salted).toFixed(2));
    // five ticks of 3 s, the first half a tick in, all from the patch's coming
    expect(ticks).toEqual([2.26, 5.26, 8.26, 11.26, 14.26]);
  });

  it("shares the recast of Carve and Spit with Abyssal Drain, and of Edge with Flood", () => {
    expect(tooltip("Carve and Spit")).toContain("Shares a recast timer with Abyssal Drain");
    expect(action("Carve and Spit").cd).toBe(action("Abyssal Drain").cd);
    expect(action("Edge of Shadow").cd).toBe(action("Flood of Shadow").cd);
    expect(action("Edge of Shadow").cd).not.toBe(action("Shadowbringer").cd);
  });

  it("leaves out what level 100 replaced", () => {
    for (const name of ["Blood Weapon", "Edge of Darkness", "Flood of Darkness", "Shadow Wall", "Grit"]) {
      expect(action(name), name).toBeUndefined();
    }
  });

  it("has an example that is the job's own actions", () => {
    const example = job.def.openers[0];
    [...example.prepull.map((s) => s.a), ...example.steps].forEach((id) => expect(job.byId.has(id), String(id)).toBe(true));
  });
});
