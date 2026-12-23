import { JobDef } from "../model";
import { TANK_ROLE_ACTIONS, tankStats } from "./roles";

/*
  Gunbreaker at level 100.

  Every potency, cost and duration below is the tooltip's (../data/GNB.json); GNB.spec.ts and
  jobs.spec.ts compare them.
   - The "Ready to ..." statuses of Continuation last 10 seconds and end with the next
     weaponskill, as their tooltips say: the ability they allow is woven right after.
   - Bloodfest widens the Powder Gauge to 6 cartridges for 30 seconds; what is over 3 when it
     ends is lost.
   - Gnashing Fang and Double Down are weaponskills with a recast of their own: it gets shorter
     with skill speed, as the global cooldown does.
  Danger Zone is not listed: at level 100 it is Blasting Zone.
*/

const CARTRIDGE = "cartridge";

export const GNB: JobDef = {
  job: "GNB",
  mainStat: "Strength",
  role: "tank",
  melee: true,
  jobMod: 100,
  trait: 1,
  autoAttack: { potency: 90, delay: 2.8 },
  speed: "sks",
  defaultStats: tankStats(440),
  // The Balance's opener of patch 7.4: Lightning Shot before the pull, Bloodfest as the fight
  // starts, No Mercy and the potion woven late after Brutal Shell
  openers: [
    {
      prepull: [{ a: 16143, at: -0.7 }],
      steps: [
        16164, 16137, 16139, 16138, -1, 16146, 16156, 16159, 25760, 16165, 16153, 16147, 16157, 16150, 16158, 36937, 36938,
        36939, 16145, 16146, 16156,
      ],
    },
  ],
  icons: "Gunbreaker",
  roleIcons: "tank",
  resources: [
    {
      id: CARTRIDGE,
      name: { en: "Cartridges", de: "Erda-Patronen", fr: "Cartouches", ja: "ソイル", cn: "晶壤" },
      max: 3,
      start: 0,
      step: 1,
      maxWith: { status: "bloodfest", max: 6 },
    },
  ],
  statuses: [
    { id: "noMercy", raw: 1831, duration: 20, damage: 1.2 },
    { id: "readyToBreak", raw: 3886, duration: 30 },
    { id: "readyToRip", raw: 1842, duration: 10, endsOnGcd: true },
    { id: "readyToTear", raw: 1843, duration: 10, endsOnGcd: true },
    { id: "readyToGouge", raw: 1844, duration: 10, endsOnGcd: true },
    { id: "readyToBlast", raw: 2686, duration: 10, endsOnGcd: true },
    { id: "readyToRaze", raw: 3839, duration: 10, endsOnGcd: true },
    { id: "readyToReign", raw: 3840, duration: 30 },
    { id: "bloodfest", raw: 5051, duration: 30 },
    // on the target, only drawn: the damage over time of Sonic Break and of Bow Shock
    { id: "sonicBreak", raw: 1837, duration: 15 },
    { id: "bowShock", raw: 1838, duration: 15 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills
    { id: 16137, potency: 300 }, // Keen Edge
    { id: 16139, potency: 240, combo: { potency: 380 } }, // Brutal Shell
    { id: 16145, potency: 240, combo: { potency: 460, gain: [{ resource: CARTRIDGE, amount: 1 }] } }, // Solid Barrel
    { id: 16162, potency: 420, cost: [{ resource: CARTRIDGE, amount: 1 }], grant: [{ status: "readyToBlast" }] }, // Burst Strike
    { id: 16146, potency: 440, cost: [{ resource: CARTRIDGE, amount: 1 }], grant: [{ status: "readyToRip" }] }, // Gnashing Fang
    { id: 16147, potency: 500, grant: [{ status: "readyToTear" }] }, // Savage Claw
    { id: 16150, potency: 560, grant: [{ status: "readyToGouge" }] }, // Wicked Talon
    { id: 25760, potency: 1000, targets: 15, cost: [{ resource: CARTRIDGE, amount: 2 }] }, // Double Down
    { id: 16153, potency: 340, dot: { potency: 120, duration: 15, shows: "sonicBreak" }, requires: [{ status: "readyToBreak" }], consume: ["readyToBreak"] }, // Sonic Break
    { id: 36937, potency: 800, targets: 60, requires: [{ status: "readyToReign" }], consume: ["readyToReign"] }, // Reign of Beasts
    { id: 36938, potency: 900, targets: 60 }, // Noble Blood
    { id: 36939, potency: 1000, targets: 60 }, // Lion Heart
    { id: 16143, potency: 150 }, // Lightning Shot

    // ---- for several enemies
    { id: 16141, potency: 100, targets: "all" }, // Demon Slice
    { id: 16149, potency: 100, targets: "all", combo: { potency: 160, gain: [{ resource: CARTRIDGE, amount: 1 }] } }, // Demon Slaughter
    { id: 16163, potency: 300, targets: "all", cost: [{ resource: CARTRIDGE, amount: 1 }], grant: [{ status: "readyToRaze" }] }, // Fated Circle

    // ---- abilities that deal damage or feed it
    { id: 16138, grant: [{ status: "noMercy" }, { status: "readyToBreak" }] }, // No Mercy
    { id: 16164, gain: [{ resource: CARTRIDGE, amount: 3 }], grant: [{ status: "bloodfest" }, { status: "readyToReign" }] }, // Bloodfest
    { id: 16165, potency: 800 }, // Blasting Zone
    { id: 16159, potency: 150, targets: "all", dot: { potency: 60, duration: 15, shows: "bowShock" } }, // Bow Shock
    { id: 16156, potency: 220, requires: [{ status: "readyToRip" }], consume: ["readyToRip"] }, // Jugular Rip
    { id: 16157, potency: 260, requires: [{ status: "readyToTear" }], consume: ["readyToTear"] }, // Abdomen Tear
    { id: 16158, potency: 300, requires: [{ status: "readyToGouge" }], consume: ["readyToGouge"] }, // Eye Gouge
    { id: 25759, potency: 180, requires: [{ status: "readyToBlast" }], consume: ["readyToBlast"] }, // Hypervelocity
    { id: 36936, potency: 120, targets: "all", requires: [{ status: "readyToRaze" }], consume: ["readyToRaze"] }, // Fated Brand

    // ---- the rest takes a weave slot and its own recast, nothing else
    { id: 36935, utility: true }, // Great Nebula
    { id: 16140, utility: true }, // Camouflage
    { id: 25758, utility: true }, // Heart of Corundum
    { id: 16160, utility: true }, // Heart of Light
    { id: 16151, utility: true }, // Aurora
    { id: 36934, utility: true }, // Trajectory
    { id: 16152, utility: true }, // Superbolide
    ...TANK_ROLE_ACTIONS,
  ],
};
