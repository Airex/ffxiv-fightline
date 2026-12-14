import { loadRotationJob } from "./index";
import { emptyRotation, RawJob, RotationJob } from "../model";
import { fill, improveNow } from "../optimize";
import { partyBuffsFor } from "../partyBuffs";
import { buildConfig, PlacedStep, scaledTime, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/BRD.json";

const A = {
  burst: 16495, refulgent: 7409, caustic: 7406, stormbite: 7407, jaws: 3560, apex: 16496, blast: 25784, resonant: 36976, encore: 36977,
  ladonsbite: 25783, shadowbite: 16494, minuet: 3559, ballad: 114, paeon: 116, raging: 101, voice: 118, finale: 25785, barrage: 107,
  empyreal: 3558, sidewinder: 3562, heartbreak: 36975, rain: 117, pitch: 7404,
};

describe("Bard rotation data", () => {
  let job: RotationJob;
  /** The tooltip of an action, its lines joined by " / ". */
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description.split("\n").join(" / ");
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const play = (steps: number[], prepull: { a: number; at: number }[] = []): SimResult => {
    const doc = rotationOf(job, steps);
    doc.prepull = prepull;
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  const spans = (result: SimResult, id: string) => result.spans.filter((s) => s.status === status(id).index).map((s) => [+s.from.toFixed(6), +s.to.toFixed(6)]);
  const bursts = (n: number) => new Array(n).fill(A.burst);
  /** Seconds between the starts of the weaponskills of a result. */
  const gaps = (result: SimResult) => {
    const starts = result.placed.filter((p) => p.ok && p.action?.gcd).map((p) => p.at);
    return starts.slice(1).map((t, i) => +(t - starts[i]).toFixed(6));
  };
  /** Whether every Battle Voice, Radiant Finale and Raging Strikes is used within 7.5 s after a Minuet. */
  const burstsKept = (result: SimResult) => {
    let minuet = -Infinity;
    return result.placed.every((p) => {
      if (p.ok && p.action?.id === A.minuet) {
        minuet = p.at;
      }
      return !(p.ok && [A.voice, A.finale, A.raging].includes(p.action?.id)) || (p.at >= minuet - 1e-6 && p.at <= minuet + 7.5 + 1e-6);
    });
  };
  const gcd = (haste: number) => +scaledTime(buildConfig(job, emptyRotation(job).settings), 2.5, haste).toFixed(6);

  beforeAll(async () => {
    job = await loadRotationJob("BRD");
  });

  it("grants Hawk's Eye whole at 35%: on the third weaponskill that can give it, not the fourth", () => {
    for (const id of [A.burst, A.caustic, A.stormbite, A.jaws, A.ladonsbite]) {
      expect(tooltip(id), String(id)).toContain("35% chance of granting Hawk's Eye / Duration: 30s");
      expect(job.byId.get(id).grant).toMatchObject([{ status: status("hawksEye").index, chance: 0.35 }]);
    }
    // one counter for all of them: 0.35, 0.70, 1.05
    expect(job.procs.filter((p) => p.startsWith("grant:hawksEye")).length).toBe(1);
    const three = play([A.stormbite, A.caustic, A.burst, A.burst, A.refulgent, A.refulgent]);
    expect(spans(three, "hawksEye")).toEqual([[5, 10]]);
    expect(three.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
    // the next comes three later (0.40, 0.75, 1.10); while Hawk's Eye is up it only grants it again
    const twice = play([...bursts(6), A.refulgent, A.refulgent]);
    expect(spans(twice, "hawksEye")).toEqual([[5, 15]]);
    expect(at(twice, A.refulgent, 1).ok).toBe(false);
  });

  it("needs Hawk's Eye or Barrage for Refulgent Arrow, which strikes three times under Barrage and spends it, not Hawk's Eye", () => {
    expect(tooltip(A.refulgent)).toContain("Can only be executed when under the effect of Hawk's Eye or Barrage");
    expect(tooltip(A.shadowbite)).toContain("Barrage Potency: 300");
    const barrage = tooltip(A.barrage);
    expect(barrage).toContain("Refulgent Arrow will strike the selected target three times");
    expect(barrage).toContain("Duration: 10s / Additional Effect: Grants Resonant Arrow Ready / Duration: 30s");
    expect(play([A.refulgent]).placed[0].error.code).toBe("status");
    const result = play([...bursts(3), A.barrage, A.refulgent, A.refulgent, A.resonant, A.refulgent]);
    expect(result.placed.map((p) => p.potency)).toEqual([220, 220, 220, 0, 840, 280, 640, 0]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, true, true, false]);
  });

  it("puts Caustic Bite and Stormbite on the target, and Iron Jaws starts both over with the buffs of now", () => {
    expect(tooltip(A.caustic)).toContain("Poison / Potency: 20 / Duration: 45s");
    expect(tooltip(A.stormbite)).toContain("Wind damage over time / Potency: 25 / Duration: 45s");
    expect(tooltip(A.jaws)).toContain("If the target is suffering from a Caustic Bite or Stormbite effect inflicted by you, the effect timer is reset");
    expect(tooltip(101)).toContain("Increases damage dealt by 15%. / Duration: 20s");
    // the ticks of Stormbite (25) or Caustic Bite (20) put on by an action
    const ticks = (result: SimResult, id: number, potency = 25) =>
      result.events.filter((e) => e.kind === "dot" && e.potency === potency && result.placed[e.src].action.id === id);
    const bites = play([A.stormbite, A.caustic, ...bursts(18)]);
    expect(spans(bites, "stormbite")).toEqual([[0, 45]]);
    expect(spans(bites, "causticBite")).toEqual([[2.5, 47.5]]);
    expect(ticks(bites, A.stormbite).length + ticks(bites, A.caustic, 20).length).toBe(30);
    expect(bites.placed[0].potency).toBe(100 + 15 * 25);
    // Iron Jaws under Raging Strikes: fifteen ticks of each from then, 15% stronger
    const jaws = play([A.stormbite, A.caustic, ...bursts(6), A.raging, A.jaws, ...bursts(18)]);
    const used = at(jaws, A.jaws).at;
    expect(spans(jaws, "stormbite")).toEqual([[0, used + 45]]);
    const after = ticks(jaws, A.jaws);
    expect(after.length + ticks(jaws, A.jaws, 20).length).toBe(30);
    expect(after[0].at).toBeCloseTo(used + 1.5, 6);
    expect(after[0].damage / ticks(jaws, A.stormbite)[0].damage).toBeCloseTo(1.15, 6);
    // with nothing on the target it only hits
    const alone = play([A.jaws, A.burst]);
    expect(alone.events.filter((e) => e.kind === "dot")).toEqual([]);
    expect(at(alone, A.jaws).potency).toBe(100);
  });

  it("sings one song at a time, each a buff of its own, only in combat, with an 80% chance of a Repertoire every 3 s", () => {
    expect(tooltip(A.minuet)).toContain("increasing critical hit rate by 2%. / Duration: 45s / Additional Effect: 80% chance to grant Repertoire");
    expect(tooltip(A.ballad)).toContain("increasing damage dealt by 1%. / Duration: 45s / Additional Effect: 80% chance to grant Repertoire");
    expect(tooltip(A.paeon)).toContain("increasing direct hit rate by 3%. / Duration: 45s / Additional Effect: 80% chance to grant Repertoire");
    expect(status("minuet")).toMatchObject({ critical: 0.02, duration: 45, group: "song" });
    expect(status("ballad")).toMatchObject({ damage: 1.01, duration: 45, group: "song" });
    expect(status("paeon")).toMatchObject({ directHit: 0.03, duration: 45, group: "song" });
    for (const id of [A.minuet, A.ballad, A.paeon]) {
      expect(tooltip(id)).toContain("Can only be executed while in combat");
      expect(play([A.burst], [{ a: id, at: -1 }]).placed[0].error).toEqual({ code: "combat" });
    }
    // one counter for the three: the second tick from a fresh one comes
    expect(job.procs.filter((p) => p.startsWith("tick:")).length).toBe(1);
    const result = play([A.burst, A.minuet, ...bursts(4), A.ballad, ...bursts(4), A.paeon, ...bursts(4)]);
    expect(gauge(result, "soulVoice", 6)).toBe(0);
    expect(gauge(result, "soulVoice", 6.5)).toBe(5);
    expect(gauge(result, "repertoire", 6.5)).toBe(1);
    const ballad = at(result, A.ballad).at;
    const paeon = at(result, A.paeon).at;
    expect(spans(result, "minuet")).toEqual([[0.5, ballad]]);
    expect(spans(result, "ballad")).toEqual([[ballad, paeon]]);
    // the Repertoire goes with the Minuet
    expect(gauge(result, "repertoire", ballad)).toBe(0);
  });

  it("holds up to 3 Repertoire under the Minuet for Pitch Perfect, which takes them all for 100, 220 or 360", () => {
    expect(tooltip(A.minuet)).toContain("Repertoire Effect: Allows execution of Pitch Perfect / Can be stacked up to 3 times");
    const text = tooltip(A.pitch);
    expect(text).toContain("1 Repertoire Stack: 100 / 2 Repertoire Stacks: 220 / 3 Repertoire Stacks: 360");
    expect(text).toContain("Can only be executed when the Wanderer's Minuet is active and you have at least one stack of Repertoire");
    expect(text).toContain("50% less for all remaining enemies");
    // from the Minuet at 0.5 s the ticks at 6.5, 9.5, 12.5 and 15.5 s give one (0.8 each on a counter), and Empyreal Arrow at 1 and 18 s:
    // Pitch Perfect at 3 s with 1, at 10.5 s with 2 and at 18.5 s with 3
    const result = play([A.burst, A.minuet, A.empyreal, A.burst, A.pitch, ...bursts(3), A.pitch, ...bursts(3), A.empyreal, A.pitch, A.burst]);
    expect(result.errors).toBe(0);
    expect([0, 1, 2].map((n) => at(result, A.pitch, n).potency)).toEqual([100, 220, 360]);
    expect(gauge(result, "repertoire", at(result, A.pitch, 2).at)).toBe(0);
    // a fourth is lost while it holds three
    expect(result.wasted[resource("repertoire")]).toBe(0);
    const capped = play([A.burst, A.minuet, A.empyreal, ...bursts(8)]);
    expect(capped.wasted[resource("repertoire")]).toBeGreaterThan(0);
    expect(play([A.burst, A.pitch]).placed[1].error.code).toBe("status");
    expect(play([A.burst, A.minuet, A.pitch]).placed[2].error.code).toBe("resource");
  });

  it("takes 7.5 s off Heartbreak Shot's recast for each Repertoire under Mage's Ballad", () => {
    expect(tooltip(A.ballad)).toContain("Repertoire Effect: Reduces the recast time of Heartbreak Shot and Rain of Death by 7.5s");
    expect(tooltip(A.heartbreak)).toContain("Maximum Charges: 3 / Shares a recast timer with Rain of Death");
    expect(job.byId.get(A.heartbreak)).toMatchObject({ charges: 3, recast: 15, cd: job.byId.get(A.rain).cd });
    // three charges at 1, 3 and 3.5 s: the next is back at 16 s, or at 8.5 s with the Ballad's Repertoire at 6.5 s
    const steps = (song: number) => [A.burst, song, A.heartbreak, A.burst, A.heartbreak, A.heartbreak, A.burst, A.burst, A.burst, A.heartbreak, A.burst];
    const ballad = play(steps(A.ballad));
    expect(ballad.errors).toBe(0);
    expect(at(ballad, A.heartbreak, 3).at).toBeCloseTo(10.5, 6);
    expect(at(play(steps(A.paeon)), A.heartbreak, 3).error.code).toBe("notReady");
  });

  it("shortens the global cooldown by 4% for each Repertoire under Army's Paeon, and leaves Army's Muse or Army's Ethos", () => {
    expect(tooltip(A.paeon)).toContain("Reduces weaponskill cast time and recast time, spell cast time and recast time, and auto-attack delay by 4% / Can be stacked up to 4 times");
    // (Army's Muse and Ethos are from the trait Enhanced Army's Paeon: 1, 2, 4 and 12% by the Repertoire)
    expect(data.statuses.map((s) => s.name.en)).toEqual(expect.arrayContaining(["Army's Muse", "Army's Ethos"]));
    expect(status("paeon").hastePer).toEqual({ resource: "repertoire", haste: 4 });
    expect(status("armysMuse")).toMatchObject({ duration: 10, hasteByStacks: [1, 2, 4, 12] });
    // Paeon at 0.5 s and Empyreal Arrow: one Repertoire, 4% off the next global cooldowns
    const result = play([A.burst, A.paeon, A.empyreal, ...bursts(3)]);
    expect(gaps(result).slice(0, 2)).toEqual([2.5, gcd(4)]);
    // the Minuet sung with 2 Repertoire (Empyreal Arrow and the tick at 6.5 s): Army's Muse of 2% for the next
    const muse = play([A.burst, A.paeon, A.empyreal, A.burst, A.burst, A.burst, A.minuet, ...bursts(6)]);
    const sung = at(muse, A.minuet).at;
    expect(gauge(muse, "repertoire", sung - 0.01)).toBe(2);
    expect(spans(muse, "armysMuse")).toEqual([[+sung.toFixed(6), +(sung + 10).toFixed(6)]]);
    expect(gaps(muse).slice(0, 5)).toEqual([2.5, gcd(4), gcd(4), gcd(8), gcd(2)]);
    // Paeon running out with Repertoire leaves Army's Ethos, and the Minuet sung then Army's Muse
    const ethos = play([A.burst, A.paeon, A.empyreal, ...bursts(22), A.minuet, ...bursts(4)]);
    const ended = spans(ethos, "paeon")[0][1];
    expect(ended).toBeCloseTo(45.5, 6);
    const left = spans(ethos, "armysEthos");
    const minuet = at(ethos, A.minuet).at;
    expect(left).toEqual([[45.5, +minuet.toFixed(6)]]);
    expect(spans(ethos, "armysMuse")).toEqual([[+minuet.toFixed(6), +(minuet + 10).toFixed(6)]]);
    const starts = ethos.placed.filter((p) => p.ok && p.action?.gcd).map((p) => p.at);
    const next = starts.findIndex((t) => t > minuet);
    expect(+(starts[next + 1] - starts[next]).toFixed(6)).toBe(gcd(12));
  });

  it("fills 5 Soul Voice with each Repertoire, and Apex Arrow takes it all for 140 to 700, with Blast Arrow from 80", () => {
    const apex = tooltip(A.apex);
    expect(apex).toContain("potency of 140");
    expect(apex).toContain("Soul Voice Gauge Cost: 20");
    expect(apex).toContain("Potency increases up to 700 as Soul Voice Gauge exceeds minimum cost");
    expect(apex).toContain("Grants Blast Arrow Ready upon execution while Soul Voice Gauge is 80 or higher / Duration: 10s");
    expect(tooltip(A.blast)).toContain("Can only be executed while under the effect of Blast Arrow Ready");
    // the three songs one after another, and Apex Arrow after this many weaponskills
    const seen = new Map<number, { potency: number; ready: boolean }>();
    for (let n = 2; n < 50; n++) {
      const steps = [A.burst, A.minuet];
      for (let i = 1; i < n; i++) {
        steps.push(A.burst, ...(i === 18 ? [A.ballad] : i === 36 ? [A.paeon] : []));
      }
      const result = play([...steps, A.apex, A.blast]);
      const used = at(result, A.apex);
      if (used.ok) {
        seen.set(gauge(result, "soulVoice", used.at - 0.01), { potency: used.potency, ready: at(result, A.blast).ok });
      }
    }
    expect(seen.get(20)).toEqual({ potency: 140, ready: false });
    expect(seen.get(60)).toEqual({ potency: 420, ready: false });
    expect(seen.get(75)).toEqual({ potency: 525, ready: false });
    expect(seen.get(80)).toEqual({ potency: 560, ready: true });
    expect(seen.get(100)).toEqual({ potency: 700, ready: true });
    expect(play([A.apex]).placed[0].error).toEqual({ code: "resource", resource: resource("soulVoice"), amount: 20, has: 0 });
  });

  it("gives a Repertoire for sure with Empyreal Arrow while a song is up, and none without", () => {
    expect(tooltip(A.empyreal)).toContain("Grants Repertoire while singing Mage's Ballad, Army's Paeon, or the Wanderer's Minuet");
    const none = play([A.burst, A.empyreal, A.burst]);
    expect(gauge(none, "soulVoice", 3)).toBe(0);
    const sung = play([A.burst, A.minuet, A.empyreal, A.burst]);
    expect(gauge(sung, "soulVoice", 1)).toBe(5);
    expect(gauge(sung, "repertoire", 1)).toBe(1);
  });

  it("grants each song's coda; Radiant Finale needs one, empties them, and is as strong as their number", () => {
    const finale = tooltip(A.finale);
    expect(finale).toContain("1 Coda: 2% / 2 Coda: 4% / 3 Coda: 6%");
    expect(finale).toContain("Grants Radiant Encore Ready / Duration: 30s / Can only be executed when at least 1 coda is active");
    expect(tooltip(A.encore)).toContain("1 Coda: 700 / 2 Coda: 800 / 3 Coda: 1,100");
    expect(tooltip(A.minuet)).toContain("Grants Wanderer's Coda");
    expect(tooltip(A.ballad)).toContain("Grants Mage's Coda");
    expect(tooltip(A.paeon)).toContain("Grants Army's Coda");
    expect(status("radiantFinale")).toMatchObject({ duration: 20, damageByStacks: [1.02, 1.04, 1.06] });
    expect(play([A.burst, A.finale]).placed[1].error.code).toBe("resource");
    // a Burst Shot under the song before Radiant Finale, and one after it
    const strength = (result: SimResult, n: number) => at(result, A.burst, n + 1).factor / at(result, A.burst, n).factor;
    const one = play([A.burst, A.minuet, A.burst, A.finale, A.encore, A.burst, A.encore]);
    expect(at(one, A.encore).potency).toBe(700);
    expect(at(one, A.encore, 1).ok).toBe(false);
    expect(strength(one, 1)).toBeCloseTo(1.02, 6);
    const three = play([A.burst, A.minuet, A.ballad, A.burst, A.paeon, A.burst, A.finale, A.burst, A.encore]);
    expect(at(three, A.encore).potency).toBe(1100);
    expect(strength(three, 2)).toBeCloseTo(1.06, 6);
    for (const coda of ["wanderersCoda", "magesCoda", "armysCoda"]) {
      expect(gauge(three, coda, at(three, A.finale).at - 0.01)).toBe(1);
      expect(gauge(three, coda, at(three, A.finale).at)).toBe(0);
    }
  });

  it("gives Battle Voice and Radiant Finale itself: the party's are not offered", () => {
    expect(tooltip(A.voice)).toContain("Increases direct hit rate of self and all nearby party members by 20%. / Duration: 20s");
    expect(status("battleVoice")).toMatchObject({ directHit: 0.2, duration: 20, party: "BRD.voice" });
    expect(status("radiantFinale").party).toBe("BRD.finale");
    const keys = partyBuffsFor(job).map((b) => b.key);
    expect(keys).not.toContain("BRD.voice");
    expect(keys).not.toContain("BRD.finale");
  });

  it("lets Fill sing the songs in their order and turns, with the buffs after the Minuet, and keep both bites up with Iron Jaws", () => {
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.errors).toBe(0);
    // two minutes, or one weaponskill more: the Minuet comes round again only then
    expect(played.loop.period).toBeGreaterThanOrEqual(120 - 1e-6);
    expect(played.loop.period).toBeLessThanOrEqual(122.5 + 1e-6);
    const songs = played.placed.filter((p) => p.ok && [A.minuet, A.ballad, A.paeon].includes(p.action?.id));
    // the Minuet first, then always the next in turn, no sooner than its share after the Minuet before
    expect(songs[0].action.id).toBe(A.minuet);
    const order = [A.minuet, A.ballad, A.paeon];
    songs.forEach((song, i) => expect(song.action.id).toBe(order[i % 3]));
    const shares = [43, 86, 120];
    for (let i = 1; i < songs.length; i++) {
      const minuet = songs[i - ((i - 1) % 3) - 1].at;
      const since = songs[i].at - minuet;
      expect(since).toBeGreaterThanOrEqual(shares[(i - 1) % 3] - 1e-6);
      // (in a pass after the first, also what the loop is longer than two minutes)
      expect(since).toBeLessThan(shares[(i - 1) % 3] + 1 + (played.loop.period - 120) * 2 + 1e-6);
    }
    // Battle Voice, Radiant Finale and Raging Strikes within 7.5 s after a Minuet, every time
    expect(burstsKept(played)).toBe(true);
    const minuets = songs.filter((s) => s.action.id === A.minuet).filter((s) => s.at < played.end - 20);
    for (const id of [A.voice, A.finale, A.raging]) {
      expect(played.placed.filter((p) => p.ok && p.action?.id === id).length, String(id)).toBeGreaterThanOrEqual(minuets.length);
    }
    // and Improve keeps them there
    const improved = improveNow(job, looped.doc, { budget: 3000 });
    expect(burstsKept(simulate(job, improved.doc))).toBe(true);
    // each bite once, then Iron Jaws: they never drop
    const used = (id: number) => played.placed.filter((p) => p.ok && p.action?.id === id);
    expect(used(A.caustic).length).toBe(1);
    expect(used(A.stormbite).length).toBe(1);
    expect(used(A.jaws).length).toBeGreaterThanOrEqual(12);
    expect(played.down.map((d) => d.seconds)).toEqual([0, 0]);
  }, 60000);

  it("waits with the buffs for the Minuet, even when they are ready before it", () => {
    expect(job.def.burst).toEqual({ ids: [A.voice, A.finale, A.raging], within: 7.5 });
    // an opener of two minutes from nothing: the buffs come only after the Minuets
    const filled = fill(job, emptyRotation(job), { part: "opener", length: 140 });
    const played = simulate(job, filled.doc);
    expect(played.errors).toBe(0);
    expect(burstsKept(played)).toBe(true);
    // placed by hand they are played where they are
    const byHand = play([A.burst, A.voice, A.burst, A.minuet, A.burst]);
    expect(byHand.errors).toBe(0);
    expect(at(byHand, A.voice).at).toBeCloseTo(0.5, 6);
  }, 60000);

  it("leaves out what level 100 replaced", () => {
    for (const id of [97, 98, 100, 113, 106, 36974, 110]) {
      expect(job.byId.get(id), String(id)).toBeUndefined();
    }
    expect(job.def.order).toEqual([
      { id: A.minuet, after: 43 },
      { id: A.ballad, after: 43 },
      { id: A.paeon, after: 34 },
    ]);
  });
});
