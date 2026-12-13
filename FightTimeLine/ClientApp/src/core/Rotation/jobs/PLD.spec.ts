import { loadRotationJob } from "./index";
import { RawJob, RotationJob } from "../model";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/PLD.json";

const A = {
  fast: 9, riot: 15, royal: 3539, atonement: 16460, supplication: 36918, sepulchre: 36919, goring: 3538, holySpirit: 7384,
  confiteor: 16459, faith: 25748, truth: 25749, valor: 25750, fightOrFlight: 20, imperator: 36921, honor: 36922, expiacion: 25747,
  circle: 23, clemency: 3541,
};

describe("Paladin rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[]): SimResult => simulate(job, rotationOf(job, steps));
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];

  beforeAll(async () => {
    job = await loadRotationJob("PLD");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.royal)).toContain("Combo Bonus: Grants Atonement Ready");
    expect(tooltip(A.royal)).toContain("Combo Bonus: Grants Divine Might");
    expect(tooltip(A.holySpirit)).toContain("The effect of Divine Might will be prioritized over Requiescat");
    expect(tooltip(A.imperator)).toContain("Grants 4 stacks of Requiescat");
    expect(tooltip(A.imperator)).toContain("Grants Confiteor Ready");
    expect(tooltip(A.fightOrFlight)).toContain("Increases damage dealt by 25%");
    expect(tooltip(A.fightOrFlight)).toContain("Grants Goring Blade Ready");
    expect(tooltip(A.valor)).toContain("Grants Blade of Honor Ready");
    expect(job.statuses.find((s) => s.id === "fightOrFlight")).toMatchObject({ damage: 1.25, duration: 20 });
    expect(job.statuses.find((s) => s.id === "requiescat")).toMatchObject({ stacks: 4, duration: 30 });
    expect(job.resources).toEqual([]);
  });

  it("gets Atonement and Divine Might from the combo, not from Royal Authority alone", () => {
    const combo = play([A.fast, A.riot, A.royal, A.atonement, A.supplication, A.sepulchre]);
    expect(combo.errors).toBe(0);
    expect(combo.placed.map((p) => p.potency)).toEqual([220, 330, 460, 460, 500, 540]);
    const alone = play([A.royal, A.atonement]);
    expect(alone.placed[0].potency).toBe(200);
    expect(alone.placed[1].error.code).toBe("status");
    // the three go in their order
    expect(play([A.fast, A.riot, A.royal, A.supplication]).placed[3].ok).toBe(false);
  });

  it("casts Holy Spirit, unless Divine Might or Requiescat makes it instant and stronger", () => {
    const cast = play([A.holySpirit, A.fast]);
    expect(cast.placed[0].cast).toBe(1.5);
    // it lands when the cast ends
    expect(cast.events.find((e) => e.kind === "action").at).toBe(1.5);
    expect(cast.placed[0].potency).toBe(400);
    expect(cast.placed[1].at).toBe(2.5);

    const mighty = play([A.fast, A.riot, A.royal, A.holySpirit, A.holySpirit]);
    expect(at(mighty, A.holySpirit, 0)).toMatchObject({ cast: 0, potency: 500 });
    // Divine Might is spent: the second one is cast again
    expect(at(mighty, A.holySpirit, 1)).toMatchObject({ cast: 1.5, potency: 400 });

    // with both up Divine Might goes first, then a stack of Requiescat
    const both = play([A.fast, A.riot, A.royal, A.imperator, A.holySpirit, A.holySpirit, A.confiteor]);
    expect(at(both, A.holySpirit, 0).potency).toBe(500);
    expect(at(both, A.holySpirit, 1)).toMatchObject({ cast: 0, potency: 700 });
    expect(at(both, A.confiteor).potency).toBe(1000);
  });

  it("plays Confiteor and the three blades on the four stacks of Requiescat, in their order", () => {
    const burst = play([A.fast, A.imperator, A.confiteor, A.faith, A.truth, A.valor, A.honor, A.holySpirit]);
    expect(burst.errors).toBe(0);
    expect([A.confiteor, A.faith, A.truth, A.valor, A.honor].map((id) => at(burst, id).potency)).toEqual([1000, 760, 880, 1000, 1000]);
    // the stacks are gone: Holy Spirit is cast
    expect(at(burst, A.holySpirit)).toMatchObject({ cast: 1.5, potency: 400 });

    const wrong = play([A.fast, A.imperator, A.confiteor, A.truth]);
    expect(at(wrong, A.truth).error).toEqual({ code: "combo", from: A.faith });
    expect(play([A.fast, A.confiteor]).placed[1].error.code).toBe("status");
    expect(play([A.fast, A.honor]).placed[1].error.code).toBe("status");
  });

  it("keeps the sword combo through the Confiteor spells and Atonement", () => {
    const result = play([A.fast, A.imperator, A.riot, A.confiteor, A.faith, A.royal, A.atonement]);
    expect(result.errors).toBe(0);
    expect(at(result, A.royal).potency).toBe(460);
  });

  it("deals a quarter more under Fight or Flight, and needs it for Goring Blade", () => {
    const result = play([A.fast, A.fightOrFlight, A.goring, A.fast]);
    expect(result.errors).toBe(0);
    expect(at(result, A.goring).factor).toBeCloseTo(1.25, 6);
    expect(at(result, A.fast, 0).factor).toBeCloseTo(1, 6);
    expect(play([A.fast, A.goring]).placed[1].error.code).toBe("status");
  });

  it("ticks Circle of Scorn with the buffs it was used under", () => {
    const result = play([A.fast, A.fightOrFlight, A.circle, A.riot, A.royal]);
    const ticks = result.events.filter((e) => e.kind === "dot");
    // used at 1.3 s: its ticks at 2.8 s and 5.8 s land before the rotation ends at 7.5 s
    expect(ticks.length).toBe(2);
    expect(at(result, A.circle).potency).toBe(140 + 2 * 30);
    const plain = play([A.fast, A.circle, A.riot]).events.find((e) => e.kind === "dot");
    expect(ticks[0].damage / plain.damage).toBeCloseTo(1.25, 6);
  });

  it("takes a global cooldown for Clemency", () => {
    const result = play([A.clemency, A.fast]);
    expect(result.placed[0].action.gcd).toBe(true);
    expect(result.placed[1].at).toBe(2.5);
  });
});
