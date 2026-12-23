import { ActionSpec, DelayedHit, JobDef, Requirement } from "../model";
import { CASTER_MP, CASTER_ROLE_ACTIONS, casterStats, LUCID_DREAMING, SWIFTCAST } from "./roles";

/*
  Summoner at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/SMN.json, with the
  traits of level 100); SMN.spec.ts and jobs.spec.ts compare them. MP costs are the game data's
  (`mp`), as tooltips do not give them.
   - The three summons, Summon Solar Bahamut, Summon Bahamut and Summon Phoenix, are spells on the
     global cooldown with one recast of 60 s of their own (speed shortens it, as a weaponskill's own
     recast). They take turns, Solar, Bahamut, Solar, Phoenix, the first of a fight being Solar:
     hidden marks the model keeps (`nextBahamut`, `nextPhoenix`, `phoenixAfter`) say which comes
     next. They are forms of one button, as in the game: a loop that names Summon Bahamut plays
     Summon Phoenix in a pass where that one comes (`button`). So are the three Impulses, the three
     Flares and Brand of Purgatory, the three Enkindles, and Sunflare, Deathflare and Rekindle.
   - Each summon grants Ruby Arcanum, Topaz Arcanum and Emerald Arcanum (gauges of one) and its
     trance for 15 s: Lightwyrm, Dreadwyrm or Firebird Trance, which the game shows as no status.
     Solar Bahamut also grants Refulgent Lux. In a trance Ruin III and Tri-disaster are the trance's
     Impulse and Flare: the model has them need that no trance is up, and the Impulses their own.
     Ruin III and Tri-disaster are on no button: an Impulse placed after the trance fails.
   - The Enkindles share a recast of 20 s, and so do Sunflare, Deathflare and Rekindle; each needs
     its trance. Exodus, Akh Morn and Revelation are the pet's hits.
   - A primal (Summon Ifrit II, Titan II, Garuda II) costs its Arcanum, is one hit of the pet, and
     grants its attunement: 2 Fire, 4 Earth, 4 Wind, for 30 s (hidden statuses `ifrit`, `titan`,
     `garuda`: the attunement is gone with them). Ifrit grants Ifrit's Favor, Garuda Garuda's Favor.
     Each Rite and Catastrophe costs a stack of attunement and its MP; Ruby Rite takes 3 s of global
     cooldown and a cast of 2.8 s, Emerald Rite 1.5 s, as the game data has them. Topaz Rite and
     Topaz Catastrophe grant Titan's Favor, for Mountain Buster.
   - Crimson Cyclone needs Ifrit's Favor and grants Crimson Strike Ready; Slipstream needs Garuda's
     Favor, takes 3.5 s of global cooldown and a cast of 3 s, and leaves a windstorm on the ground
     (30 potency every 3 s for 15 s, each tick with the buffs of its moment).
   - Energy Drain and Energy Siphon (one recast) give 2 Aetherflow and Further Ruin; Necrotize and
     Painflare cost 1 Aetherflow; Ruin IV needs Further Ruin. Searing Light grants Ruby's Glimmer,
     for Searing Flash, and is the Summoner's own: the party's copy of it is not counted.
   - Spells without MP in the game data cost none here: the summons, the primals, Crimson Cyclone,
     Crimson Strike and Slipstream.
   - The opener is The Balance's "Dawntrail General Opener" of patch 7.5, as its chart has it.
  Not from tooltips:
   1. A pet's hits land later than the order: a summon's four attacks (Luxwave, Wyrmwave, Scarlet
      Flame) 3, 6, 9 and 12 s after it, an Enkindle's hit 2 s after, a primal's 1.5 s after. That a
      summon attacks four times is the community's count; the moments are estimates. Unverified.
   2. A pet's damage: its weapon counts a job modifier of 100 (xivgear.app's `wdMulti` for pet
      actions), it gets no party bonus, and its Intelligence is taken as the summoner's own.
      xivgear.app has no Summoner sim: the last point is unverified.
   3. A trance begins 0.6 s after the summon is used (when it takes effect), so that six spells
      fit in its 15 s at a 2.5 s global cooldown, as in the game.
   4. A favor and Crimson Strike Ready end when the next primal or summon is called (the tooltips
      say "upon execution of certain summoner actions").
   5. A primal cannot be summoned during a trance nor while attunement is left; a summon can be
      called while attunement is left, and the stacks stay for their 30 s (the game's buttons; not
      in a tooltip). Unverified for the second half.
   6. Lucid Dreaming restores 550 MP a tick (potency 55, seven ticks); MP comes back by itself at
      200 every 3 s in a fight. The community's figures.
   7. Carbuncle is taken as summoned.
   8. The Rites' and Catastrophes' MP (300) is the game data's cost of types 72 to 74, read as MP by
      the pattern of its values (3 is 300 MP, as Ruin III's), not checked in the game.
  Fill uses Lucid Dreaming as soon as it is ready with 7,000 MP or less (`refill`). Radiant Aegis,
  Physick, Resurrection, Summon Carbuncle, Rekindle, Lux Solaris and the role actions but Swiftcast
  and Lucid Dreaming deal no damage: Fill does not add them.
  Not listed: what the traits replaced at level 100 (Ruin, Ruin II, Outburst, Fester, Aethercharge,
  Dreadwyrm Trance, Summon Ruby, Topaz and Emerald, Summon Ifrit, Titan and Garuda, the lower Rites,
  Ruins, Outbursts and Disasters), the buttons the game swaps (Astral Flow, Gemshine, Precious
  Brilliance: their forms are listed), and the pets' own actions (Luxwave, Wyrmwave, Scarlet Flame,
  Exodus, Akh Morn, Revelation, Everlasting Flight, Inferno, Earthen Fury, Aerial Blast and the
  others: they are the hits of the actions that order them).
*/

const MP = "mp";
const AETHERFLOW = "aetherflow";
const RUBY = "ruby";
const TOPAZ = "topaz";
const EMERALD = "emerald";
const FIRE = "fire";
const EARTH = "earth";
const WIND = "wind";
const SOLAR = 36992;
const SWIFTCAST_ID = 7561;
const LUCID = 7562;

/** What it costs in MP, as the game data has it. */
const mp = (amount: number) => ({ resource: MP, amount });
/** In no trance: the game shows Ruin III and Tri-disaster, and lets a primal be summoned, only then. */
const NO_TRANCE: Requirement[] = [{ status: "solar", not: true }, { status: "bahamut", not: true }, { status: "phoenix", not: true }];
/** A primal or a summon ends the favors there are. */
const FAVORS = ["ifritsFavor", "titansFavor", "garudasFavor", "crimsonStrikeReady"];
/** Every summon grants one of each Arcanum. */
const ARCANUM = [RUBY, TOPAZ, EMERALD].map((resource) => ({ resource, amount: 1 }));

/** A demi-summon's four attacks, in seconds after the summon. */
const demiHits = (potency: number): DelayedHit[] => [3, 6, 9, 12].map((delay) => ({ delay, potency }));

/** A summon: on the button of the three, with the Arcanum, its trance and its pet's attacks. */
const summon = (spec: ActionSpec & { trance: string; attack: number }): ActionSpec => {
  const { trance, attack, ...rest } = spec;
  return {
    button: "summon",
    gain: ARCANUM,
    pet: true,
    hits: demiHits(attack),
    ...rest,
    grant: [...(rest.grant || []), { status: trance, delay: 0.6 }],
    consume: [...(rest.consume || []), ...FAVORS],
  };
};

/** A primal: its Arcanum, its one hit, its attunement and the status it lasts with. */
const primal = (id: number, arcanum: string, attunement: string, stacks: number, status: string, favor?: string): ActionSpec => ({
  id,
  cost: [{ resource: arcanum, amount: 1 }],
  requires: NO_TRANCE,
  gauges: { empty: [FIRE, EARTH, WIND] },
  pet: true,
  hits: [{ delay: 1.5, potency: 800, targets: 50 }],
  gain: [{ resource: attunement, amount: stacks }],
  grant: [{ status }, ...(favor ? [{ status: favor }] : [])],
  consume: FAVORS,
});

/** An Enkindle: the pet's one hit, in its trance. */
const enkindle = (id: number, trance: string, potency: number): ActionSpec => ({
  id,
  button: "enkindle",
  requires: [{ status: trance }],
  pet: true,
  hits: [{ delay: 2, potency, targets: 50 }],
});

export const SMN: JobDef = {
  job: "SMN",
  mainStat: "Intelligence",
  role: "other",
  melee: false,
  jobMod: 115,
  trait: 1.3,
  autoAttack: { potency: 0, delay: 3 },
  speed: "sps",
  defaultStats: casterStats(506),
  // The Balance's "Dawntrail General Opener" of patch 7.5: Ruin III before the pull, the potion
  // after Summon Solar Bahamut, six Umbral Impulses with the burst woven between them, then Titan
  // with its four Topaz Rites and Mountain Busters, and Garuda with Swiftcast into Slipstream
  openers: [
    {
      prepull: [{ a: 3579, at: -1.5 }],
      steps: [
        SOLAR, -1, 36994, 25801, 36994, 36994, 16508, 36994, 36998, 36990, 36994, 36996, 36990, 36994, 36991,
        25839, 25824, 25836, 25824, 25836, 25824, 25836, 25824, 25836, 25840, SWIFTCAST_ID, 25837,
      ],
    },
  ],
  icons: "Summoner",
  roleIcons: "mrange",
  // its Intelligence is the summoner's own, and its weapon has no job modifier
  pet: { mainStatOffset: 0, jobMod: 100 },
  refill: { id: LUCID, resource: MP, below: 7000 },
  resources: [
    CASTER_MP,
    { id: AETHERFLOW, name: { en: "Aetherflow", de: "Ätherfluss", fr: "Flux d'éther", ja: "エーテルフロー", cn: "以太超流" }, max: 2, start: 0, step: 1 },
    { id: RUBY, name: { en: "Ruby Arcanum", de: "Rubin-Arkanum", fr: "Arcane rubis", ja: "ルビーの神秘", cn: "红宝石的奥秘" }, max: 1, start: 0, step: 1 },
    { id: TOPAZ, name: { en: "Topaz Arcanum", de: "Topas-Arkanum", fr: "Arcane topaze", ja: "トパーズの神秘", cn: "黄宝石的奥秘" }, max: 1, start: 0, step: 1 },
    { id: EMERALD, name: { en: "Emerald Arcanum", de: "Smaragd-Arkanum", fr: "Arcane émeraude", ja: "エメラルドの神秘", cn: "绿宝石的奥秘" }, max: 1, start: 0, step: 1 },
    { id: FIRE, name: { en: "Fire Attunement", de: "Feueräther", fr: "Syntonie de feu", ja: "ファイアエーテル", cn: "火属性以太" }, max: 2, start: 0, step: 1, needs: "ifrit" },
    { id: EARTH, name: { en: "Earth Attunement", de: "Erdäther", fr: "Syntonie de terre", ja: "アースエーテル", cn: "土属性以太" }, max: 4, start: 0, step: 1, needs: "titan" },
    { id: WIND, name: { en: "Wind Attunement", de: "Windäther", fr: "Syntonie de vent", ja: "ウィンドエーテル", cn: "风属性以太" }, max: 4, start: 0, step: 1, needs: "garuda" },
  ],
  statuses: [
    { id: "medicated", raw: 49, duration: 30, potion: true },
    SWIFTCAST,
    LUCID_DREAMING,
    // the trances: the game shows them as no status
    { id: "solar", raw: 0, nameOf: SOLAR, duration: 15, group: "trance" },
    { id: "bahamut", raw: 0, nameOf: 7427, duration: 15, group: "trance" },
    { id: "phoenix", raw: 0, nameOf: 25831, duration: 15, group: "trance" },
    // which summon comes next: marks the model keeps
    { id: "nextBahamut", raw: 0, nameOf: 7427, duration: 0, hidden: true },
    { id: "nextPhoenix", raw: 0, nameOf: 25831, duration: 0, hidden: true },
    { id: "phoenixAfter", raw: 0, nameOf: 25831, duration: 0, hidden: true },
    // the primal that is out, for the 30 s of its attunement
    { id: "ifrit", raw: 0, nameOf: 25838, duration: 30, group: "primal", hidden: true },
    { id: "titan", raw: 0, nameOf: 25839, duration: 30, group: "primal", hidden: true },
    { id: "garuda", raw: 0, nameOf: 25840, duration: 30, group: "primal", hidden: true },
    // they last until used, or until the next primal or summon
    { id: "ifritsFavor", raw: 2724, duration: 0 },
    { id: "titansFavor", raw: 2853, duration: 0 },
    { id: "garudasFavor", raw: 2725, duration: 0 },
    { id: "crimsonStrikeReady", raw: 4403, duration: 0 },
    { id: "furtherRuin", raw: 2701, duration: 60 },
    { id: "rubysGlimmer", raw: 3873, duration: 30 },
    { id: "refulgentLux", raw: 3874, duration: 30 },
    { id: "searingLight", raw: 2703, duration: 20, damage: 1.05, party: "SMN.searing" },
    // only drawn: the patch of Slipstream
    { id: "slipstream", raw: 2706, duration: 15 },
  ],
  actions: [
    // ---- the summons, one button: Solar, Bahamut, Solar, Phoenix
    summon({
      id: SOLAR, // Summon Solar Bahamut
      trance: "solar",
      attack: 160, // Luxwave
      requires: [{ status: "nextBahamut", not: true }, { status: "nextPhoenix", not: true }],
      grant: [{ status: "nextPhoenix", whenStatus: "phoenixAfter" }, { status: "nextBahamut", unlessStatus: "phoenixAfter" }, { status: "refulgentLux" }],
      consume: ["phoenixAfter"],
    }),
    // Summon Bahamut
    summon({ id: 7427, trance: "bahamut", attack: 150, requires: [{ status: "nextBahamut" }], consume: ["nextBahamut"], grant: [{ status: "phoenixAfter" }] }), // Wyrmwave
    // Summon Phoenix
    summon({ id: 25831, trance: "phoenix", attack: 150, requires: [{ status: "nextPhoenix" }], consume: ["nextPhoenix"] }), // Scarlet Flame

    // ---- in a trance
    { id: 36994, button: "impulse", potency: 640, requires: [{ status: "solar" }], cost: [mp(300)] }, // Umbral Impulse
    { id: 25820, button: "impulse", potency: 500, requires: [{ status: "bahamut" }], cost: [mp(300)] }, // Astral Impulse
    { id: 16514, button: "impulse", potency: 580, requires: [{ status: "phoenix" }], cost: [mp(300)] }, // Fountain of Fire
    { id: 36995, button: "flare", potency: 300, targets: "all", requires: [{ status: "solar" }], cost: [mp(300)] }, // Umbral Flare
    { id: 25821, button: "flare", potency: 180, targets: "all", requires: [{ status: "bahamut" }], cost: [mp(300)] }, // Astral Flare
    { id: 16515, button: "flare", potency: 240, targets: "all", requires: [{ status: "phoenix" }], cost: [mp(300)] }, // Brand of Purgatory
    enkindle(36998, "solar", 1500), // Enkindle Solar Bahamut: Exodus
    enkindle(7429, "bahamut", 1300), // Enkindle Bahamut: Akh Morn
    enkindle(16516, "phoenix", 1300), // Enkindle Phoenix: Revelation
    { id: 36996, button: "astralFlow", potency: 1000, targets: 50, requires: [{ status: "solar" }] }, // Sunflare
    { id: 3582, button: "astralFlow", potency: 500, targets: 50, requires: [{ status: "bahamut" }] }, // Deathflare
    // heals: Fill does not add it
    { id: 25830, button: "astralFlow", utility: true, requires: [{ status: "phoenix" }] }, // Rekindle
    { id: 36997, utility: true, requires: [{ status: "refulgentLux" }], consume: ["refulgentLux"] }, // Lux Solaris

    // ---- out of a trance
    { id: 3579, potency: 400, requires: NO_TRANCE, cost: [mp(300)] }, // Ruin III
    { id: 25826, potency: 120, targets: "all", requires: NO_TRANCE, cost: [mp(300)] }, // Tri-disaster
    { id: 7426, potency: 520, targets: 60, requires: [{ status: "furtherRuin" }], consume: ["furtherRuin"], cost: [mp(400)] }, // Ruin IV

    // ---- the primals and what they allow
    primal(25838, RUBY, FIRE, 2, "ifrit", "ifritsFavor"), // Summon Ifrit II: Inferno
    primal(25839, TOPAZ, EARTH, 4, "titan"), // Summon Titan II: Earthen Fury
    primal(25840, EMERALD, WIND, 4, "garuda", "garudasFavor"), // Summon Garuda II: Aerial Blast
    { id: 25823, potency: 620, cost: [{ resource: FIRE, amount: 1 }, mp(300)] }, // Ruby Rite
    { id: 25824, potency: 340, cost: [{ resource: EARTH, amount: 1 }, mp(300)], grant: [{ status: "titansFavor" }] }, // Topaz Rite
    { id: 25825, potency: 280, cost: [{ resource: WIND, amount: 1 }, mp(300)] }, // Emerald Rite
    { id: 25832, potency: 210, targets: "all", cost: [{ resource: FIRE, amount: 1 }, mp(300)] }, // Ruby Catastrophe
    { id: 25833, potency: 140, targets: "all", cost: [{ resource: EARTH, amount: 1 }, mp(300)], grant: [{ status: "titansFavor" }] }, // Topaz Catastrophe
    { id: 25834, potency: 100, targets: "all", cost: [{ resource: WIND, amount: 1 }, mp(300)] }, // Emerald Catastrophe
    { id: 25836, potency: 160, targets: 60, requires: [{ status: "titansFavor" }], consume: ["titansFavor"] }, // Mountain Buster
    {
      id: 25835, potency: 560, targets: 60, requires: [{ status: "ifritsFavor" }], consume: ["ifritsFavor"], grant: [{ status: "crimsonStrikeReady" }],
    }, // Crimson Cyclone
    { id: 25885, potency: 560, targets: 60, requires: [{ status: "crimsonStrikeReady" }], consume: ["crimsonStrikeReady"] }, // Crimson Strike
    {
      id: 25837, potency: 520, targets: 60, requires: [{ status: "garudasFavor" }], consume: ["garudasFavor"],
      dot: { potency: 30, duration: 15, ground: true, shows: "slipstream" },
    }, // Slipstream

    // ---- abilities that deal damage or feed it
    { id: 16508, potency: 200, gain: [{ resource: AETHERFLOW, amount: 2 }], grant: [{ status: "furtherRuin" }] }, // Energy Drain
    { id: 16510, potency: 100, targets: "all", gain: [{ resource: AETHERFLOW, amount: 2 }], grant: [{ status: "furtherRuin" }] }, // Energy Siphon
    { id: 36990, potency: 500, cost: [{ resource: AETHERFLOW, amount: 1 }] }, // Necrotize
    { id: 3578, potency: 220, targets: "all", cost: [{ resource: AETHERFLOW, amount: 1 }] }, // Painflare
    { id: 25801, grant: [{ status: "searingLight" }, { status: "rubysGlimmer" }] }, // Searing Light
    { id: 36991, potency: 700, targets: "all", requires: [{ status: "rubysGlimmer" }], consume: ["rubysGlimmer"] }, // Searing Flash

    // ---- the rest: no damage
    { id: 25799, utility: true }, // Radiant Aegis
    { id: 16230, utility: true, cost: [mp(400)] }, // Physick
    { id: 173, utility: true, cost: [mp(2400)] }, // Resurrection
    // Carbuncle is taken as summoned from the start
    { id: 25798, utility: true, cost: [mp(400)] }, // Summon Carbuncle
    ...CASTER_ROLE_ACTIONS,
  ],
};
