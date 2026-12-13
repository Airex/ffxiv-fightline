import { loadRotationJob } from "./index";
import { RawJob, RotationJob } from "../model";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/GNB.json";

const A = {
  keen: 16137, brutal: 16139, solid: 16145, burst: 16162, fang: 16146, claw: 16147, talon: 16150, doubleDown: 25760, sonic: 16153,
  reign: 36937, noble: 36938, lion: 36939, noMercy: 16138, bloodfest: 16164, zone: 16165, rip: 16156, tear: 16157, gouge: 16158,
  hyper: 25759,
};

describe("Gunbreaker rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[], speed = 420): SimResult => {
    const doc = rotationOf(job, steps);
    doc.settings.stats = { ...doc.settings.stats, speed };
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const cartridges = (result: SimResult, time: number) => result.series[0].filter(([t]) => t <= time + 1e-6).pop()[1];

  beforeAll(async () => {
    job = await loadRotationJob("GNB");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.solid)).toContain("Adds a Cartridge to your Powder Gauge");
    expect(tooltip(A.fang)).toContain("Cartridge Cost: 1");
    expect(tooltip(A.fang)).toContain("Maximum Charges: 2");
    expect(tooltip(A.fang)).toContain("Effect of Ready to Rip ends upon execution of any weaponskill");
    expect(tooltip(A.doubleDown)).toContain("Cartridge Cost: 2");
    expect(tooltip(A.noMercy)).toContain("Increases damage dealt by 20%");
    expect(tooltip(A.noMercy)).toContain("Grants Ready to Break");
    expect(tooltip(A.bloodfest)).toContain("adding 3 Cartridges to your Powder Gauge, and increasing maximum Cartridges to 6");
    expect(tooltip(A.bloodfest)).toContain("Grants Ready to Reign");
    expect(job.resources[0]).toMatchObject({ max: 3, maxWith: { max: 6 } });
    expect(job.byId.get(A.fang)).toMatchObject({ gcd: true, recast: 30, charges: 2, global: 2.5 });
    expect(job.byId.get(A.doubleDown)).toMatchObject({ gcd: true, recast: 60, charges: 1, global: 2.5 });
  });

  it("loads a cartridge with the combo and fires it with Burst Strike and Hypervelocity", () => {
    const result = play([A.keen, A.brutal, A.solid, A.burst, A.hyper, A.burst]);
    expect(cartridges(result, 5.5)).toBe(1);
    expect(at(result, A.burst, 0).ok).toBe(true);
    expect(at(result, A.hyper).potency).toBe(180);
    expect(at(result, A.burst, 1).error).toEqual({ code: "resource", resource: 0, amount: 1, has: 0 });
  });

  it("plays Gnashing Fang, Savage Claw and Wicked Talon with an ability after each", () => {
    const result = play([A.keen, A.bloodfest, A.fang, A.rip, A.claw, A.tear, A.talon, A.gouge]);
    expect(result.errors).toBe(0);
    expect([A.fang, A.rip, A.claw, A.tear, A.talon, A.gouge].map((id) => at(result, id).potency)).toEqual([440, 220, 500, 260, 560, 300]);
    // the three are weaponskills, each on the global cooldown
    expect(at(result, A.claw).at - at(result, A.fang).at).toBeCloseTo(2.5, 6);
  });

  it("loses the ability of a weaponskill when the next weaponskill comes first", () => {
    const result = play([A.keen, A.bloodfest, A.fang, A.claw, A.rip, A.tear]);
    expect(at(result, A.rip).error.code).toBe("status");
    expect(at(result, A.tear).ok).toBe(true);
  });

  it("takes Savage Claw and Wicked Talon only in their order, beside the Keen Edge combo", () => {
    expect(play([A.keen, A.bloodfest, A.claw]).placed[2].error).toEqual({ code: "combo", from: A.fang });
    expect(play([A.keen, A.bloodfest, A.fang, A.talon]).placed[3].error).toEqual({ code: "combo", from: A.claw });
    // Brutal Shell after Keen Edge still continues its combo with Gnashing Fang in between
    const mixed = play([A.keen, A.bloodfest, A.fang, A.brutal, A.claw, A.solid]);
    expect(mixed.errors).toBe(0);
    expect(at(mixed, A.brutal).potency).toBe(380);
    expect(at(mixed, A.solid).potency).toBe(460);
  });

  it("gives Gnashing Fang two charges on a recast of its own that speed shortens", () => {
    const steps = [A.keen, A.bloodfest, A.fang, A.claw, A.talon, A.fang, A.claw, A.talon, A.fang];
    const slow = play(steps);
    // charges at 2.5 s and 10 s; the first is back 30 s after 2.5 s: 12.5 s too early at 17.5 s... 15 s
    expect(at(slow, A.fang, 1).ok).toBe(true);
    expect(at(slow, A.fang, 2).error.code).toBe("notReady");
    expect((at(slow, A.fang, 2).error as { wait: number }).wait).toBeCloseTo(15, 6);
    const fast = play(steps, 837);
    // at 2.45 s a global cooldown, 30 s become 29.43 s
    expect((at(fast, A.fang, 2).error as { wait: number }).wait).toBeCloseTo(2.45 + 29.43 - 7 * 2.45, 2);
  });

  it("holds six cartridges under Bloodfest, and three without it", () => {
    const combo = [A.keen, A.brutal, A.solid];
    const capped = play([...combo, ...combo, ...combo, ...combo]);
    expect(cartridges(capped, 30)).toBe(3);
    expect(capped.wasted[0]).toBe(1);
    const fest = play([...combo, A.bloodfest, ...combo, ...combo]);
    expect(cartridges(fest, 6)).toBe(4);
    expect(cartridges(fest, 21)).toBe(6);
    expect(fest.wasted[0]).toBe(0);
    // Bloodfest is over after 30 s: what was over three is gone when the next cartridge is asked for
    const late = play([...combo, A.bloodfest, ...combo, ...combo, ...combo, ...combo, ...combo, A.doubleDown, A.burst, A.burst]);
    expect(at(late, A.doubleDown).ok).toBe(true);
    expect(at(late, A.burst, 0).ok).toBe(true);
    expect(at(late, A.burst, 1).ok).toBe(false);
  });

  it("needs No Mercy for Sonic Break and deals a fifth more under it", () => {
    const result = play([A.keen, A.noMercy, A.sonic, A.keen]);
    expect(result.errors).toBe(0);
    expect(at(result, A.sonic).factor).toBeCloseTo(1.2, 6);
    expect(play([A.keen, A.sonic]).placed[1].error.code).toBe("status");
  });

  it("follows Bloodfest with Reign of Beasts, Noble Blood and Lion Heart", () => {
    const result = play([A.keen, A.bloodfest, A.reign, A.noble, A.lion, A.lion]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
    expect([A.reign, A.noble, A.lion].map((id) => at(result, id).potency)).toEqual([800, 900, 1000]);
    expect(play([A.keen, A.reign]).placed[1].error.code).toBe("status");
  });
});
