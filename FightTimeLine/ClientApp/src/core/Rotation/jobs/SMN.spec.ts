import { compileJob, loadRotationJob } from "./index";
import { SMN } from "./SMN";
import { CASTER_MP, LUCID_DREAMING } from "./roles";
import { RawJob, RawPotion, RotationJob } from "../model";
import { buildConfig, newSim, PlacedStep, run, simulate, SimResult } from "../simulate";
import { withoutOwnBuffs } from "../partyBuffs";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/SMN.json";
import potions from "../data/potions.json";

const A = {
  solar: 36992, bahamut: 7427, phoenix: 25831, umbral: 36994, astral: 25820, fountain: 16514, umbralFlare: 36995,
  ruin3: 3579, ruin4: 7426, tri: 25826, enkSolar: 36998, enkBahamut: 7429, enkPhoenix: 16516, sunflare: 36996, deathflare: 3582,
  rekindle: 25830, ifrit: 25838, titan: 25839, garuda: 25840, rubyRite: 25823, topazRite: 25824, emeraldRite: 25825, buster: 25836,
  cyclone: 25835, strike: 25885, slipstream: 25837, drain: 16508, necrotize: 36990, searingLight: 25801, searingFlash: 36991,
  swiftcast: 7561, lucid: 7562, resurrection: 173,
};

/** The steps of a minute: a summon, Lucid Dreaming, six spells of its trance, and Ruin III to the next summon. */
const minute = (summon: number, impulse: number) => [summon, A.lucid, ...Array(6).fill(impulse), ...Array(17).fill(A.ruin3)];
/** A summon and its six spells: the trance is over after them. */
const trance = (summon = A.solar, impulse = A.umbral) => [summon, ...Array(6).fill(impulse)];

/** What the Summoner model says beyond potency, against the tooltips it was read from. */
describe("Summoner rotation data", () => {
  let job: RotationJob;
  /** The same model with no buttons: each form only as itself, to see its own requirements. */
  let plain: RotationJob;
  const raw = data as RawJob;
  const tooltip = (id: number): string => raw.actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const play = (steps: number[], on = job): SimResult => simulate(on, rotationOf(on, steps));
  const placed = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  /** The state a rotation leaves. */
  const after = (steps: number[]) => {
    const doc = rotationOf(job, steps);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[status(id).index] > state.now;

  beforeAll(async () => {
    job = await loadRotationJob("SMN");
    plain = compileJob({ ...SMN, actions: SMN.actions.map(({ button, ...spec }) => spec) }, raw, potions as RawPotion[]);
  });

  it("calls the summons in turn, Solar, Bahamut, Solar, Phoenix, Solar, on one recast of 60 s", () => {
    expect(tooltip(A.solar)).toContain("Summon Bahamut changes to Summon Solar Bahamut when requirements for execution are met");
    expect(tooltip(A.phoenix)).toContain("Summon Bahamut changes to Summon Phoenix when requirements for execution are met");
    expect(tooltip(A.bahamut)).toContain("Duration: 15s");
    expect(job.byId.get(A.solar)).toMatchObject({ gcd: true, recast: 60, global: 2.5 });
    expect(job.byId.get(A.bahamut).cd).toBe(job.byId.get(A.solar).cd);
    expect(job.byId.get(A.phoenix).cd).toBe(job.byId.get(A.solar).cd);
    const steps = [...minute(A.solar, A.umbral), ...minute(A.bahamut, A.astral), ...minute(A.solar, A.umbral), ...minute(A.phoenix, A.fountain), A.solar];
    const result = play(steps);
    expect(result.errors).toBe(0);
    const summons = result.placed.filter((p) => [A.solar, A.bahamut, A.phoenix].includes(p.action.id));
    expect(summons.map((p) => p.action.id)).toEqual([A.solar, A.bahamut, A.solar, A.phoenix, A.solar]);
    expect(summons.map((p) => p.at)).toEqual([0, 60, 120, 180, 240]);
    // one out of turn cannot be used: by its own requirements, Phoenix before Bahamut
    const early = play([...minute(A.solar, A.umbral), A.phoenix], plain);
    expect(placed(early, A.phoenix).error).toEqual({ code: "status", status: status("nextPhoenix").index, stacks: 0 });
    // as the game's button, a step that names it plays the one whose turn it is
    expect(placed(play([...minute(A.solar, A.umbral), A.phoenix]), A.bahamut).ok).toBe(true);
    // and they share a recast: a summon right after another is not ready, whatever its form
    expect(placed(play([A.solar, A.bahamut], plain), A.bahamut).error.code).toBe("notReady");
    expect(placed(play([A.solar, A.bahamut]), A.bahamut).error.code).toBe("notReady");
  });

  it("fits six spells in a trance of 15 s, and Ruin III only out of it", () => {
    expect(tooltip(A.solar)).toContain("Changes Ruin III to Umbral Impulse and Tri-disaster to Umbral Flare");
    expect(tooltip(A.umbral)).toContain("Can only be executed while in Lightwyrm Trance");
    expect(tooltip(A.astral)).toContain("Can only be executed while in Dreadwyrm Trance");
    expect(status("solar")).toMatchObject({ duration: 15, group: "trance" });
    const six = play(trance());
    expect(six.errors).toBe(0);
    expect(six.placed.map((p) => p.at)).toEqual([0, 2.5, 5, 7.5, 10, 12.5, 15]);
    // a seventh is past the trance: no form of the button can be used, and the error is the step's own
    const seventh = play([...trance(), A.umbral]);
    expect(seventh.placed[7].action.id).toBe(A.umbral);
    expect(seventh.placed[7].error).toEqual({ code: "status", status: status("solar").index, stacks: 0 });
    expect(play([...trance(), A.ruin3]).placed[7].ok).toBe(true);
    // in the trance the game shows the Impulse in the place of Ruin III
    expect(play([A.solar, A.ruin3]).placed[1].error).toEqual({ code: "status", status: status("solar").index, stacks: 0, not: true });
    // an Impulse of another trance: by itself it cannot be used; as a step it plays the trance's own
    expect(play([A.solar, A.astral], plain).placed[1].error).toEqual({ code: "status", status: status("bahamut").index, stacks: 0 });
    expect(play([A.solar, A.astral]).placed[1].action.id).toBe(A.umbral);
  });

  it("has a summon's pet attack four times and an Enkindle's once, as a pet", () => {
    expect(tooltip(36993)).toContain("potency of 160"); // Luxwave
    expect(tooltip(7428)).toContain("potency of 150"); // Wyrmwave
    expect(tooltip(16519)).toContain("potency of 150"); // Scarlet Flame
    expect(tooltip(A.enkSolar)).toContain("potency of 1,500 for the first enemy, and 50% less for all remaining enemies");
    expect(tooltip(A.enkBahamut)).toContain("potency of 1,300 for the first enemy, and 50% less for all remaining enemies");
    expect(tooltip(A.enkPhoenix)).toContain("potency of 1,300 for the first enemy, and 50% less for all remaining enemies");
    expect(job.byId.get(A.enkSolar).hits).toEqual([{ delay: 2, potency: 1500, targets: 50 }]);
    const result = play([A.solar, A.umbral, A.enkSolar, ...Array(5).fill(A.umbral)]);
    const pets = result.events.filter((e) => e.kind === "pet");
    const summoned = placed(result, A.solar).at;
    const enkindled = placed(result, A.enkSolar).at;
    expect(pets.map((e) => [+(e.at - summoned).toFixed(2), e.potency])).toEqual([[3, 160], [enkindled + 2 - summoned, 1500], [6, 160], [9, 160], [12, 160]]);
    // its damage a point of potency is less than the summoner's own: no party bonus, a weapon of its own
    const own = result.events.find((e) => e.kind === "action");
    pets.forEach((e) => expect(e.damage / e.potency).toBeLessThan(own.damage / own.potency));
    expect(job.byId.get(A.enkBahamut).hits[0].potency).toBe(1300);
    expect(job.byId.get(A.enkPhoenix).hits[0].potency).toBe(1300);
  });

  it("lets Sunflare come only in Solar Bahamut's trance and Deathflare in Bahamut's, on one recast", () => {
    expect(tooltip(A.sunflare)).toContain("Can only be executed while in Lightwyrm Trance");
    expect(tooltip(A.deathflare)).toContain("Can only be executed while in Dreadwyrm Trance");
    expect(job.byId.get(A.sunflare).cd).toBe(job.byId.get(A.deathflare).cd);
    expect(job.byId.get(A.sunflare).recast).toBe(20);
    expect(play([A.solar, A.umbral, A.sunflare]).placed[2].ok).toBe(true);
    expect(play([A.solar, A.umbral, A.deathflare], plain).placed[2].error).toEqual({ code: "status", status: status("bahamut").index, stacks: 0 });
    const bahamut = play([...minute(A.solar, A.umbral), A.bahamut, A.astral, A.deathflare], plain);
    expect(placed(bahamut, A.deathflare).ok).toBe(true);
    // Astral Flow: a step that names Deathflare in Solar Bahamut's trance is Sunflare
    expect(play([A.solar, A.umbral, A.deathflare]).placed[2].action.id).toBe(A.sunflare);
    expect(placed(play([A.solar, A.umbral, A.sunflare, A.umbral, A.sunflare]), A.sunflare, 1).error.code).toBe("notReady");
  });

  it("summons a primal with its Arcanum, out of a trance, and when no attunement is left", () => {
    expect(tooltip(A.solar)).toContain("Grants Ruby Arcanum, Topaz Arcanum, and Emerald Arcanum");
    expect(tooltip(A.bahamut)).toContain("Grants Ruby Arcanum, Topaz Arcanum, and Emerald Arcanum");
    expect(tooltip(A.phoenix)).toContain("Grants Ruby Arcanum, Topaz Arcanum, and Emerald Arcanum");
    expect(tooltip(A.ifrit)).toContain("Can only be executed while under the effect of Ruby Arcanum");
    expect(tooltip(A.ifrit)).toContain("Grants 2 stacks of Fire Attunement\nDuration: 30s");
    expect(tooltip(A.titan)).toContain("Grants 4 stacks of Earth Attunement\nDuration: 30s");
    expect(tooltip(A.garuda)).toContain("Grants 4 stacks of Wind Attunement\nDuration: 30s");
    expect(tooltip(A.ifrit)).toContain("potency of 800 for the first enemy, and 50% less for all remaining enemies");
    expect(job.byId.get(A.ifrit).hits).toEqual([{ delay: 1.5, potency: 800, targets: 50 }]);
    expect(play([A.ifrit]).placed[0].error).toEqual({ code: "resource", resource: resource("ruby"), amount: 1, has: 0 });
    const summoned = play(trance());
    for (const id of ["ruby", "topaz", "emerald"]) {
      expect(gauge(summoned, id, 1)).toBe(1);
    }
    // in the trance no primal
    expect(play([A.solar, A.ifrit]).placed[1].error).toEqual({ code: "status", status: status("solar").index, stacks: 0, not: true });
    const ifrit = play([...trance(), A.ifrit, A.titan]);
    expect(placed(ifrit, A.ifrit).ok).toBe(true);
    expect(gauge(ifrit, "ruby", 20)).toBe(0);
    expect(gauge(ifrit, "fire", 20)).toBe(2);
    expect(ifrit.events.filter((e) => e.kind === "pet").pop()).toMatchObject({ at: placed(ifrit, A.ifrit).at + 1.5, potency: 800 });
    // nor while attunement is left
    expect(placed(ifrit, A.titan).error).toEqual({ code: "gauge", resource: resource("fire") });
  });

  it("takes the Rites' global cooldown and cast from the game data, a stack of attunement each, for 30 s", () => {
    expect(tooltip(A.rubyRite)).toContain("Fire Attunement Cost: 1");
    expect(tooltip(A.topazRite)).toContain("Earth Attunement Cost: 1");
    expect(tooltip(A.emeraldRite)).toContain("Wind Attunement Cost: 1");
    expect(job.byId.get(A.rubyRite)).toMatchObject({ global: 3, cast: 2.8 });
    expect(job.byId.get(A.emeraldRite)).toMatchObject({ global: 1.5, cast: 0 });
    const ruby = play([...trance(), A.ifrit, A.rubyRite, A.rubyRite, A.rubyRite]);
    const rites = ruby.placed.filter((p) => p.action.id === A.rubyRite);
    expect(rites[0].cast).toBeCloseTo(2.8, 6);
    expect(rites[1].at - rites[0].at).toBeCloseTo(3, 6);
    expect(rites.map((p) => p.ok)).toEqual([true, true, false]);
    expect(rites[2].error).toEqual({ code: "resource", resource: resource("fire"), amount: 1, has: 0 });
    const emerald = play([...trance(), A.garuda, A.emeraldRite, A.emeraldRite]).placed.filter((p) => p.action.id === A.emeraldRite);
    expect(emerald[1].at - emerald[0].at).toBeCloseTo(1.5, 6);
    // the attunement is gone 30 s after its primal: twelve Ruin III and the Rite comes too late
    const late = play([...trance(), A.ifrit, ...Array(12).fill(A.ruin3), A.rubyRite]);
    const called = placed(late, A.ifrit).at;
    expect(placed(late, A.rubyRite).at).toBeGreaterThan(called + 30);
    expect(placed(late, A.rubyRite).error.code).toBe("resource");
    expect(gauge(late, "fire", called + 29.9)).toBe(2);
    expect(gauge(late, "fire", called + 30)).toBe(0);
  });

  it("gives each primal's favor, and ends a favor with the next primal or summon", () => {
    expect(tooltip(A.topazRite)).toContain("Grants Titan's Favor");
    expect(tooltip(A.buster)).toContain("Can only be executed while under the effect of Titan's Favor");
    expect(tooltip(A.ifrit)).toContain("Grants Ifrit's Favor");
    expect(tooltip(A.cyclone)).toContain("Can only be executed while under the effect of Ifrit's Favor");
    expect(tooltip(A.cyclone)).toContain("Grants Crimson Strike Ready");
    expect(tooltip(A.strike)).toContain("Can only be executed while under the effect of Crimson Strike Ready");
    expect(tooltip(A.garuda)).toContain("Grants Garuda's Favor");
    expect(tooltip(A.slipstream)).toContain("Can only be executed while under the effect of Garuda's Favor");
    expect(tooltip(A.slipstream)).toContain("Creates a windstorm centered around the target, dealing damage to any enemies who enter\nPotency: 30\nDuration: 15s");
    expect(tooltip(A.ifrit)).toContain("Effect of Ifrit's Favor ends upon execution of certain summoner actions");
    const titan = play([...trance(), A.titan, A.buster, A.topazRite, A.buster, A.buster]);
    expect(titan.placed.filter((p) => p.action.id === A.buster).map((p) => p.ok)).toEqual([false, true, false]);
    const ifrit = play([...trance(), A.ifrit, A.strike, A.cyclone, A.strike, A.cyclone]);
    expect(ifrit.placed.slice(8).map((p) => [p.action.id, p.ok])).toEqual([[A.strike, false], [A.cyclone, true], [A.strike, true], [A.cyclone, false]]);
    const garuda = play([...trance(), A.garuda, A.slipstream, A.ruin3, A.ruin3, A.ruin3, A.ruin3, A.ruin3, A.ruin3]);
    const slip = placed(garuda, A.slipstream);
    expect(slip).toMatchObject({ ok: true, cast: 3 });
    expect(garuda.placed[9].at - slip.at).toBeCloseTo(3.5, 6);
    expect(garuda.events.filter((e) => e.kind === "dot").map((e) => e.potency)).toEqual([30, 30, 30, 30, 30]);
    // a favor not used is gone with the next primal
    const gone = play([...trance(), A.ifrit, A.rubyRite, A.rubyRite, A.titan, A.cyclone]);
    expect(placed(gone, A.titan).ok).toBe(true);
    expect(placed(gone, A.cyclone).error).toEqual({ code: "status", status: status("ifritsFavor").index, stacks: 0 });
    // and with the next summon (sixty seconds on)
    expect(up(after([...trance(), A.titan, A.topazRite]), "titansFavor")).toBe(true);
    const next = [...minute(A.solar, A.umbral).slice(0, 8), A.titan, A.topazRite, ...Array(15).fill(A.ruin3), A.bahamut];
    const state = after(next);
    expect(state.until[status("nextBahamut").index]).toBe(-Infinity);
    expect(up(state, "titansFavor")).toBe(false);
  });

  it("gives two Aetherflow and Further Ruin with Energy Drain", () => {
    expect(tooltip(A.drain)).toContain("Additional Effect: Aetherflow II");
    expect(tooltip(A.drain)).toContain("Additional Effect: Grants Further Ruin\nDuration: 60s");
    expect(tooltip(A.necrotize)).toContain("Aetherflow Gauge Cost: 1");
    expect(tooltip(A.ruin4)).toContain("Can only be executed while under the effect of Further Ruin");
    expect(status("furtherRuin").duration).toBe(60);
    // (after a cast only one ability fits: the Necrotizes come after the instant Ruin IV)
    const result = play([A.ruin3, A.drain, A.ruin4, A.necrotize, A.necrotize, A.ruin4, A.ruin3, A.necrotize]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false, true, false]);
    expect(gauge(result, "aetherflow", 2)).toBe(2);
    expect(result.placed[7].error).toEqual({ code: "resource", resource: resource("aetherflow"), amount: 1, has: 0 });
    expect(result.placed[5].error).toEqual({ code: "status", status: status("furtherRuin").index, stacks: 0 });
  });

  it("keeps Searing Light as the Summoner's own buff, with Ruby's Glimmer for Searing Flash", () => {
    expect(tooltip(A.searingLight)).toContain("Increases damage dealt by self and nearby party members by 5%.\nDuration: 20s");
    expect(tooltip(A.searingLight)).toContain("Additional Effect: Grants Ruby's Glimmer\nDuration: 30s");
    expect(tooltip(A.searingFlash)).toContain("Can only be executed while under the effect of Ruby's Glimmer");
    expect(status("searingLight")).toMatchObject({ duration: 20, damage: 1.05, party: "SMN.searing" });
    // the party's Searing Light is not counted a second time
    expect(withoutOwnBuffs(job, [{ buff: "SMN.searing", first: 0 }, { buff: "AST.divination", first: 0 }]).map((b) => b.buff)).toEqual(["AST.divination"]);
    expect(play([A.ruin3, A.searingFlash]).placed[1].error).toEqual({ code: "status", status: status("rubysGlimmer").index, stacks: 0 });
    const result = play([A.ruin3, A.searingLight, A.ruin3, A.searingFlash, A.ruin3, A.searingFlash]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
    expect(result.placed[2].factor / result.placed[0].factor).toBeCloseTo(1.05, 6);
  });

  it("costs the MP of the game data, which comes back by itself and with Lucid Dreaming", () => {
    // every action the game data gives a cost in MP costs that much, and none else
    for (const action of job.actions.filter((a) => a.id > 0)) {
      const mp = raw.actions.find((r) => r.id === action.id).mp;
      const paid = action.cost.filter((c) => c.resource === resource("mp")).map((c) => c.amount);
      expect(paid, action.name.en).toEqual(mp ? [mp] : []);
    }
    expect(job.byId.get(A.ruin3).cost).toContainEqual(expect.objectContaining({ resource: resource("mp"), amount: 300 }));
    expect(job.resources[resource("mp")]).toMatchObject(CASTER_MP);
    // 2,400 a Resurrection: the sixth has not enough
    const raised = play(Array(6).fill(A.resurrection));
    expect(raised.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
    expect(raised.placed[5].error).toMatchObject({ code: "resource", resource: resource("mp"), amount: 2400 });
    // 200 every 3 s in a fight
    const regen = play([A.ruin3, A.ruin3, A.ruin3]);
    expect(regen.series[resource("mp")]).toEqual(expect.arrayContaining([[0, 9700], [2.5, 9400], [3, 9600], [5, 9300], [6, 9500]]));
    // Lucid Dreaming: 550 seven times, a tick every 3 s for its 21 s
    expect(tooltip(A.lucid)).toContain("Gradually restores own MP.\nPotency: 55\nDuration: 21s");
    expect(LUCID_DREAMING).toMatchObject({ duration: 21, tick: { every: 3, gain: [{ resource: "mp", amount: 550 }] } });
    const low = [A.resurrection, A.resurrection, A.resurrection];
    const without = after([...low, A.ruin3, ...Array(9).fill(A.ruin3)]);
    const withLucid = after([...low, A.ruin3, A.lucid, ...Array(9).fill(A.ruin3)]);
    expect(withLucid.res[resource("mp")] - without.res[resource("mp")]).toBe(7 * 550);
  });

  it("makes no auto-attacks", () => {
    expect(simulate(job, exampleOf(job)).events.filter((e) => e.kind === "auto")).toEqual([]);
  });

  it("makes Slipstream instant with Swiftcast, which it spends", () => {
    expect(tooltip(A.swiftcast)).toContain("Next spell is cast immediately");
    expect(job.byId.get(A.swiftcast).recast).toBe(40);
    const swift = play([...trance(), A.garuda, A.swiftcast, A.slipstream, A.ruin3]);
    expect(placed(swift, A.slipstream)).toMatchObject({ ok: true, cast: 0 });
    // spent by it: Ruin III after it is cast
    expect(placed(swift, A.ruin3).cast).toBeCloseTo(1.5, 6);
    expect(placed(play([...trance(), A.garuda, A.slipstream]), A.slipstream).cast).toBe(3);
  });
});
