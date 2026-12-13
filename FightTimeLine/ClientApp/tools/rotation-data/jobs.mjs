// What run.mjs reads for each job.
//  categories: the names of the ClassJobCategory rows of the job's own actions. A job that
//              starts as a class has two: its own and the one it shares with the class
//              ("PLD" and "GLA PLD").
//  statuses:   the Status rows the job's model in src/core/Rotation/jobs names.
export const JOBS = {
  PLD: {
    categories: ["PLD", "GLA PLD"],
    // Fight or Flight, Requiescat, Confiteor Ready, Goring Blade Ready, Atonement Ready, Supplication Ready,
    // Sepulchre Ready, Divine Might, Blade of Honor Ready, Medicated
    statuses: [76, 1368, 3019, 3847, 1902, 3827, 3828, 2673, 3831, 49],
  },
  WAR: {
    categories: ["WAR", "MRD WAR"],
    // Surging Tempest, Nascent Chaos, Inner Release, Primal Rend Ready, Primal Ruination Ready, Burgeoning Fury,
    // Wrathful, Medicated
    statuses: [2677, 1897, 1177, 2624, 3834, 3833, 3901, 49],
  },
  DRK: {
    categories: ["DRK"],
    // Darkside, Dark Arts, Blood Weapon, Delirium, Scorn, Salted Earth, Medicated
    statuses: [751, 752, 742, 3836, 3837, 749, 49],
  },
};

JOBS.GNB = {
  categories: ["GNB"],
  // No Mercy, Ready to Break, Ready to Rip, Ready to Tear, Ready to Gouge, Ready to Blast, Ready to Raze,
  // Ready to Reign, Bloodfest, Medicated
  statuses: [1831, 3886, 1842, 1843, 1844, 2686, 3839, 3840, 5051, 49],
};

/** The main stats potions are read for. */
export const POTION_STATS = ["Strength"];
