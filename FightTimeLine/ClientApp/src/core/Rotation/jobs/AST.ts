import { ActionSpec, Cost, JobDef, StatusDef } from "../model";
import { HEALER_MP, HEALER_ROLE_ACTIONS, healerStats, LUCID_DREAMING, SWIFTCAST } from "./roles";

/*
  Astrologian at level 100.

  Every potency, cost, duration, recast and number of charges below is the tooltip's (../data/AST.json,
  with the traits of level 100); AST.spec.ts and jobs.spec.ts compare them. MP costs are the game data's
  (`mp`), as tooltips do not give them. One recast is a trait's, not the game data's: Lightspeed 60 s
  (Hyper Lightspeed, level 68; the data has 90), with its two charges.
   - Damage only. Every heal, shield and mitigation is on the bar as `utility`: it takes its global
     cooldown or its weave slot, its MP and its recast, and nothing else. No healing is counted.
   - Fall Malefic is the filler, cast for 1.5 s. Combust III deals no hit, only damage over time for
     30 s, shown on the target by the status Combust III (`upkeep`). The job keeps it up all fight by
     casting it again (`dot.kept`): Fill casts it again when it would otherwise lapse, every 30 s,
     never earlier.
   - Lightspeed takes 2.5 s off the cast of every spell for 15 s (`castLess`): Fall Malefic is then
     instant, and two abilities fit after it.
   - Divination raises the damage of the job's own actions by 6% for 20 s (the catalogue's Divination
     is then neither offered nor counted for an Astrologian) and grants Divining, which Oracle needs
     and spends.
   - Earthly Star deals its Stellar Explosion 20 s after it is placed (Earthly Dominance for 10 s, then
     Giant Dominance for 10 s), counted from the use even before the pull (`fromUse`); not a pet, so the
     hit takes the job's buffs of the moment it lands. Stellar Detonation under Giant Dominance brings
     the hit at once (`cutsPet`).
   - The cards. The hand is eight hidden statuses, one for each card drawn. Astral Draw draws the
     Balance, the Arrow, the Spire and Lord of Crowns; Umbral Draw the Spear, the Bole, the Ewer and
     Lady of Crowns. The two are forms of one button (`button`) and take turns, kept by a hidden status
     (Astral Draw next); they share a recast of 55 s and each restores 2,000 MP ("20% of maximum MP").
     Each card needs and spends its drawn status; the cards of each Play and of Minor Arcana are forms
     of one button, as in the game. The Balance and the Spear go to a party member: they show their
     15 s on the track and add nothing to the Astrologian's own damage (the catalogue's Balance and
     Spear are neither offered nor counted for an Astrologian). Lord of Crowns deals its potency; the
     Arrow, the Spire, the Bole, the Ewer and Lady of Crowns are `utility`.
   - Gravity II is on the bar: on one enemy the search leaves it out as Fall Malefic's weaker twin.
     Macrocosmos deals its potency when placed, and Fill never adds it (`utility`): a heal left to the
     player, every 180 s.
   - Fill: Combust III by the rule for damage over time that is kept up (by that rule only), every 30 s;
     Lightspeed each two minutes in the first ability slot (`order`; its second charge is left to the
     player), and a loop of two minutes; in its 15 s Divination first, then the Balance, Lord of Crowns,
     Umbral Draw, the Spear and Oracle (the last two in one weave, either first), two to a weave (`burst`
     with `inOrder`: Lord of Crowns gets
     Divination's 6%; Umbral Draw throws away what is left of the first hand, so the Balance and Lord of
     Crowns come before it, and the Spear only exists after it). Astral Draw and Earthly Star by their
     own worth, and Lucid Dreaming whenever it is ready, every 60 s, as healers do (`refill` below
     10,000 MP), after the abilities of the burst in a weave. Swiftcast is left out: no spell of an
     Astrologian casts as long as its global cooldown. The heals and the role actions are left to the
     player.
   - The opener is The Balance's "Dawntrail Opener" (drawn for patch 7.01, listed for 7.3), as it is drawn.
  Not from tooltips:
   1. A fight starts with the Astral hand drawn (the Balance, the Arrow, the Spire, Lord of Crowns) and
      Umbral Draw ready (`start`): The Balance's chart plays the Balance and Lord of Crowns before its
      first draw, and xivgear.app's sim starts so.
   2. A draw throws away the cards of the other hand that were not played (xivgear.app's sim; the game's
      hand holds one draw).
   3. The Balance and the Spear are taken as played on a party member: nothing for the Astrologian's own
      damage. The chart's note says not to card yourself.
   4. Earthly Star's hit is counted with the buffs of the moment it lands. Whether the game takes those
      of the moment it was placed is not verified.
   5. MP comes back at 200 every 3 s (piety is not counted) and Lucid Dreaming gives 550 a tick: the
      community's figures (xivgear.app). MP that comes to a full gauge is not reported as lost
      (`HEALER_MP`): a healer's spare MP is for healing, which is not counted.
   6. Default stats: see `healerStats` in roles.ts.
   7. The prepull times are the chart's: Earthly Star at -4 s (anywhere from -4 to -19, its note says),
      Fall Malefic at -2.1 s so that it lands at the pull, the potion at -0.5 s, between that cast's end
      and the first global cooldown.
  Not listed: what traits replaced at level 100 (Malefic to Malefic IV, Combust, Combust II, Gravity,
  Aspected Helios); the buttons the game swaps (Play I, Play II, Play III and Minor Arcana: their forms
  are listed); Stellar Burst and Stellar Explosion (the star's own rows); and the second row named
  Horoscope (16558, the game's own for reading the cards a second time).
*/

const MP = "mp";
const FALL_MALEFIC = 25871;
const COMBUST_III = 16554;
const EARTHLY_STAR = 7439;
const LIGHTSPEED = 3606;
const DIVINATION = 16552;
const ORACLE = 37029;
const ASTRAL_DRAW = 37017;
const UMBRAL_DRAW = 37018;
const BALANCE = 37023;
const SPEAR = 37026;
const LORD = 7444;
const LUCID = 7562;

/** The cards each draw puts in the hand: the hidden status of each. */
const ASTRAL_HAND = ["balanceDrawn", "arrowDrawn", "spireDrawn", "lordDrawn"];
const UMBRAL_HAND = ["spearDrawn", "boleDrawn", "ewerDrawn", "ladyDrawn"];

/** What it costs in MP, as the game data has it. */
const mp = (amount: number): Cost => ({ resource: MP, amount });
/** A card drawn: hidden, for good until it is played or a draw throws it away, named after its card. */
const drawn = (id: string, card: number, start = false): StatusDef => ({ id, raw: 0, nameOf: card, duration: 0, hidden: true, ...(start ? { start } : {}) });
/** A card: a form of its Play button, it needs and spends its drawn status. */
const card = (id: number, button: string, status: string, icon: string, more: Partial<ActionSpec> = {}): ActionSpec => ({
  id, icon, button, requires: [{ status }], consume: [status], ...more,
});

export const AST: JobDef = {
  job: "AST",
  mainStat: "Mind",
  role: "other",
  melee: false,
  jobMod: 115,
  // Maim and Mend II
  trait: 1.3,
  // no auto-attacks in a rotation, as the casters
  autoAttack: { potency: 0, delay: 3 },
  speed: "sps",
  defaultStats: healerStats(506),
  openers: [
    {
      // The Balance's "Dawntrail Opener" (drawn for 7.01, listed for 7.3): Earthly Star and Fall Malefic
      // before the pull, the potion after that cast; Combust III and Lightspeed, then under Lightspeed
      // Divination and the Balance, Lord of Crowns and Umbral Draw, the Spear and Oracle, two to a weave
      prepull: [{ a: EARTHLY_STAR, at: -4 }, { a: FALL_MALEFIC, at: -2.1 }, { a: -1, at: -0.5 }],
      steps: [
        COMBUST_III, LIGHTSPEED, FALL_MALEFIC, FALL_MALEFIC, DIVINATION, BALANCE, FALL_MALEFIC, LORD, UMBRAL_DRAW,
        FALL_MALEFIC, SPEAR, ORACLE, ...Array(5).fill(FALL_MALEFIC), COMBUST_III, FALL_MALEFIC,
      ],
    },
  ],
  icons: "Astrologian",
  roleIcons: "healer",
  // Lucid Dreaming whenever it is ready, every 60 s: a healer's MP is not run down to a line
  refill: { id: LUCID, resource: MP, below: 10000 },
  // Lightspeed each two minutes, in the first ability slot
  order: [{ id: LIGHTSPEED, after: 120 }],
  // in its 15 s, in this order (`inOrder`): Divination first, so that Lord of Crowns gets its 6%; the
  // Balance and Lord of Crowns before Umbral Draw throws the hand away
  burst: { ids: [DIVINATION, BALANCE, LORD, UMBRAL_DRAW, SPEAR, ORACLE], within: 15, inOrder: true },
  precast: [{ a: EARTHLY_STAR, at: -4 }, { a: FALL_MALEFIC, at: -2.1 }],
  resources: [HEALER_MP],
  statuses: [
    { id: "medicated", raw: 49, duration: 30, potion: true },
    SWIFTCAST,
    LUCID_DREAMING,
    { id: "lightspeed", raw: 841, duration: 15, castLess: 2.5 },
    // 6% for the party's attacks, the catalogue's Divination
    { id: "divination", raw: 1878, duration: 20, damage: 1.06, party: "AST.divination" },
    { id: "divining", raw: 3893, duration: 30 },
    // on the target: the status of Combust III's damage over time
    { id: "combust", raw: 1881, duration: 30, upkeep: true },
    { id: "earthlyDominance", raw: 1224, duration: 10 },
    { id: "giantDominance", raw: 1248, duration: 10 },
    // on a party member: nothing for the Astrologian's own damage, the catalogue's Balance and Spear
    { id: "theBalance", raw: 3887, duration: 15, party: "AST.balance" },
    { id: "theSpear", raw: 3889, duration: 15, party: "AST.spear" },
    { id: "suntouched", raw: 3895, duration: 30 },
    { id: "neutralSect", raw: 1892, duration: 20 },
    { id: "macrocosmos", raw: 2718, duration: 15 },
    // the hand: the Astral cards drawn when the fight starts, the Umbral ones after Umbral Draw
    drawn("balanceDrawn", BALANCE, true),
    drawn("arrowDrawn", 37024, true),
    drawn("spireDrawn", 37025, true),
    drawn("lordDrawn", LORD, true),
    drawn("spearDrawn", SPEAR),
    drawn("boleDrawn", 37027),
    drawn("ewerDrawn", 37028),
    drawn("ladyDrawn", 7445),
    // the draw button shows Astral Draw: not up when the fight starts, Umbral Draw is on it then
    { id: "astralNext", raw: 0, nameOf: ASTRAL_DRAW, duration: 0, hidden: true },
  ],
  actions: [
    // ---- spells that deal damage
    { id: FALL_MALEFIC, potency: 270, cost: [mp(400)] }, // Fall Malefic
    { id: COMBUST_III, dot: { potency: 70, duration: 30, status: "combust", kept: true }, cost: [mp(400)] }, // Combust III
    { id: 25872, potency: 140, targets: "all", cost: [mp(400)] }, // Gravity II
    // a heal that costs no damage: left to the player
    {
      id: 25874, potency: 270, targets: 40, utility: true, fixedRecast: true, cost: [mp(600)], grant: [{ status: "macrocosmos" }],
    }, // Macrocosmos

    // ---- abilities that deal damage or feed it
    {
      id: EARTHLY_STAR,
      // the Stellar Explosion: 10 s of Earthly Dominance, then 10 s of Giant Dominance
      hits: [{ delay: 20, potency: 310, targets: "all", cut: "finish", fromUse: true }],
      grant: [{ status: "earthlyDominance" }, { status: "giantDominance", delay: 10 }],
    }, // Earthly Star
    { id: DIVINATION, grant: [{ status: "divination" }, { status: "divining" }] }, // Divination
    { id: ORACLE, potency: 860, targets: 50, requires: [{ status: "divining" }], consume: ["divining"] }, // Oracle
    { id: LIGHTSPEED, recast: 60, grant: [{ status: "lightspeed" }] }, // Lightspeed
    {
      id: UMBRAL_DRAW, button: "draw", requires: [{ status: "astralNext", not: true }], consume: ASTRAL_HAND,
      grant: [...UMBRAL_HAND, "astralNext"].map((status) => ({ status })), gain: [{ resource: MP, amount: 2000 }],
    }, // Umbral Draw
    {
      id: ASTRAL_DRAW, button: "draw", requires: [{ status: "astralNext" }], consume: ["astralNext", ...UMBRAL_HAND],
      grant: ASTRAL_HAND.map((status) => ({ status })), gain: [{ resource: MP, amount: 2000 }],
    }, // Astral Draw
    card(BALANCE, "play1", "balanceDrawn", "The Balance", { grant: [{ status: "theBalance" }] }), // the Balance
    card(SPEAR, "play1", "spearDrawn", "The Spear", { grant: [{ status: "theSpear" }] }), // the Spear
    { id: LORD, button: "minorArcana", potency: 400, targets: "all", requires: [{ status: "lordDrawn" }], consume: ["lordDrawn"] }, // Lord of Crowns

    // ---- the rest: no damage
    card(37024, "play2", "arrowDrawn", "The Arrow", { utility: true }), // the Arrow
    card(37027, "play2", "boleDrawn", "The Bole", { utility: true }), // the Bole
    card(37025, "play3", "spireDrawn", "The Spire", { utility: true }), // the Spire
    card(37028, "play3", "ewerDrawn", "The Ewer", { utility: true }), // the Ewer
    { id: 7445, button: "minorArcana", utility: true, requires: [{ status: "ladyDrawn" }], consume: ["ladyDrawn"] }, // Lady of Crowns
    // the star set off at once: only under Giant Dominance (the weaker Stellar Burst of its first 10 s is not modelled)
    { id: 8324, utility: true, requires: [{ status: "giantDominance" }], cutsPet: { of: EARTHLY_STAR, status: "giantDominance" } }, // Stellar Detonation
    { id: 25875, utility: true, requires: [{ status: "macrocosmos" }], consume: ["macrocosmos"] }, // Microcosmos
    { id: 16559, utility: true, grant: [{ status: "neutralSect" }, { status: "suntouched" }] }, // Neutral Sect
    { id: 37031, utility: true, requires: [{ status: "suntouched" }], consume: ["suntouched"] }, // Sun Sign
    { id: 3594, utility: true, cost: [mp(400)] }, // Benefic
    { id: 3610, utility: true, cost: [mp(700)] }, // Benefic II
    { id: 3595, utility: true, cost: [mp(400)] }, // Aspected Benefic
    { id: 3600, utility: true, cost: [mp(700)] }, // Helios
    { id: 37030, utility: true, cost: [mp(800)] }, // Helios Conjunction
    { id: 3603, utility: true, cost: [mp(2400)] }, // Ascend
    { id: 3614, utility: true }, // Essential Dignity
    { id: 3612, utility: true }, // Synastry
    { id: 3613, utility: true }, // Collective Unconscious
    { id: 16553, utility: true }, // Celestial Opposition
    { id: 16556, utility: true }, // Celestial Intersection
    { id: 16557, utility: true }, // Horoscope
    { id: 25873, utility: true }, // Exaltation
    ...HEALER_ROLE_ACTIONS,
  ],
};
