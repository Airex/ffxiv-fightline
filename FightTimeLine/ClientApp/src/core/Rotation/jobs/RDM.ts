import { ActionSpec, Cost, Gain, JobDef, Requirement, Variant } from "../model";
import { CASTER_MP, CASTER_ROLE_ACTIONS, casterStats, LUCID_DREAMING, SWIFTCAST } from "./roles";

/*
  Red Mage at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/RDM.json, with the
  traits of level 100); RDM.spec.ts and jobs.spec.ts compare them. MP costs are the game data's
  (`mp`), as tooltips do not give them; every spell has one, the enchanted weaponskills have none.
  Cast times and global cooldowns are the game data's.
   - Dualcast (the trait): each spell that took a cast time grants it for 15 s, and the next spell
     that would take a cast time is instant and spends it. Acceleration (20 s) makes the next
     Verthunder III, Veraero III or Impact instant, makes Verthunder III's and Veraero III's proc
     sure, and raises Impact to its Acceleration potency; it grants Grand Impact Ready (30 s), for
     Grand Impact. Swiftcast makes the next spell instant.
   - Black Mana and White Mana (100 each): Jolt III, Grand Impact, Impact, Scorch and Resolution
     give both; Verthunder III, Verfire, Verthunder II and Verflare Black; Veraero III, Verstone,
     Veraero II and Verholy White. Verthunder III and Veraero III have a 50% chance of Verfire Ready
     and Verstone Ready (30 s), which Verfire and Verstone need and spend.
   - The sword: Enchanted Riposte, Zwerchhau and Redoublement (one combo), the three Enchanted
     Moulinets (another), and Enchanted Reprise are weaponskills with the shorter global cooldowns
     of the game data, and cost both manas. Each of the first six gives a Mana Stack (3 at most), in
     its combo or not; Zwerchhau and Redoublement can be used out of it, for their lower potency.
     Under Magicked Swordplay one of those six costs nothing and spends a stack of it.
   - Verflare and Verholy cost 3 Mana Stacks. Verflare has a 20% chance of Verfire Ready, sure when
     Black Mana is under White Mana as it is used (before its own gain); Verholy the same with
     Verstone Ready and White under Black. Scorch follows either, Resolution follows Scorch.
   - The buttons the game swaps, as far as the model says them: at three Mana Stacks Verthunder
     III, Veraero III, Verthunder II and Veraero II are Verflare or Verholy, and cannot be used; under
     Grand Impact Ready Jolt III and Impact are Grand Impact, and cannot be used. Not modelled: Jolt
     III and Impact are Scorch after a finisher, and Manafication is Prefulgence under Prefulgence
     Ready; the planner lets the first button be used then.
   - Embolden grants Embolden (20 s, 10% to the Red Mage's own magic damage: the party's copy of it
     is not counted) and Thorned Flourish (30 s), for Vice of Thorns. Manafication (in a fight only)
     ends every combo in progress and grants 3 stacks of Magicked Swordplay and Prefulgence Ready
     (30 s each), for Prefulgence.
   - Fleche, Contre Sixte (35 s by the trait Red Magic Mastery; the game data has 45),
     Corps-a-corps, Engagement and Displacement are physical: their tooltips say "Delivers an
     attack", where the magic ones say "Deals ... damage". Engagement and Displacement share their
     two charges.
   - The openers are The Balance's "Standard Opener", "Early C6 Opener" and "Single Weave Potion"
     of patch 7.0, as their charts have them; the charts' Veraero III at -5 is at -5.1 here, as a
     5 s cast needs its 0.1 s before the first spell at the pull.
  Random procs are whole procs at their average rate: each chance adds to a hidden counter, and
  the effect happens when it reaches 1 (Verfire Ready at 50%: on every second Verthunder III that
  Acceleration did not make sure). One that comes while the status is up only grants it again.
  Not from tooltips:
   1. Of the statuses that make a spell instant, Acceleration is spent first, then Dualcast, then
      Swiftcast. Read off The Balance's charts: the Verfire and Verstone of its Standard and Early C6
      openers are only there if a Verthunder III or Veraero III cast under both Acceleration and
      Dualcast spends Acceleration (which makes the proc sure) and leaves Dualcast for the next spell.
   2. A spell that has no cast time of its own (Grand Impact, Verflare, Verholy, Scorch, Resolution)
      does not spend Dualcast; a weaponskill ends it. The trait says any action but an ability ends
      it; the Standard Opener casts Verfire, Grand Impact, then two spells with cast times at once.
      From the chart, unverified in the game.
   3. A spell made instant grants no Dualcast.
   4. What comes by chance comes whole at its average rate (above), as for Bard and Dancer.
   5. The game makes the lesser mana harder to gain when the two drift far apart. The official job
      guide gives no numbers; it is left out.
   6. Embolden raises the Red Mage's own magic damage by the tooltip's 10%, and not that of the five
      attacks above that are physical.
   7. Impact spends Acceleration whenever it is cast under it, also when Dualcast made it instant.
   8. Lucid Dreaming restores 550 MP a tick (potency 55, seven ticks); MP comes back by itself at
      200 every 3 s in a fight. The community's figures. Verflare's and Verholy's MP (400) is the
      game data's cost of type 78, read as MP by the pattern of its values, not checked in the game.
  Fill uses Lucid Dreaming as soon as it is ready with 7,000 MP or less (`refill`). Vercure,
  Verraise, Magick Barrier, Displacement (Engagement's damage with a backstep: the player's choice)
  and the role actions but Swiftcast and Lucid Dreaming are not added by Fill. Enchanted Reprise is a
  tool for movement, where a player would cast Jolt III; Fill uses it as the cheap instant that lets
  a loop written for one pass play in the next (a proc that is not there, mana a little short),
  about twice a minute.
  Not listed: Riposte, Zwerchhau, Redoublement, Moulinet and Reprise without their enchantment (the
  game swaps in the enchanted ones when the mana is there; without it the planner shows an error on
  the enchanted one); Jolt, Jolt II, Verthunder, Veraero and Scatter, which traits replaced; and the
  second rows of the enchanted sword (45960 to 45962: the same weaponskills with Manafication's
  longer reach).
*/

const MP = "mp";
const BLACK = "black";
const WHITE = "white";
const STACKS = "manaStacks";
const LUCID = 7562;
const POTION = -1;

const A = {
  jolt3: 37004, verthunder3: 25855, veraero3: 25856, verfire: 7510, verstone: 7511, grandImpact: 37006, impact: 16526,
  verthunder2: 16524, veraero2: 16525, verflare: 7525, verholy: 7526, scorch: 16530, resolution: 25858,
  riposte: 7527, zwerchhau: 7528, redoublement: 7529, moulinet: 7530, deux: 37002, trois: 37003, reprise: 16528,
  fleche: 7517, contre: 7519, corps: 7506, engagement: 16527, displacement: 7515, embolden: 7520, vice: 37005,
  manafication: 7521, prefulgence: 37007, acceleration: 7518, swiftcast: 7561,
};

/** What it costs in MP, as the game data has it. */
const mp = (amount: number): Cost => ({ resource: MP, amount });
/** Both manas, as one action gains or costs them. */
const both = (amount: number): Gain[] => [{ resource: BLACK, amount }, { resource: WHITE, amount }];
/** An enchanted weaponskill's cost in both manas. */
const mana = (amount: number): Cost[] => [{ resource: BLACK, amount }, { resource: WHITE, amount }];
/** At three Mana Stacks the game shows Verflare or Verholy in the place of the four long spells. */
const NOT_THREE = { notAllFull: [STACKS] };
/** Under Grand Impact Ready the game shows Grand Impact in the place of Jolt III and Impact. */
const NOT_GRAND: Requirement[] = [{ status: "grandImpactReady", not: true }];
/** Under Magicked Swordplay one of the six sword weaponskills costs nothing, and spends a stack of it. */
const SWORDPLAY: Variant[] = [{ status: "magickedSwordplay", free: true }];
/** A sword weaponskill of the two combos: its manas, or a stack of Magicked Swordplay, and a Mana Stack. */
const sword = (spec: ActionSpec & { costs: number }): ActionSpec => {
  const { costs, ...rest } = spec;
  return { ...rest, cost: mana(costs), when: SWORDPLAY, gain: [{ resource: STACKS, amount: 1 }] };
};

export const RDM: JobDef = {
  job: "RDM",
  mainStat: "Intelligence",
  role: "other",
  melee: false,
  jobMod: 115,
  trait: 1.3,
  autoAttack: { potency: 0, delay: 3 },
  speed: "sps",
  defaultStats: casterStats(440 * 1.15),
  // The Balance's charts of patch 7.0: Veraero III cast before the pull, so that the first spell
  // is instant by Dualcast
  openers: [
    {
      name: "Standard Opener",
      prepull: [{ a: A.veraero3, at: -5.1 }],
      steps: [
        A.verthunder3, A.swiftcast, POTION, A.verthunder3, A.fleche, A.acceleration, A.verthunder3, A.embolden, A.manafication,
        A.riposte, A.contre, A.zwerchhau, A.engagement, A.redoublement, A.corps, A.verholy, A.vice, A.scorch, A.engagement, A.corps,
        A.resolution, A.prefulgence, A.grandImpact, A.acceleration, A.verfire, A.grandImpact, A.verthunder3, A.fleche, A.veraero3,
        A.verfire, A.verthunder3, A.verstone, A.veraero3, A.swiftcast, A.veraero3, A.contre,
      ],
    },
    {
      name: "Early C6 Opener",
      prepull: [{ a: A.veraero3, at: -5.1 }],
      steps: [
        A.verthunder3, A.acceleration, POTION, A.verthunder3, A.fleche, A.contre, A.grandImpact, A.embolden, A.manafication,
        A.riposte, A.engagement, A.zwerchhau, A.corps, A.redoublement, A.vice, A.verholy, A.engagement, A.corps, A.scorch,
        A.resolution, A.acceleration, A.prefulgence, A.grandImpact, A.verfire, A.verthunder3, A.veraero3, A.fleche, A.verstone,
        A.veraero3, A.verfire, A.veraero3, A.swiftcast, A.contre, A.verthunder3,
      ],
    },
    {
      name: "Single Weave Potion",
      prepull: [{ a: A.veraero3, at: -5.1 }],
      steps: [
        A.verthunder3, A.fleche, A.acceleration, A.verthunder3, POTION, A.grandImpact, A.embolden, A.manafication,
        A.riposte, A.contre, A.zwerchhau, A.engagement, A.redoublement, A.corps, A.verholy, A.vice, A.engagement,
        A.scorch, A.corps, A.swiftcast, A.resolution, A.acceleration, A.prefulgence, A.grandImpact, A.veraero3, A.verthunder3, A.fleche,
        A.verstone, A.veraero3, A.verfire, A.verthunder3, A.jolt3, A.veraero3, A.jolt3, A.verthunder3, A.contre,
      ],
    },
  ],
  icons: "Red Mage",
  roleIcons: "mrange",
  refill: { id: LUCID, resource: MP, below: 7000 },
  // Fill uses Manafication only just after Embolden, as a player does: its recast is 110 s, and it waits for the burst
  burst: { ids: [A.manafication], within: 5, after: A.embolden },
  resources: [
    CASTER_MP,
    { id: BLACK, name: { en: "Black Mana", de: "Schwarzes Mana", fr: "Mana noire", ja: "ブラックマナ", cn: "黑魔元" }, max: 100, start: 0, step: 10 },
    { id: WHITE, name: { en: "White Mana", de: "Weißes Mana", fr: "Mana blanche", ja: "ホワイトマナ", cn: "白魔元" }, max: 100, start: 0, step: 10 },
    { id: STACKS, name: { en: "Mana Stack", de: "Manasplitter", fr: "Cristal de mana", ja: "マナスタック", cn: "魔元集" }, max: 3, start: 0, step: 1 },
  ],
  statuses: [
    // of several that make a spell instant, the first is spent: Acceleration, Dualcast, Swiftcast
    { id: "acceleration", raw: 1238, duration: 20, swift: [A.verthunder3, A.veraero3, A.impact] },
    { id: "dualcast", raw: 1249, duration: 15, swift: true, afterCast: true, endsOnGcd: "weaponskill" },
    SWIFTCAST,
    { id: "medicated", raw: 49, duration: 30, potion: true },
    LUCID_DREAMING,
    { id: "verfireReady", raw: 1234, duration: 30 },
    { id: "verstoneReady", raw: 1235, duration: 30 },
    { id: "grandImpactReady", raw: 3877, duration: 30 },
    { id: "thornedFlourish", raw: 3876, duration: 30 },
    { id: "prefulgenceReady", raw: 3878, duration: 30 },
    { id: "magickedSwordplay", raw: 3875, duration: 30, stacks: 3 },
    // the Red Mage's own: its magic damage, not its physical attacks
    { id: "embolden", raw: 1239, duration: 20, damage: 1.1, magicOnly: true, party: "RDM.embolden" },
  ],
  actions: [
    // ---- spells
    { id: A.jolt3, potency: 360, gain: both(2), requires: NOT_GRAND, cost: [mp(200)] }, // Jolt III
    {
      id: A.verthunder3, potency: 440, gauges: NOT_THREE, gain: [{ resource: BLACK, amount: 6 }], grant: [{ status: "verfireReady", chance: 0.5, sureWith: "acceleration" }],
      cost: [mp(300)],
    }, // Verthunder III
    {
      id: A.veraero3, potency: 440, gauges: NOT_THREE, gain: [{ resource: WHITE, amount: 6 }], grant: [{ status: "verstoneReady", chance: 0.5, sureWith: "acceleration" }],
      cost: [mp(300)],
    }, // Veraero III
    { id: A.verfire, potency: 380, gain: [{ resource: BLACK, amount: 5 }], requires: [{ status: "verfireReady" }], consume: ["verfireReady"], cost: [mp(200)] }, // Verfire
    { id: A.verstone, potency: 380, gain: [{ resource: WHITE, amount: 5 }], requires: [{ status: "verstoneReady" }], consume: ["verstoneReady"], cost: [mp(200)] }, // Verstone
    {
      id: A.grandImpact, potency: 600, targets: 55, gain: both(3), requires: [{ status: "grandImpactReady" }], consume: ["grandImpactReady"], cost: [mp(400)],
    }, // Grand Impact
    { id: A.impact, potency: 210, targets: "all", requires: NOT_GRAND, gain: both(3), when: [{ status: "acceleration", potency: 260 }], cost: [mp(400)] }, // Impact
    { id: A.verthunder2, potency: 140, targets: "all", gauges: NOT_THREE, gain: [{ resource: BLACK, amount: 7 }], cost: [mp(400)] }, // Verthunder II
    { id: A.veraero2, potency: 140, targets: "all", gauges: NOT_THREE, gain: [{ resource: WHITE, amount: 7 }], cost: [mp(400)] }, // Veraero II

    // ---- the finishers: three Mana Stacks, then Scorch and Resolution
    {
      id: A.verflare, potency: 650, targets: 55, cost: [{ resource: STACKS, amount: 3 }, mp(400)], gain: [{ resource: BLACK, amount: 11 }],
      grant: [{ status: "verfireReady", chance: 0.2, chanceWhen: { less: BLACK, than: WHITE, chance: 1 } }],
    }, // Verflare
    {
      id: A.verholy, potency: 650, targets: 55, comboAs: A.verflare, cost: [{ resource: STACKS, amount: 3 }, mp(400)], gain: [{ resource: WHITE, amount: 11 }],
      grant: [{ status: "verstoneReady", chance: 0.2, chanceWhen: { less: WHITE, than: BLACK, chance: 1 } }],
    }, // Verholy
    { id: A.scorch, potency: 750, targets: 55, gain: both(4), cost: [mp(400)] }, // Scorch
    { id: A.resolution, potency: 850, targets: 55, gain: both(4), cost: [mp(400)] }, // Resolution

    // ---- the sword
    sword({ id: A.riposte, potency: 340, costs: 20 }), // Enchanted Riposte
    sword({ id: A.zwerchhau, potency: 190, comboFrom: A.riposte, combo: { potency: 380 }, mustCombo: false, costs: 15 }), // Enchanted Zwerchhau
    sword({ id: A.redoublement, potency: 190, comboFrom: A.zwerchhau, combo: { potency: 560 }, mustCombo: false, costs: 15 }), // Enchanted Redoublement
    sword({ id: A.moulinet, potency: 130, targets: "all", costs: 20 }), // Enchanted Moulinet
    sword({ id: A.deux, potency: 140, targets: "all", costs: 15 }), // Enchanted Moulinet Deux
    sword({ id: A.trois, potency: 150, targets: "all", costs: 15 }), // Enchanted Moulinet Trois
    // A tool for movement: a player casts Jolt III in its place. Fill uses it as the cheap instant
    // that lets a loop written for one pass play in the next (a proc that is not there, mana a little
    // short), about twice a minute.
    { id: A.reprise, potency: 420, cost: mana(5) }, // Enchanted Reprise

    // ---- abilities: the physical attacks
    { id: A.fleche, potency: 480, physical: true }, // Fleche
    { id: A.contre, potency: 420, targets: "all", recast: 35, physical: true }, // Contre Sixte
    { id: A.corps, potency: 130, physical: true }, // Corps-a-corps
    { id: A.engagement, potency: 180, physical: true }, // Engagement
    // the same damage with a backstep: the player's choice, not Fill's
    { id: A.displacement, potency: 180, physical: true, utility: true }, // Displacement

    // ---- abilities: the burst
    { id: A.embolden, grant: [{ status: "embolden" }, { status: "thornedFlourish" }] }, // Embolden
    { id: A.vice, potency: 950, targets: 55, requires: [{ status: "thornedFlourish" }], consume: ["thornedFlourish"] }, // Vice of Thorns
    { id: A.manafication, inCombat: true, endsCombos: true, grant: [{ status: "magickedSwordplay" }, { status: "prefulgenceReady" }] }, // Manafication
    { id: A.prefulgence, potency: 1200, targets: 55, requires: [{ status: "prefulgenceReady" }], consume: ["prefulgenceReady"] }, // Prefulgence
    { id: A.acceleration, grant: [{ status: "acceleration" }, { status: "grandImpactReady" }] }, // Acceleration

    // ---- the rest: no damage (the two spells are made instant and grant Dualcast as any spell)
    { id: 7514, utility: true, cost: [mp(500)] }, // Vercure
    { id: 7523, utility: true, cost: [mp(2400)] }, // Verraise
    { id: 25857, utility: true }, // Magick Barrier
    ...CASTER_ROLE_ACTIONS,
  ],
};
