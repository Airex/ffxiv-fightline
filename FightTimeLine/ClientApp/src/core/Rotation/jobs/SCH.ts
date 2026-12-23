import { ActionSpec, Cost, JobDef } from "../model";
import { HEALER_MP, HEALER_ROLE_ACTIONS, healerStats, LUCID_DREAMING, SWIFTCAST } from "./roles";

/*
  Scholar at level 100.

  Every potency, cost, duration, recast and number of charges below is the tooltip's (../data/SCH.json,
  with the traits of level 100); SCH.spec.ts and jobs.spec.ts compare them. MP costs are the game
  data's (`mp`), as tooltips do not give them. Two recasts are a trait's, not the game data's:
  Deployment Tactics 90 s (Enhanced Deployment Tactics, level 88) and Recitation 60 s (Enhanced
  Recitation, level 98).
   - Damage only. Every heal, shield and mitigation is on the bar as `utility`: it takes its global
     cooldown or its weave slot, its MP, its recast and its gauge cost, and nothing else. No healing
     is counted.
   - Broil IV is the filler, cast for 1.5 s. Biolysis deals no hit, only damage over time for 30 s,
     shown on the target by the status Biolysis (`upkeep`). The job keeps it up all fight by casting it
     again (`dot.kept`): Fill casts it again when it would otherwise lapse, every 30 s, never earlier.
   - Aetherflow restores 2,000 MP ("20% of maximum MP") and gives three Aetherflow; Dissipation gives
     three as well, and can be used only in a fight, as can Aetherflow. Energy Drain costs one
     Aetherflow and fills the Faerie Gauge by 10, as do Lustrate, Sacred Soil, Indomitability and
     Excogitation; Aetherpact costs 10 of it.
   - Chain Stratagem raises the rate at which the target takes critical hits by 10 points for 20 s
     (the catalogue's Chain Stratagem is then neither offered nor counted for a Scholar) and grants
     Impact Imminent, which Baneful Impaction needs and spends: damage over time for 15 s to the target
     and every enemy near it.
   - Recitation makes the next Adloquium, Concitation, Indomitability or Excogitation cost nothing, and
     is spent by it (`freeWith` on the MP of the first two, on the Aetherflow of the last two).
   - Seraphism and Dissipation shut each other out. Under Seraphism the game shows Manifestation and
     Accession in place of Adloquium and Concitation: each pair is one button (`button`).
   - Art of War II is on the bar: on one enemy the search leaves it out as Broil IV's weaker twin.
     Ruin II, instant and weaker than Broil IV, is the spell for moving: it deals its potency when
     placed, and Fill never adds it (`utility`).
   - Fill: Biolysis by the rule for damage over time that is kept up (by that rule only), Aetherflow,
     Energy Drain, Dissipation, Chain Stratagem and Baneful Impaction by their own worth, and Lucid
     Dreaming whenever it is ready, every 60 s, as healers do (`refill` below 10,000 MP). Swiftcast is
     left out: no spell of a Scholar casts as long as its global cooldown. The heals, the faerie's
     orders and the role actions are left to the player.
   - The openers are The Balance's chart "Early Refresh, 2nd GCD Chain" (drawn for patch 7.0, listed
     for 7.4), with Aetherflow after the first global cooldown and Dissipation after the sixth, and the
     same with the two swapped, as its page says they can be.
  Not from tooltips:
   1. The faerie is taken as summoned from the start (Dissipation and Seraphism need her).
   2. Baneful Impaction is counted as damage over time with the buffs of its use, as xivgear.app's
      Scholar sim has it. Whether its ticks take the buffs of their own moment, as an area on the
      ground does, is not verified.
   3. The Faerie Gauge only fills here: Fey Union's draining it while it heals is not modelled;
      Aetherpact takes its 10. Filling it when it is full is not reported as lost (`noWaste`).
   4. MP comes back at 200 every 3 s (piety is not counted) and Lucid Dreaming gives 550 a tick: the
      community's figures (xivgear.app). MP that comes to a full gauge is not reported as lost
      (`HEALER_MP`): a healer's spare MP is for healing, which is not counted.
   5. Default stats: see `healerStats` in roles.ts.
   6. The prepull time is the chart's: Broil IV at -1.5 s, so that it lands at the pull.
  Not listed: what traits replaced at level 100 (Ruin, Broil, Broil II, Broil III, Bio, Bio II,
  Succor, Art of War); the faerie's and Seraph's own actions (Embrace, Whispering Dawn, Fey
  Illumination, Fey Union, Fey Blessing, Consolation, Seraphic Veil, Angel's Whisper, Seraphic
  Illumination: the rows the game orders them with are listed); Dissolve Union; and the second row
  named Emergency Tactics (37037, the game's own under Seraphism).
*/

const MP = "mp";
const AETHERFLOW = "aetherflow";
const FAERIE = "faerie";
const BROIL_IV = 25865;
const BIOLYSIS = 16540;
const AETHERFLOW_ID = 166;
const ENERGY_DRAIN = 167;
const DISSIPATION = 3587;
const CHAIN_STRATAGEM = 7436;
const BANEFUL_IMPACTION = 37012;
const LUCID = 7562;

/** What it costs in MP, as the game data has it. */
const mp = (amount: number): Cost => ({ resource: MP, amount });
/** ...for a spell Recitation makes free: Recitation pays instead, and is spent. */
const mpOrRecitation = (amount: number): Cost => ({ resource: MP, amount, freeWith: "recitation" });
/** An Aetherflow action: it costs one Aetherflow (or, `recited`, Recitation instead) and fills the Faerie Gauge by 10. */
const aetherflowAction = (id: number, recited = false): ActionSpec => ({
  id,
  utility: true,
  cost: [{ resource: AETHERFLOW, amount: 1, ...(recited ? { freeWith: "recitation" } : {}) }],
  gain: [{ resource: FAERIE, amount: 10 }],
});

/** The early refresh: the potion, Biolysis, Chain Stratagem after the second global cooldown, Baneful Impaction after the seventh. */
const opener = (afterFirst: number, afterSixth: number): number[] => [
  -1, BIOLYSIS, afterFirst, BROIL_IV, CHAIN_STRATAGEM, BROIL_IV, ENERGY_DRAIN, BROIL_IV, ENERGY_DRAIN, BROIL_IV, ENERGY_DRAIN,
  BROIL_IV, afterSixth, BROIL_IV, BANEFUL_IMPACTION, BROIL_IV, ENERGY_DRAIN, BROIL_IV, ENERGY_DRAIN, BROIL_IV, ENERGY_DRAIN, BIOLYSIS,
];

export const SCH: JobDef = {
  job: "SCH",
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
      // The Balance's "Early Refresh, 2nd GCD Chain": Broil IV before the pull, the potion at the pull,
      // Aetherflow after Biolysis and Dissipation after the sixth global cooldown, each followed by
      // three Energy Drains; Chain Stratagem after the second, Baneful Impaction after the seventh
      name: "Early Refresh, 2nd GCD Chain",
      prepull: [{ a: BROIL_IV, at: -1.5 }],
      steps: opener(AETHERFLOW_ID, DISSIPATION),
    },
    {
      // the same with Dissipation first and Aetherflow after the sixth, as the chart's page allows
      name: "Early Refresh, 2nd GCD Chain (Dissipation first)",
      prepull: [{ a: BROIL_IV, at: -1.5 }],
      steps: opener(DISSIPATION, AETHERFLOW_ID),
    },
  ],
  icons: "Scholar",
  roleIcons: "healer",
  // Lucid Dreaming whenever it is ready, every 60 s: a healer's MP is not run down to a line
  refill: { id: LUCID, resource: MP, below: 10000 },
  precast: [{ a: BROIL_IV, at: -1.5 }],
  resources: [
    HEALER_MP,
    { id: AETHERFLOW, name: { en: "Aetherflow", de: "Ätherfluss", fr: "Flux d'éther", ja: "エーテルフロー", cn: "以太超流" }, max: 3, start: 0, step: 1 },
    {
      id: FAERIE, name: { en: "Faerie Gauge", de: "Feenbalken", fr: "Jauge d'éther féerique", ja: "フェイエーテル", cn: "异想以太" },
      max: 100, start: 0, step: 10, noWaste: true,
    },
  ],
  statuses: [
    { id: "medicated", raw: 49, duration: 30, potion: true },
    SWIFTCAST,
    LUCID_DREAMING,
    // on the target: 10 points of critical hit for the party's attacks, the catalogue's Chain Stratagem
    { id: "chainStratagem", raw: 1221, duration: 20, critical: 0.1, party: "SCH.chain" },
    { id: "impactImminent", raw: 3882, duration: 30 },
    // on the target: the status of Biolysis's damage over time
    { id: "biolysis", raw: 1895, duration: 30, upkeep: true },
    { id: "dissipation", raw: 791, duration: 30 },
    { id: "recitation", raw: 1896, duration: 15 },
    { id: "seraphism", raw: 3884, duration: 20 },
    // Seraph being out: the game shows no status for it
    { id: "seraph", raw: 0, nameOf: 16545, duration: 22 },
    // on the target, only drawn: the damage over time of Baneful Impaction
    { id: "banefulImpaction", raw: 3883, duration: 15 },
  ],
  actions: [
    // ---- spells that deal damage
    { id: BROIL_IV, potency: 320, cost: [mp(400)] }, // Broil IV
    { id: BIOLYSIS, dot: { potency: 85, duration: 30, status: "biolysis", kept: true }, cost: [mp(400)] }, // Biolysis
    { id: 25866, potency: 180, targets: "all", cost: [mp(400)] }, // Art of War II
    // the spell for moving: left to the player
    { id: 17870, potency: 220, utility: true, cost: [mp(400)] }, // Ruin II

    // ---- abilities that deal damage or feed it
    { id: ENERGY_DRAIN, potency: 100, cost: [{ resource: AETHERFLOW, amount: 1 }], gain: [{ resource: FAERIE, amount: 10 }] }, // Energy Drain
    { id: AETHERFLOW_ID, inCombat: true, gain: [{ resource: AETHERFLOW, amount: 3 }, { resource: MP, amount: 2000 }] }, // Aetherflow
    {
      id: DISSIPATION, inCombat: true, gain: [{ resource: AETHERFLOW, amount: 3 }], grant: [{ status: "dissipation" }],
      requires: [{ status: "seraphism", not: true }],
    }, // Dissipation
    { id: CHAIN_STRATAGEM, grant: [{ status: "chainStratagem" }, { status: "impactImminent" }] }, // Chain Stratagem
    {
      id: BANEFUL_IMPACTION, requires: [{ status: "impactImminent" }], consume: ["impactImminent"],
      dot: { potency: 140, duration: 15, shows: "banefulImpaction" }, targets: "all",
    }, // Baneful Impaction

    // ---- the rest: no damage
    { id: 190, utility: true, cost: [mp(400)] }, // Physick
    { id: 173, utility: true, cost: [mp(2400)] }, // Resurrection
    // the faerie is taken as summoned from the start
    { id: 17215, utility: true, cost: [mp(200)] }, // Summon Eos
    { id: 185, button: "adloquium", utility: true, cost: [mpOrRecitation(900)], requires: [{ status: "seraphism", not: true }] }, // Adloquium
    { id: 37015, button: "adloquium", utility: true, cost: [mpOrRecitation(900)], requires: [{ status: "seraphism" }] }, // Manifestation
    { id: 37013, button: "concitation", utility: true, cost: [mpOrRecitation(900)], requires: [{ status: "seraphism", not: true }] }, // Concitation
    { id: 37016, button: "concitation", utility: true, cost: [mpOrRecitation(900)], requires: [{ status: "seraphism" }] }, // Accession
    aetherflowAction(189), // Lustrate
    aetherflowAction(188), // Sacred Soil
    aetherflowAction(3583, true), // Indomitability
    aetherflowAction(7434, true), // Excogitation
    { id: 16542, utility: true, recast: 60, grant: [{ status: "recitation" }] }, // Recitation
    { id: 7437, utility: true, cost: [{ resource: FAERIE, amount: 10 }] }, // Aetherpact
    { id: 16537, utility: true }, // Whispering Dawn
    { id: 16538, utility: true }, // Fey Illumination
    { id: 16543, utility: true }, // Fey Blessing
    { id: 3585, utility: true, recast: 90 }, // Deployment Tactics
    { id: 3586, utility: true }, // Emergency Tactics
    { id: 25867, utility: true }, // Protraction
    { id: 25868, utility: true }, // Expedient
    { id: 16545, utility: true, grant: [{ status: "seraph" }] }, // Summon Seraph
    { id: 16546, utility: true, requires: [{ status: "seraph" }] }, // Consolation
    { id: 37014, utility: true, inCombat: true, grant: [{ status: "seraphism" }], requires: [{ status: "dissipation", not: true }] }, // Seraphism
    ...HEALER_ROLE_ACTIONS,
  ],
};
