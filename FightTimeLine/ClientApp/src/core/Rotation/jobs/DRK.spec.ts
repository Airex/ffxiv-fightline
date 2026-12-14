import { loadRotationJob } from "./index";
import { RawAction, RawJob, RotationJob } from "../model";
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
    expect(action("Salted Earth").dot).toEqual({ potency: 50, duration: 15, ground: true });
    expect(action("Salt and Darkness").requires[0].status).toBe(status("saltedEarth").index);
    expect(action("Salt and Darkness").recast).toBe(20);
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
