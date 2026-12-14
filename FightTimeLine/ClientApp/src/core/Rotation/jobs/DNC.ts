import { ActionSpec, Gain, JobDef } from "../model";
import { RANGED_ROLE_ACTIONS, rangedStats } from "./roles";

/*
  Dancer at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/DNC.json, with the
  traits of level 100); DNC.spec.ts and jobs.spec.ts compare them.
   - A dance is one step with all its steps in it: Standard Step and its two steps, Technical
     Step and its four. A dance with fewer steps is not modelled. While its status is up only its
     finish, the utility actions (the role actions among them) and the potion can be used. The
     finish the game swaps in after full steps is the one here: Double Standard Finish (850, 5%)
     and Quadruple Technical Finish (1,300, 5%). Each dance's status has the steps done as its
     stacks, and the finish deals the potency of the tooltip for them.
   - Standard Finish and Finishing Move grant Standard Finish, Esprit and Last Dance Ready;
     Finishing Move needs Finishing Move Ready, is shown in Standard Step's place, and shares its
     recast. Quadruple Technical Finish grants Technical Finish, Esprit, Flourishing Finish (for
     Tillana) and Dance of the Dawn Ready.
   - Under Esprit the Dancer's own Cascade, Fountain, Windmill and Bladeshower add 5 Esprit, and
     Reverse Cascade, Fountainfall, Rising Windmill and Bloodshower 10 (the Esprit and Enhanced
     Esprit traits). Tillana adds 50 whatever is up. Saber Dance takes 50; Dance of the Dawn, shown
     in its place under Dance of the Dawn Ready, takes 50 too.
   - Flourish can only be used in combat.
  Random procs are whole procs at their average rate: each chance adds to a hidden counter, and
  the effect happens when it reaches 1. Silken Symmetry on every second Cascade or Windmill,
  Silken Flow on every second comboed Fountain or Bladeshower, a feather on every second Reverse
  Cascade, Fountainfall, Rising Windmill or Bloodshower, Threefold Fan Dance on every second Fan
  Dance or Fan Dance II. A proc that comes while its status is up only grants it again.
  Not from tooltips:
   - The timings of the dances, from xivgear.app's Dancer sim, which speed does not shorten:
     Standard Step and Technical Step 1.5 s, each step 1.0 s (a Standard Step of 3.5 s, a
     Technical Step of 5.5 s), each finish 1.5 s. Tillana takes 2.5 s that speed does not shorten,
     as xivgear has it. Finishing Move takes an ordinary global cooldown of 2.5 s (xivgear).
   - Esprit from the party: 10 Esprit every 6.25 s on average while Esprit is up (a 40% chance
     every 2.5 s, as a proc at its average rate), 1.6 a second, 192 in two minutes. Not checked:
     derived from xivgear.app's Dancer sim, which counts 420 Esprit spent in two minutes ("taken
     from the calcs done in the gearset picking some random comp"), less what this model's own
     weaponskills and Tillana make of xivgear's counts of them at a 2.50 s global cooldown (about
     227). The game has two Esprit statuses (from Standard Finish, fed by the dance partner, and
     from Technical Finish, fed by the whole party for 20 s); here it is one, of 60 s, the
     duration of Standard Finish, which is always up when Technical Finish comes.
   - When both Symmetries (or both Flows) are up, Reverse Cascade (or Fountainfall) spends the
     Silken one first (the planning session's assumption; no tooltip says which is spent).
   - The auto-attack's potency, 90: xivgear.app's job data gives the Dancer the melee jobs'
     (MELEE_AUTO_POTENCY, "and DNC for some reason"), not the other ranged jobs' 80. The war
     quoits' delay, 3.12, is the weapons'.
   - Fill uses Devilment only in the weave right after Quadruple Technical Finish, as the chart
     has it, and Technical Step, Standard Step and Finishing Move as soon as their recasts allow:
     held, the 30 s recast drifts and a loop loses a dance a pass.
  What the dance partner gains is not counted in the Dancer's damage. The steps themselves
  (Emboite, Entrechat, Jete, Pirouette), the finishes with fewer steps and the lower levels'
  actions are not listed.
*/

const ESPRIT = "esprit";
const FEATHERS = "feathers";
const STANDARD_STEP = 15997;
const TECHNICAL_STEP = 15998;
const STANDARD_FINISH = 16192;
const TECHNICAL_FINISH = 16196;
const FINISHING_MOVE = 36984;
const DEVILMENT = 16011;
const POTION_STEP = -1;

/** What a weaponskill adds to the Esprit Gauge under Esprit. */
const esprit = (amount: number): Gain => ({ resource: ESPRIT, amount, whenStatus: ESPRIT });
/** A feather at a 50% chance: one counter for all four weaponskills that give one. */
const feather: Gain = { resource: FEATHERS, amount: 1, chance: 0.5 };
/** Reverse Cascade and Rising Windmill: either Symmetry, Silken spent first. */
const symmetry = (spec: ActionSpec): ActionSpec => ({
  ...spec,
  requires: [{ any: ["silkenSymmetry", "flourishingSymmetry"] }],
  when: [{ status: "silkenSymmetry" }, { status: "flourishingSymmetry" }],
  gain: [esprit(10), feather],
});
/** Fountainfall and Bloodshower: either Flow, Silken spent first. */
const flow = (spec: ActionSpec): ActionSpec => ({
  ...spec,
  requires: [{ any: ["silkenFlow", "flourishingFlow"] }],
  when: [{ status: "silkenFlow" }, { status: "flourishingFlow" }],
  gain: [esprit(10), feather],
});

export const DNC: JobDef = {
  job: "DNC",
  mainStat: "Dexterity",
  role: "other",
  melee: false,
  jobMod: 115,
  trait: 1.2,
  autoAttack: { potency: 90, delay: 3.12 },
  speed: "sks",
  defaultStats: rangedStats(506),
  // The Balance's Dancer opener of Dawntrail 7.0, as its chart has it, without its "Priority GCD"s.
  // Its "Saber / Starfall Dance" is Starfall Dance here: Flourishing Starfall from Devilment lasts
  // 20 s, and Saber Dance needs 50 Esprit the opener may not have then.
  openers: [
    {
      prepull: [
        { a: 16006, at: -16 },
        { a: STANDARD_STEP, at: -15 },
        { a: 7557, at: -5 },
        { a: POTION_STEP, at: -1 },
      ],
      steps: [STANDARD_FINISH, TECHNICAL_STEP, TECHNICAL_FINISH, DEVILMENT, 25790, 16013, 36985, 25791, 36983, 16009, FINISHING_MOVE, 25792],
    },
  ],
  // Devilment in the weave right after Quadruple Technical Finish
  burst: { ids: [DEVILMENT], within: 1.5, after: TECHNICAL_FINISH },
  // the dances and Finishing Move as soon as their recasts allow, Technical Step first
  onRecast: [TECHNICAL_STEP, STANDARD_STEP, FINISHING_MOVE],
  icons: "Dancer",
  roleIcons: "prange",
  resources: [
    {
      id: ESPRIT,
      name: { en: "Esprit Gauge", de: "Tanzfieber", fr: "Jauge de fascination", ja: "エスプリ", cn: "伶俐" },
      max: 100,
      start: 0,
      step: 10,
      // the party fills it too: Fill counts no more of it as held than one Saber Dance takes
      heldUpTo: 50,
    },
    {
      id: FEATHERS,
      name: { en: "Fourfold Feathers", de: "Plume Burlesque", fr: "Plume onirique", ja: "幻扇", cn: "幻扇" },
      max: 4,
      start: 0,
      step: 1,
    },
  ],
  statuses: [
    { id: "silkenSymmetry", raw: 2693, duration: 30 },
    { id: "silkenFlow", raw: 2694, duration: 30 },
    { id: "flourishingSymmetry", raw: 3017, duration: 30 },
    { id: "flourishingFlow", raw: 3018, duration: 30 },
    { id: "threefoldFanDance", raw: 1820, duration: 30 },
    { id: "fourfoldFanDance", raw: 2699, duration: 30 },
    // dancing: its stacks are the steps done, all of them
    { id: "standardStep", raw: 1818, duration: 15, stacks: 2, strength: true, exclusive: true, allowsUtility: true },
    { id: "technicalStep", raw: 1819, duration: 15, stacks: 4, strength: true, exclusive: true, allowsUtility: true },
    { id: "standardFinish", raw: 1821, duration: 60, damage: 1.05, party: "DNC.standard" },
    { id: "technicalFinish", raw: 1822, duration: 20, damage: 1.05, party: "DNC.technical" },
    { id: "devilment", raw: 1825, duration: 20, critical: 0.2, directHit: 0.2, party: "DNC.devilment" },
    // the party's weaponskills and spells: 10 Esprit every 6.25 s on average (see above)
    { id: ESPRIT, raw: 1847, duration: 60, tick: { every: 2.5, chance: 0.4, proc: "partyEsprit", gain: [{ resource: ESPRIT, amount: 10 }] } },
    { id: "flourishingFinish", raw: 2698, duration: 30 },
    { id: "danceOfTheDawnReady", raw: 3869, duration: 30 },
    { id: "lastDanceReady", raw: 3867, duration: 30 },
    { id: "finishingMoveReady", raw: 3868, duration: 30 },
    { id: "flourishingStarfall", raw: 2700, duration: 20 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills
    { id: 15989, potency: 220, gain: [esprit(5)], grant: [{ status: "silkenSymmetry", chance: 0.5 }] }, // Cascade
    { id: 15990, potency: 120, gain: [esprit(5)], combo: { potency: 280, grant: [{ status: "silkenFlow", chance: 0.5 }] } }, // Fountain
    symmetry({ id: 15991, potency: 280 }), // Reverse Cascade
    flow({ id: 15992, potency: 340 }), // Fountainfall
    { id: 16005, potency: 540, targets: 60, requires: [{ status: "danceOfTheDawnReady", not: true }], cost: [{ resource: ESPRIT, amount: 50 }] }, // Saber Dance
    {
      id: 36985, potency: 1000, targets: 60, requires: [{ status: "danceOfTheDawnReady" }], consume: ["danceOfTheDawnReady"],
      cost: [{ resource: ESPRIT, amount: 50 }],
    }, // Dance of the Dawn
    // (its 2.5 s are not shortened by speed: xivgear)
    { id: 25790, potency: 600, targets: 60, fixed: { global: 2.5 }, requires: [{ status: "flourishingFinish" }], consume: ["flourishingFinish"], gain: [{ resource: ESPRIT, amount: 50 }] }, // Tillana
    { id: 36983, potency: 540, targets: 60, requires: [{ status: "lastDanceReady" }], consume: ["lastDanceReady"] }, // Last Dance
    { id: 25792, potency: 600, targets: 75, critical: true, direct: true, requires: [{ status: "flourishingStarfall" }], consume: ["flourishingStarfall"] }, // Starfall Dance

    // ---- the dances, each one step with its steps, and their finishes
    {
      id: STANDARD_STEP, recastOf: STANDARD_STEP, fixed: { global: 3.5 },
      requires: [{ status: "finishingMoveReady", not: true }], grant: [{ status: "standardStep" }],
    }, // Standard Step
    {
      id: STANDARD_FINISH, icon: "Standard Finish", targets: 60, fixed: { global: 1.5 },
      requires: [{ status: "standardStep" }], consume: ["standardStep"], potencyBy: { status: "standardStep", potency: [540, 850] },
      grant: [{ status: "standardFinish" }, { status: ESPRIT }, { status: "lastDanceReady" }],
    }, // Double Standard Finish
    {
      id: FINISHING_MOVE, potency: 850, targets: 60, requires: [{ status: "finishingMoveReady" }], consume: ["finishingMoveReady"],
      grant: [{ status: "standardFinish" }, { status: ESPRIT }, { status: "lastDanceReady" }],
    }, // Finishing Move
    { id: TECHNICAL_STEP, recastOf: TECHNICAL_STEP, fixed: { global: 5.5 }, grant: [{ status: "technicalStep" }] }, // Technical Step
    {
      id: TECHNICAL_FINISH, icon: "Technical Finish", targets: 60, fixed: { global: 1.5 },
      requires: [{ status: "technicalStep" }], consume: ["technicalStep"], potencyBy: { status: "technicalStep", potency: [540, 720, 900, 1300] },
      grant: [{ status: "technicalFinish" }, { status: ESPRIT }, { status: "flourishingFinish" }, { status: "danceOfTheDawnReady" }],
    }, // Quadruple Technical Finish

    // ---- for several enemies
    { id: 15993, potency: 120, targets: "all", gain: [esprit(5)], grant: [{ status: "silkenSymmetry", chance: 0.5 }] }, // Windmill
    { id: 15994, potency: 100, targets: "all", gain: [esprit(5)], combo: { potency: 160, grant: [{ status: "silkenFlow", chance: 0.5 }] } }, // Bladeshower
    symmetry({ id: 15995, potency: 160, targets: "all" }), // Rising Windmill
    flow({ id: 15996, potency: 200, targets: "all" }), // Bloodshower

    // ---- abilities that deal damage or feed it
    { id: 16007, potency: 180, cost: [{ resource: FEATHERS, amount: 1 }], grant: [{ status: "threefoldFanDance", chance: 0.5 }] }, // Fan Dance
    { id: 16008, potency: 100, targets: "all", cost: [{ resource: FEATHERS, amount: 1 }], grant: [{ status: "threefoldFanDance", chance: 0.5 }] }, // Fan Dance II
    { id: 16009, potency: 220, targets: 60, requires: [{ status: "threefoldFanDance" }], consume: ["threefoldFanDance"] }, // Fan Dance III
    { id: 25791, potency: 460, targets: 60, requires: [{ status: "fourfoldFanDance" }], consume: ["fourfoldFanDance"] }, // Fan Dance IV
    {
      id: 16013, inCombat: true,
      grant: [
        { status: "flourishingSymmetry" }, { status: "flourishingFlow" }, { status: "threefoldFanDance" }, { status: "fourfoldFanDance" },
        { status: "finishingMoveReady" },
      ],
    }, // Flourish
    { id: DEVILMENT, grant: [{ status: "devilment" }, { status: "flourishingStarfall" }] }, // Devilment

    // ---- the rest takes a weave slot and its own recast, nothing else
    // (what the dance partner gains is not counted)
    { id: 16006, utility: true }, // Closed Position
    { id: 18073, utility: true }, // Ending
    { id: 16010, utility: true }, // En Avant
    { id: 16012, utility: true, recast: 90 }, // Shield Samba
    { id: 16015, utility: true }, // Curing Waltz
    { id: 16014, utility: true }, // Improvisation
    { id: 25789, utility: true }, // Improvised Finish
    ...RANGED_ROLE_ACTIONS,
  ],
};
