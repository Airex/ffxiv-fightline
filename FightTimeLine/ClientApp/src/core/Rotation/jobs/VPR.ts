import { ActionSpec, JobDef } from "../model";
import { MELEE_ROLE_ACTIONS, meleeStats } from "./roles";

/*
  Viper at level 100.

  Every potency, cost and duration below is the tooltip's (../data/VPR.json); VPR.spec.ts and
  jobs.spec.ts compare them. The global cooldowns of other lengths (Reawaken 2.2 s, the
  Generations 2 s, the Coils and Ouroboros 3 s, Uncoiled Fury 3.5 s) are the game data's, and
  speed and Swiftscaled shorten them.
   - The combo of the two blades: Reaving Fangs counts as Steel Fangs for what follows, and the
     four last steps as one for Death Rattle. The game shows each step in the place of the one
     before it, so it can only come as the next step.
   - What the game shows after an action, once each, is readied by that action: Vicewinder
     readies the two Coils, a Generation its Legacy, a last step of the combo Death Rattle. A Coil
     readies two Bites, a Den two Threshes and Uncoiled Fury two Uncoiled ones, which its Twinfang
     and Twinblood share: "These actions can be executed a total of two times" (their tooltips), so
     one of them twice is allowed (the second deals less: the venom is spent). Seen on
     FFLogs (10 top kills of The Tyrant, 2026-12): 319 Coils followed by one of each, one by
     Twinfang Bite twice, one by Twinblood Bite twice.
   - A Bite grants the other venom only after its own Coil: Twinfang Bite "Grants Swiftskin's
     Venom when executed after Hunter's Coil", Twinblood Bite "Grants Hunter's Venom when executed
     after Swiftskin's Coil" (their tooltips), and the Threshes so after their Dens ("when executed
     after Hunter's Den", "after Swiftskin's Den"). Which Coil or Den came last is a hidden mark
     that ends with the next weaponskill. So after Swiftskin's Coil, Twinblood Bite first deals 170
     and 170, Twinfang Bite first 120 and 170.
   - Reawaken: Anguine Tribute is a gauge that holds something only while Reawakened lasts. A
     Generation deals more right after the step before it, and can come out of order for less.
   - Swiftscaled shortens the global cooldown and auto-attacks by 15%.
  Not from tooltips: Vicewinder starts a global cooldown of 3 seconds, like the Coils after it
  (the game data has only its own recast of 40 seconds).
*/

const OFFERINGS = "offerings";
const COIL = "coil";
const TRIBUTE = "tribute";
const offerings = (amount: number) => ({ resource: OFFERINGS, amount });
/**
 * What a Coil, a Den and Uncoiled Fury ready, twice each: two uses that the Twinfang and the Twinblood
 * after it share, "a total of two times", in any order and either one twice.
 */
const BITES = "bites";
const THRESHES = "threshes";
const UNCOILED = "uncoiled";

/** A last step of the combo of the two blades: more with its venom, and it grants another one. */
const finisher = (id: number, from: number, side: "flank" | "rear", venom: string, grants: string, extra: ActionSpec | {} = {}): ActionSpec => ({
  id,
  potency: 340,
  comboFrom: from,
  // for Death Rattle the four count as one
  comboAs: 34610,
  // (it only comes as the next step of the combo: the two potencies are the same)
  positional: { side, potency: 400, combo: 400 },
  when: [{ status: venom, potency: 440, positional: 500 }],
  grant: [{ status: grants }],
  gain: [offerings(10)],
  readies: ["rattle"],
  ...extra,
});

/** A Generation: 680 right after the step before it, and its Legacy after it. */
const generation = (id: number, from: number, legacy: string): ActionSpec => ({
  id,
  potency: 480,
  targets: 75,
  comboFrom: from,
  mustCombo: false,
  combo: { potency: 680 },
  requires: [{ status: "reawakened" }],
  cost: [{ resource: TRIBUTE, amount: 1 }],
  readies: [legacy],
});

export const VPR: JobDef = {
  job: "VPR",
  mainStat: "Dexterity",
  role: "other",
  melee: true,
  jobMod: 110,
  trait: 1,
  autoAttack: { potency: 90, delay: 2.64 },
  speed: "sks",
  defaultStats: meleeStats(484),
  // The Balance's standard opener of patch 7.5: Slither before the pull, Serpent's Ire after the
  // first weaponskill, the potion after Vicewinder, the two Coils, Reawaken with its four
  // Generations and Ouroboros, Uncoiled Fury twice, then Hindsting Strike (the chart's "or
  // Hindsbane Fang"), Vicewinder and the two Coils again. The chart's first step is "Steel Fangs
  // or Reaving Fangs": Steel Fangs here. Slither is at the chart's time, 0.5 seconds before the
  // pull, which the default animation lock of 0.5 seconds allows.
  openers: [
    {
      prepull: [{ a: 34646, at: -0.5 }],
      steps: [
        34606, 34647, 34609, 34620, -1, 34621, 34636, 34637, 34622, 34637, 34636, 34626, 34627, 34640, 34628, 34641, 34629, 34642, 34630,
        34643, 34631, 34633, 34644, 34645, 34633, 34644, 34645, 34612, 34634, 34620, 34621, 34636, 34637, 34622, 34637, 34636,
      ],
    },
  ],
  icons: "Viper",
  roleIcons: "melee",
  resources: [
    { id: OFFERINGS, name: { en: "Serpent Offerings", de: "Geistbalken", fr: "Jauge ophidienne", ja: "霊力ゲージ", cn: "灵力值" }, max: 100, start: 0, step: 10 },
    { id: COIL, name: { en: "Rattling Coil", de: "Schlangenseele", fr: "Âme ophidienne", ja: "飛蛇の魂", cn: "飞蛇之魂" }, max: 3, start: 0, step: 1 },
    { id: TRIBUTE, name: { en: "Anguine Tribute", de: "Wissen der Ahnen", fr: "Esprit ophidien", ja: "霊力", cn: "祖灵力" }, max: 5, start: 0, step: 1, needs: "reawakened" },
  ],
  statuses: [
    { id: "honedSteel", raw: 3672, duration: 60, group: "honed" },
    { id: "honedReavers", raw: 3772, duration: 60, group: "honed" },
    { id: "huntersInstinct", raw: 3668, duration: 40, damage: 1.1, upkeep: true },
    { id: "swiftscaled", raw: 3669, duration: 40, haste: 15, upkeep: true },
    { id: "flankstungVenom", raw: 3645, duration: 60, group: "venom" },
    { id: "flanksbaneVenom", raw: 3646, duration: 60, group: "venom" },
    { id: "hindstungVenom", raw: 3647, duration: 60, group: "venom" },
    { id: "hindsbaneVenom", raw: 3648, duration: 60, group: "venom" },
    { id: "grimhuntersVenom", raw: 3649, duration: 60, group: "venom" },
    { id: "grimskinsVenom", raw: 3650, duration: 60, group: "venom" },
    { id: "huntersVenom", raw: 3657, duration: 30 },
    { id: "swiftskinsVenom", raw: 3658, duration: 30 },
    { id: "fellhuntersVenom", raw: 3659, duration: 30 },
    { id: "fellskinsVenom", raw: 3660, duration: 30 },
    { id: "poisedForTwinfang", raw: 3665, duration: 60 },
    { id: "poisedForTwinblood", raw: 3666, duration: 60 },
    { id: "readyToReawaken", raw: 3671, duration: 30 },
    { id: "reawakened", raw: 3670, duration: 30 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
    // which Coil or Den came last, for what its Bites and Threshes grant: hidden marks, gone with the
    // next weaponskill (the Coil that grants one ends the one before it first)
    { id: "afterHuntersCoil", raw: 0, nameOf: 34621, duration: 0, endsOnGcd: true, hidden: true },
    { id: "afterSwiftskinsCoil", raw: 0, nameOf: 34622, duration: 0, endsOnGcd: true, hidden: true },
    { id: "afterHuntersDen", raw: 0, nameOf: 34624, duration: 0, endsOnGcd: true, hidden: true },
    { id: "afterSwiftskinsDen", raw: 0, nameOf: 34625, duration: 0, endsOnGcd: true, hidden: true },
  ],
  actions: [
    // ---- the combo of the two blades
    { id: 34606, potency: 200, when: [{ status: "honedSteel", potency: 300 }], grant: [{ status: "honedReavers" }] }, // Steel Fangs
    { id: 34607, potency: 200, comboAs: 34606, when: [{ status: "honedReavers", potency: 300 }], grant: [{ status: "honedSteel" }] }, // Reaving Fangs
    { id: 34608, potency: 300, grant: [{ status: "huntersInstinct" }] }, // Hunter's Sting
    { id: 34609, potency: 300, grant: [{ status: "swiftscaled" }] }, // Swiftskin's Sting
    finisher(34610, 34608, "flank", "flankstungVenom", "hindstungVenom"), // Flanksting Strike
    finisher(34611, 34608, "flank", "flanksbaneVenom", "hindsbaneVenom"), // Flanksbane Fang
    finisher(34612, 34609, "rear", "hindstungVenom", "flanksbaneVenom"), // Hindsting Strike
    finisher(34613, 34609, "rear", "hindsbaneVenom", "flankstungVenom"), // Hindsbane Fang
    { id: 34634, potency: 280, needsReady: "rattle" }, // Death Rattle

    // ---- Vicewinder and its Coils, Uncoiled Fury
    { id: 34620, potency: 540, global: 3, gain: [{ resource: COIL, amount: 1 }], readies: ["huntersCoil", "swiftskinsCoil"] }, // Vicewinder
    {
      id: 34621, potency: 630, noCombo: true, positional: { side: "flank", potency: 680 }, needsReady: "huntersCoil", gain: [offerings(5)],
      grant: [{ status: "huntersInstinct" }, { status: "huntersVenom" }, { status: "afterHuntersCoil" }], readies: [BITES, BITES],
    }, // Hunter's Coil
    {
      id: 34622, potency: 630, noCombo: true, positional: { side: "rear", potency: 680 }, needsReady: "swiftskinsCoil", gain: [offerings(5)],
      grant: [{ status: "swiftscaled" }, { status: "swiftskinsVenom" }, { status: "afterSwiftskinsCoil" }], readies: [BITES, BITES],
    }, // Swiftskin's Coil
    {
      id: 34636, potency: 120, needsReady: BITES, when: [{ status: "huntersVenom", potency: 170 }],
      grant: [{ status: "swiftskinsVenom", whenStatus: "afterHuntersCoil" }],
    }, // Twinfang Bite
    {
      id: 34637, potency: 120, needsReady: BITES, when: [{ status: "swiftskinsVenom", potency: 170 }],
      grant: [{ status: "huntersVenom", whenStatus: "afterSwiftskinsCoil" }],
    }, // Twinblood Bite
    {
      id: 34633, potency: 680, targets: 75, cost: [{ resource: COIL, amount: 1 }], grant: [{ status: "poisedForTwinfang" }],
      readies: [UNCOILED, UNCOILED],
    }, // Uncoiled Fury
    {
      id: 34644, potency: 120, targets: 75, needsReady: UNCOILED, when: [{ status: "poisedForTwinfang", potency: 170 }],
      grant: [{ status: "poisedForTwinblood" }],
    }, // Uncoiled Twinfang
    { id: 34645, potency: 120, targets: 75, needsReady: UNCOILED, when: [{ status: "poisedForTwinblood", potency: 170 }] }, // Uncoiled Twinblood
    // a ranged attack for when the enemy is out of reach: Fill does not add it
    { id: 34632, potency: 200, utility: true }, // Writhing Snap

    // ---- Reawaken
    {
      id: 34626, potency: 750, targets: 75, cost: [{ resource: OFFERINGS, amount: 50, freeWith: "readyToReawaken" }],
      requires: [{ status: "reawakened", not: true }], grant: [{ status: "reawakened" }], gain: [{ resource: TRIBUTE, amount: 5 }],
    }, // Reawaken
    generation(34627, 34626, "firstLegacy"), // First Generation
    generation(34628, 34627, "secondLegacy"), // Second Generation
    generation(34629, 34628, "thirdLegacy"), // Third Generation
    generation(34630, 34629, "fourthLegacy"), // Fourth Generation
    { id: 34640, potency: 320, targets: 75, needsReady: "firstLegacy" }, // First Legacy
    { id: 34641, potency: 320, targets: 75, needsReady: "secondLegacy" }, // Second Legacy
    { id: 34642, potency: 320, targets: 75, needsReady: "thirdLegacy" }, // Third Legacy
    { id: 34643, potency: 320, targets: 75, needsReady: "fourthLegacy" }, // Fourth Legacy
    { id: 34631, potency: 1150, targets: 75, requires: [{ status: "reawakened" }], cost: [{ resource: TRIBUTE, amount: 1 }], consume: ["reawakened"] }, // Ouroboros
    { id: 34647, gain: [{ resource: COIL, amount: 1 }], grant: [{ status: "readyToReawaken" }] }, // Serpent's Ire

    // ---- for several enemies
    { id: 34614, potency: 120, targets: "all", when: [{ status: "honedSteel", potency: 140 }], grant: [{ status: "honedReavers" }] }, // Steel Maw
    { id: 34615, potency: 120, targets: "all", comboAs: 34614, when: [{ status: "honedReavers", potency: 140 }], grant: [{ status: "honedSteel" }] }, // Reaving Maw
    { id: 34616, potency: 180, targets: "all", grant: [{ status: "huntersInstinct" }] }, // Hunter's Bite
    { id: 34617, potency: 180, targets: "all", comboAs: 34616, grant: [{ status: "swiftscaled" }] }, // Swiftskin's Bite
    {
      id: 34618, potency: 180, targets: "all", when: [{ status: "grimhuntersVenom", potency: 220 }], grant: [{ status: "grimskinsVenom" }],
      gain: [offerings(10)], readies: ["lastLash"],
    }, // Jagged Maw
    {
      id: 34619, potency: 180, targets: "all", when: [{ status: "grimskinsVenom", potency: 220 }], grant: [{ status: "grimhuntersVenom" }],
      gain: [offerings(10)], readies: ["lastLash"],
    }, // Bloodied Maw
    { id: 34635, potency: 120, targets: "all", needsReady: "lastLash" }, // Last Lash
    { id: 34623, potency: 250, targets: "all", global: 3, gain: [{ resource: COIL, amount: 1 }], readies: ["huntersDen", "swiftskinsDen"] }, // Vicepit
    {
      id: 34624, potency: 300, targets: "all", noCombo: true, needsReady: "huntersDen", gain: [offerings(5)],
      grant: [{ status: "huntersInstinct" }, { status: "fellhuntersVenom" }, { status: "afterHuntersDen" }], readies: [THRESHES, THRESHES],
    }, // Hunter's Den
    {
      id: 34625, potency: 300, targets: "all", noCombo: true, needsReady: "swiftskinsDen", gain: [offerings(5)],
      grant: [{ status: "swiftscaled" }, { status: "fellskinsVenom" }, { status: "afterSwiftskinsDen" }], readies: [THRESHES, THRESHES],
    }, // Swiftskin's Den
    {
      id: 34638, potency: 50, targets: "all", needsReady: THRESHES, when: [{ status: "fellhuntersVenom", potency: 80 }],
      grant: [{ status: "fellskinsVenom", whenStatus: "afterHuntersDen" }],
    }, // Twinfang Thresh
    {
      id: 34639, potency: 50, targets: "all", needsReady: THRESHES, when: [{ status: "fellskinsVenom", potency: 80 }],
      grant: [{ status: "fellhuntersVenom", whenStatus: "afterSwiftskinsDen" }],
    }, // Twinblood Thresh

    // ---- the rest takes a weave slot and its own recast, nothing else
    { id: 34646, utility: true }, // Slither
    ...MELEE_ROLE_ACTIONS,
  ],
};
