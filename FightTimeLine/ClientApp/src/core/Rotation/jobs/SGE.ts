import { ActionSpec, Cost, JobDef } from "../model";
import { HEALER_MP, HEALER_ROLE_ACTIONS, healerStats, LUCID_DREAMING, SWIFTCAST } from "./roles";

/*
  Sage at level 100.

  Every potency, cost, duration, recast and number of charges below is the tooltip's (../data/SGE.json,
  with the traits of level 100); SGE.spec.ts and jobs.spec.ts compare them. MP costs are the game data's
  (`mp`), as tooltips do not give them. Two recasts are a trait's, not the game data's: Soteria 60 s
  (Enhanced Soteria, level 94; the data has 90) and Zoe 90 s (Enhanced Zoe, level 88; the data has 120).
   - Damage only. Every heal, shield and mitigation is on the bar as `utility`: it takes its global
     cooldown or its weave slot, its MP, its recast and its gauge cost, and nothing else. No healing is
     counted.
   - Dosis III is the filler, cast for 1.5 s. Phlegma III is instant, with two charges that come back
     every 40 s whatever the spell speed (`fixedRecast`); Psyche is an ability on its own recast.
   - Eukrasia is a press of its own (1 s of global cooldown) that grants Eukrasia; while it is up the
     game shows the Eukrasian spell in the place of the plain one, so Dosis III, Dyskrasia II, Diagnosis
     and Prognosis need it not to be up. A Eukrasian spell is one step that holds its Eukrasia, as a
     ninjutsu holds its mudras (`fixed`): 2.5 s of global cooldown that spell speed does not shorten, of
     which 1 s before it lands; with Eukrasia already up (placed by hand, as the charts do before the
     pull) it takes 1.5 s, lands at once and spends it (a variant).
   - Eukrasian Dosis III deals no hit, only damage over time for 30 s, shown on the target by the status
     Eukrasian Dosis III (`upkeep`). The job keeps it up all fight by casting it again (`dot.kept`): Fill
     casts it again when it would otherwise lapse, every 30 s, never earlier. Eukrasian Dyskrasia's
     damage over time takes its place, and the other way round (`dot.instead`).
   - Addersgall: three at the pull, one more every 20 s (`regen`). Druochole, Kerachole, Ixochole and
     Taurochole each cost one and restore 700 MP ("7% of maximum MP"); Rhizomata gives one.
   - Addersting: three at the pull, and nothing gives it back here. Toxikon II costs one; it deals what
     Dosis III does, so it is the spell for moving, left to the player (`utility`).
   - Dyskrasia II is on the bar: on one enemy the search leaves it out as Dosis III's weaker twin.
     Pneuma deals its potency when placed, and Fill never adds it (`utility`): a heal that costs no
     damage, left to the player. Eukrasian Dyskrasia is for several enemies, placed by hand (`utility`).
   - Fill: Eukrasian Dosis III by the rule for damage over time that is kept up (by that rule only),
     Phlegma III and Psyche by their own worth, and two abilities that keep MP up (`refill`, in this
     order): Lucid Dreaming whenever it is ready, every 60 s, as healers do (below 10,000 MP), and
     Druochole once MP is at 9,300 or less and an Addersgall is there. Before the pull of a rotation
     that has nothing, Eukrasia at -5 s and Toxikon II at -1.5 s (`precast`), as the standard opener.
     Swiftcast is left out: no spell of a Sage casts as long as its global cooldown. The heals and the
     role actions are left to the player.
   - The openers are The Balance's two charts (drawn for patch 7.0, listed for 7.3), "Toxikon Opener
     with Potion" and "Pneuma Opener with Potion", as they are drawn.
  Not from tooltips:
   1. Eukrasia takes 1 s of global cooldown and the Eukrasian spell after it 1.5 s, 2.5 s together
      whatever the spell speed: xivgear.app's Sage sim (`fixedGcd`). The game data has 2.5 s for
      Eukrasia; its tooltip says its recast is applied to the other spells.
   2. Eukrasia lasts until a Eukrasian spell spends it; another spell (Toxikon II, Phlegma III, Pneuma)
      leaves it. The Balance's openers rest on this: Eukrasia at -5 s, Toxikon II at -1.5 s, Eukrasian
      Dosis III at the pull.
   3. Addersting starts at 3 and never comes back: it comes from a shield that breaks, which the
      planner cannot know. The user's choice.
   4. Addersgall comes on a clock from before the pull whatever the gauge holds; in the game the clock
      stands still while the gauge is full. One that comes to a full gauge is not reported as lost
      (`noWaste`).
   5. The MP of the Eukrasian spells is the game data's cost of type 70, read as MP by the pattern of
      its values, not checked in the game.
   6. MP comes back at 200 every 3 s (piety is not counted) and Lucid Dreaming gives 550 a tick: the
      community's figures (xivgear.app). MP that comes to a full gauge is not reported as lost
      (`HEALER_MP`). A Sage's MP only holds with what Addersgall gives back, so Fill weaves Druochole
      once MP is at 9,300 or less and an Addersgall is there.
   7. Kardia is taken as placed; its healing is not counted.
   8. Default stats: see `healerStats` in roles.ts.
   9. The prepull times are the charts'.
  Not listed: what traits replaced at level 100 (Dosis, Dosis II, Phlegma, Phlegma II, Eukrasian Dosis,
  Eukrasian Dosis II, Eukrasian Prognosis, Dyskrasia, Toxikon, Physis); the rows the game keeps for
  itself (Pneuma 27524, Kardia 28119, Eudaimonia 37036).
*/

const MP = "mp";
const ADDERSGALL = "addersgall";
const ADDERSTING = "addersting";
const EUKRASIA = 24290;
const DOSIS_III = 24312;
const EUKRASIAN_DOSIS_III = 24314;
const PHLEGMA_III = 24313;
const PSYCHE = 37033;
const TOXIKON_II = 24316;
const PNEUMA = 24318;
const EUKRASIAN_DYSKRASIA = 37032;
const DRUOCHOLE = 24296;
const LUCID = 7562;

/** What it costs in MP, as the game data has it. */
const mp = (amount: number): Cost => ({ resource: MP, amount });
/** Not shown while Eukrasia is up: the game shows the Eukrasian spell in its place. */
const NOT_EUKRASIA = [{ status: "eukrasia", not: true }];
/**
 * A Eukrasian spell with its Eukrasia: 1 s for Eukrasia and 1.5 s for the spell, 2.5 s of global
 * cooldown that speed does not shorten, landing after the first second. With Eukrasia already up it
 * takes 1.5 s, lands at once and spends it.
 */
const eukrasian = (spec: ActionSpec): ActionSpec => ({
  fixed: { global: 2.5, cast: 1 },
  when: [{ status: "eukrasia", global: 1.5, instant: true }],
  ...spec,
});
/** An Addersgall spent: one, and 700 MP back ("Restores 7% of maximum MP"). */
const addersgall = (id: number, utility = true): ActionSpec => ({
  id,
  ...(utility ? { utility } : {}),
  cost: [{ resource: ADDERSGALL, amount: 1 }],
  gain: [{ resource: MP, amount: 700 }],
});

/** The Balance's openers: Eukrasian Dosis III at the pull with the Eukrasia of -5 s, Phlegma III twice around Psyche, the second Eukrasian Dosis III as two presses. */
const OPENER_STEPS = [
  EUKRASIAN_DOSIS_III, DOSIS_III, DOSIS_III, DOSIS_III, PHLEGMA_III, PSYCHE, PHLEGMA_III, DOSIS_III, DOSIS_III, DOSIS_III, DOSIS_III,
  EUKRASIA, EUKRASIAN_DOSIS_III, DOSIS_III, DOSIS_III, DOSIS_III,
];

export const SGE: JobDef = {
  job: "SGE",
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
      // The Balance's chart (drawn for 7.0, listed for 7.3): Eukrasia before the pull, the potion, Toxikon II
      name: "Toxikon Opener with Potion",
      prepull: [{ a: EUKRASIA, at: -5 }, { a: -1, at: -2.1 }, { a: TOXIKON_II, at: -1.5 }],
      steps: OPENER_STEPS,
    },
    {
      // the same with Pneuma before the pull in the place of Toxikon II
      name: "Pneuma Opener with Potion",
      prepull: [{ a: EUKRASIA, at: -5 }, { a: -1, at: -2.1 }, { a: PNEUMA, at: -1.5 }],
      steps: OPENER_STEPS,
    },
  ],
  icons: "Sage",
  roleIcons: "healer",
  // Lucid Dreaming whenever it is ready, every 60 s; Druochole once MP has room for its 700 and an Addersgall is there
  refill: [
    { id: LUCID, resource: MP, below: 10000 },
    { id: DRUOCHOLE, resource: MP, below: 9300 },
  ],
  precast: [{ a: EUKRASIA, at: -5 }, { a: TOXIKON_II, at: -1.5 }],
  resources: [
    HEALER_MP,
    {
      id: ADDERSGALL, name: { en: "Addersgall", de: "Humor", fr: "Bile de vipère", ja: "アダーガル", cn: "蛇胆" },
      max: 3, start: 3, step: 1, regen: { every: 20, amount: 1, before: 1 }, noWaste: true,
    },
    { id: ADDERSTING, name: { en: "Addersting", de: "Komplexion", fr: "Croc de vipère", ja: "アダースティング", cn: "蛇刺" }, max: 3, start: 3, step: 1 },
  ],
  statuses: [
    { id: "medicated", raw: 49, duration: 30, potion: true },
    SWIFTCAST,
    LUCID_DREAMING,
    // until a Eukrasian spell spends it
    { id: "eukrasia", raw: 2606, duration: 0 },
    // on the target: the statuses of the two damages over time, which take each other's place
    { id: "eukrasianDosis", raw: 2616, duration: 30, upkeep: true },
    { id: "eukrasianDyskrasia", raw: 3897, duration: 30 },
  ],
  actions: [
    // ---- spells that deal damage
    { id: DOSIS_III, potency: 380, cost: [mp(400)], requires: NOT_EUKRASIA }, // Dosis III
    eukrasian({
      id: EUKRASIAN_DOSIS_III, cost: [mp(400)],
      dot: { potency: 90, duration: 30, status: "eukrasianDosis", kept: true, instead: [EUKRASIAN_DYSKRASIA] },
    }), // Eukrasian Dosis III
    { id: PHLEGMA_III, potency: 690, targets: 50, fixedRecast: true, cost: [mp(400)] }, // Phlegma III
    { id: 24315, potency: 170, targets: "all", cost: [mp(400)], requires: NOT_EUKRASIA }, // Dyskrasia II

    // ---- abilities that deal damage or feed it
    { id: PSYCHE, potency: 690, targets: 50 }, // Psyche
    // the second ability that keeps MP up (`refill`)
    addersgall(DRUOCHOLE, false), // Druochole

    // ---- the rest: no damage
    // Eukrasia on its own, for placing by hand
    { id: EUKRASIA, utility: true, fixed: { global: 1 }, grant: [{ status: "eukrasia" }] }, // Eukrasia
    // the spell for moving: left to the player
    { id: TOXIKON_II, potency: 380, targets: 50, utility: true, cost: [{ resource: ADDERSTING, amount: 1 }] }, // Toxikon II
    // a heal that costs no damage: left to the player
    { id: PNEUMA, potency: 380, targets: 40, utility: true, fixedRecast: true, cost: [mp(700)] }, // Pneuma
    // for several enemies, placed by hand
    eukrasian({
      id: EUKRASIAN_DYSKRASIA, utility: true, targets: "all", cost: [mp(400)],
      dot: { potency: 40, duration: 30, status: "eukrasianDyskrasia", instead: [EUKRASIAN_DOSIS_III] },
    }), // Eukrasian Dyskrasia
    eukrasian({ id: 24291, utility: true, cost: [mp(800)] }), // Eukrasian Diagnosis
    eukrasian({ id: 37034, utility: true, cost: [mp(800)] }), // Eukrasian Prognosis II
    { id: 24284, utility: true, cost: [mp(400)], requires: NOT_EUKRASIA }, // Diagnosis
    { id: 24286, utility: true, cost: [mp(700)], requires: NOT_EUKRASIA }, // Prognosis
    { id: 24287, utility: true, cost: [mp(2400)] }, // Egeiro
    addersgall(24298), // Kerachole
    addersgall(24299), // Ixochole
    addersgall(24303), // Taurochole
    { id: 24309, utility: true, gain: [{ resource: ADDERSGALL, amount: 1 }] }, // Rhizomata
    // taken as placed; its healing is not counted
    { id: 24285, utility: true }, // Kardia
    { id: 24302, utility: true }, // Physis II
    { id: 24294, utility: true, recast: 60 }, // Soteria
    { id: 24295, utility: true }, // Icarus
    { id: 24300, utility: true, recast: 90 }, // Zoe
    { id: 24301, utility: true }, // Pepsis
    { id: 24305, utility: true }, // Haima
    { id: 24310, utility: true }, // Holos
    { id: 24311, utility: true }, // Panhaima
    { id: 24317, utility: true }, // Krasis
    { id: 37035, utility: true }, // Philosophia
    ...HEALER_ROLE_ACTIONS,
  ],
};
