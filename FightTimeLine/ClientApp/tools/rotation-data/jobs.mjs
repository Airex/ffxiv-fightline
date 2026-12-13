// What run.mjs reads for each job.
//  categories: the names of the ClassJobCategory rows of the job's own actions. A job that
//              starts as a class has two: its own and the one it shares with the class
//              ("PLD" and "GLA PLD").
//  statuses:   the Status rows the job's model in src/core/Rotation/jobs names.
export const JOBS = {
  DRK: {
    categories: ["DRK"],
    // Darkside, Dark Arts, Blood Weapon, Delirium, Scorn, Salted Earth, Medicated
    statuses: [751, 752, 742, 3836, 3837, 749, 49],
  },
};

/** The main stats potions are read for. */
export const POTION_STATS = ["Strength"];
