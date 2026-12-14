import { JobDef } from "../model";
import { TANK_ROLE_ACTIONS, tankStats } from "./roles";

/*
  Warrior at level 100.

  Every potency, cost and duration below is the tooltip's (../data/WAR.json); WAR.spec.ts and
  jobs.spec.ts compare them. What the tooltips leave out is from the community's sim work
  (xivgear.app) and the job's traits:
   - Fell Cleave and Decimate shorten Infuriate's recast by 5 seconds, as Inner Chaos and
     Chaotic Cyclone say they do (the trait Enhanced Infuriate).
   - Each Fell Cleave or Decimate used on an Inner Release stack adds a stack of Burgeoning
     Fury; the third turns it into Wrathful, which allows Primal Wrath.
   - Primal Rend Ready lasts 30 seconds.
  While Nascent Chaos is up the game shows Inner Chaos in place of Fell Cleave, so Fell Cleave
  cannot be used then. Berserk is not listed: at level 100 it is Inner Release.
*/

const BEAST = "beast";
const INFURIATE = 52;

export const WAR: JobDef = {
  job: "WAR",
  mainStat: "Strength",
  role: "tank",
  melee: true,
  jobMod: 105,
  trait: 1,
  autoAttack: { potency: 90, delay: 3.36 },
  speed: "sks",
  defaultStats: tankStats(462),
  // The Balance's Dawntrail opener: Tomahawk before the pull, Infuriate as the fight starts,
  // Inner Release and the potion after Storm's Eye
  openers: [
    {
      prepull: [{ a: 46, at: -0.7 }],
      steps: [
        INFURIATE, 31, 37, 45, 7389, -1, 16465, 7387, 7386, 3549, 7386, 3549, 7386, 3549, 36924, INFURIATE, 25753, 36925,
        16465, 31, 37, 42, 3549, INFURIATE, 16465,
      ],
    },
  ],
  icons: "Warrior",
  roleIcons: "tank",
  resources: [
    {
      id: BEAST,
      name: { en: "Beast Gauge", de: "Urkraftbalken", fr: "Jauge de la bête", ja: "インナービースト", cn: "兽魂" },
      max: 100,
      start: 0,
      step: 10,
    },
  ],
  statuses: [
    { id: "surgingTempest", raw: 2677, duration: 30, maxDuration: 60, damage: 1.1, upkeep: true },
    { id: "nascentChaos", raw: 1897, duration: 30 },
    // its stacks make Fell Cleave a critical direct hit (its variants): the opener image draws it all the same
    { id: "innerRelease", raw: 1177, duration: 15, stacks: 3, image: true },
    { id: "primalRendReady", raw: 2624, duration: 30 },
    { id: "primalRuinationReady", raw: 3834, duration: 20 },
    { id: "burgeoningFury", raw: 3833, duration: 30, stacks: 3, full: "wrathful" },
    { id: "wrathful", raw: 3901, duration: 30 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills
    { id: 31, potency: 240 }, // Heavy Swing
    { id: 37, potency: 190, combo: { potency: 340, gain: [{ resource: BEAST, amount: 10 }] } }, // Maim
    { id: 42, potency: 220, combo: { potency: 500, gain: [{ resource: BEAST, amount: 20 }] } }, // Storm's Path
    { id: 45, potency: 220, combo: { potency: 500, gain: [{ resource: BEAST, amount: 10 }], grant: [{ status: "surgingTempest" }] } }, // Storm's Eye
    {
      id: 3549, // Fell Cleave
      potency: 580,
      cost: [{ resource: BEAST, amount: 50 }],
      requires: [{ status: "nascentChaos", not: true }],
      // an Inner Release stack pays for it and makes it a critical direct hit
      when: [{ status: "innerRelease", free: true, critical: true, direct: true }],
      grant: [{ status: "burgeoningFury", addStack: true, whenStatus: "innerRelease" }],
      reduce: [{ action: INFURIATE, seconds: 5 }],
    },
    {
      id: 16465, // Inner Chaos
      potency: 700,
      critical: true,
      direct: true,
      cost: [{ resource: BEAST, amount: 50 }],
      requires: [{ status: "nascentChaos" }],
      consume: ["nascentChaos"],
      reduce: [{ action: INFURIATE, seconds: 5 }],
    },
    {
      id: 25753, // Primal Rend
      potency: 720,
      targets: 50,
      critical: true,
      direct: true,
      requires: [{ status: "primalRendReady" }],
      consume: ["primalRendReady"],
      grant: [{ status: "primalRuinationReady" }],
    },
    { id: 36925, potency: 800, targets: 50, critical: true, direct: true, requires: [{ status: "primalRuinationReady" }], consume: ["primalRuinationReady"] }, // Primal Ruination
    { id: 46, potency: 150 }, // Tomahawk

    // ---- for several enemies
    { id: 41, potency: 110, targets: "all" }, // Overpower
    { id: 16462, potency: 100, targets: "all", combo: { potency: 140, gain: [{ resource: BEAST, amount: 20 }], grant: [{ status: "surgingTempest" }] } }, // Mythril Tempest
    {
      id: 3550, // Decimate
      potency: 180,
      targets: "all",
      cost: [{ resource: BEAST, amount: 50 }],
      requires: [{ status: "nascentChaos", not: true }],
      when: [{ status: "innerRelease", free: true, critical: true, direct: true }],
      grant: [{ status: "burgeoningFury", addStack: true, whenStatus: "innerRelease" }],
      reduce: [{ action: INFURIATE, seconds: 5 }],
    },
    {
      id: 16463, // Chaotic Cyclone
      potency: 200,
      targets: "all",
      critical: true,
      direct: true,
      cost: [{ resource: BEAST, amount: 50 }],
      requires: [{ status: "nascentChaos" }],
      consume: ["nascentChaos"],
      reduce: [{ action: INFURIATE, seconds: 5 }],
    },

    // ---- abilities that deal damage or feed it
    { id: 7389, grant: [{ status: "innerRelease" }, { status: "primalRendReady" }, { status: "surgingTempest", extend: 10 }] }, // Inner Release
    { id: INFURIATE, gain: [{ resource: BEAST, amount: 50 }], grant: [{ status: "nascentChaos" }] },
    { id: 7387, potency: 420 }, // Upheaval
    { id: 25752, potency: 150, targets: "all" }, // Orogeny
    { id: 7386, potency: 150 }, // Onslaught
    { id: 36924, potency: 700, targets: 50, requires: [{ status: "wrathful" }], consume: ["wrathful"] }, // Primal Wrath

    // ---- the rest takes a weave slot and its own recast, nothing else
    { id: 36923, utility: true }, // Damnation
    { id: 25751, utility: true }, // Bloodwhetting
    { id: 16464, utility: true }, // Nascent Flash
    { id: 40, utility: true }, // Thrill of Battle
    { id: 3552, utility: true }, // Equilibrium
    { id: 7388, utility: true }, // Shake It Off
    { id: 43, utility: true }, // Holmgang
    ...TANK_ROLE_ACTIONS,
  ],
};
