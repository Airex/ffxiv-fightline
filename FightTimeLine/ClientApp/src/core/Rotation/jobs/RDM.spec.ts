import { loadRotationJob } from "./index";
import { CASTER_MP } from "./roles";
import { RawJob, RotationDoc, RotationJob } from "../model";
import { buildConfig, newSim, PlacedStep, run, simulate, SimResult } from "../simulate";
import { withoutOwnBuffs } from "../partyBuffs";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/RDM.json";

const A = {
  jolt3: 37004, verthunder3: 25855, veraero3: 25856, verfire: 7510, verstone: 7511, grandImpact: 37006, impact: 16526,
  verflare: 7525, verholy: 7526, scorch: 16530, resolution: 25858, riposte: 7527, zwerchhau: 7528, redoublement: 7529, reprise: 16528,
  fleche: 7517, contre: 7519, corps: 7506, engagement: 16527, displacement: 7515, embolden: 7520, vice: 37005, manafication: 7521,
  prefulgence: 37007, acceleration: 7518, swiftcast: 7561, lucid: 7562, verraise: 7523,
};
/** Ten Black Mana and ten White a round: Jolt III, then Verthunder III and Veraero III by Dualcast. */
const mana = (rounds: number) => Array.from({ length: rounds }, () => [A.jolt3, A.verthunder3, A.jolt3, A.veraero3]).flat();
/** The enchanted sword's combo. */
const SWORD = [A.riposte, A.zwerchhau, A.redoublement];

/** What the Red Mage model says beyond potency, against the tooltips it was read from. */
describe("Red Mage rotation data", () => {
  let job: RotationJob;
  const raw = data as RawJob;
  const tooltip = (id: number): string => raw.actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const docOf = (steps: number[], prepull: RotationDoc["prepull"] = []): RotationDoc => ({ ...rotationOf(job, steps), prepull });
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, docOf(steps, prepull));
  const placed = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  /** The state a rotation leaves. */
  const after = (steps: number[], prepull: RotationDoc["prepull"] = []) => {
    const doc = docOf(steps, prepull);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[status(id).index] > state.now;
  /** The hidden counter of a status that comes by chance. */
  const counter = (state: ReturnType<typeof after>, id: string) => state.procs[job.procs.indexOf(`grant:${id}`)];

  beforeAll(async () => {
    job = await loadRotationJob("RDM");
  });

  it("grants Dualcast with a spell that took a cast time, which a weaponskill ends and an instant spell leaves", () => {
    expect(status("dualcast")).toMatchObject({ duration: 15, swift: true, afterCast: true, endsOnGcd: "weaponskill" });
    expect(job.byId.get(A.jolt3).cast).toBe(2);
    expect(job.byId.get(A.verthunder3).cast).toBe(5);
    // Jolt III is cast and grants it: Verthunder III after it is instant and spends it, and grants
    // none, so Veraero III after that is cast
    const two = play([A.jolt3, A.verthunder3, A.veraero3]);
    expect(two.placed.map((p) => p.cast)).toEqual([2, 0, 5]);
    expect(two.errors).toBe(0);
    expect(up(after([A.jolt3, A.verthunder3]), "dualcast")).toBe(false);
    // Grand Impact (no cast time) leaves it: Jolt III after it is instant (Jolt III cast before the
    // pull, Acceleration after it for Grand Impact Ready)
    const before = [{ a: A.jolt3, at: -3 }, { a: A.acceleration, at: -0.6 }];
    const grand = play([A.grandImpact, A.jolt3], before);
    expect(grand.errors).toBe(0);
    expect(grand.placed.map((p) => p.cast)).toEqual([2, 0, 0, 0]);
    expect(up(after([A.grandImpact], before), "dualcast")).toBe(true);
    // an Enchanted Riposte ends it
    const sword = [...mana(2), A.jolt3, A.riposte];
    expect(up(after(sword), "dualcast")).toBe(false);
    expect(up(after(sword.slice(0, -1)), "dualcast")).toBe(true);
  });

  it("spends Acceleration before Dualcast, and Dualcast before Swiftcast", () => {
    expect(tooltip(A.acceleration)).toContain("Ensures the next Verthunder III, Veraero III, or Impact can be cast immediately.\nDuration: 20s");
    expect(tooltip(A.acceleration)).toContain("Additional Effect: Ensures Verthunder III and Veraero III trigger Verfire Ready or Verstone Ready respectively");
    expect(tooltip(A.acceleration)).toContain("Additional Effect: Grants Grand Impact Ready\nDuration: 30s\nMaximum Charges: 2");
    expect(job.byId.get(A.acceleration).charges).toBe(2);
    // Acceleration and Dualcast up: Verthunder III spends Acceleration, its Verfire Ready is sure, Dualcast is left
    const both = after([A.verthunder3], [{ a: A.jolt3, at: -3 }, { a: A.acceleration, at: -0.6 }]);
    expect(up(both, "acceleration")).toBe(false);
    expect(up(both, "dualcast")).toBe(true);
    expect(up(both, "verfireReady")).toBe(true);
    expect(counter(both, "verfireReady")).toBe(0);
    // Dualcast and Swiftcast up (Jolt III cast before the pull, Swiftcast after it): Dualcast is spent
    const swift = after([A.verthunder3], [{ a: A.jolt3, at: -2.5 }, { a: A.swiftcast, at: -0.3 }]);
    expect(up(swift, "dualcast")).toBe(false);
    expect(up(swift, "swiftcast")).toBe(true);
  });

  it("gives Verfire Ready every second Verthunder III by Dualcast, which Verfire needs", () => {
    expect(tooltip(A.verthunder3)).toContain("Additional Effect: Increases Black Mana by 6\nAdditional Effect: 50% chance of becoming Verfire Ready\nDuration: 30s");
    expect(tooltip(A.verfire)).toContain("Can only be executed while Verfire Ready is active.");
    expect(status("verfireReady").duration).toBe(30);
    expect(play([A.jolt3, A.verfire]).placed[1].error).toEqual({ code: "status", status: status("verfireReady").index, stacks: 0 });
    const once = after([A.jolt3, A.verthunder3]);
    expect(up(once, "verfireReady")).toBe(false);
    expect(counter(once, "verfireReady")).toBeCloseTo(0.5, 9);
    const twice = play([A.jolt3, A.verthunder3, A.jolt3, A.verthunder3, A.verfire, A.verthunder3, A.verfire]);
    expect(twice.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, true, false]);
    // Verfire is cast, grants Dualcast and spends Verfire Ready; 5 Black Mana
    expect(placed(twice, A.verfire)).toMatchObject({ cast: 2, potency: 380 });
    expect(gauge(twice, "black", placed(twice, A.verfire).at)).toBe(21);
    expect(gauge(twice, "white", placed(twice, A.verfire).at)).toBe(4);
  });

  it("makes Verholy's Verstone Ready sure with Black over White, else one in five; Scorch and Resolution follow", () => {
    expect(tooltip(A.verholy)).toContain("Additional Effect: 20% chance of becoming Verstone Ready\nDuration: 30s");
    expect(tooltip(A.verholy)).toContain("Chance to become Verstone Ready increases to 100% if Black Mana is higher than White Mana at time of execution.");
    expect(tooltip(A.verflare)).toContain("Chance to become Verfire Ready increases to 100% if White Mana is higher than Black Mana at time of execution.");
    expect(tooltip(A.verholy)).toContain("Mana Stack Cost: 3");
    expect(tooltip(A.scorch)).toContain("Combo Action: Verflare or Verholy");
    expect(tooltip(A.resolution)).toContain("Combo Action: Scorch");
    // five rounds of mana and the sword: 50 each, three Mana Stacks; Verthunder III last makes Black more
    const ready = [...mana(5), A.jolt3, A.verthunder3, ...SWORD];
    // (five Veraero III left the counter at a half: Verholy adds no try to it)
    const black = after([...ready, A.verholy]);
    expect(up(black, "verstoneReady")).toBe(true);
    expect(counter(black, "verstoneReady")).toBeCloseTo(0.5, 9);
    // with White more (Veraero III last, six of them: three Verstone Ready, nothing left): a fifth of a try
    const white = after([...mana(5), A.jolt3, A.veraero3, ...SWORD, A.verholy]);
    expect(counter(white, "verstoneReady")).toBeCloseTo(0.2, 9);
    // Scorch follows Verholy and Verflare, Resolution follows Scorch; not without them
    const finish = play([...ready, A.verholy, A.scorch, A.resolution]);
    expect(finish.errors).toBe(0);
    expect(placed(finish, A.scorch).comboed).toBe(true);
    expect(placed(finish, A.resolution).comboed).toBe(true);
    expect(placed(play([...ready, A.verflare, A.scorch]), A.scorch).ok).toBe(true);
    expect(play([A.scorch]).placed[0].error.code).toBe("combo");
    expect(placed(play([...ready, A.verholy, A.resolution]), A.resolution).error.code).toBe("combo");
  });

  it("costs the sword its manas, gives a Mana Stack each, and lets Magicked Swordplay pay for three", () => {
    expect(tooltip(A.riposte)).toContain("Additional Effect: Grants a Mana Stack\nBalance Gauge Cost: 20 Black Mana\nBalance Gauge Cost: 20 White Mana");
    expect(tooltip(A.zwerchhau)).toContain("Combo Potency: 380\nAdditional Effect: Grants a Mana Stack\nBalance Gauge Cost: 15 Black Mana\nBalance Gauge Cost: 15 White Mana");
    expect(tooltip(A.redoublement)).toContain("Combo Potency: 560\nAdditional Effect: Grants a Mana Stack\nBalance Gauge Cost: 15 Black Mana");
    expect(tooltip(A.reprise)).toContain("Balance Gauge Cost: 5 Black Mana\nBalance Gauge Cost: 5 White Mana");
    expect(tooltip(A.manafication)).toContain("Grants 3 stacks of Magicked Swordplay, each stack allowing the use of Enchanted Riposte, Enchanted Zwerchhau, Enchanted Redoublement, Enchanted Moulinet, Enchanted Moulinet Deux, or Enchanted Moulinet Trois without cost");
    expect(job.byId.get(A.riposte).global).toBe(1.5);
    expect(job.byId.get(A.redoublement).global).toBe(2.2);
    // 50 of each: the whole combo, its combo potencies, three Mana Stacks
    const sword = play([...mana(5), ...SWORD]);
    expect(sword.errors).toBe(0);
    expect(sword.placed.slice(-3).map((p) => p.potency)).toEqual([340, 380, 560]);
    const end = placed(sword, A.redoublement).at;
    expect([gauge(sword, "black", end), gauge(sword, "white", end), gauge(sword, "manaStacks", end)]).toEqual([0, 0, 3]);
    // without the mana: none
    expect(play([A.riposte]).placed[0].error).toEqual({ code: "resource", resource: resource("black"), amount: 20, has: 0 });
    // out of its combo Zwerchhau deals its lower potency, and still gives a Mana Stack
    const alone = play([...mana(2), A.zwerchhau]);
    expect(placed(alone, A.zwerchhau)).toMatchObject({ ok: true, comboed: false, potency: 190 });
    // the finishers cost three
    expect(play([...mana(5), A.riposte, A.zwerchhau, A.verflare]).placed.pop().error).toEqual({ code: "resource", resource: resource("manaStacks"), amount: 3, has: 2 });
    // Magicked Swordplay: three free, three stacks spent (not six), and the fourth costs mana again
    const free = play([A.jolt3, A.verthunder3, A.manafication, ...SWORD, A.riposte]);
    expect(free.placed.slice(3, 6).map((p) => p.ok)).toEqual([true, true, true]);
    expect(gauge(free, "manaStacks", placed(free, A.redoublement).at)).toBe(3);
    expect(placed(free, A.riposte, 1).error).toEqual({ code: "resource", resource: resource("black"), amount: 20, has: 8 });
    expect(free.spans.filter((s) => s.status === status("magickedSwordplay").index).map((s) => s.to)).toEqual([placed(free, A.redoublement).at]);
  });

  it("uses Manafication only in a fight, ends a combo in progress with it, and grants Prefulgence Ready", () => {
    expect(tooltip(A.manafication)).toContain("Additional Effect: Grants Prefulgence Ready\nDuration: 30s\nAll combos are canceled upon execution of Manafication.\nCan only be executed while in combat.");
    expect(tooltip(A.prefulgence)).toContain("Can only be executed while under the effect of Prefulgence Ready.");
    expect(play([A.jolt3], [{ a: A.manafication, at: -2 }]).placed[0].error).toEqual({ code: "combat" });
    // Riposte, Manafication, Zwerchhau: Zwerchhau no longer continues the combo
    const broken = play([...mana(5), A.riposte, A.manafication, A.zwerchhau]);
    expect(placed(broken, A.zwerchhau)).toMatchObject({ ok: true, comboed: false, potency: 190 });
    expect(placed(play([...mana(5), A.riposte, A.zwerchhau]), A.zwerchhau)).toMatchObject({ comboed: true, potency: 380 });
    const pre = play([A.jolt3, A.verthunder3, A.prefulgence, A.manafication, A.prefulgence]);
    expect(pre.placed.map((p) => p.ok)).toEqual([true, true, false, true, true]);
    expect(placed(pre, A.prefulgence, 1).potency).toBe(1200);
  });

  it("keeps Embolden as the Red Mage's own buff, for its magic and not its physical attacks", () => {
    expect(tooltip(A.embolden)).toContain("Increases own magic damage dealt by 10% and damage dealt by nearby party members by 5%.\nDuration: 20s");
    expect(tooltip(A.embolden)).toContain("Additional Effect: Grants Thorned Flourish\nDuration: 30s");
    expect(tooltip(A.vice)).toContain("Can only be executed while under the effect of Thorned Flourish.");
    for (const id of [A.fleche, A.contre, A.corps, A.engagement, A.displacement]) {
      expect(tooltip(id)).toContain("elivers an attack");
      expect(job.byId.get(id).spec.physical).toBe(true);
    }
    expect(status("embolden")).toMatchObject({ duration: 20, damage: 1.1, magicOnly: true, party: "RDM.embolden" });
    expect(withoutOwnBuffs(job, [{ buff: "RDM.embolden", first: 0 }, { buff: "AST.divination", first: 0 }]).map((b) => b.buff)).toEqual(["AST.divination"]);
    // Fleche and Embolden after the first Verthunder III; Vice of Thorns and Contre Sixte under Embolden
    const result = play([A.jolt3, A.verthunder3, A.fleche, A.embolden, A.jolt3, A.verthunder3, A.vice, A.contre]);
    expect(result.errors).toBe(0);
    const before = placed(result, A.verthunder3);
    const under = placed(result, A.verthunder3, 1);
    expect(under.factor / before.factor).toBeCloseTo(1.1, 6);
    // a cast lands with it
    expect(placed(result, A.jolt3, 1).cast).toBe(2);
    expect(placed(result, A.jolt3, 1).factor / placed(result, A.jolt3).factor).toBeCloseTo(1.1, 6);
    // the physical ones are not raised
    expect(placed(result, A.contre).factor / placed(result, A.fleche).factor).toBeCloseTo(1, 6);
    expect(placed(result, A.vice).factor / placed(result, A.fleche).factor).toBeCloseTo(1.1, 6);
  });

  it("recasts Contre Sixte in 35 s, and shares Engagement's two charges with Displacement", () => {
    expect(tooltip(A.engagement)).toContain("Maximum Charges: 2\nShares a recast timer with Displacement.");
    expect(tooltip(A.displacement)).toContain("Shares a recast timer with Engagement.");
    expect(job.byId.get(A.contre).recast).toBe(35);
    expect(job.byId.get(A.engagement).cd).toBe(job.byId.get(A.displacement).cd);
    expect(job.byId.get(A.engagement).charges).toBe(2);
    const shared = play([A.jolt3, A.verthunder3, A.engagement, A.displacement, A.jolt3, A.verthunder3, A.engagement]);
    expect(shared.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, true, false]);
    expect(shared.placed[6].error.code).toBe("notReady");
    expect(job.byId.get(A.displacement).utility).toBe(true);
  });

  it("shows Verflare or Verholy in the place of the four long spells at three Mana Stacks", () => {
    expect(tooltip(A.verflare)).toContain("※Verthunder III and Verthunder II change to Verflare when requirements for execution are met.");
    expect(tooltip(A.verholy)).toContain("※Veraero III and Veraero II change to Verholy when requirements for execution are met.");
    const three = [...mana(5), A.jolt3, ...SWORD, A.jolt3];
    for (const id of [A.verthunder3, A.veraero3, 16524, 16525]) {
      expect(play([...three, id]).placed.pop().error, raw.actions.find((a) => a.id === id).name.en).toEqual({ code: "gauge", resource: resource("manaStacks"), full: true });
    }
    // with two they can be used
    expect(play([...mana(5), A.jolt3, A.riposte, A.zwerchhau, A.jolt3, A.verthunder3]).placed.pop().ok).toBe(true);
    // and after the finisher again
    expect(play([...three, A.verholy, A.scorch, A.resolution, A.jolt3, A.verthunder3]).errors).toBe(0);
  });

  it("shows Grand Impact in the place of Jolt III and Impact under Grand Impact Ready", () => {
    expect(tooltip(A.grandImpact)).toContain("※Jolt III and Impact change to Grand Impact when requirements for execution are met.");
    const ready = { code: "status", status: status("grandImpactReady").index, stacks: 0, not: true };
    expect(play([A.jolt3], [{ a: A.acceleration, at: -1 }]).placed[1].error).toEqual(ready);
    expect(play([A.verthunder3, A.impact], [{ a: A.acceleration, at: -1 }]).placed[2].error).toEqual(ready);
    // once Grand Impact spent it, Jolt III again
    expect(play([A.grandImpact, A.jolt3], [{ a: A.acceleration, at: -1 }]).errors).toBe(0);
  });

  it("deals Impact's Acceleration potency under Acceleration, and spends it", () => {
    expect(tooltip(A.impact)).toContain("Acceleration Potency: 260");
    // (Grand Impact first: under Grand Impact Ready the game shows it in Impact's place; the second
    // Impact, with no Acceleration nor Dualcast, is cast)
    const accelerated = play([A.grandImpact, A.impact, A.impact], [{ a: A.acceleration, at: -1 }]);
    expect(accelerated.placed.slice(2).map((p) => [p.potency, p.cast])).toEqual([[260, 0], [210, 5]]);
    expect(up(after([A.grandImpact, A.impact], [{ a: A.acceleration, at: -1 }]), "acceleration")).toBe(false);
  });

  it("costs the MP of the game data, and makes no auto-attacks", () => {
    // every action the game data gives a cost in MP costs that much, and none else
    for (const action of job.actions.filter((a) => a.id > 0)) {
      const mp = raw.actions.find((r) => r.id === action.id).mp;
      const paid = action.cost.filter((c) => c.resource === resource("mp")).map((c) => c.amount);
      expect(paid, action.name.en).toEqual(mp ? [mp] : []);
    }
    // every spell has one
    expect(job.actions.filter((a) => a.kind === "spell" && !raw.actions.find((r) => r.id === a.id).mp).map((a) => a.name.en)).toEqual([]);
    expect(job.byId.get(A.verflare).cost).toContainEqual(expect.objectContaining({ resource: resource("mp"), amount: 400 }));
    expect(job.resources[resource("mp")]).toMatchObject(CASTER_MP);
    // 2,400 a Verraise: the fifth has not enough (each is made instant by the Dualcast of the one before)
    const raised = play(Array(5).fill(A.verraise));
    expect(raised.placed.map((p) => p.ok)).toEqual([true, true, true, true, false]);
    expect(raised.placed.map((p) => p.cast).slice(0, 2)).toEqual([10, 0]);
    expect(simulate(job, exampleOf(job)).events.filter((e) => e.kind === "auto")).toEqual([]);
  });
});
