import { ActionSpec, JobDef, Opener } from "../model";
import { MELEE_ROLE_ACTIONS, meleeStats } from "./roles";

/*
  Monk at level 100.

  Every potency, cost and duration below is the tooltip's (../data/MNK.json); MNK.spec.ts and
  jobs.spec.ts compare them. Greased Lightning (a trait) shortens the global cooldown and
  auto-attacks by 20%.
   - The forms are statuses that shut each other out. A weaponskill of the raptor or the coeurl
     form needs its form, Formless Fist or Perfect Balance; one of the opo-opo form needs none,
     and has its bonus under any of the three. Each changes the form, but not under Perfect
     Balance: there it spends a stack and opens a Beast Chakra of its kind.
   - The three Fury gauges add to the potency of the weaponskill named in their tooltip when
     they hold something: it is spent then.
   - Masterful Blitz is the weaponskill the game shows for the Beast Chakra that are open: Elixir
     Burst for three of a kind, Rising Phoenix for three kinds, Celestial Revolution for two,
     Phantom Rush with both Nadi open.
   - Chakra: a weaponskill opens one on a critical hit, so it counts at the chance of one (a
     gauge that fills by fractions), and Leaping Opo in its form always. Under Brotherhood each
     weaponskill opens one more.
  Not from tooltips, and about right:
   - Under Brotherhood the party opens chakra too, one in five of its weaponskills and spells:
     half a chakra a second here, which is a party of eight.
   - The fight starts with five chakra (Forbidden Meditation before the pull opens them all).
   - Celestial Revolution always opens the Lunar Nadi here; in the game the Solar one when the
     Lunar is open. The 20 seconds the Beast Chakra last are not counted.
*/

const PB = "perfectBalance";
const CHAKRA = "chakra";
const BEAST = "beast";
const KINDS = ["opoChakra", "raptorChakra", "coeurlChakra"];
const NADI = ["lunar", "solar"];
type Form = "opo" | "raptor" | "coeurl";
const NEXT: Record<Form, string> = { opo: "raptorForm", raptor: "coeurlForm", coeurl: "opoForm" };
/** Under any of these a weaponskill has the bonus of the opo-opo form. */
const OPO = ["opoForm", "formless", PB];

/** A weaponskill: a chakra on a critical hit, and one more under Brotherhood. */
const ws = (spec: ActionSpec): ActionSpec => ({
  ...spec,
  gain: [...(spec.gain || []), { resource: CHAKRA, amount: 1, onCritical: true }, { resource: CHAKRA, amount: 1, whenStatus: "brotherhood" }],
});

/** A weaponskill of a form. */
const form = (kind: Form, spec: ActionSpec): ActionSpec =>
  ws({
    ...spec,
    requires: kind === "opo" ? spec.requires : [{ any: [`${kind}Form`, "formless", PB] }, ...(spec.requires || [])],
    // it changes the form; under Perfect Balance it spends a stack and opens a Beast Chakra instead
    grant: [...(spec.grant || []), { status: NEXT[kind], unlessStatus: PB }],
    consume: [PB],
    gain: [...(spec.gain || []), { resource: `${kind}Chakra`, amount: 1, whenStatus: PB }, { resource: BEAST, amount: 1, whenStatus: PB }],
  });

/** A Masterful Blitz: three Beast Chakra, and Formless Fist after it. */
const blitz = (spec: ActionSpec): ActionSpec =>
  ws({ ...spec, cost: [{ resource: BEAST, amount: 3 }, ...(spec.cost || [])], grant: [{ status: "formless" }] });

// The Balance's four openers of patch 7.0, each as its chart has it, with two things the charts
// leave out: Form Shift before the pull (Dragon Kick needs its Formless Fist for Opo-opo's Fury),
// and the Forbidden Chakra again whenever five chakra are open (the charts show the first one).
const FORM_SHIFT = { a: 4262, at: -5 };
const OPENERS: Opener[] = [
  {
    // Perfect Balance and the potion after the first Dragon Kick, Brotherhood and Riddle of Fire before the 4th weaponskill
    name: "Double Lunar, buffs at 5 s",
    prepull: [FORM_SHIFT],
    steps: [74, 69, -1, 36945, 74, 7396, 7395, 36945, 3547, 25766, 36948, 3547, 74, 36949, 36950, 3547, 36945, 69, 74, 3547, 36945, 3547, 74, 36948, 36945],
  },
  {
    // the potion 1.4 seconds before the pull, the buffs a weaponskill later
    name: "Double Lunar, buffs at 7 s",
    prepull: [FORM_SHIFT, { a: -1, at: -1.4 }],
    steps: [74, 69, 3547, 36945, 74, 36945, 7396, 7395, 36948, 25766, 74, 3547, 36949, 36950, 3547, 36945, 69, 74, 3547, 36945, 74, 3547, 36948, 36945, 3547, 61],
  },
  {
    // Twin Snakes, Demolish and Leaping Opo under Perfect Balance: Rising Phoenix first
    name: "Solar Lunar, buffs at 5 s",
    prepull: [FORM_SHIFT],
    steps: [74, 69, 61, -1, 66, 7396, 7395, 36945, 3547, 25766, 25768, 3547, 74, 36949, 36950, 3547, 36945, 69, 74, 3547, 36945, 3547, 74, 36948, 36945],
  },
  {
    name: "Solar Lunar, buffs at 7 s",
    prepull: [FORM_SHIFT],
    steps: [74, 69, -1, 61, 36945, 66, 7396, 7395, 25768, 3547, 25766, 74, 36949, 3547, 36950, 36945, 69, 3547, 74, 36945, 3547, 74, 36948, 3547, 36945, 36946],
  },
];

export const MNK: JobDef = {
  job: "MNK",
  mainStat: "Strength",
  role: "other",
  melee: true,
  jobMod: 110,
  trait: 1,
  haste: 20,
  autoAttack: { potency: 90, delay: 2.56 },
  speed: "sks",
  defaultStats: meleeStats(484),
  openers: OPENERS,
  icons: "Monk",
  roleIcons: "melee",
  resources: [
    {
      id: CHAKRA,
      name: { en: "Chakra", de: "Schatten-Chakren", fr: "Chakras", ja: "闘気", cn: "斗气" },
      max: 5,
      start: 5,
      step: 1,
      maxWith: { status: "brotherhood", max: 10 },
    },
    { id: "opoFury", name: { en: "Opo-opo's Fury", de: "Rechtschaffene Opo-Opo-Faust", fr: "Fureur de l'opo-opo", ja: "壱の功力", cn: "魔猿功力" }, max: 1, start: 0, step: 1 },
    { id: "raptorFury", name: { en: "Raptor's Fury", de: "Rechtschaffene Raptor-Faust", fr: "Fureur du raptor", ja: "弐の功力", cn: "盗龙功力" }, max: 1, start: 0, step: 1 },
    { id: "coeurlFury", name: { en: "Coeurl's Fury", de: "Rechtschaffene Coeurl-Faust", fr: "Fureur du coeurl", ja: "参の功力", cn: "猛豹功力" }, max: 2, start: 0, step: 1 },
    // how many Beast Chakra are open, whatever their kinds: the gauges of the kinds are the ones drawn
    { id: BEAST, name: { en: "Beast Chakra", de: "Tier-Chakren", fr: "Chakras bestiaux", ja: "チャクラ", cn: "脉轮" }, max: 3, start: 0, step: 1, hidden: true },
    { id: "opoChakra", name: { en: "Opo-opo Chakra", de: "Opo-Opo-Chakra", fr: "Chakra de l'opo-opo", ja: "魔猿のチャクラ", cn: "魔猿脉轮" }, max: 3, start: 0, step: 1 },
    { id: "raptorChakra", name: { en: "Raptor Chakra", de: "Raptor-Chakra", fr: "Chakra du raptor", ja: "走竜のチャクラ", cn: "盗龙脉轮" }, max: 3, start: 0, step: 1 },
    { id: "coeurlChakra", name: { en: "Coeurl Chakra", de: "Coeurl-Chakra", fr: "Chakra du coeurl", ja: "猛虎のチャクラ", cn: "猛豹脉轮" }, max: 3, start: 0, step: 1 },
    { id: "lunar", name: { en: "Lunar Nadi", de: "Mondnadi", fr: "Nadi lunaire", ja: "陰の闘気", cn: "太阴斗气" }, max: 1, start: 0, step: 1, noWaste: true },
    { id: "solar", name: { en: "Solar Nadi", de: "Sonnennadi", fr: "Nadi solaire", ja: "陽の闘気", cn: "太阳斗气" }, max: 1, start: 0, step: 1, noWaste: true },
  ],
  statuses: [
    { id: "opoForm", raw: 107, duration: 30, group: "form" },
    { id: "raptorForm", raw: 108, duration: 30, group: "form" },
    { id: "coeurlForm", raw: 109, duration: 30, group: "form" },
    { id: "formless", raw: 2513, duration: 30, group: "form" },
    { id: PB, raw: 110, duration: 20, stacks: 3 },
    { id: "riddleOfFire", raw: 1181, duration: 20, damage: 1.15 },
    { id: "firesRumination", raw: 3843, duration: 20 },
    { id: "riddleOfWind", raw: 2687, duration: 15, autoHaste: 50 },
    { id: "windsRumination", raw: 3842, duration: 15 },
    {
      id: "brotherhood", raw: 1185, duration: 20, damage: 1.05, party: "MNK.brotherhood",
      tick: { every: 1, gain: [{ resource: CHAKRA, amount: 0.5 }] },
    },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- the weaponskills of the three forms
    form("opo", { id: 74, potency: 320, gain: [{ resource: "opoFury", amount: 1, whenStatus: OPO }] }), // Dragon Kick
    form("opo", {
      id: 36945, potency: 260, cost: [{ resource: "opoFury", amount: 1, bonus: 200 }],
      when: OPO.map((status) => ({ status, critical: true, keep: true })),
    }), // Leaping Opo
    form("raptor", { id: 61, potency: 420, gain: [{ resource: "raptorFury", amount: 1 }] }), // Twin Snakes
    form("raptor", { id: 36946, potency: 340, cost: [{ resource: "raptorFury", amount: 1, bonus: 200 }] }), // Rising Raptor
    form("coeurl", { id: 66, potency: 360, positional: { side: "rear", potency: 420 }, gain: [{ resource: "coeurlFury", amount: 2 }] }), // Demolish
    form("coeurl", { id: 36947, potency: 310, positional: { side: "flank", potency: 370 }, cost: [{ resource: "coeurlFury", amount: 1, bonus: 150 }] }), // Pouncing Coeurl

    // ---- Masterful Blitz, and the weaponskills the Riddles give
    blitz({ id: 36948, potency: 900, targets: 35, spend: { of: KINDS, exactly: 1 }, gauges: { notAllFull: NADI }, gain: [{ resource: "lunar", amount: 1 }] }), // Elixir Burst
    blitz({ id: 25768, potency: 900, targets: 35, spend: { of: KINDS, exactly: 3 }, gauges: { notAllFull: NADI }, gain: [{ resource: "solar", amount: 1 }] }), // Rising Phoenix
    blitz({ id: 25765, potency: 600, spend: { of: KINDS, exactly: 2 }, gauges: { notAllFull: NADI }, gain: [{ resource: "lunar", amount: 1 }] }), // Celestial Revolution
    blitz({ id: 25769, potency: 1500, targets: 35, spend: { of: KINDS }, cost: [{ resource: "lunar", amount: 1 }, { resource: "solar", amount: 1 }] }), // Phantom Rush
    ws({ id: 36949, potency: 1040, targets: 35, requires: [{ status: "windsRumination" }], consume: ["windsRumination"] }), // Wind's Reply
    ws({ id: 36950, potency: 1400, targets: 35, requires: [{ status: "firesRumination" }], consume: ["firesRumination"], grant: [{ status: "formless" }] }), // Fire's Reply

    // ---- for several enemies
    form("opo", { id: 25767, potency: 120, targets: "all", when: OPO.map((status) => ({ status, critical: true, keep: true })) }), // Shadow of the Destroyer
    form("raptor", { id: 16473, potency: 140, targets: "all" }), // Four-point Fury
    form("coeurl", { id: 70, potency: 150, targets: "all" }), // Rockbreaker

    // ---- abilities that deal damage or feed it
    { id: 69, grant: [{ status: PB }], gauges: { empty: [BEAST] } }, // Perfect Balance
    { id: 7395, grant: [{ status: "riddleOfFire" }, { status: "firesRumination" }] }, // Riddle of Fire
    { id: 7396, grant: [{ status: "brotherhood" }] }, // Brotherhood
    { id: 25766, grant: [{ status: "riddleOfWind" }, { status: "windsRumination" }] }, // Riddle of Wind
    { id: 3547, icon: "The Forbidden Chakra", potency: 400, cost: [{ resource: CHAKRA, amount: 5 }] }, // the Forbidden Chakra
    { id: 16474, potency: 160, targets: "all", cost: [{ resource: CHAKRA, amount: 5 }] }, // Enlightenment

    // ---- what Fill leaves to the player
    { id: 4262, utility: true, grant: [{ status: "formless" }] }, // Form Shift
    // 80 more for each chakra, and all of them are closed
    { id: 16476, potency: 780, utility: true, cost: [{ resource: CHAKRA, amount: 1, bonus: 80, all: true }] }, // Six-sided Star
    { id: 7394, utility: true }, // Riddle of Earth
    { id: 65, utility: true }, // Mantra
    { id: 25762, utility: true }, // Thunderclap
    ...MELEE_ROLE_ACTIONS,
  ],
};
