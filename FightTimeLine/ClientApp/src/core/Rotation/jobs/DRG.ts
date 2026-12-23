import { ActionSpec, JobDef } from "../model";
import { MELEE_ROLE_ACTIONS, meleeStats } from "./roles";

/*
  Dragoon at level 100.

  Every potency, cost and duration below is the tooltip's (../data/DRG.json); DRG.spec.ts and
  jobs.spec.ts compare them.
   - The game data ties the combos to what the weaponskills were at a lower level (Heavens'
     Thrust to Vorpal Thrust): `comboFrom` names the level 100 one. Raiden Thrust counts as
     True Thrust for what follows it, and Wheeling Thrust as Fang and Claw for Drakesbane.
   - A positional hits unless its step says it missed.
   - Battle Litany is the Dragoon's own here, so the party's is not offered a second time.
   - Life Surge makes the next weaponskill a critical hit, and is spent by it.
  Not from tooltips, and about right: the animation of the jumps is longer than that of other
  abilities (High Jump and Dragonfire Dive 0.8 s, Stardiver 1.6 s: about 1.5 s of animation and a
  little latency). At the default lock of 0.5 s Stardiver is woven alone in a global cooldown of 2.5 s.
  Jump is not listed: at level 100 it is High Jump.
*/

const FOCUS = "focus";

/** A weaponskill: under Life Surge it is a critical hit. */
const ws = (spec: ActionSpec): ActionSpec => ({ ...spec, when: [...(spec.when || []), { status: "lifeSurge", critical: true }] });

export const DRG: JobDef = {
  job: "DRG",
  mainStat: "Strength",
  role: "other",
  melee: true,
  jobMod: 115,
  trait: 1,
  autoAttack: { potency: 90, delay: 2.8 },
  speed: "sks",
  defaultStats: meleeStats(506),
  // The Balance's standard opener of patch 7.1 (no Piercing Talon before the pull): Lance Charge
  // and the potion after Spiral Blow, Battle Litany and Geirskogul after Chaotic Spring, Life
  // Surge for Drakesbane and Heavens' Thrust
  openers: [
    {
      prepull: [],
      steps: [
        75, 36955, 85, -1, 25772, 3557, 3555, 3556, 16478, 83, 36952, 96, 7400, 16479, 16480, 36954, 36956, 83, 25771, 36953,
        7399, 3554, 36952, 16479, 25773,
      ],
    },
  ],
  icons: "Dragoon",
  roleIcons: "melee",
  resources: [
    {
      id: FOCUS,
      name: { en: "Firstminds' Focus", de: "Wyrmaugen", fr: "Fougue des dragons anciens", ja: "天竜眼", cn: "天龙眼" },
      max: 2,
      start: 0,
      step: 1,
    },
  ],
  statuses: [
    { id: "powerSurge", raw: 2720, duration: 30, damage: 1.1, upkeep: true },
    { id: "lanceCharge", raw: 1864, duration: 20, damage: 1.1 },
    { id: "battleLitany", raw: 786, duration: 20, critical: 0.1, party: "DRG.litany" },
    { id: "lifeOfTheDragon", raw: 3177, duration: 20, damage: 1.15 },
    { id: "lifeSurge", raw: 116, duration: 5 },
    { id: "diveReady", raw: 1243, duration: 15 },
    { id: "dragonsFlight", raw: 3845, duration: 30 },
    { id: "nastrondReady", raw: 3844, duration: 20 },
    { id: "starcrossReady", raw: 3846, duration: 20 },
    { id: "draconianFire", raw: 1863, duration: 30, endsOnGcd: true },
    { id: "enhancedPiercingTalon", raw: 1870, duration: 15 },
    // on the target, only drawn: the damage over time of Chaotic Spring
    { id: "chaoticSpring", raw: 2719, duration: 24 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills: the two combos, which both end with Drakesbane
    ws({ id: 75, potency: 230, requires: [{ status: "draconianFire", not: true }] }), // True Thrust
    ws({ id: 16479, potency: 320, comboAs: 75, requires: [{ status: "draconianFire" }], consume: ["draconianFire"], gain: [{ resource: FOCUS, amount: 1 }] }), // Raiden Thrust
    ws({ id: 36954, potency: 130, combo: { potency: 340 } }), // Lance Barrage
    ws({ id: 25771, potency: 160, comboFrom: 36954, combo: { potency: 460 } }), // Heavens' Thrust
    ws({ id: 3554, potency: 140, comboFrom: 25771, combo: { potency: 300 }, positional: { side: "flank", potency: 180, combo: 340 } }), // Fang and Claw
    ws({ id: 36955, potency: 140, combo: { potency: 300, grant: [{ status: "powerSurge" }] } }), // Spiral Blow
    ws({
      id: 25772, potency: 140, comboFrom: 36955, combo: { potency: 300 }, positional: { side: "rear", potency: 180, combo: 340 },
      dot: { potency: 45, duration: 24, combo: true, shows: "chaoticSpring" },
    }), // Chaotic Spring
    ws({ id: 3556, potency: 140, comboFrom: 25772, comboAs: 3554, combo: { potency: 300 }, positional: { side: "rear", potency: 180, combo: 340 } }), // Wheeling Thrust
    ws({ id: 36952, potency: 460, mustCombo: true, combo: { potency: 460, grant: [{ status: "draconianFire" }] } }), // Drakesbane
    // a ranged attack for when the enemy is out of reach: Fill does not add it
    ws({ id: 90, potency: 200, utility: true, when: [{ status: "enhancedPiercingTalon", potency: 350 }] }), // Piercing Talon

    // ---- for several enemies
    ws({ id: 86, potency: 110, targets: "all", requires: [{ status: "draconianFire", not: true }] }), // Doom Spike
    ws({
      id: 25770, potency: 130, targets: "all", comboAs: 86, requires: [{ status: "draconianFire" }], consume: ["draconianFire"],
      gain: [{ resource: FOCUS, amount: 1 }],
    }), // Draconian Fury
    ws({ id: 7397, potency: 100, targets: "all", combo: { potency: 120, grant: [{ status: "powerSurge" }] } }), // Sonic Thrust
    ws({ id: 16477, potency: 100, targets: "all", combo: { potency: 150, grant: [{ status: "draconianFire" }] } }), // Coerthan Torment

    // ---- abilities that deal damage or feed it
    { id: 85, grant: [{ status: "lanceCharge" }] }, // Lance Charge
    { id: 3557, grant: [{ status: "battleLitany" }] }, // Battle Litany
    { id: 83, grant: [{ status: "lifeSurge" }] }, // Life Surge
    { id: 16478, potency: 400, lock: 0.8, grant: [{ status: "diveReady" }] }, // High Jump
    { id: 7399, potency: 380, requires: [{ status: "diveReady" }], consume: ["diveReady"] }, // Mirage Dive
    { id: 96, potency: 500, targets: 50, lock: 0.8, grant: [{ status: "dragonsFlight" }] }, // Dragonfire Dive
    { id: 36953, potency: 550, targets: 50, requires: [{ status: "dragonsFlight" }], consume: ["dragonsFlight"] }, // Rise of the Dragon
    { id: 3555, potency: 280, targets: 50, grant: [{ status: "lifeOfTheDragon" }, { status: "nastrondReady" }] }, // Geirskogul
    { id: 7400, potency: 720, targets: 50, requires: [{ status: "nastrondReady" }], consume: ["nastrondReady"] }, // Nastrond
    { id: 16480, potency: 840, targets: 40, lock: 1.6, requires: [{ status: "lifeOfTheDragon" }], grant: [{ status: "starcrossReady" }] }, // Stardiver
    // Starcross Ready ends with Life of the Dragon
    { id: 36956, potency: 1000, targets: 40, requires: [{ status: "starcrossReady" }, { status: "lifeOfTheDragon" }], consume: ["starcrossReady"] }, // Starcross
    { id: 25773, potency: 440, targets: 50, cost: [{ resource: FOCUS, amount: 2 }] }, // Wyrmwind Thrust

    // ---- the rest takes a weave slot and its own recast, nothing else
    { id: 94, utility: true, grant: [{ status: "enhancedPiercingTalon" }] }, // Elusive Jump
    { id: 36951, utility: true }, // Winged Glide
    ...MELEE_ROLE_ACTIONS,
  ],
};
