import { ActionSpec, Grant, JobDef, Opener, StatusDef } from "../model";
import { RANGED_ROLE_ACTIONS, rangedStats } from "./roles";

/*
  Bard at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/BRD.json, with the
  traits of level 100); BRD.spec.ts and jobs.spec.ts compare them.
   - The three songs shut each other out. Each is a buff on the Bard as its tooltip says (the
     Wanderer's Minuet 2% critical hit rate, Mage's Ballad 1% damage, Army's Paeon 3% direct hit
     rate), and can only be sung in combat. Each grants its coda; Radiant Finale needs at least
     one, empties them, and is as strong as the number it emptied: 2, 4 or 6% damage, and a
     Radiant Encore of 700, 800 or 1,100.
   - A Repertoire, from a song or from Empyreal Arrow: 5 Soul Voice always; under the Minuet one
     more Repertoire, up to 3, for Pitch Perfect (100, 220 or 360 for one, two or three, and it
     takes them all); under Army's Paeon one more, up to 4, each 4% off the global cooldown and
     the auto-attack delay while Paeon lasts; under Mage's Ballad 7.5 s off the recast of
     Heartbreak Shot and Rain of Death. The Repertoire count empties when the song ends or
     another is sung. Empyreal Arrow gives one for sure while a song is up (Enhanced Empyreal Arrow).
   - Singing the Minuet or the Ballad while Army's Paeon has Repertoire, or while Army's Ethos is
     up, grants Army's Muse by that count (1, 2, 4 or 12% haste for 10 s); Paeon running out with
     Repertoire leaves Army's Ethos with it (Enhanced Army's Paeon).
   - Apex Arrow takes all the Soul Voice, at least 20: 140 at 20 to 700 at 100 in a straight line.
     With 80 or more it grants Blast Arrow Ready, and Blast Arrow is shown in its place.
   - Refulgent Arrow and Shadowbite need Hawk's Eye or Barrage. Under Barrage Refulgent Arrow
     strikes three times and Shadowbite deals 300; Barrage also grants Resonant Arrow Ready.
   - Iron Jaws starts Caustic Bite and Stormbite over, each only while it is on the target: full
     duration, with the buffs and the potion of now.
  Random procs are whole procs at their average rate: each chance adds to a hidden counter, and
  the effect happens when it reaches 1 (Hawk's Eye at 35%: on every third Burst Shot, bite or
  Iron Jaws; a song's Repertoire at 80%: on four ticks of five). A proc that comes while Hawk's
  Eye is up only grants it again, as in the game.
  Not from tooltips:
   - A song's chance of a Repertoire comes every 3 s from its use, fifteen times; the game rolls
     it on a server tick, which is not in step with the use: an approximation. One counter serves
     all three songs.
   - When Barrage and Hawk's Eye are both up, Refulgent Arrow and Shadowbite spend Barrage and
     Hawk's Eye stays (the planning session's understanding; no tooltip says which is spent).
   - Army's Muse ends Army's Ethos when it is granted from it.
   - The auto-attack's potency, 80: xivgear.app's job data for the ranged physical DPS
     (RANGE_AUTO_POTENCY), as for the Machinist. The bow's delay, 3.04, is the weapons'.
   - Fill sings the songs in the usual order, the Wanderer's Minuet first, then Mage's Ballad 43 s
     after it, Army's Paeon 43 s after that and the Minuet again 34 s after Paeon: the usual
     two-minute cycle, from the planning session's recollection of The Balance's guide, not checked.
     Battle Voice, Radiant Finale and Raging Strikes are used by Fill only in the 7.5 s after the
     Minuet (Battle Voice and Radiant Finale after the next weaponskill, then Raging Strikes, as a
     player does): the Finale waits for it, though its recast is 110 s.
  The lower levels' actions the traits upgrade (Heavy Shot, Straight Shot, Venomous Bite,
  Windbite, Quick Nock, Wide Volley, Bloodletter) are not listed.
*/

const SOUL_VOICE = "soulVoice";
const REPERTOIRE = "repertoire";
const MINUET = "minuet";
const BALLAD = "ballad";
const PAEON = "paeon";
const CODAS = ["wanderersCoda", "magesCoda", "armysCoda"];
const HAWK = "hawksEye";
const CAUSTIC = 7406;
const STORMBITE = 7407;
const HEARTBREAK = 36975;

// The Balance's three Bard openers of Dawntrail, each as its chart has it (patch in the title line),
// with what the charts leave to the player ("Use Pitch Perfect at three stacks as able, Heartbreak
// Shot as able, and Refulgent procs as you get them"), marked "added" below: Pitch Perfect at the
// first free ability slot after the third Repertoire, where one more would be lost, and Heartbreak
// Shot at the first free slot after a charge is back, where the next would be lost. The procs at
// their average rate give each Refulgent Arrow its Hawk's Eye and waste none, so no Burst Shot and
// Refulgent Arrow trade places.
const POTION_STEP = -1;
const OPENERS: Opener[] = [
  {
    // Dawntrail 7.0. The chart's first Heartbreak Shot, "as the countdown hits zero" before Stormbite,
    // is a step before the pull at -0.5 s: an ability cannot come before the first weaponskill of
    // the steps, and a later one would hold Stormbite back
    name: "Adjusted Standard Opener (2.48 GCD ideal)",
    gcd: 2.48,
    prepull: [{ a: HEARTBREAK, at: -0.5 }],
    steps: [
      STORMBITE, 3559, 3558, CAUSTIC, POTION_STEP, 118, 16495, 25785, 101, 16495, 107, 7409, 3562,
      7404, // added
      36977, 36976, 3558,
      7404, // added
      7409,
      HEARTBREAK, // added
      16495, 3560, 16495, 7404,
    ],
  },
  {
    // Dawntrail 7.05
    name: "2.49 Standard Opener (comfy)",
    gcd: 2.49,
    prepull: [{ a: POTION_STEP, at: -0.7 }],
    steps: [
      STORMBITE, HEARTBREAK, 3559, CAUSTIC, 3558, 25785, 16495, 118, 101, 16495, 107, 7409, 3562,
      7404, // added
      36977, 36976,
      HEARTBREAK, // added
      7409, 3558,
      7404, // added
      16495, 3560, 16495, 7404,
    ],
  },
  {
    // Dawntrail 7.0
    // (the chart is for 2.49 or 2.50: played at 2.50, the default stats' own)
    name: "3-6-9 Opener (2.49 or 2.50 GCD)",
    gcd: 2.5,
    prepull: [],
    steps: [
      STORMBITE, HEARTBREAK, 3559, CAUSTIC, POTION_STEP, 25785, 16495, 118, 101, 16495, 3558, 36977, 107,
      7404, // added
      7409, 3562, 36976,
      HEARTBREAK, // added
      7409, 16495, 3560,
      7404, // added, before Empyreal Arrow: after it the Repertoire it gives would be lost
      3558, 16495, 7404,
    ],
  },
];

/** A weaponskill with a 35% chance of Hawk's Eye. */
const hawk = (spec: ActionSpec): ActionSpec => ({ ...spec, grant: [...(spec.grant || []), { status: HAWK, chance: 0.35 }] });

/** A song: 45 s, one at a time, and a tick every 3 s with an 80% chance of a Repertoire. */
const song = (id: string, raw: number, effect: Partial<StatusDef>, tick: Partial<StatusDef["tick"]>): StatusDef => ({
  id,
  raw,
  duration: 45,
  group: "song",
  // the songs are party buffs in the game: the opener image does not draw them unless switched on
  image: false,
  ...effect,
  tick: { every: 3, chance: 0.8, proc: REPERTOIRE, gain: [], ...tick },
});

/** Singing the Minuet or the Ballad after Army's Paeon: Army's Muse by the Repertoire it had, or by Army's Ethos. */
const MUSE: Grant[] = [
  { status: "armysMuse", whenStatus: PAEON, stacksFrom: { resource: REPERTOIRE } },
  { status: "armysMuse", whenStatus: "armysEthos", stacksFrom: { status: "armysEthos" } },
];

export const BRD: JobDef = {
  job: "BRD",
  mainStat: "Dexterity",
  role: "other",
  melee: false,
  jobMod: 115,
  trait: 1.2,
  autoAttack: { potency: 80, delay: 3.04 },
  speed: "sks",
  defaultStats: rangedStats(506),
  openers: OPENERS,
  // Fill sings them in this order, each after the one before has been up its share of two minutes
  order: [
    { id: 3559, after: 43 },
    { id: 114, after: 43 },
    { id: 116, after: 34 },
  ],
  // and the buffs with the Minuet: Battle Voice, Radiant Finale, Raging Strikes
  burst: { ids: [118, 25785, 101], within: 7.5 },
  icons: "Bard",
  roleIcons: "prange",
  resources: [
    {
      id: SOUL_VOICE,
      name: { en: "Soul Voice Gauge", de: "Seelenstimmen-Balken", fr: "Jauge de voix de l'âme", ja: "ソウルボイス", cn: "灵魂之声" },
      max: 100,
      start: 0,
      step: 10,
    },
    {
      // the count the Song Gauge shows: it belongs to the song that is sung
      id: REPERTOIRE,
      name: { en: "Repertoire", de: "Virtuose", fr: "Inspiration poétique", ja: "詩心", cn: "诗心" },
      max: 4,
      start: 0,
      step: 1,
      under: [
        { status: MINUET, max: 3 },
        { status: PAEON, max: 4 },
        { status: BALLAD, max: 0 },
      ],
    },
    // the codas of the Song Gauge: a song sung again while its coda is there loses nothing
    {
      id: "wanderersCoda",
      name: { en: "Wanderer's Coda", de: "Coda des Wanderers", fr: "Coda du vagabond", ja: "旅神のコーダ", cn: "放浪神的尾声" },
      max: 1,
      start: 0,
      step: 1,
      noWaste: true,
    },
    {
      id: "magesCoda",
      name: { en: "Mage's Coda", de: "Coda des Weisen", fr: "Coda du mage", ja: "賢人のコーダ", cn: "贤者的尾声" },
      max: 1,
      start: 0,
      step: 1,
      noWaste: true,
    },
    {
      id: "armysCoda",
      name: { en: "Army's Coda", de: "Coda des Kriegers", fr: "Coda martiale", ja: "軍神のコーダ", cn: "军神的尾声" },
      max: 1,
      start: 0,
      step: 1,
      noWaste: true,
    },
  ],
  statuses: [
    song(MINUET, 2216, { critical: 0.02 }, { gain: [{ resource: REPERTOIRE, amount: 1 }, { resource: SOUL_VOICE, amount: 5 }] }),
    song(BALLAD, 2217, { damage: 1.01 }, { gain: [{ resource: SOUL_VOICE, amount: 5 }], reduce: [{ action: HEARTBREAK, seconds: 7.5 }] }),
    song(
      PAEON,
      2218,
      { directHit: 0.03, hastePer: { resource: REPERTOIRE, haste: 4 }, leaves: { status: "armysEthos", stacksFrom: REPERTOIRE } },
      { gain: [{ resource: REPERTOIRE, amount: 1 }, { resource: SOUL_VOICE, amount: 5 }] }
    ),
    { id: "ragingStrikes", raw: 125, duration: 20, damage: 1.15 },
    { id: "battleVoice", raw: 141, duration: 20, directHit: 0.2, party: "BRD.voice" },
    // as strong as the codas it emptied
    { id: "radiantFinale", raw: 2964, duration: 20, strength: true, damageByStacks: [1.02, 1.04, 1.06], party: "BRD.finale" },
    { id: "radiantEncoreReady", raw: 3863, duration: 30, strength: true },
    { id: "barrage", raw: 128, duration: 10 },
    { id: "resonantArrowReady", raw: 3862, duration: 30 },
    { id: HAWK, raw: 3861, duration: 30 },
    { id: "blastArrowReady", raw: 2692, duration: 10 },
    { id: "armysMuse", raw: 1932, duration: 10, strength: true, hasteByStacks: [1, 2, 4, 12], group: "army" },
    { id: "armysEthos", raw: 1933, duration: 30, strength: true, group: "army" },
    // the damage over time on the target
    { id: "causticBite", raw: 1200, duration: 45, upkeep: true },
    { id: "stormbite", raw: 1201, duration: 45, upkeep: true },
    { id: "medicated", raw: 49, duration: 30, potion: true },
  ],
  actions: [
    // ---- weaponskills
    hawk({ id: 16495, potency: 220 }), // Burst Shot
    {
      id: 7409, potency: 280, requires: [{ any: [HAWK, "barrage"] }],
      // Barrage first: it is spent, and Hawk's Eye stays
      when: [{ status: "barrage", hits: 3 }, { status: HAWK }],
    }, // Refulgent Arrow
    hawk({ id: CAUSTIC, potency: 150, dot: { potency: 20, duration: 45, status: "causticBite" } }), // Caustic Bite
    hawk({ id: STORMBITE, potency: 100, dot: { potency: 25, duration: 45, status: "stormbite" } }), // Stormbite
    hawk({ id: 3560, potency: 100, refresh: [CAUSTIC, STORMBITE] }), // Iron Jaws
    {
      id: 16496, potency: 140, targets: "all", requires: [{ status: "blastArrowReady", not: true }],
      cost: [{ resource: SOUL_VOICE, amount: 20, growTo: 700 }],
      grant: [{ status: "blastArrowReady", atLeast: { resource: SOUL_VOICE, amount: 80 } }],
    }, // Apex Arrow
    { id: 25784, potency: 700, targets: 50, requires: [{ status: "blastArrowReady" }], consume: ["blastArrowReady"] }, // Blast Arrow
    { id: 36976, potency: 640, targets: 50, requires: [{ status: "resonantArrowReady" }], consume: ["resonantArrowReady"] }, // Resonant Arrow
    {
      id: 36977, targets: 50, requires: [{ status: "radiantEncoreReady" }], consume: ["radiantEncoreReady"],
      potencyBy: { status: "radiantEncoreReady", potency: [700, 800, 1100] },
    }, // Radiant Encore

    // ---- for several enemies
    hawk({ id: 25783, potency: 140, targets: "all" }), // Ladonsbite
    { id: 16494, potency: 200, targets: "all", requires: [{ any: [HAWK, "barrage"] }], when: [{ status: "barrage", potency: 300 }, { status: HAWK }] }, // Shadowbite

    // ---- the songs
    { id: 3559, icon: "The Wanderer's Minuet", inCombat: true, grant: [{ status: MINUET }, ...MUSE], gain: [{ resource: "wanderersCoda", amount: 1 }] }, // the Wanderer's Minuet
    { id: 114, inCombat: true, grant: [{ status: BALLAD }, ...MUSE], gain: [{ resource: "magesCoda", amount: 1 }] }, // Mage's Ballad
    { id: 116, inCombat: true, grant: [{ status: PAEON }], gain: [{ resource: "armysCoda", amount: 1 }] }, // Army's Paeon

    // ---- abilities that deal damage or feed it
    { id: 101, grant: [{ status: "ragingStrikes" }] }, // Raging Strikes
    { id: 118, grant: [{ status: "battleVoice" }] }, // Battle Voice
    {
      id: 25785, spend: { of: CODAS },
      grant: [{ status: "radiantFinale", bySpend: true }, { status: "radiantEncoreReady", bySpend: true }],
    }, // Radiant Finale
    { id: 107, grant: [{ status: "barrage" }, { status: "resonantArrowReady" }] }, // Barrage
    { id: 3558, potency: 260, ticks: [MINUET, BALLAD, PAEON] }, // Empyreal Arrow
    { id: 3562, potency: 400 }, // Sidewinder
    { id: HEARTBREAK, potency: 180 }, // Heartbreak Shot
    { id: 117, potency: 100, targets: "all" }, // Rain of Death
    { id: 7404, targets: 50, requires: [{ status: MINUET }], cost: [{ resource: REPERTOIRE, amount: 1, byAmount: [100, 220, 360] }] }, // Pitch Perfect

    // ---- the rest takes a weave slot and its own recast, nothing else
    { id: 7405, utility: true, recast: 90 }, // Troubadour
    { id: 7408, utility: true }, // Nature's Minne
    { id: 3561, icon: "The Warden's Paean", utility: true }, // the Warden's Paean
    { id: 112, utility: true }, // Repelling Shot
    ...RANGED_ROLE_ACTIONS,
  ],
};
