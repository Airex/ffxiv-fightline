import { Cost, Gain, Grant, JobDef } from "../model";
import { CASTER_MP, CASTER_ROLE_ACTIONS, casterStats, SWIFTCAST } from "./roles";

/*
  Black Mage at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/BLM.json, with the
  traits of level 100); BLM.spec.ts and jobs.spec.ts compare them. MP costs are the game data's
  (`mp`), as tooltips do not give them. The game data is of patch 7.2 or later: Astral Fire and
  Umbral Ice have no timer.
   - Astral Fire and Umbral Ice (3 stacks each, one shuts the other out) change the spells of an
     element (`aspect`) as they are used, by the traits Aspect Mastery to Aspect Mastery III: under
     Astral Fire fire spells deal 40%, 60% and 80% more and cost double, ice spells deal 10%, 20% and
     30% less and cost nothing, and under Astral Fire III take half their cast time; under Umbral Ice
     fire spells deal 10%, 20% and 30% less and cost nothing, ice spells cost nothing, and under
     Umbral Ice III fire spells take half their cast time. An ice spell cast under Umbral Ice
     restores 2,500, 5,000 and 10,000 MP by its stacks. An Umbral Heart (3 at most) is spent in the
     place of the doubled cost of a fire spell.
   - Fire III and High Fire II enter Astral Fire III, Blizzard III and High Blizzard II Umbral Ice
     III. Entering an element from none or from the other grants Thunderhead (30 s), for High
     Thunder and High Thunder II; leaving Astral Fire III, or Umbral Ice III with three Umbral
     Hearts, for the other element grants the Paradox marker, for Paradox. Entering an element grants
     Enochian (27% more damage, the trait Enhanced Enochian IV), which then stays: the elements do not
     end.
   - Fire IV (needs Astral Fire) gives a stack of Astral Soul, Flare three (6 at most, lost when
     Astral Fire ends); Flare Star costs all six. Despair (instant, the trait Enhanced Astral Fire)
     takes all the MP there is, at least 800, and spends no Umbral Heart; Flare takes all too, or with
     Umbral Hearts spends them all and leaves a third. Both grant Astral Fire III.
   - Blizzard IV and Freeze (need Umbral Ice) give three Umbral Hearts, Umbral Soul one and a stack
     of Umbral Ice.
   - Paradox costs its MP under Astral Fire, where it grants Firestarter (the next Fire III is
     instant and free; it lasts until that Fire III), and nothing under Umbral Ice.
   - Transpose swaps Astral Fire for one stack of Umbral Ice and back (5 s), with Thunderhead and the
     marker as above. Manafont (100 s, the trait Enhanced Manafont; needs Astral Fire) restores all
     MP and grants Astral Fire III, Thunderhead, three Umbral Hearts and the marker. Amplifier (needs
     an element) gives a Polyglot (3 at most); Xenoglossy and Foul (instant, the trait Enhanced Foul)
     cost one.
   - Ley Lines (2 charges) shorten cast times and the global cooldown by 15% for 20 s; it cannot be
     used again while they last. Triplecast makes the next three spells instant, Swiftcast the next
     one; of both, Swiftcast is spent first.
   - The openers are The Balance's "Standard 5+7 Opener" and "Alternative Single Target Flare
     Opener" of patch 7.2, as their charts have them, with Fire III at -3.6 before the pull: its
     3.5 s cast and the 0.1 s a cast adds, so that High Thunder comes at the pull.
  Not from tooltips:
   1. The MP rules are xivgear.app's Black Mage sim (blm_gauge.ts): fire spells cost nothing under
      Umbral Ice, ice spells nothing under either element; an Umbral Heart undoes the doubling of one
      fire spell; Flare with Umbral Hearts spends them all and leaves `mp - 2 * floor(mp / 3)`; Despair
      takes all and spends no heart; an ice spell restores MP by the stacks of Umbral Ice there were
      before it.
   2. Astral Fire and Umbral Ice do not run out (patch 7.2).
   3. A Polyglot comes every 30 s from the pull.
   4. The Paradox marker going to fire needs Umbral Ice III and three Umbral Hearts (the trait Aspect
      Mastery V; xivgear.app asks for Umbral Ice III only).
   5. Enochian counts for the ticks of High Thunder, as for any damage (xivgear.app does not multiply
      them). Unverified.
   6. In the planner a spell's element, MP and gauges change as its cast starts, not as it ends; only
      Enochian waits for the end of the cast.
   7. Swiftcast is spent before Triplecast; a Fire III under Firestarter spends neither. Unverified.
   8. The player stands in the Ley Lines for all their 20 s.
   9. High Thunder and High Thunder II can tick side by side in the model; the game lets one.
  10. Fill's yardsticks (`filler` and the worths of MP and Umbral Hearts, below) are worked out from
      the tooltips' potencies.
  11. Thunderhead lasts 30 s, and Firestarter until the Fire III that spends it: their status texts
      give no duration. From logs (FFLogs, 2026-12): Firestarter (165) lasted 2.4 to 70.0 s on 5 top
      kills, many over 30 s, and a Fire III 32.5 s after its Paradox was instant and free; Thunderhead
      lasted 28.8 s at most on 3 kills, which fits 30 s.
  MP does not come back by itself in Astral Fire (the trait), and under Umbral Ice the ice spells fill
  it: Lucid Dreaming and the MP that comes back by itself change nothing a Black Mage plans with, so
  the gauge has no regeneration and Lucid Dreaming gives nothing here. Aetherial Manipulation, Between
  the Lines, Retrace, Manaward, Umbral Soul and the role actions but Swiftcast are not added by Fill.
  Nor is Transpose: given it, Fill wrote it where a player would not (out of Astral Fire III with no
  instant Blizzard III, into Umbral Ice I and back to Astral Fire I for two Flares), so Fill enters fire
  by Fire III from Umbral Ice III, which costs about 3%. Placed by hand it plays as the tooltip says.
  Triplecast and Swiftcast are worth nothing to a search (no cast of this job is longer than its
  global cooldown once the element halves it): Fill does not try them, which is what they are, tools
  for movement. Fill starts a rotation that has nothing yet with Fire III at -3.6 (`precast`), as the
  openers do: no search finds a cast longer than its global cooldown. It casts Despair and Flare, which
  take all the MP, only with 1,600 MP or less, as xivgear.app's rotation does: what is over buys
  another spell.
  Not modelled: Umbral Soul's effect out of combat (Umbral Ice III, three Umbral Hearts and 10,000 MP).
  Not listed: Fire and Blizzard (at level 100 they are the button Paradox appears on), Scathe,
  Thunder to Thunder IV, Fire II and Blizzard II (traits replaced them).
*/

const MP = "mp";
const HEARTS = "hearts";
const POLYGLOT = "polyglot";
const SOULS = "souls";
const POTION = -1;

const A = {
  fire3: 152, blizzard3: 154, fire4: 3577, blizzard4: 3576, despair: 16505, flare: 162, flareStar: 36989, highFire2: 25794,
  highBlizzard2: 25795, freeze: 159, paradox: 25797, highThunder: 36986, highThunder2: 36987, xenoglossy: 16507, foul: 7422,
  umbralSoul: 16506, transpose: 149, manafont: 158, amplifier: 25796, leyLines: 3573, triplecast: 7421, swiftcast: 7561,
};
const LUCID = 7562;

/** The tooltips' potencies, for the spells and for the yardsticks of Fill below. */
const P = { fire3: 290, blizzard3: 290, fire4: 300, blizzard4: 300, despair: 350, flare: 240, flareStar: 500, paradox: 540 };

/**
 * What a global cooldown is worth to a search (`JobDef.filler`): the average of a cycle as a player
 * plays it, each spell at the factor of its element there, before Enochian. Blizzard III from Astral
 * Fire III (x0.7), Blizzard IV, Paradox twice, the Fire III of Firestarter at Astral Fire I (x1.4), six
 * Fire IV, Flare Star and Despair at Astral Fire III (x1.8): 6,759 in 13, about 520.
 */
const FILLER =
  (P.blizzard3 * 0.7 + P.blizzard4 + 2 * P.paradox + P.fire3 * 1.4 + 6 * P.fire4 * 1.8 + P.flareStar * 1.8 + P.despair * 1.8) / 13;
/**
 * What a point of MP is worth to a search: the two ice spells of a cycle deal twice the filler less
 * their own potency (Blizzard III at x0.7 and Blizzard IV) too little, and that buys 10,000 MP. About
 * 0.054 a point.
 */
const MP_WORTH = (2 * FILLER - (P.blizzard3 * 0.7 + P.blizzard4)) / 10000;
/** An Umbral Heart: the 800 MP it saves a Fire IV under Astral Fire, about 43. */
const HEART_WORTH = 800 * MP_WORTH;

/** What it costs in MP, as the game data has it. */
const mp = (amount: number): Cost => ({ resource: MP, amount });
/** The MP an ice spell restores under Umbral Ice, by its stacks before the spell's own grants. */
const ICE_MP: Gain = { resource: MP, amount: 0, byStacks: { status: "ui", amount: [2500, 5000, 10000] } };
/**
 * A spell that enters Astral Fire III: Thunderhead from no element or from Umbral Ice, the Paradox
 * marker from Umbral Ice III with three Umbral Hearts, and Enochian as its cast ends.
 */
const ENTERS_FIRE: Grant[] = [
  { status: "af" },
  { status: "thunderhead", unlessStatus: "af" },
  { status: "paradox", whenStatus: "ui", whenStacks: 3, atLeast: { resource: HEARTS, amount: 3 } },
  { status: "enochian", landed: true },
];
/** A spell that enters Umbral Ice III: Thunderhead from no element or from Astral Fire, the marker from Astral Fire III. */
const ENTERS_ICE: Grant[] = [
  { status: "ui" },
  { status: "thunderhead", unlessStatus: "ui" },
  { status: "paradox", whenStatus: "af", whenStacks: 3 },
  { status: "enochian", landed: true },
];
const IN_FIRE = [{ status: "af" }];
const IN_ICE = [{ status: "ui" }];

export const BLM: JobDef = {
  job: "BLM",
  mainStat: "Intelligence",
  role: "other",
  melee: false,
  jobMod: 115,
  trait: 1.3,
  autoAttack: { potency: 0, delay: 3 },
  speed: "sps",
  defaultStats: casterStats(440 * 1.15),
  // The Balance's charts of patch 7.2: Fire III before the pull, High Thunder at it
  openers: [
    {
      name: "Standard 5+7 Opener",
      prepull: [{ a: A.fire3, at: -3.6 }],
      steps: [
        A.highThunder, A.swiftcast, A.amplifier, A.fire4, POTION, A.leyLines, A.fire4, A.fire4, A.fire4, A.fire4, A.xenoglossy, A.manafont,
        A.fire4, A.flareStar, A.fire4, A.fire4, A.highThunder, A.fire4, A.fire4, A.fire4, A.fire4, A.flareStar, A.despair, A.transpose,
        A.triplecast, A.blizzard3, A.blizzard4, A.paradox, A.transpose, A.paradox, A.fire3,
      ],
    },
    {
      name: "Alternative Single Target Flare Opener",
      prepull: [{ a: A.fire3, at: -3.6 }],
      steps: [
        A.highThunder, A.swiftcast, A.amplifier, A.fire4, POTION, A.leyLines, A.fire4, A.xenoglossy, A.fire4, A.fire4, A.despair, A.manafont,
        A.fire4, A.fire4, A.flareStar, A.fire4, A.highThunder, A.fire4, A.fire4, A.fire4, A.paradox, A.triplecast, A.flare, A.flareStar,
        A.transpose, A.blizzard3, A.blizzard4, A.paradox, A.transpose, A.fire3,
      ],
    },
  ],
  icons: "Black Mage",
  roleIcons: "mrange",
  filler: FILLER,
  // a fight starts with Fire III cast before the pull, as in the openers: Fill finds none from no element
  precast: [{ a: A.fire3, at: -3.6 }],
  resources: [
    // no regeneration: in Astral Fire MP does not come back, under Umbral Ice the ice spells fill it;
    // and what an ice spell restores over the cap is no loss worth telling (a Blizzard IV after a
    // Blizzard III cast under Umbral Ice I, as The Balance's openers have it)
    { ...CASTER_MP, regen: undefined, worth: MP_WORTH, noWaste: true },
    {
      id: HEARTS, name: { en: "Umbral Heart", de: "Schattenherz", fr: "Cœur ombral", ja: "アンブラルハート", cn: "灵极心" }, max: 3, start: 0, step: 1,
      noWaste: true, worth: HEART_WORTH,
    },
    {
      id: POLYGLOT, name: { en: "Polyglot", de: "Polyglott", fr: "Polyglotte", ja: "ポリグロット", cn: "通晓" }, max: 3, start: 0, step: 1,
      regen: { every: 30, amount: 1, before: 0 }, heldUpTo: 2,
    },
    { id: SOULS, name: { en: "Astral Soul", de: "Lichtseele", fr: "Âme astrale", ja: "アストラルソウル", cn: "星极魂" }, max: 6, start: 0, step: 1, needs: "af" },
  ],
  statuses: [
    // the elements: no timer since patch 7.2; their stacks are how strong they are
    {
      id: "af", raw: 173, duration: 0, group: "element", stacks: 3, strength: true,
      aspects: {
        fire: { damage: [1.4, 1.6, 1.8], cost: { resource: MP, factor: [2, 2, 2], spare: HEARTS } },
        ice: { damage: [0.9, 0.8, 0.7], cast: [1, 1, 0.5], cost: { resource: MP, factor: [0, 0, 0] } },
      },
    },
    {
      id: "ui", raw: 176, duration: 0, group: "element", stacks: 3, strength: true,
      aspects: {
        ice: { cost: { resource: MP, factor: [0, 0, 0] } },
        fire: { damage: [0.9, 0.8, 0.7], cast: [1, 1, 0.5], cost: { resource: MP, factor: [0, 0, 0] } },
      },
    },
    // up all fight: the opener image does not draw it unless switched on
    { id: "enochian", raw: 868, duration: 0, damage: 1.27, image: false },
    // the Paradox marker of the gauge: the game has no status row for it
    { id: "paradox", raw: 0, nameOf: A.paradox, duration: 0 },
    { id: "thunderhead", raw: 3870, duration: 30 },
    // lasts until the Fire III it makes instant and free (see note 11)
    { id: "firestarter", raw: 165, duration: 0 },
    // on the target, while High Thunder ticks
    { id: "highThunder", raw: 3871, duration: 30, upkeep: true },
    // of the two that make a spell instant, Swiftcast is spent first
    SWIFTCAST,
    { id: "triplecast", raw: 1211, duration: 15, stacks: 3, swift: true },
    { id: "leyLines", raw: 738, duration: 20, haste: 15 },
    // it gives nothing a Black Mage plans with (see the header)
    { id: "lucidDreaming", raw: 1204, duration: 21 },
    // on the target, only drawn: the damage over time of High Thunder II, whose status the game names High Thunder too
    { id: "highThunder2", raw: 3872, duration: 24 },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- fire
    { id: A.fire3, aspect: "fire", potency: P.fire3, cost: [mp(2000)], grant: ENTERS_FIRE, when: [{ status: "firestarter", instant: true, free: true }] }, // Fire III
    { id: A.fire4, aspect: "fire", potency: P.fire4, requires: IN_FIRE, cost: [mp(800)], gain: [{ resource: SOULS, amount: 1 }] }, // Fire IV
    // instant by the trait Enhanced Astral Fire
    { id: A.despair, aspect: "fire", potency: P.despair, cast: 0, requires: IN_FIRE, cost: [{ resource: MP, amount: 800, takesAll: true }], grant: [{ status: "af" }] }, // Despair
    {
      id: A.flare, aspect: "fire", potency: P.flare, targets: 30, requires: IN_FIRE, cost: [{ resource: MP, amount: 800, takesAll: true, leaves: { with: HEARTS, share: 1 / 3 } }],
      gain: [{ resource: SOULS, amount: 3 }], grant: [{ status: "af" }],
    }, // Flare
    { id: A.flareStar, aspect: "fire", potency: P.flareStar, targets: 65, requires: IN_FIRE, cost: [{ resource: SOULS, amount: 6 }] }, // Flare Star
    { id: A.highFire2, aspect: "fire", potency: 100, targets: "all", cost: [mp(1500)], grant: ENTERS_FIRE }, // High Fire II

    // ---- ice
    { id: A.blizzard3, aspect: "ice", potency: P.blizzard3, cost: [mp(800)], gain: [ICE_MP], grant: ENTERS_ICE }, // Blizzard III
    { id: A.blizzard4, aspect: "ice", potency: P.blizzard4, requires: IN_ICE, cost: [mp(800)], gain: [{ resource: HEARTS, amount: 3 }, ICE_MP] }, // Blizzard IV
    { id: A.highBlizzard2, aspect: "ice", potency: 100, targets: "all", cost: [mp(800)], gain: [ICE_MP], grant: ENTERS_ICE }, // High Blizzard II
    { id: A.freeze, aspect: "ice", potency: 120, targets: "all", requires: IN_ICE, cost: [mp(1000)], gain: [{ resource: HEARTS, amount: 3 }, ICE_MP] }, // Freeze

    // ---- the rest of the spells
    {
      id: A.paradox, potency: P.paradox, requires: [{ status: "paradox" }], consume: ["paradox"], cost: [mp(1600)], when: [{ status: "ui", free: true, keep: true }],
      grant: [{ status: "firestarter", whenStatus: "af" }],
    }, // Paradox
    {
      id: A.highThunder, potency: 150, requires: [{ status: "thunderhead" }], consume: ["thunderhead"], dot: { potency: 60, duration: 30, status: "highThunder" },
    }, // High Thunder
    { id: A.highThunder2, potency: 100, targets: "all", requires: [{ status: "thunderhead" }], consume: ["thunderhead"], dot: { potency: 40, duration: 24, shows: "highThunder2" } }, // High Thunder II
    { id: A.xenoglossy, potency: 890, cost: [{ resource: POLYGLOT, amount: 1 }] }, // Xenoglossy
    // instant by the trait Enhanced Foul
    { id: A.foul, potency: 600, targets: 25, cast: 0, cost: [{ resource: POLYGLOT, amount: 1 }] }, // Foul
    {
      id: A.umbralSoul, utility: true, requires: IN_ICE, grant: [{ status: "ui", addStack: true }], gain: [{ resource: HEARTS, amount: 1 }, ICE_MP],
    }, // Umbral Soul

    // ---- abilities
    // not added by Fill (`utility`): given it, Fill wrote Transpose where a player would not (see the header)
    {
      id: A.transpose, utility: true, requires: [{ any: ["af", "ui"] }],
      grant: [
        { status: "ui", stacks: 1, whenStatus: "af" },
        { status: "af", stacks: 1, whenStatus: "ui" },
        { status: "thunderhead" },
        { status: "paradox", whenStatus: "af", whenStacks: 3 },
        { status: "paradox", whenStatus: "ui", whenStacks: 3, atLeast: { resource: HEARTS, amount: 3 } },
      ],
    }, // Transpose
    // 100 s by the trait Enhanced Manafont (the game data has 120)
    {
      id: A.manafont, recast: 100, requires: IN_FIRE, gain: [{ resource: MP, amount: 10000 }, { resource: HEARTS, amount: 3 }],
      grant: [{ status: "af" }, { status: "thunderhead" }, { status: "paradox" }],
    }, // Manafont
    { id: A.amplifier, requires: [{ any: ["af", "ui"] }], gain: [{ resource: POLYGLOT, amount: 1 }] }, // Amplifier
    { id: A.leyLines, requires: [{ status: "leyLines", not: true }], grant: [{ status: "leyLines" }] }, // Ley Lines
    { id: A.triplecast, grant: [{ status: "triplecast" }] }, // Triplecast

    // ---- the rest: no damage
    { id: 155, utility: true }, // Aetherial Manipulation
    { id: 7419, utility: true }, // Between the Lines
    { id: 36988, utility: true }, // Retrace
    { id: 157, utility: true }, // Manaward
    // Lucid Dreaming gives a Black Mage nothing it plans with: Fill does not add it
    ...CASTER_ROLE_ACTIONS.map((a) => (a.id === LUCID ? { ...a, utility: true } : a)),
  ],
};
