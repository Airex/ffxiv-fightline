import { loadRotationJob } from "./index";
import { POTION, RawJob, RotationJob } from "../model";
import { ownBuffs } from "../partyBuffs";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/NIN.json";

const A = {
  spinningEdge: 2240, gustSlash: 2242, aeolianEdge: 2255, armorCrush: 3563, raiju: 25778, kamaitachi: 25774, fuma: 2265,
  raiton: 2267, suiton: 2271, hyosho: 16492, kassatsu: 2264, tenChiJin: 7403, tcjFuma: 18873, tcjRaiton: 18877, tcjSuiton: 18881,
  tenriJindo: 36961, dokumori: 36957, kunaisBane: 36958, meisui: 16489, bunshin: 16493, dream: 3566, bhavacakra: 7402,
  zeshoMeppo: 36960, ten: 2259,
};
const NINKI = 0;
const KAZEMATOI = 1;

describe("Ninja rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[], prepull: { a: number; at: number }[] = []): SimResult => {
    const doc = rotationOf(job, steps);
    doc.prepull = prepull;
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const gauge = (result: SimResult, resource: number, time = Infinity) => result.series[resource].filter(([t]) => t <= time + 1e-6).pop()[1];
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const combo = [A.spinningEdge, A.gustSlash, A.aeolianEdge];

  beforeAll(async () => {
    job = await loadRotationJob("NIN");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.ten)).toContain("Maximum Charges: 2");
    expect(tooltip(A.ten)).toContain("Triggers the cooldown of weaponskills, mudra, and Ninjutsu upon execution");
    expect(tooltip(A.fuma)).toContain("Mudra Combination: Any one of the Ten, Chi, or Jin mudra");
    expect(tooltip(A.raiton)).toContain("Mudra Combination: Ten→Chi or Jin→Chi");
    expect(tooltip(A.suiton)).toContain("Mudra Combination: Ten→Chi→Jin or Chi→Ten→Jin");
    expect(tooltip(A.hyosho)).toContain("Mudra Combination: Ten→Jin or Chi→Jin");
    expect(tooltip(A.hyosho)).toContain("Can only be executed while under the effect of Kassatsu");
    expect(tooltip(A.kassatsu)).toContain("without consumption of mudra charges");
    expect(tooltip(A.kassatsu)).toContain("Increases damage for the next ninjutsu action by 30%");
    expect(tooltip(A.raiton)).toContain("Grants a stack of Raiju Ready");
    expect(tooltip(A.raiton)).toContain("Effect of Raiju Ready ends upon execution of any melee weaponskill");
    expect(tooltip(A.suiton)).toContain("Grants Shadow Walker");
    expect(tooltip(A.tenChiJin)).toContain("Cannot be executed while under the effect of Kassatsu");
    expect(tooltip(A.tenChiJin)).toContain("Grants Tenri Jindo Ready");
    expect(tooltip(A.tenChiJin)).toContain("Only ninjutsu available while active");
    expect(tooltip(A.bunshin)).toContain("Grants 5 stacks of Bunshin");
    expect(tooltip(A.bunshin)).toContain("Melee Attack Potency: 160");
    expect(tooltip(A.bunshin)).toContain("Ninki Gauge increases by 5 each time your shadow lands an attack");
    expect(tooltip(A.bunshin)).toContain("Grants Phantom Kamaitachi Ready");
    expect(tooltip(A.armorCrush)).toContain("Combo Bonus: Grants 2 stacks of Kazematoi");
    expect(tooltip(A.armorCrush)).toContain("Maximum Stacks: 5");
    expect(tooltip(A.aeolianEdge)).toContain("Potencies are increased by 100 while under the effect of Kazematoi");
    expect(tooltip(A.dokumori)).toContain("Increases target's damage taken by 5%");
    expect(tooltip(A.dokumori)).toContain("Increases Ninki Gauge by 40");
    expect(tooltip(A.dokumori)).toContain("Grants Higi");
    expect(tooltip(A.kunaisBane)).toContain("Increases damage you deal target by 10%");
    expect(tooltip(A.meisui)).toContain("increasing the Ninki Gauge by 50");
    expect(tooltip(A.meisui)).toContain("Increases the potency of Zesho Meppo to 850 and Bhavacakra to 550");
    expect(tooltip(A.dream)).toContain("a threefold attack, each hit with a potency of 180");
    expect(status("kunaisBane")).toMatchObject({ duration: 15, damage: 1.1 });
    expect(status("dokumori")).toMatchObject({ duration: 20, damage: 1.05 });
    expect(status("raijuReady")).toMatchObject({ duration: 30, stacks: 3 });
    expect(job.def).toMatchObject({ haste: 15, mainStat: "Dexterity", jobMod: 110 });
    expect(job.potions.every((p) => p.stat === "Dexterity")).toBe(true);
    expect(ownBuffs(job)).toEqual(["NIN.dokumori"]);
  });

  it("makes a ninjutsu one step with its mudras: half a second each, then a second and a half", () => {
    expect(job.byId.get(A.fuma)).toMatchObject({ gcd: true, fixed: true, cast: 0.5, global: 2, charges: 2, recast: 20 });
    expect(job.byId.get(A.raiton)).toMatchObject({ cast: 1, global: 2.5 });
    expect(job.byId.get(A.suiton)).toMatchObject({ cast: 1.5, global: 3 });
    // the three share the recast of the mudras
    expect(new Set([A.fuma, A.raiton, A.suiton].map((id) => job.byId.get(id).cd)).size).toBe(1);
    const result = play([A.spinningEdge, A.raiton, A.spinningEdge, A.spinningEdge]);
    const times = result.placed.map((p) => p.at);
    // the global cooldown is 2.12 s; Raiton takes 2.5 s whatever the speed
    expect(times[1] - times[0]).toBeCloseTo(2.12, 6);
    expect(times[2] - times[1]).toBeCloseTo(2.5, 6);
    expect(times[3] - times[2]).toBeCloseTo(2.12, 6);
    // it lands after its mudras
    expect(result.events.find((e) => e.potency === 740).at).toBeCloseTo(times[1] + 1, 6);
    expect(result.idle).toBeCloseTo(0, 6);
  });

  it("has two charges of the mudras, and room for one ability after a ninjutsu", () => {
    const result = play([A.spinningEdge, A.raiton, A.fuma, A.raiton, A.spinningEdge]);
    expect(at(result, A.raiton, 0).ok).toBe(true);
    expect(at(result, A.fuma).ok).toBe(true);
    // both charges used at 2.12 s and 4.62 s: the first is back at 22.12 s
    expect(at(result, A.raiton, 1).error).toMatchObject({ code: "notReady" });
    expect((at(result, A.raiton, 1).error as { wait: number }).wait).toBeCloseTo(22.12 - 6.62, 2);
    // a ninjutsu locks 0.8 s after its mudras: of the 1.5 s left, one ability of 0.5 s takes what remains
    expect([A.fuma, A.raiton, A.suiton, A.tcjFuma, A.tcjRaiton, A.tcjSuiton].map((id) => job.byId.get(id).lock)).toEqual([0.8, 0.8, 0.8, 0.8, 0.8, 0.8]);
    const woven = play([A.spinningEdge, A.raiton, A.dream, A.dokumori, A.spinningEdge]);
    expect(at(woven, A.dream).ok).toBe(true);
    expect(at(woven, A.dokumori).error).toEqual({ code: "noRoom" });
  });

  it("takes no charge under Kassatsu, and deals 30% more", () => {
    const plain = play([A.spinningEdge, A.raiton]);
    // three in a row: the first is Kassatsu's, the other two take the two charges
    const result = play([A.spinningEdge, A.kassatsu, A.raiton, A.raiton, A.raiton, A.raiton]);
    expect(result.placed.slice(0, 5).every((p) => p.ok)).toBe(true);
    expect(at(result, A.raiton, 3).error.code).toBe("notReady");
    expect(at(result, A.raiton, 0).damage / at(plain, A.raiton).damage).toBeCloseTo(1.3, 6);
    expect(at(result, A.raiton, 1).factor).toBeCloseTo(1, 6);
    // Kassatsu is spent by the first
    expect(play([A.spinningEdge, A.kassatsu, A.raiton, A.hyosho]).placed[3].error.code).toBe("status");
    const ice = play([A.spinningEdge, A.kassatsu, A.hyosho]);
    expect(at(ice, A.hyosho).potency).toBe(1300);
    expect(at(ice, A.hyosho).factor).toBeCloseTo(1.3, 6);
  });

  it("gives the three ninjutsu of Ten Chi Jin in their order, a second each and a second and a half for the last", () => {
    const tcj = status("tenChiJin").index;
    expect(job.byId.get(A.tcjRaiton).name.en).toBe("Raiton (Ten Chi Jin)");
    expect(job.byId.get(A.tcjRaiton).name.ja).toContain("天地人");
    const result = play([A.spinningEdge, A.tenChiJin, A.tcjFuma, A.tcjRaiton, A.tcjSuiton, A.spinningEdge, A.tcjFuma]);
    const times = result.placed.map((p) => p.at);
    expect(result.placed.slice(0, 6).every((p) => p.ok)).toBe(true);
    expect([times[3] - times[2], times[4] - times[3], times[5] - times[4]].map((t) => +t.toFixed(2))).toEqual([1, 1, 1.5]);
    expect(at(result, A.tcjFuma, 1).error).toEqual({ code: "status", status: tcj, stacks: 3 });
    // out of order, and the ordinary ninjutsu during it
    const wrong = play([A.spinningEdge, A.tenChiJin, A.tcjRaiton, A.raiton]);
    expect(at(wrong, A.tcjRaiton).error).toEqual({ code: "status", status: tcj, stacks: 2 });
    expect(at(wrong, A.raiton).error).toEqual({ code: "status", status: tcj, stacks: 0, not: true });
    const kassatsu = play([A.spinningEdge, A.kassatsu, A.tenChiJin]);
    expect(at(kassatsu, A.tenChiJin).error).toMatchObject({ code: "status", not: true });
    // nothing else while it lasts, though it would fit in time: no ability, no potion. Between its
    // ninjutsu nothing fits in time (0.8 s of lock in 1 s), so they are pressed before the first:
    // Ten Chi Jin at 0.5 s is over at 1 s, and each would be over at 1.5 s, before 2.12 s.
    // Tenri Jindo once after it
    const tenri = play([
      A.spinningEdge, A.tenChiJin, A.tenriJindo, A.dokumori, POTION, A.tcjFuma, A.tcjRaiton, A.tcjSuiton, A.tenriJindo, A.spinningEdge, A.tenriJindo,
    ]);
    const only = { code: "status", status: tcj, stacks: 0, not: true };
    expect(at(tenri, A.tenriJindo, 0).error).toEqual(only);
    expect(at(tenri, A.dokumori).error).toEqual(only);
    expect(at(tenri, POTION).error).toEqual(only);
    expect(at(tenri, A.tcjSuiton).ok).toBe(true);
    expect(at(tenri, A.tenriJindo, 1).potency).toBe(1100);
    expect(at(tenri, A.tenriJindo, 2).error.code).toBe("status");
  });

  it("keeps Raiju Ready through a ninjutsu and Phantom Kamaitachi, and loses it to a melee weaponskill", () => {
    const kept = play([A.spinningEdge, A.raiton, A.raiton, A.raiju, A.raiju, A.raiju]);
    expect([0, 1, 2].map((n) => at(kept, A.raiju, n).ok)).toEqual([true, true, false]);
    const lost = play([A.spinningEdge, A.raiton, A.gustSlash, A.raiju]);
    expect(at(lost, A.raiju).error.code).toBe("status");
    // Fleeting Raiju leaves the combo as it is
    const through = play([A.spinningEdge, A.raiton, A.raiju, A.gustSlash]);
    expect(at(through, A.gustSlash).potency).toBe(400);
  });

  it("lets the shadow of Bunshin strike with five weaponskills, but not with a ninjutsu", () => {
    const result = play([A.spinningEdge, A.dokumori, A.gustSlash, A.bunshin, A.kamaitachi, A.fuma, A.aeolianEdge, ...combo, A.spinningEdge, A.gustSlash]);
    expect(result.errors).toBe(0);
    // 5 + 40 + 5: enough for Bunshin
    expect(gauge(result, NINKI, 3.5)).toBe(0);
    expect(at(result, A.kamaitachi).potency).toBe(700);
    expect(at(result, A.fuma).potency).toBe(500);
    // Aeolian Edge from the rear as a combo, and the shadow's 160
    expect(at(result, A.aeolianEdge, 0).potency).toBe(460 + 160);
    const shadowed = result.placed.filter((p) => p.action.kind === "weaponskill" && p.potency % 20 === 0 && [460 + 160, 300 + 160, 400 + 160].includes(p.potency));
    expect(shadowed.length).toBe(5);
    expect(at(result, A.gustSlash, 2).potency).toBe(400);
    expect(play([A.spinningEdge, A.bunshin]).placed[1].error).toMatchObject({ code: "resource", amount: 50, has: 5 });
  });

  it("adds 100 to Aeolian Edge for a stack of Kazematoi", () => {
    const result = play([A.spinningEdge, A.gustSlash, A.armorCrush, ...combo, ...combo, ...combo]);
    expect(at(result, A.armorCrush).potency).toBe(500);
    expect([0, 1, 2].map((n) => at(result, A.aeolianEdge, n).potency)).toEqual([560, 560, 460]);
    expect(gauge(result, KAZEMATOI)).toBe(0);
  });

  it("needs Shadow Walker for Kunai's Bane and Meisui, and Higi for Zesho Meppo", () => {
    expect(play([A.spinningEdge, A.kunaisBane]).placed[1].error.code).toBe("status");
    const result = play([A.spinningEdge, A.suiton, A.kunaisBane, A.spinningEdge, A.meisui, A.spinningEdge]);
    expect(at(result, A.kunaisBane).ok).toBe(true);
    // Shadow Walker is spent by it
    expect(at(result, A.meisui).error.code).toBe("status");
    expect(at(result, A.spinningEdge, 2).factor).toBeCloseTo(1.1, 6);
    const higi = status("higi").index;
    const swap = play([A.spinningEdge, A.suiton, A.meisui, A.spinningEdge, A.bhavacakra, A.spinningEdge, A.dokumori, A.spinningEdge, A.bhavacakra, A.zeshoMeppo]);
    expect(at(swap, A.bhavacakra, 0).potency).toBe(550);
    // under Higi the game shows Zesho Meppo in its place; Meisui was spent by the first
    expect(at(swap, A.bhavacakra, 1).error).toEqual({ code: "status", status: higi, stacks: 0, not: true });
    expect(at(swap, A.zeshoMeppo).potency).toBe(700);
    const zesho = play([A.spinningEdge, A.suiton, A.dokumori, A.spinningEdge, A.meisui, A.spinningEdge, A.zeshoMeppo, A.spinningEdge, A.zeshoMeppo]);
    expect(at(zesho, A.zeshoMeppo, 0).potency).toBe(850);
    expect(at(zesho, A.zeshoMeppo, 1).error.code).toBe("status");
  });

  it("strikes three times with Dream Within a Dream", () => {
    const result = play([A.spinningEdge, A.dream, A.spinningEdge]);
    expect(at(result, A.dream).potency).toBe(540);
  });

  it("plays The Balance's two openers as the charts have them", () => {
    expect(job.def.openers.map((o) => o.name)).toEqual(["Standard, Kunai's Bane after the 4th GCD", "Standard, Kunai's Bane after the 3rd GCD"]);
    const [fourth, third] = [0, 1].map((i) => simulate(job, exampleOf(job, i)));
    for (const result of [fourth, third]) {
      expect(result.errors).toBe(0);
      // Suiton lands 0.9 s before the pull; the first weaponskill comes when its global cooldown is over
      expect(at(result, A.suiton).at).toBeCloseTo(-2.4, 6);
      expect(at(result, A.spinningEdge).at).toBeCloseTo(0.6, 6);
      expect(at(result, A.hyosho).factor).toBeGreaterThan(1.3 * 1.1);
      expect(at(result, A.zeshoMeppo).potency).toBe(850);
      expect(at(result, A.raiju, 2).ok).toBe(true);
    }
    // a weaponskill of 2.12 s between them
    expect(at(fourth, A.kunaisBane).at - at(third, A.kunaisBane).at).toBeCloseTo(2.12, 6);
    expect(at(fourth, A.armorCrush).at).toBeLessThan(at(fourth, A.kunaisBane).at);
    expect(at(third, A.armorCrush).at).toBeGreaterThan(at(third, A.raiju, 1).at);
  });
});
