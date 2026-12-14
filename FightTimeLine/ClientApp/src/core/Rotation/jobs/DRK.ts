import { JobDef } from "../model";
import { CASTER_MP, TANK_ROLE_ACTIONS, tankStats } from "./roles";

/*
  Dark Knight at level 100.

  Every potency, cost and duration below is the tooltip's (../data/DRK.json); DRK.spec.ts
  compares them. What the tooltips leave out is from the community's sim work (xivgear.app):
   - MP: 600 from Syphon Strike's combo, Carve and Spit and each Blood Weapon stack; 200 from
     each Delirium weaponskill. Abyssal Drain is taken to give the same 600 as Carve and Spit,
     which it shares its recast with.
   - Living Shadow: the shadow's first hit comes 6.8 s after the use, the next ones 2.18 s apart
     (Abyssal Drain, Shadowstride without damage, Shadowbringer, Edge of Shadow, Bloodspiller,
     Disesteem). It does not get Darkside, and it counts strength its own way.
   - Salted Earth is on the ground: each of its ticks takes the buffs of that moment.
  From logs (FFLogs, 4 kills of The Tyrant, 28 casts, 2026-12): Salted Earth's status (749), which
  Salt and Darkness needs, comes 0.75 to 0.76 s after the cast and lasts 14.96 to 15.00 s. It is
  granted 0.76 s after the use for 15 s, so the patch ends 15.76 s after it. Its ticks start with
  it, 0.76 s after the use (`DotDef.delay`).
  The Blackest Night gives Dark Arts when its shield breaks. When that happens depends on the
  boss, so a step says whether it breaks, and Dark Arts then comes 2 s after the use.
*/

const MP = "mp";
const BLOOD = "blood";
const SHADOWSTRIDE = 36926;
/** Seconds from the use of Salted Earth to its status (see the header). */
const SALTED_EARTH_AFTER = 0.76;

/** The shadow's attacks, in seconds after Living Shadow. */
const SHADOW_FIRST = 6.8;
const SHADOW_GAP = 2.18;
const shadowHit = (n: number, potency: number, targets?: "all" | number) => ({
  delay: +(SHADOW_FIRST + n * SHADOW_GAP).toFixed(2),
  potency,
  targets,
});

export const DRK: JobDef = {
  job: "DRK",
  mainStat: "Strength",
  role: "tank",
  melee: true,
  jobMod: 105,
  trait: 1,
  autoAttack: { potency: 90, delay: 2.96 },
  speed: "sks",
  defaultStats: tankStats(462),
  // the opener most guides give: The Blackest Night and Unmend before the pull, then the burst
  openers: [
    {
      prepull: [{ a: 7393, at: -3 }, { a: 3624, at: -1 }, { a: -1, at: -0.3 }],
      steps: [
        16470, 3617, 16472, 3623, 3632, 7390, 36932, 3639, 16470, 36928, 25757, 16470, 36929, 3643, 16470, 36930,
        25757, 16470, 7392, 25755,
      ],
    },
  ],
  icons: "Dark Knight",
  roleIcons: "tank",
  // its strength is the player's without the job's own base, and its weapon has no job modifier
  pet: { mainStatOffset: -20, jobMod: 100 },
  resources: [
    {
      id: BLOOD,
      name: { en: "Blood Gauge", de: "Blutbalken", fr: "Jauge de sang", ja: "ブラックブラッド", cn: "暗血" },
      max: 100,
      start: 0,
      step: 10,
    },
    // MP as every caster has it (its id is "mp")
    CASTER_MP,
  ],
  statuses: [
    { id: "darkside", raw: 751, duration: 30, maxDuration: 60, damage: 1.1, upkeep: true },
    // lasts until it is spent
    { id: "darkArts", raw: 752, duration: 0 },
    { id: "bloodWeapon", raw: 742, duration: 15, stacks: 3, onGcd: [{ resource: BLOOD, amount: 10 }, { resource: MP, amount: 600 }] },
    { id: "delirium", raw: 3836, duration: 15, stacks: 3 },
    { id: "scorn", raw: 3837, duration: 30 },
    { id: "saltedEarth", raw: 749, duration: 15 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills and spells
    { id: 3617, potency: 300 }, // Hard Slash
    { id: 3623, potency: 240, combo: { potency: 380, gain: [{ resource: MP, amount: 600 }] } }, // Syphon Strike
    { id: 3632, potency: 260, combo: { potency: 480, gain: [{ resource: BLOOD, amount: 20 }] } }, // Souleater
    { id: 7392, potency: 600, cost: [{ resource: BLOOD, amount: 50 }] }, // Bloodspiller
    // the three Delirium weaponskills go by the stacks left, not by the combo
    {
      id: 36928, // Scarlet Delirium
      potency: 620,
      requires: [{ status: "delirium", stacks: 3 }],
      consume: ["delirium"],
      gain: [{ resource: MP, amount: 200 }],
      noCombo: true,
    },
    {
      id: 36929, // Comeuppance
      potency: 720,
      requires: [{ status: "delirium", stacks: 2 }],
      consume: ["delirium"],
      gain: [{ resource: MP, amount: 200 }],
      noCombo: true,
    },
    {
      id: 36930, // Torcleaver
      potency: 820,
      requires: [{ status: "delirium", stacks: 1 }],
      consume: ["delirium"],
      gain: [{ resource: MP, amount: 200 }],
      noCombo: true,
    },
    { id: 36932, potency: 1000, targets: 25, requires: [{ status: "scorn" }], consume: ["scorn"] }, // Disesteem
    { id: 3624, potency: 150, reduce: [{ action: SHADOWSTRIDE, seconds: 5 }] }, // Unmend
    { id: 3621, potency: 120, targets: "all" }, // Unleash
    {
      id: 16468, // Stalwart Soul
      potency: 120,
      targets: "all",
      combo: { potency: 160, gain: [{ resource: MP, amount: 600 }, { resource: BLOOD, amount: 20 }] },
    },
    { id: 7391, potency: 240, targets: "all", cost: [{ resource: BLOOD, amount: 50 }] }, // Quietus
    {
      id: 36931, // Impalement
      potency: 300,
      targets: "all",
      requires: [{ status: "delirium" }],
      consume: ["delirium"],
      gain: [{ resource: MP, amount: 200 }],
    },

    // ---- abilities that deal damage or feed it
    {
      id: 16470, // Edge of Shadow
      potency: 460,
      cost: [{ resource: MP, amount: 3000, freeWith: "darkArts" }],
      grant: [{ status: "darkside" }],
    },
    {
      id: 16469, // Flood of Shadow
      potency: 160,
      targets: "all",
      cost: [{ resource: MP, amount: 3000, freeWith: "darkArts" }],
      grant: [{ status: "darkside" }],
    },
    { id: 7390, grant: [{ status: "delirium" }, { status: "bloodWeapon" }] }, // Delirium
    {
      id: 16472, // Living Shadow
      grant: [{ status: "scorn" }],
      pet: true,
      hits: [
        shadowHit(0, 420, "all"), // Abyssal Drain
        shadowHit(2, 570, 25), // Shadowbringer
        shadowHit(3, 420), // Edge of Shadow
        shadowHit(4, 420), // Bloodspiller
        shadowHit(5, 620, 25), // Disesteem
      ],
    },
    { id: 25757, potency: 600, targets: 25, requires: [{ status: "darkside" }] }, // Shadowbringer
    { id: 3643, potency: 540, gain: [{ resource: MP, amount: 600 }] }, // Carve and Spit
    { id: 3641, potency: 240, targets: "all", gain: [{ resource: MP, amount: 600 }] }, // Abyssal Drain
    {
      id: 3639, // Salted Earth
      targets: "all",
      dot: { potency: 50, duration: 15, ground: true, delay: SALTED_EARTH_AFTER },
      // the patch is there a moment after the use, and its ticks with it (see the header)
      grant: [{ status: "saltedEarth", delay: SALTED_EARTH_AFTER }],
    },
    { id: 25755, potency: 500, targets: 25, requires: [{ status: "saltedEarth" }] }, // Salt and Darkness
    {
      id: 7393, // The Blackest Night
      cost: [{ resource: MP, amount: 3000 }],
      grant: [{ status: "darkArts", delay: 2, option: "breaks" }],
      options: [{ key: "breaks", label: "rotation.option.shieldBreaks", default: true }],
      utility: true,
    },

    // ---- the rest takes a weave slot and its own recast, nothing else
    { id: SHADOWSTRIDE, utility: true }, // Shadowstride
    { id: 36927, utility: true }, // Shadowed Vigil
    { id: 3634, utility: true }, // Dark Mind
    { id: 16471, utility: true }, // Dark Missionary
    { id: 25754, utility: true }, // Oblation
    { id: 3638, utility: true }, // Living Dead
    ...TANK_ROLE_ACTIONS,
  ],
};
