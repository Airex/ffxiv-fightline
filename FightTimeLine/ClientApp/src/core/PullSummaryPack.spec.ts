import { LONG_PULL_SECONDS, longPullBossCasts, longPullBossNames, longPullPlayers, longPullUses } from "../tests/longPull";
import { packBossCasts } from "./PullAlignment";
import { packPullSummary, PackedPullSummary, unpackPullSummary } from "./PullSummaryPack";
import { PullSummary } from "./ReportStats";
import { startOffsetConst } from "./Utils";

const at = (seconds: number) => startOffsetConst + seconds * 1000;

/** The summary after a stay in the browser's storage, which keeps text. */
const kept = (summary: PullSummary): PullSummary =>
  unpackPullSummary(JSON.parse(JSON.stringify(packPullSummary(summary))) as PackedPullSummary);

const summary = (): PullSummary => ({
  code: "abc",
  fight: 7,
  name: "Boss",
  players: [
    { name: "Tank", job: "WAR" },
    { name: "Healer", job: "WHM" },
    { name: "Other Healer", job: "WHM" },
  ],
  casts: [
    { player: "Other Healer", job: "WHM", ability: "Temperance", at: at(-3) },
    { player: "Tank", job: "WAR", ability: "Rampart", at: at(0) },
    { player: "Healer", job: "WHM", ability: "Temperance", at: at(61) },
    // not in order of time, and by someone the players do not list
    { player: "Stranger", job: "PLD", ability: "Rampart", at: at(12) },
    { player: "Tank", job: "WAR", ability: "Rampart", at: at(95) },
  ],
  bossCasts: packBossCasts([
    { name: "Flare", ms: -1000 },
    { name: "Holy", ms: 15000 },
    { name: "Flare", ms: 40000 },
  ]),
  kill: true,
  durationMs: 123456,
  deaths: [
    { player: "Healer", job: "WHM", at: at(40), ability: "Flare" },
    { player: "Tank", job: "WAR", at: at(41) },
    { player: "Late Stranger", job: "BLM", at: at(100), ability: "Holy" },
    { player: "Healer", job: "WHM", at: at(110), ability: "Flare" },
  ],
});

describe("a pull of the report statistics, packed for the browser", () => {
  it("comes back as it was: every field, in every order", () => {
    expect(kept(summary())).toStrictEqual(summary());
    const wipe = { ...summary(), kill: false };
    expect(kept(wipe)).toStrictEqual(wipe);
  });

  it("keeps a field left out left out", () => {
    const { bossCasts: _boss, durationMs: _ms, ...rest } = summary();
    const back = kept(rest as PullSummary);
    expect(back).toStrictEqual(rest);
    expect("bossCasts" in back || "durationMs" in back).toBe(false);
    expect("ability" in back.deaths[1]).toBe(false);
  });

  it("comes back without casts, players and deaths", () => {
    const empty: PullSummary = {
      code: "abc", fight: 1, name: "", players: [], casts: [], bossCasts: { names: [], casts: [] }, kill: false, durationMs: 0, deaths: [],
    };
    expect(kept(empty)).toStrictEqual(empty);
  });

  it("gives back a time that is no whole second exactly", () => {
    // every part of a second, before the pull and late in a long one
    const times = Array.from({ length: 1000 }, (_, ms) => [ms - 5000, 1043000 + ms]).flat();
    const exact: PullSummary = {
      ...summary(),
      casts: times.map((ms) => ({ player: "Tank", job: "WAR", ability: "Rampart", at: startOffsetConst + ms })),
      bossCasts: packBossCasts(times.map((ms) => ({ name: "Flare", ms }))),
      deaths: times.map((ms) => ({ player: "Tank", job: "WAR", at: startOffsetConst + ms })),
    };
    expect(kept(exact)).toStrictEqual(exact);
  });

  it("does not unpack what is not a packed pull", () => {
    const packed = packPullSummary(summary());
    const broken: unknown[] = [
      null,
      "text",
      {},
      // as it was kept before it was packed
      summary(),
      { ...packed, code: undefined },
      { ...packed, who: [] },
      { ...packed, abilities: [] },
      { ...packed, killers: [] },
      { ...packed, casts: [[0, 0, null]] },
      { ...packed, casts: [[0, 0]] },
      { ...packed, boss: { names: [], casts: [[0, 1]] } },
      { ...packed, ms: "1" },
    ];
    for (const value of broken) {
      expect(() => unpackPullSummary(value as PackedPullSummary)).toThrow();
    }
  });

  it("takes at most a fifth of the space for a long pull", () => {
    const long: PullSummary = {
      code: "AbCdEfGh12345678",
      fight: 1,
      name: "Boss",
      players: longPullPlayers.map(({ name, job }) => ({ name, job })),
      casts: longPullUses().map(({ player, ability, seconds }) => ({
        player: longPullPlayers[player].name,
        job: longPullPlayers[player].job,
        ability: ability.name,
        at: at(seconds),
      })),
      bossCasts: packBossCasts(longPullBossCasts.map(({ name, seconds }) => ({ name: longPullBossNames[name], ms: seconds * 1000 }))),
      kill: true,
      durationMs: LONG_PULL_SECONDS * 1000,
      deaths: [],
    };
    const unpacked = JSON.stringify(long).length;
    const packed = JSON.stringify(packPullSummary(long)).length;

    expect(kept(long)).toStrictEqual(long);
    expect(unpacked).toBeGreaterThan(100 * 1000);
    expect(packed).toBeLessThanOrEqual(unpacked / 5);
  });
});
