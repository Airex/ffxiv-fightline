import { JobDef } from "../model";
import { TANK_ROLE_ACTIONS, tankStats } from "./roles";

/*
  Paladin at level 100.

  Every potency and duration below is the tooltip's (../data/PLD.json); PLD.spec.ts and
  jobs.spec.ts compare them. Left out:
   - MP. Holy Spirit and the Confiteor spells cost it and Riot Blade and the Atonement
     weaponskills give it back; a Paladin does not run out in a normal rotation, so it is not
     counted and nothing is ever short of it here.
   - The Oath Gauge: it pays for defensives only.
  Requiescat and Spirits Within are not listed: at level 100 they are Imperator and Expiacion.
*/

export const PLD: JobDef = {
  job: "PLD",
  mainStat: "Strength",
  role: "tank",
  melee: true,
  jobMod: 100,
  trait: 1,
  autoAttack: { potency: 90, delay: 2.24 },
  speed: "sks",
  defaultStats: tankStats(440),
  // The Balance's standard opener (its Dawntrail sheet): Holy Spirit cast before the pull, the
  // potion after Riot Blade, Fight or Flight and Imperator after Royal Authority
  openers: [
    {
      prepull: [{ a: 7384, at: -1.75 }],
      steps: [
        9, 15, -1, 3539, 20, 36921, 16459, 23, 25747, 25748, 16461, 25749, 16461, 25750, 36922, 3538, 16460, 36918, 36919,
        7384,
      ],
    },
  ],
  icons: "Paladin",
  roleIcons: "tank",
  resources: [],
  statuses: [
    { id: "fightOrFlight", raw: 76, duration: 20, damage: 1.25 },
    { id: "requiescat", raw: 1368, duration: 30, stacks: 4 },
    { id: "confiteorReady", raw: 3019, duration: 30 },
    { id: "goringBladeReady", raw: 3847, duration: 30 },
    { id: "atonementReady", raw: 1902, duration: 30 },
    { id: "supplicationReady", raw: 3827, duration: 30 },
    { id: "sepulchreReady", raw: 3828, duration: 30 },
    { id: "divineMight", raw: 2673, duration: 30 },
    { id: "bladeOfHonorReady", raw: 3831, duration: 30 },
    // on the target, only drawn: the damage over time of Circle of Scorn
    { id: "circleOfScorn", raw: 248, duration: 15 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills
    { id: 9, potency: 220 }, // Fast Blade
    { id: 15, potency: 170, combo: { potency: 330 } }, // Riot Blade
    { id: 3539, potency: 200, combo: { potency: 460, grant: [{ status: "atonementReady" }, { status: "divineMight" }] } }, // Royal Authority
    { id: 16460, potency: 460, requires: [{ status: "atonementReady" }], consume: ["atonementReady"], grant: [{ status: "supplicationReady" }] }, // Atonement
    { id: 36918, potency: 500, requires: [{ status: "supplicationReady" }], consume: ["supplicationReady"], grant: [{ status: "sepulchreReady" }] }, // Supplication
    { id: 36919, potency: 540, requires: [{ status: "sepulchreReady" }], consume: ["sepulchreReady"] }, // Sepulchre
    { id: 3538, potency: 700, requires: [{ status: "goringBladeReady" }], consume: ["goringBladeReady"] }, // Goring Blade
    { id: 24, potency: 100 }, // Shield Lob

    // ---- spells: Divine Might counts before Requiescat when both are up
    {
      id: 7384, // Holy Spirit
      potency: 400,
      when: [{ status: "divineMight", potency: 500, instant: true }, { status: "requiescat", potency: 700, instant: true }],
    },
    { id: 16459, potency: 500, targets: 60, requires: [{ status: "confiteorReady" }], consume: ["confiteorReady"], when: [{ status: "requiescat", potency: 1000 }] }, // Confiteor
    { id: 25748, potency: 260, targets: 60, when: [{ status: "requiescat", potency: 760 }] }, // Blade of Faith
    { id: 25749, potency: 380, targets: 60, when: [{ status: "requiescat", potency: 880 }] }, // Blade of Truth
    { id: 25750, potency: 500, targets: 60, when: [{ status: "requiescat", potency: 1000 }], grant: [{ status: "bladeOfHonorReady" }] }, // Blade of Valor

    // ---- for several enemies
    { id: 7381, potency: 120, targets: "all" }, // Total Eclipse
    { id: 16457, potency: 100, targets: "all", combo: { potency: 220, grant: [{ status: "divineMight" }] } }, // Prominence
    {
      id: 16458, // Holy Circle
      potency: 100,
      targets: "all",
      when: [{ status: "divineMight", potency: 250, instant: true }, { status: "requiescat", potency: 350, instant: true }],
    },

    // ---- abilities that deal damage or feed it
    { id: 20, grant: [{ status: "fightOrFlight" }, { status: "goringBladeReady" }] }, // Fight or Flight
    { id: 36921, potency: 580, targets: 60, grant: [{ status: "requiescat" }, { status: "confiteorReady" }] }, // Imperator
    { id: 36922, potency: 1000, targets: 60, requires: [{ status: "bladeOfHonorReady" }], consume: ["bladeOfHonorReady"] }, // Blade of Honor
    { id: 25747, potency: 450, targets: 60 }, // Expiacion
    { id: 23, potency: 140, targets: "all", dot: { potency: 30, duration: 15, shows: "circleOfScorn" } }, // Circle of Scorn
    { id: 16461, potency: 150 }, // Intervene

    // ---- the rest takes a weave slot (Clemency a GCD) and its own recast, nothing else
    { id: 36920, utility: true }, // Guardian
    { id: 22, utility: true }, // Bulwark
    { id: 25746, utility: true }, // Holy Sheltron
    { id: 7382, utility: true }, // Intervention
    { id: 3540, utility: true }, // Divine Veil
    { id: 7385, utility: true }, // Passage of Arms
    { id: 27, utility: true }, // Cover
    { id: 30, utility: true }, // Hallowed Ground
    { id: 3541, utility: true }, // Clemency
    ...TANK_ROLE_ACTIONS,
  ],
};
