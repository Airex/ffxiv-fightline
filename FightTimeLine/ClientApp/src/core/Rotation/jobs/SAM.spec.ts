import { loadRotationJob } from "./index";
import { RawJob, RotationJob } from "../model";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/SAM.json";

const A = {
  gyofu: 36963, jinpu: 7478, gekko: 7481, shifu: 7479, kasha: 7482, yukikaze: 7480, enpi: 7486, higanbana: 7489, midare: 7487,
  kaeshi: 16486, tendo: 36966, tendoKaeshi: 36968, ogi: 25781, kaeshiNamikiri: 25782, meikyo: 7499, ikishoten: 16482,
  shinten: 7490, senei: 16481, zanshin: 36964, shoha: 16487, gyoten: 7492, hagakure: 7495, yaten: 7493, tengentsu: 36962,
};
const KENKI = 0;
const SETSU = 1;
const GETSU = 2;
const KA = 3;
const MEDITATION = 4;

describe("Samurai rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[]): SimResult => simulate(job, rotationOf(job, steps));
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const gauge = (result: SimResult, resource: number, time = Infinity) => result.series[resource].filter(([t]) => t <= time + 1e-6).pop()[1];
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  // the three Sen, each from its combo
  const moon = [A.gyofu, A.jinpu, A.gekko];
  const flower = [A.gyofu, A.shifu, A.kasha];
  const snow = [A.gyofu, A.yukikaze];

  beforeAll(async () => {
    job = await loadRotationJob("SAM");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.jinpu)).toContain("Fugetsu Effect: Increases damage dealt by 13%");
    expect(tooltip(A.shifu)).toContain("auto-attack delay by 13%");
    expect(tooltip(A.jinpu).match(/Duration: 40s/g).length).toBe(1);
    expect(status("fugetsu")).toMatchObject({ duration: 40, damage: 1.13 });
    expect(status("fuka")).toMatchObject({ duration: 40, haste: 13 });
    expect(tooltip(A.gyofu)).toContain("Increases Kenki Gauge by 5");
    expect(tooltip(A.jinpu)).toContain("Combo Bonus: Increases Kenki Gauge by 5");
    expect(tooltip(A.yukikaze)).toContain("Combo Bonus: Increases Kenki Gauge by 15");
    expect(tooltip(A.yukikaze)).toContain("Combo Bonus: Grants Setsu");
    expect(tooltip(A.gekko)).toContain("Combo Bonus: Increases Kenki Gauge by 10");
    expect(tooltip(A.gekko)).toContain("Combo Bonus: Grants Getsu");
    expect(tooltip(A.kasha)).toContain("Combo Bonus: Grants Ka");
    expect(tooltip(A.higanbana)).toContain("Can only be executed after accumulating 1 Sen");
    expect(tooltip(A.midare)).toContain("Can only be executed after accumulating 3 Sen");
    expect(tooltip(A.tendo)).toContain("Can only be executed while under the effect of Tendo, and after accumulating 3 Sen");
    expect(tooltip(A.midare)).toContain("Grants a stack of Meditation, up to a maximum of 3");
    expect(tooltip(A.midare)).toContain("Grants Tsubame-gaeshi Ready");
    expect(tooltip(A.shoha)).toContain("after accumulating three stacks of Meditation");
    expect(tooltip(A.meikyo)).toContain("Execute up to 3 weaponskill combos without meeting combo prerequisites. Does not affect Iaijutsu or Ogi Namikiri");
    expect(tooltip(A.meikyo)).toContain("Successfully landing Gekko grants Fugetsu, and successfully landing Kasha grants Fuka");
    expect(tooltip(A.meikyo)).toContain("Grants Tendo");
    expect(tooltip(A.meikyo)).toContain("Maximum Charges: 2");
    expect(status("meikyo")).toMatchObject({ duration: 20, stacks: 3 });
    expect(tooltip(A.ikishoten)).toContain("Increases Kenki Gauge by 50");
    expect(tooltip(A.ikishoten)).toContain("Grants Ogi Namikiri Ready");
    expect(tooltip(A.ikishoten)).toContain("Grants Zanshin Ready");
    expect(tooltip(A.hagakure)).toContain("Each Sen converted increases your Kenki Gauge by 10");
    // what the traits of level 100 change, and the game data still has the old value of
    expect(job.byId.get(A.midare).cast).toBe(1.3);
    expect(job.byId.get(A.ogi).cast).toBe(1.3);
    expect(job.byId.get(A.senei).recast).toBe(60);
    expect(job.byId.get(A.meikyo)).toMatchObject({ charges: 2, recast: 55 });
  });

  it("ties the combos to Gyofu, and each Tsubame-gaeshi to its Iaijutsu", () => {
    expect(tooltip(A.jinpu)).toContain("Combo Action: Gyofu");
    expect(tooltip(A.yukikaze)).toContain("Combo Action: Gyofu");
    expect([A.jinpu, A.shifu, A.yukikaze].map((id) => job.byId.get(id).comboFrom)).toEqual([A.gyofu, A.gyofu, A.gyofu]);
    expect(job.byId.get(A.kaeshi)).toMatchObject({ comboFrom: A.midare, mustCombo: true });
    expect(job.byId.get(A.tendoKaeshi)).toMatchObject({ comboFrom: A.tendo, mustCombo: true });
    expect(job.byId.get(A.kaeshiNamikiri)).toMatchObject({ comboFrom: A.ogi, mustCombo: true });
    // those run beside the Gyofu combos
    expect(job.chainKeeps[job.byId.get(A.kaeshi).chain]).toBe(true);
    expect(job.chainKeeps[job.byId.get(A.gekko).chain]).toBe(false);
  });

  it("opens a Sen with each combo and fills the Kenki Gauge", () => {
    const result = play([...moon, ...flower, ...snow]);
    expect(result.errors).toBe(0);
    expect(result.placed.map((p) => p.potency)).toEqual([240, 300, 420, 240, 300, 420, 240, 340]);
    expect([SETSU, GETSU, KA].map((r) => gauge(result, r))).toEqual([1, 1, 1]);
    expect(gauge(result, KENKI)).toBe(5 + 5 + 10 + 5 + 5 + 10 + 5 + 15);
    // a Sen that is open already is lost
    const twice = play([...moon, ...moon]);
    expect(twice.wasted[GETSU]).toBe(1);
  });

  it("shortens the global cooldown, casts and auto-attacks under Fuka", () => {
    const result = play([...flower, A.gyofu, A.gyofu, A.higanbana, A.gyofu]);
    const times = result.placed.map((p) => p.at);
    // Shifu grants Fuka as it lands: its own recast is still 2.5 s
    expect(times[2] - times[1]).toBeCloseTo(2.5, 6);
    expect(times[3] - times[2]).toBeCloseTo(2.17, 6);
    expect(times[4] - times[3]).toBeCloseTo(2.17, 6);
    // 1.3 s of cast become 1.13 s, inside the global cooldown
    expect(at(result, A.higanbana).cast).toBeCloseTo(1.13, 6);
    expect(times[6] - times[5]).toBeCloseTo(2.17, 6);
    // 2.64 s between auto-attacks, 13% less under Fuka
    const autos = (r: SimResult) => r.events.filter((e) => e.kind === "auto").map((e) => e.at);
    const slow = autos(play([...moon, A.gyofu, A.gyofu, A.gyofu]));
    const fast = autos(result);
    expect(slow[4] - slow[3]).toBeCloseTo(2.64, 6);
    expect(fast[5] - fast[4]).toBeCloseTo(2.64 * 0.87, 6);
  });

  it("shows the Iaijutsu of the Sen that are open", () => {
    const one = play([...moon, A.midare, A.higanbana]);
    expect(at(one, A.midare).error).toEqual({ code: "resource", resource: SETSU, amount: 3, has: 1 });
    expect(at(one, A.higanbana).ok).toBe(true);
    expect(gauge(one, GETSU)).toBe(0);
    expect(gauge(one, MEDITATION)).toBe(1);
    const two = play([...moon, ...flower, A.higanbana]);
    expect(at(two, A.higanbana).error).toEqual({ code: "resource", resource: SETSU, amount: 1, has: 2 });
    const three = play([...moon, ...flower, ...snow, A.midare, A.kaeshi, A.kaeshi]);
    expect(at(three, A.midare).potency).toBe(680);
    expect(at(three, A.kaeshi, 0).potency).toBe(680);
    expect(at(three, A.kaeshi, 1).error).toEqual({ code: "combo", from: A.midare });
    expect([SETSU, GETSU, KA].map((r) => gauge(three, r))).toEqual([0, 0, 0]);
    // both are critical hits, and Fugetsu is up
    expect(at(three, A.midare).factor).toBeGreaterThan(1.13 * 1.3);
  });

  it("repeats an Iaijutsu with Tsubame-gaeshi after other weaponskills too", () => {
    const result = play([...moon, ...flower, ...snow, A.midare, A.gyofu, A.jinpu, A.kaeshi, A.gekko]);
    expect(result.errors).toBe(0);
    // the Gyofu combo goes on around it
    expect(at(result, A.gekko, 1).potency).toBe(420);
    expect(play([...moon, A.kaeshi]).placed[3].error).toEqual({ code: "combo", from: A.midare });
  });

  it("lets three weaponskills of a combo come without the steps before them under Meikyo Shisui", () => {
    const result = play([A.gyofu, A.meikyo, A.gekko, A.kasha, A.yukikaze, A.gekko]);
    expect(result.placed.filter((p) => p.action.gcd).map((p) => p.potency)).toEqual([240, 420, 420, 340, 210]);
    expect([SETSU, GETSU, KA].map((r) => gauge(result, r))).toEqual([1, 1, 1]);
    // Gekko and Kasha grant what Jinpu and Shifu would have
    const spans = (id: string) => result.spans.filter((s) => s.status === status(id).index).length;
    expect(spans("fugetsu")).toBe(1);
    expect(spans("fuka")).toBe(1);
    expect(at(result, A.gekko, 1).comboMissed).toBe(true);
  });

  it("turns Midare Setsugekka into Tendo Setsugekka under Tendo", () => {
    const tendo = status("tendo").index;
    const result = play([A.gyofu, A.meikyo, A.gekko, A.kasha, A.yukikaze, A.midare, A.tendo, A.kaeshi, A.tendoKaeshi, A.tendo]);
    expect(at(result, A.midare).error).toEqual({ code: "status", status: tendo, stacks: 0, not: true });
    expect(at(result, A.tendo, 0).potency).toBe(1100);
    expect(at(result, A.kaeshi).error).toEqual({ code: "combo", from: A.midare });
    expect(at(result, A.tendoKaeshi).potency).toBe(1100);
    // Tendo is spent
    expect(at(result, A.tendo, 1).error.code).toBe("status");
  });

  it("needs Ikishoten for Ogi Namikiri and Zanshin, and three stacks of Meditation for Shoha", () => {
    expect(play([A.gyofu, A.ogi]).placed[1].error.code).toBe("status");
    expect(play([A.gyofu, A.zanshin]).placed[1].error.code).toBe("status");
    const result = play([A.gyofu, A.ikishoten, A.ogi, A.zanshin, A.kaeshiNamikiri, A.shoha, A.kaeshiNamikiri]);
    expect(at(result, A.ogi).potency).toBe(1000);
    expect(at(result, A.zanshin).potency).toBe(940);
    expect(at(result, A.kaeshiNamikiri, 0).potency).toBe(1000);
    expect(at(result, A.kaeshiNamikiri, 1).error.code).toBe("combo");
    expect(at(result, A.shoha).error).toEqual({ code: "resource", resource: MEDITATION, amount: 3, has: 1 });
    expect(gauge(result, KENKI)).toBe(5);
  });

  it("spends Kenki as the tooltips say, and gets it back for Sen with Hagakure", () => {
    expect(tooltip(A.shinten)).toContain("Kenki Gauge Cost: 25");
    expect(tooltip(A.senei)).toContain("Kenki Gauge Cost: 25");
    expect(tooltip(A.zanshin)).toContain("Kenki Gauge Cost: 50");
    expect(tooltip(A.gyoten)).toContain("Kenki Gauge Cost: 10");
    const result = play([...moon, A.shinten, ...flower, A.hagakure, A.shinten, A.gyofu, A.gyofu, A.hagakure]);
    expect(at(result, A.shinten, 0).error).toMatchObject({ code: "resource", amount: 25, has: 20 });
    expect(at(result, A.hagakure, 0).ok).toBe(true);
    expect(at(result, A.shinten, 1).ok).toBe(true);
    expect(gauge(result, KENKI)).toBe(20 + 20 + 20 - 25 + 5 + 5);
    // no Sen: nothing to convert
    expect(at(result, A.hagakure, 1).error.code).toBe("resource");
  });

  it("gives 10 Kenki with Tengentsu at the rate it is hit on a boss, 95%", () => {
    expect(tooltip(A.tengentsu)).toContain("Duration: 4s");
    expect(tooltip(A.tengentsu)).toContain("Grants Tengentsu's Foresight and increases Kenki Gauge by 10 when hit");
    // Fill does not add it (it does not know when the boss hits): placed or imported, it gives the Kenki
    expect(job.byId.get(A.tengentsu)).toMatchObject({ recast: 15, utility: true });
    expect(job.byId.get(A.tengentsu).gain).toMatchObject([{ resource: KENKI, amount: 10, chance: 0.95 }]);
    // at its average rate: a hidden counter takes 0.95 a use, and 10 Kenki come whole each time it
    // reaches 1: none the first time, then 10 each time for 19 uses (Kasha out of its combo gives none)
    const uses = 10;
    const steps = Array.from({ length: uses }, () => [A.kasha, A.tengentsu, ...Array.from({ length: 6 }, () => A.kasha)]).flat();
    const result = play(steps);
    expect(result.errors).toBe(0);
    const gained = result.placed
      .filter((p) => p.action.id === A.tengentsu)
      .map((p) => gauge(result, KENKI, p.at) - gauge(result, KENKI, p.at - 1e-3));
    expect(gained).toEqual([0, 10, 10, 10, 10, 10, 10, 10, 10, 10]);
    expect(gauge(result, KENKI)).toBe(90);
  });

  it("plays The Balance's opener as the chart has it", () => {
    const result = simulate(job, exampleOf(job));
    expect(result.errors).toBe(0);
    // Meikyo Shisui before the pull: Gekko, Kasha and Yukikaze open the three Sen at once
    expect(result.placed.filter((p) => p.part === "opener" && p.action.gcd).slice(0, 3).map((p) => p.potency)).toEqual([420, 420, 340]);
    expect(at(result, A.tendo, 0).at).toBeLessThan(8);
    expect(at(result, A.tendo, 1).ok).toBe(true);
    // Higanbana on one Sen, then Shoha on the third stack of Meditation
    expect(at(result, A.higanbana).ok).toBe(true);
    expect(at(result, A.shoha).potency).toBe(640);
    expect(result.wasted.every((w) => w === 0)).toBe(true);
    expect(gauge(result, KENKI)).toBe(0);
  });
});
