import { ActionSpec, JobDef } from "../model";
import { MELEE_ROLE_ACTIONS, meleeStats } from "./roles";

/*
  Reaper at level 100.

  Every potency, cost and duration below is the tooltip's (../data/RPR.json); RPR.spec.ts and
  jobs.spec.ts compare them.
   - Soul Reaver and Executioner end with any weaponskill or spell but the ones they allow, and
     shut each other out.
   - Enshroud: Lemure Shroud and Void Shroud are gauges that hold something only while
     Enshrouded lasts. The reapings are weaponskills of 1.5 seconds, which speed does not
     shorten (the game data has 2.5 for them; their tooltip gives them a recast of their own).
     Communio ends Enshrouded.
   - Soul Slice has a recast of its own that speed does not shorten, as its tooltip says.
   - Arcane Circle is the Reaper's own here, so the party's is not offered a second time.
   - Soulsow is cast at once before the pull, and takes 5 seconds in a fight.
  Not from tooltips, and about right: Plentiful Harvest counts on all eight stacks of Immortal
  Sacrifice (a full party), six seconds after Arcane Circle, when Bloodsown Circle is over.
  Soul Gauge from enemies that die under Death's Design is not counted.
*/

const SOUL = "soul";
const SHROUD = "shroud";
const LEMURE = "lemure";
const VOID = "void";
const soul = (amount: number) => ({ resource: SOUL, amount });
const NOT_HOST = { status: "enshrouded", not: true };

/** Gibbet or Gallows: stronger from its side and after the other, which it readies in turn. */
const reaver = (id: number, potency: number, side: "flank" | "rear", own: string, other: string, needs: string): ActionSpec => ({
  id,
  potency,
  positional: { side, potency: potency + 60 },
  when: [{ status: own, potency: potency + 60, positional: potency + 120 }],
  requires: [{ status: needs }],
  consume: [needs],
  grant: [{ status: other }],
  gain: [{ resource: SHROUD, amount: 10 }],
});

/** A reaping under Enshroud: 1.5 seconds, a Lemure Shroud for a Void Shroud. */
const reaping = (spec: ActionSpec): ActionSpec => ({
  fixed: { global: 1.5 },
  requires: [{ status: "enshrouded" }],
  cost: [{ resource: LEMURE, amount: 1 }],
  gain: [{ resource: VOID, amount: 1 }],
  ...spec,
});

export const RPR: JobDef = {
  job: "RPR",
  mainStat: "Strength",
  role: "other",
  melee: true,
  jobMod: 115,
  trait: 1,
  autoAttack: { potency: 90, delay: 3.2 },
  speed: "sks",
  defaultStats: meleeStats(506),
  // The usual opener as the guides give it, written from memory and not from a chart: Soulsow and
  // Harpe before the pull, Arcane Circle and Gluttony after Soul Slice, Plentiful Harvest into
  // Enshroud, then Communio and Perfectio
  openers: [
    {
      prepull: [
        { a: 24387, at: -6 },
        { a: 24386, at: -1.7 },
      ],
      steps: [
        24378, -1, 24380, 24405, 24393, 36970, 36971, 24380, 24385, 24394, 24395, 36969, 24396, 24399, 24395, 24396, 24399, 24398,
        36973, 24390, 24382, 24378, 24373,
      ],
    },
  ],
  icons: "Reaper",
  roleIcons: "melee",
  resources: [
    { id: SOUL, name: { en: "Soul Gauge", de: "Seelenbalken", fr: "Jauge des âmes", ja: "ソウルゲージ", cn: "灵魂" }, max: 100, start: 0, step: 10 },
    { id: SHROUD, name: { en: "Shroud Gauge", de: "Schleierbalken", fr: "Jauge du linceul", ja: "シュラウドゲージ", cn: "魂衣" }, max: 100, start: 0, step: 10 },
    { id: LEMURE, name: { en: "Lemure Shroud", de: "Lemurenseelen", fr: "Âmes de lémure", ja: "レムールソウル", cn: "夜游魂" }, max: 5, start: 0, step: 1, needs: "enshrouded" },
    { id: VOID, name: { en: "Void Shroud", de: "Nichtsseelen", fr: "Âmes du néant", ja: "ヴォイドソウル", cn: "虚无魂" }, max: 5, start: 0, step: 1, needs: "enshrouded" },
  ],
  statuses: [
    { id: "deathsDesign", raw: 2586, duration: 30, maxDuration: 60, damage: 1.1, upkeep: true },
    { id: "soulReaver", raw: 2587, duration: 30, stacks: 1, endsOnGcd: true, group: "reaver" },
    { id: "executioner", raw: 3858, duration: 30, stacks: 2, endsOnGcd: true, group: "reaver" },
    { id: "enhancedGibbet", raw: 2588, duration: 60 },
    { id: "enhancedGallows", raw: 2589, duration: 60 },
    { id: "enshrouded", raw: 2593, duration: 30 },
    { id: "oblatio", raw: 3857, duration: 30 },
    { id: "enhancedVoid", raw: 2590, duration: 30 },
    { id: "enhancedCross", raw: 2591, duration: 30 },
    { id: "arcaneCircle", raw: 2599, duration: 20, damage: 1.03, party: "RPR.circle" },
    { id: "bloodsownCircle", raw: 2601, duration: 6 },
    { id: "immortalSacrifice", raw: 2592, duration: 30 },
    { id: "idealHost", raw: 3905, duration: 30 },
    { id: "perfectioOcculta", raw: 3859, duration: 30 },
    { id: "perfectioParata", raw: 3860, duration: 30 },
    { id: "soulsow", raw: 2594, duration: 0 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills and spells
    { id: 24373, potency: 420, gain: [soul(10)] }, // Slice
    { id: 24374, potency: 260, combo: { potency: 500, gain: [soul(10)] } }, // Waxing Slice
    { id: 24375, potency: 280, combo: { potency: 600, gain: [soul(10)] } }, // Infernal Slice
    { id: 24378, potency: 300, grant: [{ status: "deathsDesign" }] }, // Shadow of Death
    { id: 24380, potency: 520, fixedRecast: true, gain: [soul(50)] }, // Soul Slice
    reaver(24382, 500, "flank", "enhancedGibbet", "enhancedGallows", "soulReaver"), // Gibbet
    reaver(24383, 500, "rear", "enhancedGallows", "enhancedGibbet", "soulReaver"), // Gallows
    reaver(36970, 700, "flank", "enhancedGibbet", "enhancedGallows", "executioner"), // Executioner's Gibbet
    reaver(36971, 700, "rear", "enhancedGallows", "enhancedGibbet", "executioner"), // Executioner's Gallows
    {
      id: 24385, potency: 720, targets: 20, requires: [{ status: "immortalSacrifice" }, { status: "bloodsownCircle", not: true }],
      when: [{ status: "immortalSacrifice", potency: 1000 }], grant: [{ status: "idealHost" }, { status: "perfectioOcculta" }],
    }, // Plentiful Harvest
    { id: 24388, potency: 800, targets: 40, gain: [soul(10)], requires: [{ status: "soulsow" }], consume: ["soulsow"] }, // Harvest Moon
    // a ranged attack for when the enemy is out of reach: Fill does not add it
    { id: 24386, potency: 300, utility: true, gain: [soul(10)] }, // Harpe

    // ---- under Enshroud
    reaping({ id: 24395, potency: 580, when: [{ status: "enhancedVoid", potency: 640 }], grant: [{ status: "enhancedCross" }] }), // Void Reaping
    reaping({ id: 24396, potency: 580, when: [{ status: "enhancedCross", potency: 640 }], grant: [{ status: "enhancedVoid" }] }), // Cross Reaping
    {
      id: 24398, potency: 1100, targets: 20, requires: [{ status: "enshrouded" }], cost: [{ resource: LEMURE, amount: 1 }],
      consume: ["enshrouded", "perfectioOcculta"],
      grant: [{ status: "perfectioParata", whenStatus: "perfectioOcculta" }],
    }, // Communio
    { id: 36973, potency: 1300, targets: 20, requires: [{ status: "perfectioParata" }], consume: ["perfectioParata"] }, // Perfectio
    { id: 24399, potency: 280, cost: [{ resource: VOID, amount: 2 }] }, // Lemure's Slice
    { id: 36969, potency: 700, targets: 20, requires: [{ status: "enshrouded" }, { status: "oblatio" }], consume: ["oblatio"] }, // Sacrificium

    // ---- for several enemies
    { id: 24376, potency: 140, targets: "all", gain: [soul(10)] }, // Spinning Scythe
    { id: 24377, potency: 120, targets: "all", combo: { potency: 180, gain: [soul(10)] } }, // Nightmare Scythe
    { id: 24379, potency: 100, targets: "all", grant: [{ status: "deathsDesign" }] }, // Whorl of Death
    { id: 24381, potency: 180, targets: "all", fixedRecast: true, gain: [soul(50)] }, // Soul Scythe
    { id: 24384, potency: 200, targets: "all", requires: [{ status: "soulReaver" }], consume: ["soulReaver"], gain: [{ resource: SHROUD, amount: 10 }] }, // Guillotine
    { id: 36972, potency: 260, targets: "all", requires: [{ status: "executioner" }], consume: ["executioner"], gain: [{ resource: SHROUD, amount: 10 }] }, // Executioner's Guillotine
    reaping({ id: 24397, potency: 220, targets: "all" }), // Grim Reaping
    { id: 24392, potency: 140, targets: "all", cost: [soul(50)], requires: [NOT_HOST], grant: [{ status: "soulReaver" }] }, // Grim Swathe
    { id: 24400, potency: 100, targets: "all", cost: [{ resource: VOID, amount: 2 }] }, // Lemure's Scythe

    // ---- abilities that deal damage or feed it
    {
      id: 24389, potency: 340, cost: [soul(50)], grant: [{ status: "soulReaver" }],
      requires: [NOT_HOST, { status: "enhancedGibbet", not: true }, { status: "enhancedGallows", not: true }],
    }, // Blood Stalk
    { id: 24390, potency: 440, cost: [soul(50)], grant: [{ status: "soulReaver" }], requires: [{ status: "enhancedGibbet" }, NOT_HOST] }, // Unveiled Gibbet
    { id: 24391, potency: 440, cost: [soul(50)], grant: [{ status: "soulReaver" }], requires: [{ status: "enhancedGallows" }, NOT_HOST] }, // Unveiled Gallows
    { id: 24393, potency: 560, targets: 25, cost: [soul(50)], grant: [{ status: "executioner" }], requires: [NOT_HOST] }, // Gluttony
    {
      id: 24394, cost: [{ resource: SHROUD, amount: 50, freeWith: "idealHost" }], gain: [{ resource: LEMURE, amount: 5 }],
      grant: [{ status: "enshrouded" }, { status: "oblatio" }], requires: [NOT_HOST],
    }, // Enshroud
    { id: 24405, grant: [{ status: "arcaneCircle" }, { status: "bloodsownCircle" }, { status: "immortalSacrifice", delay: 6 }] }, // Arcane Circle

    // ---- the rest
    { id: 24387, utility: true, instantBefore: true, grant: [{ status: "soulsow" }] }, // Soulsow
    { id: 24401, utility: true }, // Hell's Ingress
    { id: 24402, utility: true }, // Hell's Egress
    { id: 24404, utility: true }, // Arcane Crest
    ...MELEE_ROLE_ACTIONS,
  ],
};
