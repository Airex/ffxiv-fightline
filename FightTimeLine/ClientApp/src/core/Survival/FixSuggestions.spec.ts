import {
  aoe,
  boss,
  damage,
  det,
  hits,
  hp,
  job,
  jobs,
  main,
  notHealed,
  play,
  tb,
  tenacity,
  wd,
} from "../../tests/testFunctions";
import { calculateMitigationForAllAttacks } from "../Defensives/functions";
import { deathFixes, deathId, FixSuggestion, MAX_FIX_SUGGESTIONS, targetSettings } from "./FixSuggestions";

afterEach(() => {
  localStorage.clear();
});

type Played = ReturnType<typeof play>;

/** Every suggestion for the player's death to the attack, not only the first few. */
function allFixes(p: Played, attack: string, jobId: string): FixSuggestion[] {
  const results = calculateMitigationForAllAttacks(p.holders);
  return deathFixes(p.holders, results, 99).get(deathId(p.attackId(attack), jobId)) || [];
}

function names(p: Played, fixes: FixSuggestion[]): string[] {
  return fixes.map((f) => p.holders.abilities.get(f.abilityId).ability.name);
}

function deathOf(p: Played, attack: string, jobId: string) {
  return p.warnings().find((w) => w.id === deathId(p.attackId(attack), jobId));
}

describe("fix suggestions on a death", () => {
  // WHM (60k) dies by 4k to the raidwide; WAR (300k buster on 100k) only Holmgang saves
  const plan = (...extra: Parameters<typeof play>) =>
    play(
      job("WAR", hp(100000)),
      job("WHM", hp(60000)),
      boss("1:00", "Raidwide", damage(64000), aoe),
      boss("2:00", "Buster", damage(300000), tb, hits("targeted", "WAR")),
      ...extra
    );

  it("are on the death warning: the weakest that still saves the player first, a few at most", () => {
    const p = plan();
    const fixes = deathOf(p, "Raidwide", "WHM").fixes;
    expect(fixes.length).toBe(MAX_FIX_SUGGESTIONS);
    expect(fixes.every((f) => f.hpLeft > 0)).toBe(true);
    const left = fixes.map((f) => f.hpLeft);
    expect(left).toEqual([...left].sort((a, b) => a - b));
    // the first few of the whole list
    expect(fixes).toEqual(allFixes(p, "Raidwide", "WHM").slice(0, MAX_FIX_SUGGESTIONS));
  });

  it("leave out what is too small to save the player", () => {
    const p = plan();
    expect(names(p, deathOf(p, "Buster", "WAR").fixes)).toEqual(["Holmgang"]);
  });

  it("each keep the player alive when used as Add uses it", () => {
    const p = plan();
    const fix = allFixes(p, "Raidwide", "WHM").find((f) => names(p, [f])[0] === "Reprisal");
    expect(fix).toBeDefined();
    const after = play(
      job("WAR", hp(100000)),
      job("WHM", hp(60000)),
      boss("1:00", "Raidwide", damage(64000), aoe),
      jobs.WAR(p.getGoodTimeForAbility("WAR", "Reprisal", "Raidwide") as never, "Reprisal")
    );
    const whm = after.mitigate("Raidwide").mitigations.find((m) => m.id === "WHM");
    expect(whm.hpLeft).toBeCloseTo(fix.hpLeft, 3);
    expect(after.warnings().some((w) => w.type === "death")).toBe(false);
  });

  it("use an ability for another player on the player who dies, and never on its own user when it cannot be", () => {
    const p = plan();
    const flash = allFixes(p, "Raidwide", "WHM").filter((f) => names(p, [f])[0] === "Nascent Flash");
    expect(flash.map((f) => f.target)).toEqual(["WHM"]);
    expect(names(p, allFixes(p, "Buster", "WAR"))).not.toContain("Nascent Flash");
  });

  it("leave out a defensive still on cooldown at the attack", () => {
    // Holmgang used 30 s before the buster, and its effect is over by then
    const p = plan(jobs.WAR("1:30", "Holmgang"));
    expect(deathOf(p, "Buster", "WAR").fixes).toEqual([]);
  });

  it("do not change the plan", () => {
    const p = plan();
    const uses = p.holders.itemUsages.getAll().length;
    p.warnings();
    expect(p.holders.itemUsages.getAll().length).toBe(uses);
    expect(p.holders.itemUsages.get("fix-suggestion")).toBeUndefined();
  });

  it("are not worked out without a death", () => {
    const p = play(job("WHM", hp(60000)), boss("1:00", "Raidwide", damage(30000), aoe));
    const results = calculateMitigationForAllAttacks(p.holders);
    expect(deathFixes(p.holders, results).size).toBe(0);
    expect(p.warnings().some((w) => !!w.fixes)).toBe(false);
  });

  it("start from what the hits before left, for a player not healed between them", () => {
    // the second hit lands on 60k - 40k = 20k: 24k kills by 4k, as 64k on full HP would
    const p = play(
      // shields of the size that goes with this HP: the defaults of level 100 are for three times it
      job("WAR", hp(100000), main(2900), wd(126), det(1806), tenacity(615)),
      job("WHM", hp(60000), main(2945), wd(126), det(1620)),
      boss("1:00", "First", damage(40000), aoe),
      boss("1:20", "Second", damage(24000), aoe, notHealed("WHM"))
    );
    const fixes = allFixes(p, "Second", "WHM");
    expect(fixes.length).toBeGreaterThan(0);
    // nothing leaves more than the 20k the first hit left, less what still got through
    expect(fixes.every((f) => f.hpLeft > 0 && f.hpLeft < 20000)).toBe(true);
  });
});

describe("fix suggestions on a 10-minute plan with 8 players", () => {
  it("are worked out fast enough for the warnings pass", () => {
    const party = ["PLD", "WAR", "WHM", "SCH", "SAM", "DRG", "BRD", "BLM"];
    const attacks = [];
    for (let s = 15; s <= 600; s += 15) {
      const time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      // every hit kills the healers and the casters
      attacks.push(boss(time as never, `Hit ${s}`, damage(70000), aoe));
    }
    const p = play(...party.map((j) => job(j, hp(j === "PLD" || j === "WAR" ? 100000 : 60000))), ...attacks);
    const results = calculateMitigationForAllAttacks(p.holders);
    const started = performance.now();
    const fixes = deathFixes(p.holders, results);
    const ms = performance.now() - started;
    // eslint-disable-next-line no-console
    console.log(`fix suggestions: ${fixes.size} deaths, ${ms.toFixed(0)} ms`);
    expect(fixes.size).toBeGreaterThan(100);
    expect(ms).toBeLessThan(5000);
  });
});

describe("the settings of a suggested use", () => {
  it("name the player for an ability used on someone else, and are empty otherwise", () => {
    expect(JSON.parse(targetSettings("WHM"))).toEqual([{ name: "target", value: "WHM" }]);
    expect(targetSettings(undefined)).toBeNull();
  });
});
