import { ActionSpec, DelayedHit, JobDef } from "../model";
import { RANGED_ROLE_ACTIONS, rangedStats } from "./roles";

/*
  Machinist at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/MCH.json, with the
  traits of level 100); MCH.spec.ts and jobs.spec.ts compare them.
   - The game data ties the combo to what its weaponskills were at a lower level (Heated Slug
     Shot to Split Shot): `comboFrom` names the level 100 one.
   - Reassembled makes the next weaponskill a critical direct hit and is spent by it; Full Metal
     Field is not affected by it, and leaves it.
   - Overheated adds 20 potency to the weaponskills that hit one enemy (Blazing Shot among them),
     and each Blazing Shot or Auto Crossbow spends a stack. Chain Saw, Excavator and Full Metal
     Field hit the enemies around as well: they do not get the 20.
   - Hypercharged pays for Hypercharge instead of 50 Heat, and is spent.
   - Wildfire is on the target for 10 s and counts the weaponskills that land, up to six; it
     deals 240 for each when it ends, or when Detonator ends it.
   - Automaton Queen takes all the Battery there is, at least 50, and her hits grow with it in a
     straight line, from the tooltips' potency at 50 to twice that at 100. She cannot be called
     again while she is out. Queen Overdrive drops her Arm Punches still to come and has her
     Pile Bunker and Crowned Collider come at once.
  Not from tooltips:
   - The auto-attack's potency, 80: xivgear.app's job data for the ranged physical DPS
     (RANGE_AUTO_POTENCY), not 90 as the other jobs have.
   - Blazing Shot and Auto Crossbow take 1.5 s of global cooldown, which skill speed does not
     shorten: xivgear.app's Machinist sim ("Blazing Shot is on a fixed 1.5s GCD timer").
   - The Queen's hits, from xivgear.app's Machinist sim: five Arm Punches 5.6, 7.1, 8.6, 10.1 and
     11.6 s after the call, Pile Bunker at 13.6 s, Crowned Collider at 16.1 s, whatever Battery
     was spent; she makes no Roller Dash (a gap closer: the boss is in reach). Her dexterity is
     the player's less the job's share of the base (440 × 1.15 = 506) plus the base 440, with a
     job modifier of 100 on her weapon (xivgear's getAutomatonQueenDex and wdMultiPetAction),
     and the role's 20% trait counts for her ("autoturret damage").
   - After Queen Overdrive, Crowned Collider comes 2.5 s after Pile Bunker, as in xivgear's
     schedule.
   - Wildfire's damage takes the buffs and the potion that are up when it goes off (when it ends,
     or when Detonator ends it), is never a critical nor a direct hit, and skill speed adds to it
     as it does to damage over time: xivgear.app's Machinist sim (its Detonator is cast with the
     buffs of that moment, with removeCritDhit and the skill speed multiplier).
   - A weaponskill that lands at the very moment Wildfire ends still counts: the opener's window
     (Full Metal Field and five Blazing Shots, the last one as it ends) gets six, as in the game.
     The planning session gave this, from the game, not from a tooltip.
  Flamethrower is a channel that any action ends: Fill does not add it. Detonator only brings
  the same damage earlier, and Queen Overdrive only her hits: Fill does not add them either; the
  player can place them. The lower levels' actions the traits upgrade (Split Shot, Hot Shot,
  Heat Blast, Gauss Round, Ricochet, Rook Autoturret and the others) are not listed.
*/

const HEAT = "heat";
const BATTERY = "battery";
const DOUBLE_CHECK = 36979;
const CHECKMATE = 36980;
const QUEEN = 16501;

/** A weaponskill: under Reassembled it is a critical direct hit. */
const ws = (spec: ActionSpec): ActionSpec => ({ ...spec, when: [...(spec.when || []), { status: "reassembled", critical: true, direct: true }] });

/** The Queen's hits with 50 Battery, in seconds after the call; an Overdrive drops or brings them forward. */
const queenHits: DelayedHit[] = [
  ...[5.6, 7.1, 8.6, 10.1, 11.6].map((delay): DelayedHit => ({ delay, potency: 120, cut: "drop" })), // Arm Punch
  { delay: 13.6, potency: 340, cut: "finish" }, // Pile Bunker
  { delay: 16.1, potency: 390, cut: "finish" }, // Crowned Collider
];

export const MCH: JobDef = {
  job: "MCH",
  mainStat: "Dexterity",
  role: "other",
  melee: false,
  jobMod: 115,
  trait: 1.2,
  autoAttack: { potency: 80, delay: 2.64 },
  speed: "sks",
  defaultStats: rangedStats(506),
  // The Balance's two Machinist openers of Dawntrail 7.0, each as its chart has it. (The charts
  // say the order of the abilities in a weave "isn't super important".)
  openers: [
    {
      // Wildfire covers Full Metal Field and the five Blazing Shots
      name: "Standard Opener (AA)",
      prepull: [{ a: 2876, at: -5 }, { a: -1, at: -2 }],
      steps: [
        16500, CHECKMATE, DOUBLE_CHECK, 16498, 7414, 25788, 36981, QUEEN, 2876, 16498, CHECKMATE, 2878, 36982, DOUBLE_CHECK, 17209,
        36978, CHECKMATE, 36978, DOUBLE_CHECK, 36978, CHECKMATE, 36978, DOUBLE_CHECK, 36978, CHECKMATE, 16498, DOUBLE_CHECK, CHECKMATE,
        7411, DOUBLE_CHECK, 7412, 7413,
      ],
    },
    {
      // Wildfire covers the five Blazing Shots and the Drill after them
      name: "Alternative Opener (Static to Even Minute Bursts)",
      prepull: [{ a: 2876, at: -5 }, { a: -1, at: -1 }],
      steps: [
        16500, CHECKMATE, DOUBLE_CHECK, 16498, 7414, 25788, 2876, 36981, QUEEN, CHECKMATE, 36982, 17209, 2878,
        36978, DOUBLE_CHECK, 36978, CHECKMATE, 36978, DOUBLE_CHECK, 36978, CHECKMATE, 36978, DOUBLE_CHECK, 16498, CHECKMATE, DOUBLE_CHECK,
        16498, CHECKMATE, DOUBLE_CHECK, 7411, 7412, 7413,
      ],
    },
  ],
  icons: "Machinist",
  roleIcons: "prange",
  // her dexterity is the player's without the job's own base, and her weapon has no job modifier
  pet: { mainStatOffset: -66, jobMod: 100 },
  resources: [
    {
      id: HEAT,
      name: { en: "Heat Gauge", de: "Hitzebalken", fr: "Jauge de chaleur", ja: "ヒート", cn: "枪管热度" },
      max: 100,
      start: 0,
      step: 10,
    },
    {
      id: BATTERY,
      name: { en: "Battery Gauge", de: "Batteriebalken", fr: "Jauge de batterie", ja: "バッテリー", cn: "电能" },
      max: 100,
      start: 0,
      step: 10,
    },
  ],
  statuses: [
    { id: "reassembled", raw: 851, duration: 5 },
    { id: "overheated", raw: 2688, duration: 10, stacks: 5, weaponskillPotency: 20 },
    { id: "hypercharged", raw: 3864, duration: 30 },
    { id: "fullMetalMachinist", raw: 3866, duration: 30 },
    { id: "excavatorReady", raw: 3865, duration: 30 },
    // the one on the target: the row whose text says it gathers damage from the weaponskills landed
    { id: "wildfire", raw: 861, duration: 10, detonate: { potency: 240, max: 6 } },
    // the Queen is out, until her last hit: the game has no status for it
    // the opener image draws her time out, from her call to her last hit, as The Balance's chart does
    { id: "queen", raw: 0, nameOf: QUEEN, duration: 16.1, image: true },
    // on the target, only drawn: the damage over time of Bioblaster
    { id: "bioblaster", raw: 1866, duration: 15 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills
    ws({ id: 7411, potency: 220, gain: [{ resource: HEAT, amount: 5 }] }), // Heated Split Shot
    ws({ id: 7412, potency: 140, comboFrom: 7411, combo: { potency: 320, gain: [{ resource: HEAT, amount: 5 }] } }), // Heated Slug Shot
    ws({
      id: 7413, potency: 160, comboFrom: 7412,
      combo: { potency: 420, gain: [{ resource: HEAT, amount: 5 }, { resource: BATTERY, amount: 10 }] },
    }), // Heated Clean Shot
    ws({ id: 16498, potency: 660 }), // Drill
    ws({ id: 16500, potency: 660, gain: [{ resource: BATTERY, amount: 20 }] }), // Air Anchor
    ws({
      id: 25788, potency: 660, targets: 25, requires: [{ status: "excavatorReady", not: true }],
      gain: [{ resource: BATTERY, amount: 20 }], grant: [{ status: "excavatorReady" }],
    }), // Chain Saw
    ws({ id: 36981, potency: 660, targets: 25, requires: [{ status: "excavatorReady" }], consume: ["excavatorReady"], gain: [{ resource: BATTERY, amount: 20 }] }), // Excavator
    // not affected by Reassemble: no variant for it
    { id: 36982, potency: 900, targets: 25, critical: true, direct: true, requires: [{ status: "fullMetalMachinist" }], consume: ["fullMetalMachinist"] }, // Full Metal Field
    ws({
      id: 36978, potency: 240, fixed: { global: 1.5 }, requires: [{ status: "overheated" }], consume: ["overheated"],
      reduce: [{ action: DOUBLE_CHECK, seconds: 15 }, { action: CHECKMATE, seconds: 15 }],
    }), // Blazing Shot

    // ---- for several enemies
    ws({ id: 25786, potency: 130, targets: "all", gain: [{ resource: HEAT, amount: 10 }] }), // Scattergun
    ws({ id: 16497, potency: 180, targets: "all", fixed: { global: 1.5 }, requires: [{ status: "overheated" }], consume: ["overheated"] }), // Auto Crossbow
    ws({ id: 16499, potency: 50, targets: "all", dot: { potency: 50, duration: 15, shows: "bioblaster" } }), // Bioblaster

    // ---- abilities that deal damage or feed it
    { id: 2876, grant: [{ status: "reassembled" }] }, // Reassemble
    {
      id: 17209, // Hypercharge
      requires: [{ status: "overheated", not: true }],
      cost: [{ resource: HEAT, amount: 50, freeWith: "hypercharged" }],
      grant: [{ status: "overheated" }],
    },
    { id: 7414, inCombat: true, grant: [{ status: "hypercharged" }, { status: "fullMetalMachinist" }] }, // Barrel Stabilizer
    { id: 2878, grant: [{ status: "wildfire" }] }, // Wildfire
    { id: DOUBLE_CHECK, potency: 180, targets: 30 },
    { id: CHECKMATE, potency: 180, targets: 30 },
    {
      id: QUEEN, // Automaton Queen
      requires: [{ status: "queen", not: true }],
      cost: [{ resource: BATTERY, amount: 50, growHits: 2 }],
      grant: [{ status: "queen" }],
      pet: true,
      hits: queenHits,
    },
    // ends Wildfire early, which only deals the same damage sooner: Fill does not add it
    { id: 16766, utility: true, requires: [{ status: "wildfire" }], detonates: "wildfire" }, // Detonator
    // cuts the Queen short, which only brings her last hits sooner: Fill does not add it
    { id: 16502, utility: true, requires: [{ status: "queen" }], cutsPet: { of: QUEEN, status: "queen" } }, // Queen Overdrive

    // ---- the rest takes a weave slot and its own recast, nothing else
    // a channel that ends with any other action: Fill does not add it
    { id: 7418, utility: true }, // Flamethrower
    { id: 16889, utility: true, recast: 90 }, // Tactician
    { id: 2887, utility: true }, // Dismantle
    ...RANGED_ROLE_ACTIONS,
  ],
};
