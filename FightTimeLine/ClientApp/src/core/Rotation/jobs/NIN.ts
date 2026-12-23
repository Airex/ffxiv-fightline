import { ActionSpec, JobDef } from "../model";
import { MELEE_ROLE_ACTIONS, meleeStats } from "./roles";

/*
  Ninja at level 100.

  Every potency, cost and duration below is the tooltip's (../data/NIN.json); NIN.spec.ts and
  jobs.spec.ts compare them. A trait shortens the global cooldown and auto-attacks by 15%.
   - A ninjutsu is one step with its mudras in it: Raiton is Ten, Chi and the ninjutsu. Each
     mudra takes half a second and the ninjutsu a second and a half of global cooldown, which
     speed does not shorten; the hit lands after the mudras. It takes a charge of the mudras
     (two, 20 seconds each), but not under Kassatsu, which also makes it deal 30% more.
   - Ten Chi Jin: its three ninjutsu are steps of their own, in the order the game gives them
     (Fuma Shuriken, then Raiton or Katon, then Suiton, Huton or Doton), a second each and a
     second and a half for the last. Nothing else can be used while it lasts.
   - Raiju Ready ends when a melee weaponskill is used: one of the combos.
   - Bunshin: each weaponskill spends a stack, and the shadow deals 160 potency and fills the
     Ninki Gauge by 5. Phantom Kamaitachi is the shadow's own attack and spends none.
   - Dokumori is the Ninja's own here, so the party's is not offered a second time.
  Not from tooltips, and about right: the shadow of Bunshin deals its damage with the Ninja's own
  buffs. A ninjutsu takes 0.8 s after its mudras before the next action, so one ability fits
  after it. Hollow Nozuchi, the extra hits in Doton, is not counted.
*/

const NINKI = "ninki";
const KAZEMATOI = "kazematoi";
const TEN = 2259;
const TCJ = 7403;
const ninki = (amount: number) => ({ resource: NINKI, amount });

/**
 * A ninjutsu with its mudras: half a second each, then a second and a half. It takes a charge
 * of the mudras, unless Kassatsu pays for it; it is not there during Ten Chi Jin.
 */
const ninjutsu = (mudras: number, spec: ActionSpec): ActionSpec => ({
  recastOf: TEN,
  fixed: { global: mudras * 0.5 + 1.5, cast: mudras * 0.5 },
  lock: 0.8,
  ...spec,
  when: [{ status: "kassatsu", free: true, damage: 1.3 }],
  requires: [...(spec.requires || []), { status: "tenChiJin", not: true }],
});

/** A ninjutsu of Ten Chi Jin: the one that comes with `stacks` of it left. */
const tcj = (stacks: number, spec: ActionSpec): ActionSpec => ({
  under: TCJ,
  fixed: { global: stacks === 1 ? 1.5 : 1 },
  requires: [{ status: "tenChiJin", stacks }],
  consume: ["tenChiJin"],
  lock: 0.8,
  ...spec,
});

// Suiton with its mudras from 2.4 seconds before the pull (it lands 0.9 seconds before it, as on
// the charts), then Kassatsu in the global cooldown the ninjutsu leaves
const PREPULL = [
  { a: 2271, at: -2.4 },
  { a: 2264, at: -0.25 },
];
// from Hyosho Ranryu to the second Fleeting Raiju: the same on both charts
const BURST = [16492, 3566, 2267, TCJ, 18873, 18877, 18881, 16489, 25778, 36960, 36961, 25778];

export const NIN: JobDef = {
  job: "NIN",
  mainStat: "Dexterity",
  role: "other",
  melee: true,
  jobMod: 110,
  trait: 1,
  haste: 15,
  autoAttack: { potency: 90, delay: 2.56 },
  speed: "sks",
  defaultStats: meleeStats(484),
  // The Balance's two standard openers of patch 7.0: Kunai's Bane after the fourth weaponskill
  // (Armor Crush before it), or after the third
  openers: [
    {
      name: "Standard, Kunai's Bane after the 4th GCD",
      prepull: PREPULL,
      steps: [2240, -1, 2242, 36957, 16493, 25774, 3563, 36958, ...BURST, 7402, 2267, 25778],
    },
    {
      name: "Standard, Kunai's Bane after the 3rd GCD",
      prepull: PREPULL,
      steps: [2240, -1, 2242, 36957, 16493, 25774, 36958, ...BURST, 3563, 7402, 2267, 25778],
    },
  ],
  icons: "Ninja",
  roleIcons: "melee",
  resources: [
    { id: NINKI, name: { en: "Ninki", de: "Ninki", fr: "Ninki", ja: "忍気", cn: "忍气" }, max: 100, start: 0, step: 10 },
    { id: KAZEMATOI, name: { en: "Kazematoi", de: "Kazematoi", fr: "Kazematoi", ja: "風纏", cn: "风缠" }, max: 5, start: 0, step: 1 },
  ],
  statuses: [
    { id: "shadowWalker", raw: 3848, duration: 20 },
    { id: "kassatsu", raw: 497, duration: 15 },
    // it ends with its third ninjutsu, or after 6 seconds; nothing else can be used meanwhile
    { id: "tenChiJin", raw: 1186, duration: 6, stacks: 3, endsOnGcd: true, exclusive: true },
    { id: "tenriJindoReady", raw: 3851, duration: 30 },
    { id: "higi", raw: 3850, duration: 30 },
    { id: "meisui", raw: 2689, duration: 30 },
    { id: "bunshin", raw: 1954, duration: 30, stacks: 5, onGcd: [ninki(5)], onGcdHit: 160 },
    { id: "phantomReady", raw: 2723, duration: 45 },
    { id: "raijuReady", raw: 2690, duration: 30, stacks: 3, endsOnGcd: "combo" },
    { id: "kunaisBane", raw: 3906, duration: 15, damage: 1.1 },
    { id: "dokumori", raw: 3849, duration: 20, damage: 1.05, party: "NIN.dokumori" },
    // only drawn: the patch of Doton, the one of Ten Chi Jin too
    { id: "doton", raw: 501, duration: 18 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills
    { id: 2240, potency: 300, gain: [ninki(5)] }, // Spinning Edge
    { id: 2242, potency: 240, combo: { potency: 400, gain: [ninki(5)] } }, // Gust Slash
    {
      id: 2255, potency: 220, positional: { side: "rear", potency: 280, combo: 460 }, combo: { potency: 400, gain: [ninki(15)] },
      cost: [{ resource: KAZEMATOI, amount: 1, bonus: 100 }],
    }, // Aeolian Edge
    {
      id: 3563, potency: 240, positional: { side: "flank", potency: 300, combo: 500 },
      combo: { potency: 440, gain: [ninki(15), { resource: KAZEMATOI, amount: 2 }] },
    }, // Armor Crush
    { id: 25778, potency: 700, gain: [ninki(5)], requires: [{ status: "raijuReady" }], consume: ["raijuReady"] }, // Fleeting Raiju
    { id: 25777, potency: 700, gain: [ninki(5)], requires: [{ status: "raijuReady" }], consume: ["raijuReady"] }, // Forked Raiju
    { id: 25774, potency: 700, targets: "all", noOnGcd: true, gain: [ninki(10)], requires: [{ status: "phantomReady" }], consume: ["phantomReady"] }, // Phantom Kamaitachi
    // a ranged attack for when the enemy is out of reach: Fill does not add it
    { id: 2247, potency: 200, utility: true, gain: [ninki(5)] }, // Throwing Dagger

    // ---- ninjutsu, each with its mudras
    ninjutsu(1, { id: 2265, potency: 500 }), // Fuma Shuriken
    ninjutsu(2, { id: 2267, potency: 740, grant: [{ status: "raijuReady", addStack: true }] }), // Raiton
    ninjutsu(3, { id: 2271, potency: 580, grant: [{ status: "shadowWalker" }] }), // Suiton
    ninjutsu(2, { id: 16492, potency: 1300, requires: [{ status: "kassatsu" }] }), // Hyosho Ranryu
    ninjutsu(2, { id: 2266, potency: 350, targets: "all" }), // Katon
    ninjutsu(2, { id: 16491, potency: 850, targets: "all", requires: [{ status: "kassatsu" }] }), // Goka Mekkyaku
    ninjutsu(3, { id: 2269, potency: 240, targets: "all", grant: [{ status: "shadowWalker" }] }), // Huton
    ninjutsu(3, { id: 2270, targets: "all", dot: { potency: 80, duration: 18, ground: true, shows: "doton" } }), // Doton

    // ---- the ninjutsu of Ten Chi Jin
    tcj(3, { id: 18873, potency: 500 }), // Fuma Shuriken
    tcj(2, { id: 18877, potency: 740, grant: [{ status: "raijuReady", addStack: true }] }), // Raiton
    tcj(2, { id: 18876, potency: 350, targets: "all" }), // Katon
    tcj(1, { id: 18881, potency: 580, grant: [{ status: "shadowWalker" }] }), // Suiton
    tcj(1, { id: 18879, potency: 240, targets: "all", grant: [{ status: "shadowWalker" }] }), // Huton
    tcj(1, { id: 18880, targets: "all", dot: { potency: 80, duration: 18, ground: true, shows: "doton" } }), // Doton

    // ---- for several enemies
    { id: 2254, potency: 100, targets: "all", gain: [ninki(5)] }, // Death Blossom
    { id: 16488, potency: 100, targets: "all", combo: { potency: 120, gain: [ninki(5)] } }, // Hakke Mujinsatsu

    // ---- abilities that deal damage or feed it
    { id: 2264, grant: [{ status: "kassatsu" }] }, // Kassatsu
    { id: TCJ, grant: [{ status: "tenChiJin" }, { status: "tenriJindoReady" }], requires: [{ status: "kassatsu", not: true }] }, // Ten Chi Jin
    { id: 36961, potency: 1100, targets: "all", requires: [{ status: "tenriJindoReady" }], consume: ["tenriJindoReady"] }, // Tenri Jindo
    { id: 36957, potency: 400, targets: "all", gain: [ninki(40)], grant: [{ status: "dokumori" }, { status: "higi" }] }, // Dokumori
    { id: 36958, potency: 700, targets: "all", requires: [{ status: "shadowWalker" }], consume: ["shadowWalker"], grant: [{ status: "kunaisBane" }] }, // Kunai's Bane
    { id: 16489, gain: [ninki(50)], requires: [{ status: "shadowWalker" }], consume: ["shadowWalker"], grant: [{ status: "meisui" }] }, // Meisui
    { id: 16493, cost: [ninki(50)], grant: [{ status: "bunshin" }, { status: "phantomReady" }] }, // Bunshin
    { id: 3566, potency: 180, hits: [{ delay: 0.2, potency: 180 }, { delay: 0.4, potency: 180 }] }, // Dream Within a Dream
    { id: 7402, potency: 400, cost: [ninki(50)], requires: [{ status: "higi", not: true }], when: [{ status: "meisui", potency: 550 }] }, // Bhavacakra
    { id: 36960, potency: 700, cost: [ninki(50)], requires: [{ status: "higi" }], consume: ["higi"], when: [{ status: "meisui", potency: 850 }] }, // Zesho Meppo
    { id: 7401, potency: 250, targets: "all", cost: [ninki(50)], requires: [{ status: "higi", not: true }] }, // Hellfrog Medium
    { id: 36959, potency: 400, targets: "all", cost: [ninki(50)], requires: [{ status: "higi" }], consume: ["higi"] }, // Deathfrog Medium

    // ---- the rest takes a weave slot and its own recast, nothing else
    { id: 2241, utility: true }, // Shade Shift
    { id: 2262, utility: true }, // Shukuchi
    ...MELEE_ROLE_ACTIONS,
  ],
};
