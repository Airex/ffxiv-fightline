import { ActionSpec, JobDef, Requirement } from "../model";
import { CASTER_MP, CASTER_ROLE_ACTIONS, casterStats, LUCID_DREAMING, SWIFTCAST } from "./roles";

/*
  Pictomancer at level 100.

  Every potency, cost, duration and recast below is the tooltip's (../data/PCT.json, with the
  traits of level 100); PCT.spec.ts and jobs.spec.ts compare them. MP costs are the game data's
  (`mp`), as tooltips do not give them. Cast times and global cooldowns are the game data's.
   - The aetherhue spells are forms of buttons, as in the game: Fire in Red, Aero in Green and Water
     in Blue on one; their II twins (all enemies) on another; Blizzard in Cyan, Stone in Yellow and
     Thunder in Magenta on a third; their II twins on a fourth. Red needs neither Aetherhues nor
     Aetherhues II nor Subtractive Palette and grants Aetherhues; Green needs and spends Aetherhues
     and grants Aetherhues II; Blue needs and spends Aetherhues II and gives 25 Palette Gauge and a
     White Paint (at most 5). The Cyan line needs Subtractive Palette and spends a stack of it with
     each spell, in the same turns of Aetherhues; Thunder in Magenta gives a White Paint. The Cyan
     line takes 3.3 s of global cooldown and a cast of 2.3 s.
   - Subtractive Palette (an ability) costs 50 Palette Gauge, or nothing under Subtractive
     Spectrum; it cannot be used under itself, and grants its 3 stacks and Monochrome Tones. Holy in
     White costs a White Paint and cannot be used under Monochrome Tones. Comet in Black costs a
     paint too, and needs and spends Monochrome Tones: the model's Black Paint is a White Paint
     under Monochrome Tones. Comet takes 3.3 s of global cooldown.
   - A motif paints its canvas (gauges of one: Creature, Weapon and Landscape Canvas), only when
     the canvas is empty. It deals nothing, has a cast of 3 s and a global cooldown of 4 s that
     neither speed nor haste shortens (`fixedGlobal`), and no cast before the pull.
   - The four Creature Motifs are forms of one button and so are the four Living Muses, in their
     order: Pom, Wing, Claw, Maw, and round again. A hidden mark (`depictions`, by its stacks) says
     how far the canvas is: one after Pom Muse, two after Winged Muse, three after Clawed Muse,
     none after Fanged Muse. Each muse costs the canvas its motif painted, and they share one
     recast of 40 s with 3 charges. Winged Muse paints the Moogle Portrait, Fanged Muse the Madeen
     Portrait (one replaces the other); Mog of the Ages and Retribution of the Madeen spend them, on
     one button and one recast of 30 s.
   - Hammer Motif cannot be painted under Hammer Time. Striking Muse (2 charges, in a fight only)
     costs the Weapon Canvas and grants 3 stacks of Hammer Time. Hammer Stamp, Hammer Brush and
     Polishing Hammer each need and spend a stack, are always critical direct hits, and go in the
     order of the game data's combo.
   - Starry Sky Motif cannot be painted under Starry Muse. Starry Muse (in a fight only) costs the
     Landscape Canvas and grants itself (5% damage, the Pictomancer's own: the party's copy of it
     is not counted), Subtractive Spectrum, Hyperphantasia (5 stacks) and Starstruck, for Star
     Prism. Each aetherhue spell, Holy in White, Comet in Black and Star Prism spends a stack of
     Hyperphantasia; the fifth spent grants Rainbow Bright, under which Rainbow Drip is instant.
   - Spells without MP in the game data cost none here: the motifs, the hammers, Star Prism and
     Rainbow Drip.
   - The openers are The Balance's "2nd GCD Starry Opener" and "3rd GCD Starry Opener" of patch
     7.2, as their charts have them, but for the potion of the first (see there).
  Not from tooltips:
   1. Hyperphantasia stands for Inspiration too and carries its 25% (cast time and global
      cooldown): for the spells that spend a stack, Holy in White and Comet in Black among them,
      where the tooltip names "Star Prism and aetherhue spells" (xivgear.app's pct_buffs.ts). The
      player is taken to stand in the landscape for all of it.
   2. Rainbow Drip under Rainbow Bright starts a global cooldown of 2.5 s (the tooltip says
      "reduced"): xivgear.app.
   3. Spell speed shortens a motif's cast time; the tooltip only says its recast is fixed.
      Unverified.
   4. The fight starts with the three canvases painted (a pom, a hammer, a starry sky): motifs are
      cast at once outside a fight.
   5. Subtractive Palette and Monochrome Tones do not run out.
   6. Lucid Dreaming restores 550 MP a tick (potency 55, seven ticks); MP comes back by itself at
      200 every 3 s in a fight. The community's figures.
   7. The MP of the aetherhue spells, Holy in White and Comet in Black (300 and 400) is the game
      data's cost of types 96 and 92, read as MP by the pattern of its values, not checked in the
      game.
  Fill uses Lucid Dreaming as soon as it is ready with 7,000 MP or less (`refill`). Smudge, Tempera
  Coat, Tempera Grassa and the role actions but Swiftcast and Lucid Dreaming deal no damage: Fill
  does not add them.
  Not listed: the buttons the game swaps (Creature, Weapon and Landscape Motif, Living, Steel and
  Scenic Muse: their forms are listed) and Star Prism's second row (34682, its heal).
*/

const MP = "mp";
const PALETTE = "palette";
const PAINT = "paint";
const CREATURE = "creature";
const WEAPON = "weapon";
const LANDSCAPE = "landscape";
const LUCID = 7562;
const POTION = -1;
const SWIFTCAST_ID = 7561;

const A = {
  red: 34650, green: 34651, blue: 34652, cyan: 34653, yellow: 34654, magenta: 34655,
  red2: 34656, green2: 34657, blue2: 34658, cyan2: 34659, yellow2: 34660, magenta2: 34661,
  holy: 34662, comet: 34663, pomMotif: 34664, wingMotif: 34665, clawMotif: 34666, mawMotif: 34667, hammerMotif: 34668, starryMotif: 34669,
  pomMuse: 34670, wingedMuse: 34671, clawedMuse: 34672, fangedMuse: 34673, striking: 34674, starryMuse: 34675, mog: 34676, madeen: 34677,
  stamp: 34678, brush: 34679, polishing: 34680, prism: 34681, subtractive: 34683, drip: 34688,
};

/** What it costs in MP, as the game data has it. */
const mp = (amount: number) => ({ resource: MP, amount });
/** Spells that spend a stack of Hyperphantasia, when it is up: the aetherhue spells, the paints and Star Prism. */
const INSPIRED = ["hyperphantasia"];
const NO_HUES: Requirement[] = [{ status: "aetherhues", not: true }, { status: "aetherhues2", not: true }];
const NOT_SUBTRACTIVE: Requirement = { status: "subtractivePalette", not: true };

/** An aetherhue spell of the Red line: on its button, without Subtractive Palette. */
const red = (spec: ActionSpec & { button: string }): ActionSpec => ({
  ...spec,
  requires: [...(spec.requires || []), NOT_SUBTRACTIVE],
  consume: [...(spec.consume || []), ...INSPIRED],
});
/** An aetherhue spell of the Cyan line: on its button, spending a stack of Subtractive Palette. */
const cyan = (spec: ActionSpec & { button: string }): ActionSpec => ({
  ...spec,
  requires: [{ status: "subtractivePalette" }, ...(spec.requires || [])],
  consume: ["subtractivePalette", ...(spec.consume || []), ...INSPIRED],
});
/** A motif: paints its canvas when it is empty; no cast before the pull, a global cooldown nothing shortens. */
const motif = (id: number, canvas: string, requires: Requirement[], button?: string): ActionSpec => ({
  id,
  ...(button ? { button } : {}),
  requires,
  fixedGlobal: true,
  instantBefore: true,
  gauges: { empty: [canvas] },
  gain: [{ resource: canvas, amount: 1 }],
});
/** A Living Muse: its potency, the Creature Canvas, and the depiction it adds. */
const livingMuse = (spec: ActionSpec): ActionSpec => ({
  button: "livingMuse",
  potency: 800,
  targets: 70,
  cost: [{ resource: CREATURE, amount: 1 }],
  ...spec,
});
/**
 * A hammer: a stack of Hammer Time, always a critical direct hit. Each is the one for its stack, as
 * its combo has it (three stacks left for Hammer Stamp, two for Brush, one for Polishing): so a
 * search counts each stack at what its own hammer deals.
 */
const hammer = (id: number, potency: number, stacks: number): ActionSpec => ({
  id, potency, targets: 70, critical: true, direct: true, requires: [{ status: "hammerTime", stacks }], consume: ["hammerTime"],
});

export const PCT: JobDef = {
  job: "PCT",
  mainStat: "Intelligence",
  role: "other",
  melee: false,
  jobMod: 115,
  trait: 1.3,
  autoAttack: { potency: 0, delay: 3 },
  speed: "sps",
  defaultStats: casterStats(440 * 1.15),
  openers: [
    {
      // The Balance's chart drinks the potion at the pull, the first of three abilities before Wing
      // Motif. The planner fits two abilities between two spells: the potion is drunk before the
      // Rainbow Drip cast instead.
      name: "2nd GCD Starry Opener",
      prepull: [{ a: POTION, at: -5.1 }, { a: A.drip, at: -4.5 }],
      steps: [
        A.pomMuse, A.striking, A.wingMotif, A.starryMuse, A.stamp, A.subtractive, A.cyan, A.yellow, A.magenta, A.comet, A.wingedMuse, A.mog,
        A.prism, A.brush, A.polishing, A.drip, A.red, SWIFTCAST_ID, A.green,
      ],
    },
    {
      name: "3rd GCD Starry Opener",
      prepull: [{ a: A.drip, at: -4.5 }],
      steps: [
        A.striking, A.holy, POTION, A.pomMuse, A.wingMotif, A.starryMuse, A.stamp, A.subtractive, A.cyan, A.yellow, A.magenta, A.comet,
        A.wingedMuse, A.mog, A.prism, A.brush, A.polishing, A.drip, A.red, SWIFTCAST_ID, A.clawMotif, A.clawedMuse,
      ],
    },
  ],
  icons: "Pictomancer",
  roleIcons: "mrange",
  refill: { id: LUCID, resource: MP, below: 7000 },
  resources: [
    CASTER_MP,
    { id: PALETTE, name: { en: "Palette Gauge", de: "Palettenbalken", fr: "Jauge de palette", ja: "パレットゲージ", cn: "调色值" }, max: 100, start: 0, step: 25 },
    { id: PAINT, name: { en: "White Paint", de: "Weiße Pikto-Farbe", fr: "Peinture blanche", ja: "ホワイトペイント", cn: "白色颜料" }, max: 5, start: 0, step: 1 },
    // painted before the pull: motifs are cast at once outside a fight
    { id: CREATURE, name: { en: "Creature Canvas", de: "Kreaturen-Leinwand", fr: "Toile Animal", ja: "アニマルキャンバス", cn: "动物画布" }, max: 1, start: 1, step: 1 },
    { id: WEAPON, name: { en: "Weapon Canvas", de: "Waffen-Leinwand", fr: "Toile Arme", ja: "ウェポンキャンバス", cn: "武器画布" }, max: 1, start: 1, step: 1 },
    { id: LANDSCAPE, name: { en: "Landscape Canvas", de: "Landschafts-Leinwand", fr: "Toile Paysage", ja: "スケープキャンバス", cn: "风景画布" }, max: 1, start: 1, step: 1 },
  ],
  statuses: [
    { id: "medicated", raw: 49, duration: 30, potion: true },
    SWIFTCAST,
    LUCID_DREAMING,
    { id: "aetherhues", raw: 3675, duration: 30 },
    { id: "aetherhues2", raw: 3676, duration: 30 },
    // they last until used
    { id: "subtractivePalette", raw: 3674, duration: 0, stacks: 3 },
    { id: "monochromeTones", raw: 3691, duration: 0 },
    { id: "subtractiveSpectrum", raw: 3690, duration: 30 },
    { id: "hammerTime", raw: 3680, duration: 30, stacks: 3 },
    { id: "starstruck", raw: 3681, duration: 20 },
    { id: "rainbowBright", raw: 3679, duration: 30 },
    // and Inspiration with it: 25% off the cast and the global cooldown of the spells that spend a stack
    {
      id: "hyperphantasia", raw: 3688, duration: 30, stacks: 5, haste: 25, emptied: "rainbowBright",
      hasteFor: [
        A.red, A.green, A.blue, A.red2, A.green2, A.blue2, A.cyan, A.yellow, A.magenta, A.cyan2, A.yellow2, A.magenta2, A.holy, A.comet, A.prism,
      ],
    },
    { id: "starryMuse", raw: 3685, duration: 20, damage: 1.05, party: "PCT.muse" },
    // how far the Creature Canvas is: 1 after Pom Muse, 2 after Winged Muse, 3 after Clawed Muse
    { id: "depictions", raw: 0, nameOf: 35347, duration: 0, stacks: 3, strength: true, hidden: true },
    // the portraits: one replaces the other
    { id: "moogle", raw: 0, nameOf: A.mog, duration: 0, group: "portrait" },
    { id: "madeen", raw: 0, nameOf: A.madeen, duration: 0, group: "portrait" },
  ],
  actions: [
    // ---- the aetherhue spells: Red, Green, Blue
    red({ id: A.red, button: "rgb", potency: 490, requires: NO_HUES, grant: [{ status: "aetherhues" }], cost: [mp(300)] }), // Fire in Red
    red({ id: A.green, button: "rgb", potency: 530, requires: [{ status: "aetherhues" }], consume: ["aetherhues"], grant: [{ status: "aetherhues2" }], cost: [mp(300)] }), // Aero in Green
    red({
      id: A.blue, button: "rgb", potency: 570, requires: [{ status: "aetherhues2" }], consume: ["aetherhues2"],
      gain: [{ resource: PALETTE, amount: 25 }, { resource: PAINT, amount: 1 }], cost: [mp(300)],
    }), // Water in Blue
    red({ id: A.red2, button: "rgb2", potency: 180, targets: "all", requires: NO_HUES, grant: [{ status: "aetherhues" }], cost: [mp(300)] }), // Fire II in Red
    red({
      id: A.green2, button: "rgb2", potency: 200, targets: "all", requires: [{ status: "aetherhues" }], consume: ["aetherhues"], grant: [{ status: "aetherhues2" }],
      cost: [mp(300)],
    }), // Aero II in Green
    red({
      id: A.blue2, button: "rgb2", potency: 220, targets: "all", requires: [{ status: "aetherhues2" }], consume: ["aetherhues2"],
      gain: [{ resource: PALETTE, amount: 25 }, { resource: PAINT, amount: 1 }], cost: [mp(300)],
    }), // Water II in Blue

    // ---- under Subtractive Palette: Cyan, Yellow, Magenta
    cyan({ id: A.cyan, button: "cym", potency: 860, requires: NO_HUES, grant: [{ status: "aetherhues" }], cost: [mp(400)] }), // Blizzard in Cyan
    cyan({ id: A.yellow, button: "cym", potency: 900, requires: [{ status: "aetherhues" }], consume: ["aetherhues"], grant: [{ status: "aetherhues2" }], cost: [mp(400)] }), // Stone in Yellow
    cyan({ id: A.magenta, button: "cym", potency: 940, requires: [{ status: "aetherhues2" }], consume: ["aetherhues2"], gain: [{ resource: PAINT, amount: 1 }], cost: [mp(400)] }), // Thunder in Magenta
    cyan({ id: A.cyan2, button: "cym2", potency: 360, targets: "all", requires: NO_HUES, grant: [{ status: "aetherhues" }], cost: [mp(400)] }), // Blizzard II in Cyan
    cyan({
      id: A.yellow2, button: "cym2", potency: 380, targets: "all", requires: [{ status: "aetherhues" }], consume: ["aetherhues"], grant: [{ status: "aetherhues2" }],
      cost: [mp(400)],
    }), // Stone II in Yellow
    cyan({
      id: A.magenta2, button: "cym2", potency: 400, targets: "all", requires: [{ status: "aetherhues2" }], consume: ["aetherhues2"], gain: [{ resource: PAINT, amount: 1 }],
      cost: [mp(400)],
    }), // Thunder II in Magenta

    // ---- paint
    { id: A.holy, potency: 570, targets: 65, requires: [{ status: "monochromeTones", not: true }], cost: [{ resource: PAINT, amount: 1 }, mp(300)], consume: INSPIRED }, // Holy in White
    {
      id: A.comet, potency: 940, targets: 65, requires: [{ status: "monochromeTones" }], cost: [{ resource: PAINT, amount: 1 }, mp(400)],
      consume: ["monochromeTones", ...INSPIRED],
    }, // Comet in Black
    {
      id: A.subtractive, requires: [{ status: "subtractivePalette", not: true }], cost: [{ resource: PALETTE, amount: 50, freeWith: "subtractiveSpectrum" }],
      grant: [{ status: "subtractivePalette" }, { status: "monochromeTones" }],
    }, // Subtractive Palette

    // ---- the creature: Pom, Wing, Claw, Maw
    motif(A.pomMotif, CREATURE, [{ status: "depictions", not: true }], "creatureMotif"), // Pom Motif
    motif(A.wingMotif, CREATURE, [{ status: "depictions", stacks: 1 }], "creatureMotif"), // Wing Motif
    motif(A.clawMotif, CREATURE, [{ status: "depictions", stacks: 2 }], "creatureMotif"), // Claw Motif
    motif(A.mawMotif, CREATURE, [{ status: "depictions", stacks: 3 }], "creatureMotif"), // Maw Motif
    livingMuse({ id: A.pomMuse, requires: [{ status: "depictions", not: true }], grant: [{ status: "depictions", stacks: 1 }] }), // Pom Muse
    livingMuse({ id: A.wingedMuse, requires: [{ status: "depictions", stacks: 1 }], grant: [{ status: "depictions", stacks: 2 }, { status: "moogle" }] }), // Winged Muse
    livingMuse({ id: A.clawedMuse, requires: [{ status: "depictions", stacks: 2 }], grant: [{ status: "depictions", stacks: 3 }] }), // Clawed Muse
    livingMuse({ id: A.fangedMuse, requires: [{ status: "depictions", stacks: 3 }], consume: ["depictions"], grant: [{ status: "madeen" }] }), // Fanged Muse
    { id: A.mog, button: "portrait", potency: 1000, targets: 70, requires: [{ status: "moogle" }], consume: ["moogle"] }, // Mog of the Ages
    { id: A.madeen, button: "portrait", potency: 1100, targets: 70, requires: [{ status: "madeen" }], consume: ["madeen"] }, // Retribution of the Madeen

    // ---- the weapon: Hammer Time and its three hammers
    motif(A.hammerMotif, WEAPON, [{ status: "hammerTime", not: true }]), // Hammer Motif
    { id: A.striking, inCombat: true, cost: [{ resource: WEAPON, amount: 1 }], grant: [{ status: "hammerTime" }] }, // Striking Muse
    hammer(A.stamp, 560, 3), // Hammer Stamp
    hammer(A.brush, 580, 2), // Hammer Brush
    hammer(A.polishing, 600, 1), // Polishing Hammer

    // ---- the landscape: Starry Muse
    motif(A.starryMotif, LANDSCAPE, [{ status: "starryMuse", not: true }]), // Starry Sky Motif
    {
      id: A.starryMuse, inCombat: true, cost: [{ resource: LANDSCAPE, amount: 1 }],
      grant: [{ status: "starryMuse" }, { status: "subtractiveSpectrum" }, { status: "hyperphantasia" }, { status: "starstruck" }],
    }, // Starry Muse
    { id: A.prism, potency: 1100, targets: 70, requires: [{ status: "starstruck" }], consume: ["starstruck", ...INSPIRED] }, // Star Prism
    {
      id: A.drip, potency: 1000, targets: 85, gain: [{ resource: PAINT, amount: 1 }], when: [{ status: "rainbowBright", instant: true, global: 2.5 }],
    }, // Rainbow Drip

    // ---- the rest: no damage
    { id: 34684, utility: true }, // Smudge
    { id: 34685, utility: true }, // Tempera Coat
    { id: 34686, utility: true }, // Tempera Grassa
    ...CASTER_ROLE_ACTIONS,
  ],
};
