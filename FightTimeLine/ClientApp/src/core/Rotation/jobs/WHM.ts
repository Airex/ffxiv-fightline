import { ActionSpec, Cost, JobDef } from "../model";
import { HEALER_MP, HEALER_ROLE_ACTIONS, healerStats, LUCID_DREAMING, SWIFTCAST } from "./roles";

/*
  White Mage at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/WHM.json, with the
  traits of level 100); WHM.spec.ts and jobs.spec.ts compare them. MP costs are the game data's
  (`mp`), as tooltips do not give them.
   - Damage only. Every heal, shield and mitigation is on the bar as `utility`: it takes its global
     cooldown or its weave slot, its MP and its recast, and nothing else. No healing is counted.
   - Glare III is the filler, cast for 1.5 s. Dia deals its hit and damage over time for 30 s, shown
     on the target by the status Dia (`upkeep`). The job keeps it up all fight by casting it again
     (`dot.kept`): Fill casts it again when it would otherwise lapse, every 30 s, never earlier (the
     charts' early refresh at the end of the potion is moved there by hand).
   - Presence of Mind shortens the cast and the global cooldown of spells by 20% for 15 s (`haste`)
     and grants three stacks of Sacred Sight, each one Glare IV.
   - The Lily gauge (the Healing Gauge's Lilies) fills by one every 20 s, on a clock from the pull
     (`regen`). Afflatus Solace and Afflatus Rapture each cost a Lily and nourish the Blood Lily by
     one; with three it is in full bloom, for Afflatus Misery. Fill casts Afflatus Rapture between
     bursts, a Lily kept back, and Afflatus Solace never (`feeders`, the first that is due): to a
     search alone each is worth a little less than a Glare III, though three of them and the
     Afflatus Misery they feed deal what four Glare III do.
   - Assize restores 500 MP ("5% of maximum MP"). Thin Air makes the next action that costs MP cost
     none, and is spent by it (`freeWith` on every MP cost of the job, Esuna and Repose among them).
   - Temperance grants Divine Grace, which Divine Caress needs and spends.
   - Holy III is on the bar: on one enemy the search leaves it out as Glare III's weaker twin.
   - Fill: Dia by the rule for damage over time that is kept up, Afflatus Rapture by the rule for
     feeders (both by their rule only), Afflatus Misery as soon as the Blood Lily blooms (`onRecast`:
     held, it lands anywhere and Lilies are lost meanwhile; to put it under the party's buffs a
     player moves it by hand), Glare IV, Assize and Presence of Mind by their own worth, and Lucid
     Dreaming whenever it is ready, every 60 s, as healers do (`refill` below 10,000 MP: by MP it
     would come about every 75 s, and a loop's place for it would move from pass to pass). Swiftcast
     is left out: no spell of a White Mage casts as long as its global cooldown. Thin Air, the heals
     and the role actions are left to the player.
   - The openers are The Balance's two charts for patch 7.4, "Early DoT Refresh Opener" and "Double
     Misery Opener", as they are drawn.
  Not from tooltips:
   1. The fight starts with three Lilies and the Blood Lily in full bloom: the official job guide's
      adjustments for patch 7.4 ("granting full stacks at the beginning of duties") and The Balance's
      7.4 charts, whose Double Misery opener spends three Lilies before 20 s. xivgear.app's sim starts
      with the Blood Lily only; not followed.
   2. The Lily clock runs from the pull whatever the gauge holds; in the game it stands still while
      the gauge is full. A Lily that comes to a full gauge is not reported as lost (`noWaste`).
   3. MP comes back at 200 every 3 s (piety is not counted) and Lucid Dreaming gives 550 a tick: the
      community's figures (xivgear.app). MP that comes to a full gauge is not reported as lost
      (`HEALER_MP`): a healer's spare MP is for healing, which is not counted.
   4. Thin Air is spent only by an action that has an MP cost. Unverified.
   5. Default stats: see `healerStats` in roles.ts.
   6. The prepull times are the chart's: Glare III at -2.3 s so that it lands at the pull; the potion
      at -0.7 s, between that cast's end and the first global cooldown.
   7. Freecure (Cure's 15% chance of a free Cure II) is not modelled.
  Not listed: what traits replaced at level 100 (Stone to Stone IV, Glare, Aero, Aero II, Holy,
  Medica II), and the three other rows named Liturgy of the Bell (25863, 25864, 28509: the game's own
  for the bell going off).
*/

const MP = "mp";
const LILY = "lily";
const BLOOD_LILY = "bloodLily";
const GLARE_III = 25859;
const DIA = 16532;
const GLARE_IV = 37009;
const ASSIZE = 3571;
const MISERY = 16535;
const RAPTURE = 16534;
const PRESENCE_OF_MIND = 136;
const LUCID = 7562;

/** What it costs in MP, as the game data has it: Thin Air pays instead, and is spent. */
const mp = (amount: number): Cost => ({ resource: MP, amount, freeWith: "thinAir" });
/** A spell that costs a Lily and nourishes the Blood Lily: Afflatus Solace and Afflatus Rapture. */
const afflatus = (id: number): ActionSpec => ({ id, cost: [{ resource: LILY, amount: 1 }], gain: [{ resource: BLOOD_LILY, amount: 1 }] });

export const WHM: JobDef = {
  job: "WHM",
  mainStat: "Mind",
  role: "other",
  melee: false,
  jobMod: 115,
  // Maim and Mend II
  trait: 1.3,
  // no auto-attacks in a rotation, as the casters
  autoAttack: { potency: 0, delay: 3 },
  speed: "sps",
  defaultStats: healerStats(506),
  openers: [
    {
      // The Balance's "Early DoT Refresh Opener" of patch 7.4: Glare III before the pull, the potion
      // after it, Presence of Mind after two Glare III, its three Glare IV around Assize and Afflatus
      // Misery, then Glare III to the second Dia
      name: "Early DoT Refresh Opener",
      prepull: [{ a: GLARE_III, at: -2.3 }, { a: -1, at: -0.7 }],
      steps: [DIA, GLARE_III, GLARE_III, PRESENCE_OF_MIND, GLARE_IV, ASSIZE, MISERY, GLARE_IV, GLARE_IV, ...Array(5).fill(GLARE_III), DIA],
    },
    {
      // The Balance's "Double Misery Opener" of patch 7.4: the same start, then three Afflatus
      // Raptures with the three Lilies of the pull for a second Afflatus Misery
      name: "Double Misery Opener",
      prepull: [{ a: GLARE_III, at: -2.3 }, { a: -1, at: -0.7 }],
      steps: [DIA, GLARE_III, GLARE_III, PRESENCE_OF_MIND, GLARE_IV, ASSIZE, MISERY, GLARE_IV, GLARE_IV, RAPTURE, RAPTURE, RAPTURE, MISERY, GLARE_III, DIA],
    },
  ],
  icons: "White Mage",
  roleIcons: "healer",
  // Lucid Dreaming whenever it is ready, every 60 s: a healer's MP is not run down to a line
  refill: { id: LUCID, resource: MP, below: 10000 },
  // Afflatus Misery as soon as the Blood Lily blooms, never held
  onRecast: [MISERY],
  // Afflatus Solace is the same for damage: listed after Rapture so that Fill never picks it by its worth
  feeders: [{ id: RAPTURE, keep: 1 }, { id: 16531, keep: 1 }],
  precast: [{ a: GLARE_III, at: -2.3 }],
  resources: [
    HEALER_MP,
    {
      id: LILY, name: { en: "Lily", de: "Lilie", fr: "Lys", ja: "ヒーリングリリー", cn: "治疗百合" },
      max: 3, start: 3, step: 1, regen: { every: 20, amount: 1, before: 0 }, noWaste: true,
    },
    { id: BLOOD_LILY, name: { en: "Blood Lily", de: "Blutlilie", fr: "Lys de sang", ja: "ブラッドリリー", cn: "血百合" }, max: 3, start: 3, step: 1 },
  ],
  statuses: [
    { id: "medicated", raw: 49, duration: 30, potion: true },
    SWIFTCAST,
    LUCID_DREAMING,
    { id: "presenceOfMind", raw: 157, duration: 15, haste: 20 },
    { id: "sacredSight", raw: 3879, duration: 30, stacks: 3 },
    // on the target: the status of Dia's damage over time
    { id: "dia", raw: 1871, duration: 30, upkeep: true },
    { id: "thinAir", raw: 1217, duration: 12 },
    { id: "divineGrace", raw: 3881, duration: 30 },
  ],
  actions: [
    // ---- spells that deal damage or feed it
    { id: GLARE_III, potency: 350, cost: [mp(400)] }, // Glare III
    { id: DIA, potency: 85, dot: { potency: 85, duration: 30, status: "dia", kept: true }, cost: [mp(400)] }, // Dia
    { id: GLARE_IV, potency: 640, targets: 40, requires: [{ status: "sacredSight" }], consume: ["sacredSight"] }, // Glare IV
    { id: 25860, potency: 150, targets: "all", cost: [mp(400)] }, // Holy III
    { id: MISERY, potency: 1400, targets: 50, cost: [{ resource: BLOOD_LILY, amount: 3 }] }, // Afflatus Misery
    afflatus(RAPTURE), // Afflatus Rapture
    afflatus(16531), // Afflatus Solace

    // ---- abilities that deal damage or feed it
    { id: ASSIZE, potency: 400, targets: "all", gain: [{ resource: MP, amount: 500 }] }, // Assize
    { id: PRESENCE_OF_MIND, grant: [{ status: "presenceOfMind" }, { status: "sacredSight" }] }, // Presence of Mind

    // ---- the rest: no damage
    { id: 7430, utility: true, grant: [{ status: "thinAir" }] }, // Thin Air
    { id: 120, utility: true, cost: [mp(400)] }, // Cure
    { id: 135, utility: true, cost: [mp(1000)] }, // Cure II
    { id: 131, utility: true, cost: [mp(1500)] }, // Cure III
    { id: 124, utility: true, cost: [mp(900)] }, // Medica
    { id: 37010, utility: true, cost: [mp(1000)] }, // Medica III
    { id: 137, utility: true, cost: [mp(400)] }, // Regen
    { id: 125, utility: true, cost: [mp(2400)] }, // Raise
    { id: 140, utility: true }, // Benediction
    { id: 3569, utility: true }, // Asylum
    { id: 3570, utility: true }, // Tetragrammaton
    { id: 7432, utility: true }, // Divine Benison
    { id: 7433, utility: true }, // Plenary Indulgence
    { id: 25861, utility: true }, // Aquaveil
    { id: 25862, utility: true }, // Liturgy of the Bell
    { id: 37008, utility: true }, // Aetherial Shift
    { id: 16536, utility: true, grant: [{ status: "divineGrace" }] }, // Temperance
    { id: 37011, utility: true, requires: [{ status: "divineGrace" }], consume: ["divineGrace"] }, // Divine Caress
    // the role actions; Esuna's and Repose's MP can be paid by Thin Air too
    ...HEALER_ROLE_ACTIONS.map((spec) => (spec.cost ? { ...spec, cost: spec.cost.map((c) => (c.resource === MP ? mp(c.amount) : c)) } : spec)),
  ],
};
