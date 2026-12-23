import { ActionSpec, JobDef, Spend } from "../model";
import { MELEE_ROLE_ACTIONS, meleeStats } from "./roles";

/*
  Samurai at level 100.

  Every potency, cost and duration below is the tooltip's (../data/SAM.json); SAM.spec.ts and
  jobs.spec.ts compare them. What a trait changes and the game data still has the old value of
  is from the trait's text: Iaijutsu and Ogi Namikiri cast in 1.3 seconds, Hissatsu: Senei and
  Guren come back in 60.
   - The three Sen are gauges of one each. Iaijutsu is the weaponskill the game shows for how
     many are open: Higanbana with one, Tenka Goken with two, Midare Setsugekka with three, and
     under Tendo the Tendo ones.
   - Tsubame-gaeshi repeats the Iaijutsu before it: each Kaeshi is the next step of a combo of
     its own with that Iaijutsu, which other weaponskills leave alone, as the game does for 30 seconds.
   - Meikyo Shisui: three weaponskills of a combo count as its next step, whatever came before.
   - Fuka shortens the global cooldown, cast times and auto-attacks by 13%.
   - The game data ties the combos to Hakaze and Fuga, which are Gyofu and Fuko at level 100.
   - Tengentsu gives 10 Kenki when the Samurai is hit under it (its tooltip). The model has no boss
     hits: it gives them at a chance, `TENGENTSU_HIT`, counted at its average rate. Fill does not add
     it, for it does not know when the boss hits: a Tengentsu placed by the player or imported gives it.
  Meditate is not counted.

  Not from a tooltip: the chance that Tengentsu is hit, measured on the 5 top public Samurai kills
  of The Tyrant on FFLogs (2026-12-14): of 119 uses, 113 were followed by Tengentsu's Foresight
  while Tengentsu was up in the log (about 4.6 s; 93 within the tooltip's 4 s), so 95%. It depends
  on the fight: a boss that hits the party less often leaves more uses unhit.
*/

const KENKI = "kenki";
const MEDITATION = "meditation";
const SEN = ["setsu", "getsu", "ka"];
/** How often Tengentsu is hit while it is up: 113 of 119 uses on 5 kills of The Tyrant (see above). */
const TENGENTSU_HIT = 0.95;
const kenki = (amount: number) => ({ resource: KENKI, amount });
const sen = (exactly: number): Spend => ({ of: SEN, exactly });
/** An Iaijutsu: cast in 1.3 seconds, and a stack of Meditation. */
const iaijutsu = (spec: ActionSpec): ActionSpec => ({ cast: 1.3, gain: [{ resource: MEDITATION, amount: 1 }], ...spec });

export const SAM: JobDef = {
  job: "SAM",
  mainStat: "Strength",
  role: "other",
  melee: true,
  jobMod: 112,
  trait: 1,
  autoAttack: { potency: 90, delay: 2.64 },
  speed: "sks",
  defaultStats: meleeStats(492),
  // The Balance's standard opener of patch 7.05: Meikyo Shisui 14 seconds before the pull, the
  // second one after the first Tendo Kaeshi Setsugekka
  openers: [
    {
      prepull: [
        { a: 7499, at: -14 },
        { a: 7546, at: -5 },
      ],
      steps: [
        7481, -1, 7482, 16482, 7480, 36966, 16481, 36968, 7499, 7481, 36964, 7489, 25781, 16487, 25782, 7482, 7490, 7481, 7492,
        36963, 7480, 7490, 36966, 36968,
      ],
    },
  ],
  icons: "Samurai",
  roleIcons: "melee",
  resources: [
    { id: KENKI, name: { en: "Kenki", de: "Kenki", fr: "Kenki", ja: "剣気", cn: "剑气" }, max: 100, start: 0, step: 10 },
    { id: "setsu", name: { en: "Setsu", de: "Setsu", fr: "Setsu", ja: "雪の閃", cn: "雪之闪" }, max: 1, start: 0, step: 1 },
    { id: "getsu", name: { en: "Getsu", de: "Getsu", fr: "Getsu", ja: "月の閃", cn: "月之闪" }, max: 1, start: 0, step: 1 },
    { id: "ka", name: { en: "Ka", de: "Ka", fr: "Ka", ja: "花の閃", cn: "花之闪" }, max: 1, start: 0, step: 1 },
    {
      id: MEDITATION,
      name: { en: "Meditation", de: "Meditationsebenen", fr: "Tension de la lame", ja: "剣圧", cn: "剑压" },
      max: 3,
      start: 0,
      step: 1,
    },
  ],
  statuses: [
    { id: "fugetsu", raw: 1298, duration: 40, damage: 1.13, upkeep: true },
    { id: "fuka", raw: 1299, duration: 40, haste: 13, upkeep: true },
    { id: "meikyo", raw: 1233, duration: 20, stacks: 3, anyCombo: true },
    { id: "tendo", raw: 3856, duration: 30 },
    { id: "tsubameReady", raw: 3852, duration: 30 },
    { id: "ogiReady", raw: 2959, duration: 30 },
    { id: "zanshinReady", raw: 3855, duration: 30 },
    { id: "enhancedEnpi", raw: 1236, duration: 15 },
    // on the target, only drawn: the damage over time of Higanbana
    { id: "higanbana", raw: 1228, duration: 60 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- the three combos from Gyofu
    { id: 36963, potency: 240, gain: [kenki(5)] }, // Gyofu
    { id: 7478, potency: 140, comboFrom: 36963, combo: { potency: 300, gain: [kenki(5)], grant: [{ status: "fugetsu" }] } }, // Jinpu
    {
      id: 7481, potency: 160, positional: { side: "rear", potency: 210, combo: 420 },
      combo: { potency: 370, gain: [kenki(10), { resource: "getsu", amount: 1 }] },
      // under Meikyo Shisui it grants what Jinpu would have
      grant: [{ status: "fugetsu", whenStatus: "meikyo" }],
    }, // Gekko
    { id: 7479, potency: 140, comboFrom: 36963, combo: { potency: 300, gain: [kenki(5)], grant: [{ status: "fuka" }] } }, // Shifu
    {
      id: 7482, potency: 160, positional: { side: "flank", potency: 210, combo: 420 },
      combo: { potency: 370, gain: [kenki(10), { resource: "ka", amount: 1 }] },
      grant: [{ status: "fuka", whenStatus: "meikyo" }],
    }, // Kasha
    { id: 7480, potency: 160, comboFrom: 36963, combo: { potency: 340, gain: [kenki(15), { resource: "setsu", amount: 1 }] } }, // Yukikaze
    // a ranged attack for when the enemy is out of reach: Fill does not add it
    { id: 7486, potency: 100, utility: true, gain: [kenki(10)], when: [{ status: "enhancedEnpi", potency: 270 }] }, // Enpi

    // ---- Iaijutsu, and Tsubame-gaeshi that repeats it
    iaijutsu({ id: 7489, potency: 200, dot: { potency: 50, duration: 60, shows: "higanbana" }, spend: sen(1) }), // Higanbana
    iaijutsu({ id: 7487, potency: 680, critical: true, spend: sen(3), requires: [{ status: "tendo", not: true }], grant: [{ status: "tsubameReady" }] }), // Midare Setsugekka
    { id: 16486, potency: 680, critical: true, comboFrom: 7487, consume: ["tsubameReady"] }, // Kaeshi: Setsugekka
    iaijutsu({ id: 36966, potency: 1100, critical: true, spend: sen(3), requires: [{ status: "tendo" }], consume: ["tendo"], grant: [{ status: "tsubameReady" }] }), // Tendo Setsugekka
    { id: 36968, potency: 1100, critical: true, comboFrom: 36966, consume: ["tsubameReady"] }, // Tendo Kaeshi Setsugekka
    iaijutsu({ id: 25781, potency: 1000, critical: true, targets: 40, requires: [{ status: "ogiReady" }], consume: ["ogiReady"] }), // Ogi Namikiri
    { id: 25782, potency: 1000, critical: true, targets: 40, comboFrom: 25781 }, // Kaeshi: Namikiri

    // ---- for several enemies
    { id: 25780, potency: 100, targets: "all", gain: [kenki(10)] }, // Fuko
    {
      id: 7484, potency: 100, targets: "all", comboFrom: 25780,
      combo: { potency: 120, gain: [kenki(10), { resource: "getsu", amount: 1 }], grant: [{ status: "fugetsu" }] },
    }, // Mangetsu
    {
      id: 7485, potency: 100, targets: "all", comboFrom: 25780,
      combo: { potency: 120, gain: [kenki(10), { resource: "ka", amount: 1 }], grant: [{ status: "fuka" }] },
    }, // Oka
    iaijutsu({ id: 7488, potency: 300, targets: "all", spend: sen(2), requires: [{ status: "tendo", not: true }], grant: [{ status: "tsubameReady" }] }), // Tenka Goken
    { id: 16485, potency: 300, targets: "all", comboFrom: 7488, consume: ["tsubameReady"] }, // Kaeshi: Goken
    iaijutsu({ id: 36965, potency: 410, targets: "all", spend: sen(2), requires: [{ status: "tendo" }], consume: ["tendo"], grant: [{ status: "tsubameReady" }] }), // Tendo Goken
    { id: 36967, potency: 410, targets: "all", comboFrom: 36965, consume: ["tsubameReady"] }, // Tendo Kaeshi Goken

    // ---- abilities that deal damage or feed it
    { id: 7499, grant: [{ status: "meikyo" }, { status: "tendo" }] }, // Meikyo Shisui
    { id: 16482, gain: [kenki(50)], grant: [{ status: "ogiReady" }, { status: "zanshinReady" }] }, // Ikishoten
    { id: 7490, potency: 250, cost: [kenki(25)] }, // Hissatsu: Shinten
    { id: 16481, potency: 800, recast: 60, cost: [kenki(25)] }, // Hissatsu: Senei
    { id: 36964, potency: 940, targets: 40, cost: [kenki(50)], requires: [{ status: "zanshinReady" }], consume: ["zanshinReady"] }, // Zanshin
    { id: 16487, potency: 640, targets: 40, cost: [{ resource: MEDITATION, amount: 3 }] }, // Shoha
    { id: 7491, potency: 100, targets: "all", cost: [kenki(25)] }, // Hissatsu: Kyuten
    { id: 7496, potency: 400, targets: "all", recast: 60, cost: [kenki(25)] }, // Hissatsu: Guren
    { id: 7495, spend: { of: SEN, gain: kenki(10) } }, // Hagakure

    // ---- a rush and a backstep: Fill leaves them to the player, Kenki is better spent on Shinten
    { id: 7492, potency: 100, utility: true, cost: [kenki(10)] }, // Hissatsu: Gyoten
    { id: 7493, potency: 100, utility: true, cost: [kenki(10)], grant: [{ status: "enhancedEnpi" }] }, // Hissatsu: Yaten

    // ---- the rest takes a weave slot and its own recast, nothing else
    // 10 Kenki when hit under it, at the rate it is hit on a boss (`TENGENTSU_HIT`): Fill does not add it
    // (it does not know when the boss hits), a Tengentsu placed or imported gives it
    { id: 36962, utility: true, gain: [{ ...kenki(10), chance: TENGENTSU_HIT }] }, // Tengentsu
    { id: 7497, utility: true }, // Meditate
    ...MELEE_ROLE_ACTIONS,
  ],
};
