import type { TimeOffset } from "../Models";
import { aoe, boss, critical, damage, hp, job, jobs, magical, physical, play, slots, target } from "../../tests/testFunctions";

// A stand-in of a role slot counts exactly as the ability it is counted as (Jobs/FFXIV/slots.ts).

type Result = ReturnType<ReturnType<typeof play>["mitigate"]>;
const of = (result: Result, id: string) => result.mitigations.find((m) => m.id === id);
const duplicates = (result: Result) => result.warnings.filter((w) => /duplicate/i.test(w.message)).length;

afterEach(() => localStorage.clear());

describe("the survival check with role slots", () => {
  it("takes off what Dark Missionary does for a tank slot's party mitigation, and nothing more", () => {
    const magic = play(job("WHM"), slots.Tank("0:05", "Party mitigation"), boss("0:10", "test", damage(100000), aoe, magical)).mitigate("test");
    const real = play(job("WHM"), jobs.DRK("0:05", "Dark Missionary"), boss("0:10", "test", damage(100000), aoe, magical)).mitigate("test");
    expect(of(magic, "WHM")).toMatchObject({ mitigation: 0.1, shield: 0, hpIncrease: 0 });
    expect({ ...of(magic, "WHM") }).toEqual({ ...of(real, "WHM") });

    const physic = play(job("WHM"), slots.Tank("0:05", "Party mitigation"), boss("0:10", "test", damage(100000), aoe, physical)).mitigate("test");
    expect(of(physic, "WHM").mitigation).toBe(0.05);
    // 15 s, as Dark Missionary
    const late = play(job("WHM"), slots.Tank("0:05", "Party mitigation"), boss("0:21", "test", damage(100000), aoe, magical)).mitigate("test");
    expect(of(late, "WHM").mitigation).toBe(0);
  });

  it("counts a slot's own defensives on the slot, and one for an ally on its target", () => {
    const hit = boss("0:10", "test", damage(100000), aoe);
    const own = play(job("WHM"), slots.Tank("0:05", "Major cooldown"), hit).mitigate("test");
    expect([of(own, "Tank").mitigation, of(own, "WHM").mitigation]).toEqual([0.4, 0]);
    const ally = play(slots.Tank("0:05", "Ally mitigation", target("WHM")), hit).mitigate("test");
    expect([of(ally, "Tank").mitigation, of(ally, "WHM").mitigation]).toEqual([0, 0.1]);
  });

  it("covers a hit only as long as the shortest of the kind does", () => {
    const mitigation = (use: Parameters<typeof play>[0], id: string, at: TimeOffset) =>
      of(play(use, boss(at, "test", damage(100000), aoe)).mitigate("test"), id).mitigation;
    const ally = slots.Tank("0:05", "Ally mitigation");
    expect([mitigation(ally, "Tank", "0:13"), mitigation(ally, "Tank", "0:14")]).toEqual([0.1, 0]);
    // the Dark Knight's own lasts its 10 s
    expect(mitigation(jobs.DRK("0:05", "Oblation"), "DRK", "0:14")).toBe(0.1);

    const short = slots.Tank("0:05", "Short cooldown");
    const later = "0:12.5" as TimeOffset;
    expect([mitigation(short, "Tank", "0:12"), mitigation(short, "Tank", later)]).toEqual([0.1, 0]);
    expect(mitigation(jobs.WAR("0:05", "Bloodwhetting"), "WAR", later)).toBe(0.1);
    // its shield is gone with it
    const shielded = (use: Parameters<typeof play>[0], id: string) => of(play(use, boss(later, "test", damage(100000), aoe)).mitigate("test"), id).absorb;
    expect(shielded(short, "Tank")).toBe(0);
    expect(shielded(jobs.WAR("0:05", "Bloodwhetting"), "WAR")).toBeGreaterThan(0);
  });

  it("adds up two slots' stand-ins of the same name that are two abilities", () => {
    const hit = boss("0:10", "test", damage(100000), aoe, magical);
    const both = play(slots.Tank("0:05", "Party mitigation"), slots.Ranged("0:05", "Party mitigation"), slots.PureHealer("0:05", "Party mitigation"), hit).mitigate("test");
    // Dark Missionary, Shield Samba and Collective Unconscious
    expect(of(both, "Tank").mitigation).toBeCloseTo(1 - 0.9 * 0.85 * 0.9, 2);
    expect(duplicates(both)).toBe(0);
  });

  it("does not add up a stand-in and the real ability it is counted as, nor two of a kind that never stack", () => {
    const hit = boss("0:10", "test", damage(100000), aoe, magical);
    const same = play(slots.Tank("0:05", "Party mitigation"), jobs.DRK("0:05", "Dark Missionary"), hit).mitigate("test");
    expect([of(same, "Tank").mitigation, duplicates(same)]).toEqual([0.1, 1]);
    const other = play(slots.Tank("0:05", "Party mitigation"), jobs.GNB("0:05", "Heart of Light"), hit).mitigate("test");
    expect([of(other, "Tank").mitigation, duplicates(other)]).toEqual([0.19, 0]);
    // the ranged jobs' share a status
    const ranged = play(slots.Ranged("0:05", "Party mitigation"), jobs.BRD("0:05", "Troubadour"), hit).mitigate("test");
    expect([of(ranged, "BRD").mitigation, duplicates(ranged)]).toEqual([0.15, 1]);
  });

  it("gives a healer slot's shields the size of the ability they are counted as", () => {
    const hit = boss("0:10", "test", damage(10000), aoe);
    const war = job("WAR", hp(100000));
    const absorb = (...uses: Parameters<typeof play>) => of(play(war, ...uses, hit).mitigate("test"), "WAR").absorb;
    const party = absorb(slots.BarrierHealer("0:05", "Party shield"));
    expect(party).toBeGreaterThan(0);
    expect(party).toBe(absorb(jobs.SCH("0:05", "Concitation")));
    const ally = absorb(slots.BarrierHealer("0:05", "Ally shield", target("WAR")));
    expect(ally).toBeGreaterThan(0);
    expect(ally).toBe(absorb(jobs.SCH("0:05", "Adloquium", target("WAR"))));
    expect(absorb(slots.BarrierHealer("0:05", "Ally shield", target("WAR"), critical))).toBe(absorb(jobs.SCH("0:05", "Adloquium", target("WAR"), critical)));
    expect(absorb(slots.PureHealer("0:05", "Ally shield", target("WAR")))).toBe(absorb(jobs.AST("0:05", "Celestial Intersection", target("WAR"))));
    expect(absorb(slots.PureHealer("0:05", "Ally shield", target("WAR")))).toBeLessThan(absorb(jobs.WHM("0:05", "Divine Benison", target("WAR"))));
  });
});
