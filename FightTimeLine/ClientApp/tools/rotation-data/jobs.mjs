// What run.mjs reads for each job.
//  categories: the names of the ClassJobCategory rows of the job's own actions. A job that
//              starts as a class has two: its own and the one it shares with the class
//              ("PLD" and "GLA PLD").
//  statuses:   the Status rows the job's model in src/core/Rotation/jobs names.
export const JOBS = {
  PLD: {
    categories: ["PLD", "GLA PLD"],
    // Fight or Flight, Requiescat, Confiteor Ready, Goring Blade Ready, Atonement Ready, Supplication Ready,
    // Sepulchre Ready, Divine Might, Blade of Honor Ready, Circle of Scorn (on the target), Medicated
    statuses: [76, 1368, 3019, 3847, 1902, 3827, 3828, 2673, 3831, 248, 49],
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
  // Ready to Reign, Bloodfest, Sonic Break and Bow Shock (on the target), Medicated
  statuses: [1831, 3886, 1842, 1843, 1844, 2686, 3839, 3840, 5051, 1837, 1838, 49],
};

JOBS.DRG = {
  categories: ["DRG", "LNC DRG"],
  // Power Surge, Lance Charge, Battle Litany, Life of the Dragon, Life Surge, Dive Ready, Dragon's Flight,
  // Nastrond Ready, Starcross Ready, Draconian Fire, Enhanced Piercing Talon, Chaotic Spring (on the target), Medicated
  statuses: [2720, 1864, 786, 3177, 116, 1243, 3845, 3844, 3846, 1863, 1870, 2719, 49],
};
// the other melee DPS: their statuses are filled in as each job's model is written
JOBS.MNK = {
  categories: ["MNK", "PGL MNK"],
  // Opo-opo Form, Raptor Form, Coeurl Form, Formless Fist, Perfect Balance, Riddle of Fire, Fire's Rumination,
  // Riddle of Wind, Wind's Rumination, Brotherhood, Medicated
  statuses: [107, 108, 109, 2513, 110, 1181, 3843, 2687, 3842, 1185, 49],
};
JOBS.NIN = {
  categories: ["NIN", "ROG NIN"],
  // Shadow Walker, Kassatsu, Ten Chi Jin, Tenri Jindo Ready, Higi, Meisui, Bunshin, Phantom Kamaitachi Ready,
  // Raiju Ready, Kunai's Bane, Dokumori, Doton, Medicated
  statuses: [3848, 497, 1186, 3851, 3850, 2689, 1954, 2723, 2690, 3906, 3849, 501, 49],
};
JOBS.SAM = {
  categories: ["SAM"],
  // Fugetsu, Fuka, Meikyo Shisui, Tendo, Tsubame-gaeshi Ready, Ogi Namikiri Ready, Zanshin Ready, Enhanced Enpi,
  // Higanbana (on the target), Medicated
  statuses: [1298, 1299, 1233, 3856, 3852, 2959, 3855, 1236, 1228, 49],
};
JOBS.RPR = {
  categories: ["RPR"],
  // Death's Design, Soul Reaver, Executioner, Enhanced Gibbet, Enhanced Gallows, Enshrouded, Oblatio,
  // Enhanced Void Reaping, Enhanced Cross Reaping, Arcane Circle, Bloodsown Circle, Immortal Sacrifice, Ideal Host,
  // Perfectio Occulta, Perfectio Parata, Soulsow, Medicated
  statuses: [2586, 2587, 3858, 2588, 2589, 2593, 3857, 2590, 2591, 2599, 2601, 2592, 3905, 3859, 3860, 2594, 49],
};
JOBS.VPR = {
  categories: ["VPR"],
  // Honed Steel, Honed Reavers, Hunter's Instinct, Swiftscaled, Flankstung Venom, Flanksbane Venom, Hindstung Venom,
  // Hindsbane Venom, Grimhunter's Venom, Grimskin's Venom, Hunter's Venom, Swiftskin's Venom, Fellhunter's Venom,
  // Fellskin's Venom, Poised for Twinfang, Poised for Twinblood, Ready to Reawaken, Reawakened, Medicated
  statuses: [3672, 3772, 3668, 3669, 3645, 3646, 3647, 3648, 3649, 3650, 3657, 3658, 3659, 3660, 3665, 3666, 3671, 3670, 49],
};

// the ranged physical DPS: their statuses are filled in as each job's model is written
JOBS.BRD = {
  categories: ["BRD", "ARC BRD"],
  // the Wanderer's Minuet, Mage's Ballad, Army's Paeon, Raging Strikes, Battle Voice, Radiant Finale, Radiant Encore Ready,
  // Barrage, Resonant Arrow Ready, Hawk's Eye, Blast Arrow Ready, Army's Muse, Army's Ethos, Caustic Bite, Stormbite, Medicated
  statuses: [2216, 2217, 2218, 125, 141, 2964, 3863, 128, 3862, 3861, 2692, 1932, 1933, 1200, 1201, 49],
};
JOBS.MCH = {
  categories: ["MCH"],
  // Reassembled, Overheated, Hypercharged, Full Metal Machinist, Excavator Ready, Wildfire, Bioblaster (on the target), Medicated
  statuses: [851, 2688, 3864, 3866, 3865, 861, 1866, 49],
};
JOBS.DNC = {
  categories: ["DNC"],
  // Silken Symmetry, Silken Flow, Flourishing Symmetry, Flourishing Flow, Threefold Fan Dance, Fourfold Fan Dance,
  // Standard Step, Technical Step, Standard Finish, Technical Finish, Devilment, Esprit, Flourishing Finish,
  // Dance of the Dawn Ready, Last Dance Ready, Finishing Move Ready, Flourishing Starfall, Medicated
  statuses: [2693, 2694, 3017, 3018, 1820, 2699, 1818, 1819, 1821, 1822, 1825, 1847, 2698, 3869, 3867, 3868, 2700, 49],
};

// the casters: their statuses are filled in as each job's model is written
JOBS.BLM = {
  categories: ["BLM", "THM BLM"],
  // Astral Fire, Umbral Ice, Enochian, Thunderhead, Firestarter, High Thunder (on the target), Swiftcast, Triplecast,
  // Circle of Power (Ley Lines), Lucid Dreaming, High Thunder II's (on the target; the game names it High Thunder too), Medicated.
  // The Paradox marker has no row of its own (3223 is the PvP one).
  statuses: [173, 176, 868, 3870, 165, 3871, 167, 1211, 738, 1204, 3872, 49],
};
JOBS.SMN = {
  categories: ["SMN", "ACN SMN", "ACN SMN SCH"],
  // Swiftcast, Lucid Dreaming, Ifrit's Favor, Titan's Favor, Garuda's Favor, Crimson Strike Ready, Further Ruin,
  // Ruby's Glimmer, Refulgent Lux, Searing Light, Slipstream, Medicated
  statuses: [167, 1204, 2724, 2853, 2725, 4403, 2701, 3873, 3874, 2703, 2706, 49],
};
JOBS.RDM = {
  categories: ["RDM"],
  // Acceleration, Dualcast, Swiftcast, Medicated, Lucid Dreaming, Verfire Ready, Verstone Ready, Grand Impact Ready,
  // Thorned Flourish, Prefulgence Ready, Magicked Swordplay, Embolden (the Red Mage's own: magic damage)
  statuses: [1238, 1249, 167, 49, 1204, 1234, 1235, 3877, 3876, 3878, 3875, 1239],
};
JOBS.PCT = {
  categories: ["PCT"],
  // Swiftcast, Lucid Dreaming, Aetherhues, Aetherhues II, Subtractive Palette, Monochrome Tones, Subtractive Spectrum,
  // Hammer Time, Starstruck, Rainbow Bright, Hyperphantasia, Starry Muse, Medicated
  statuses: [167, 1204, 3675, 3676, 3674, 3691, 3690, 3680, 3681, 3679, 3688, 3685, 49],
};

// the healers: their statuses are filled in as each job's model is written
JOBS.WHM = {
  categories: ["WHM", "CNJ WHM"],
  // Medicated, Swiftcast, Lucid Dreaming, Presence of Mind, Sacred Sight, Dia (on the target), Thin Air, Divine Grace
  statuses: [49, 167, 1204, 157, 3879, 1871, 1217, 3881],
};
JOBS.SCH = {
  categories: ["SCH", "ACN SMN SCH"],
  // Medicated, Swiftcast, Lucid Dreaming, Chain Stratagem (on the target), Impact Imminent, Biolysis (on the target),
  // Dissipation, Recitation, Seraphism, Baneful Impaction (on the target)
  statuses: [49, 167, 1204, 1221, 3882, 1895, 791, 1896, 3884, 3883],
};
JOBS.AST = {
  categories: ["AST"],
  // Medicated, Swiftcast, Lucid Dreaming, Lightspeed, Divination, Divining, Combust III (on the target), Earthly
  // Dominance, Giant Dominance, The Balance, The Spear, Suntouched, Neutral Sect, Macrocosmos
  statuses: [49, 167, 1204, 841, 1878, 3893, 1881, 1224, 1248, 3887, 3889, 3895, 1892, 2718],
};
JOBS.SGE = {
  categories: ["SGE"],
  // Medicated, Swiftcast, Lucid Dreaming, Eukrasia, Eukrasian Dosis III (on the target), Eukrasian Dyskrasia (on the target)
  statuses: [49, 167, 1204, 2606, 2616, 3897],
};

// The status each buff of PARTY_BUFFS (src/core/Rotation/partyBuffs.ts) puts on the player, or on the target:
// Divination, Chain Stratagem, Battle Litany, Brotherhood, Dokumori, Arcane Circle, Battle Voice, Radiant Finale,
// Technical Finish, Embolden (the party's copy: 1239 is the Red Mage's own), Searing Light, Starry Muse,
// Standard Finish (the partner's copy: 1821 is the dancer's own), Devilment, The Balance, The Spear
export const PARTY_STATUSES = [1878, 1221, 786, 1185, 3849, 2599, 141, 2964, 1822, 1297, 2703, 3685, 2105, 1825, 3887, 3889];

/** The main stats potions are read for. */
export const POTION_STATS = ["Strength", "Dexterity", "Intelligence", "Mind"];
