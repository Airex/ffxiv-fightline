import type { GearSource } from "../GearSet";
import type { Translation } from "../Models";

/*
  The rotation planner's model.

  Three layers:
   - Raw*: the game's own data, as tools/rotation-data saves it under ./data. Never edited by hand.
   - *Def: what a job's actions do (potency, gauges, statuses), written by hand in ./jobs and
     checked against the tooltips of the raw data by a spec.
   - RotationDoc: what a user builds and saves.
*/

// ---------------------------------------------------------------- game data

export interface RawAction {
  id: number;
  name: Translation;
  level: number;
  /** "Weaponskill", "Spell" or "Ability". */
  kind: string;
  /** Seconds. 2.5 for an action on the global cooldown. */
  recast: number;
  cast: number;
  /**
   * What it costs in MP, as the game data has it: before what statuses make of it (Paradox under
   * Umbral Ice costs none), and the least for one that takes all MP (Despair). Absent for none.
   */
  mp?: number;
  /** The action it continues a combo from, 0 for none. */
  comboFrom: number;
  /** Actions with the same group share a recast. 58 is the global cooldown. */
  group: number;
  /** A weaponskill with a recast of its own is in two groups: its own, and here the global cooldown's. */
  group2: number;
  charges: number;
  /** False for an action the game swaps in for another (Scarlet Delirium for Bloodspiller). */
  player: boolean;
  /** Using it leaves a combo in progress as it is. */
  preservesCombo: boolean;
  /** An action every job of the role has (Rampart): its icon is in the role's folder. */
  role: boolean;
  description: string;
}

export interface RawStatus {
  id: number;
  name: Translation;
  maxStacks: number;
  /**
   * The game's icon id, a file under assets/images/statuses. For one that stacks (`maxStacks` above
   * 1) it is the icon of one stack, and each further count has the next id. Absent in data made by hand.
   */
  icon?: number;
}

export interface RawJob {
  job: string;
  /** The game data version XIVAPI served. */
  version: string;
  actions: RawAction[];
  statuses: RawStatus[];
}

export interface RawPotion {
  id: number;
  name: Translation;
  stat: string;
  itemLevel: number;
  duration: number;
  /** Main stat bonus in percent, never more than `max`. */
  percent: number;
  max: number;
  recast: number;
}

// ---------------------------------------------------------------- job model

/** The cooldown group of the global cooldown in the game data. */
export const GCD_GROUP = 58;
/** The id of the potion in a rotation: which potion it is comes from the settings. */
export const POTION = -1;

export type ActionKind = "weaponskill" | "spell" | "ability" | "item";
export type MainStat = "Strength" | "Dexterity" | "Intelligence" | "Mind";

/** A gauge or MP. */
export interface ResourceDef {
  id: string;
  name: Translation;
  max: number;
  start: number;
  /** What it regains by itself every `every` seconds: `amount` in a fight, `before` before the pull. */
  regen?: { every: number; amount: number; before: number };
  /** A step of its chart: 10 for a gauge shown in tens. */
  step?: number;
  /** While this status is up the gauge holds more: Bloodfest and the Powder Gauge. */
  maxWith?: { status: string; max: number };
  /** It only holds anything while this status is up: Lemure Shroud and Enshroud. */
  needs?: string;
  /** Filling it when it is full is no loss worth telling: a Monk's Nadi opened a second time. */
  noWaste?: boolean;
  /** Not drawn as a chart: a count the model keeps beside the gauges the game shows. */
  hidden?: boolean;
  /**
   * What a search counts as held of it, at most. For a gauge something besides the job's own
   * actions fills (a Dancer's Esprit, from the party): what is above this is lost to the cap before
   * long, so it is worth spending, not holding.
   */
  heldUpTo?: number;
  /**
   * It belongs to whichever of these statuses is up, and holds at most its `max` under it: a
   * Bard's Repertoire, 3 under the Wanderer's Minuet, 4 under Army's Paeon, none under Mage's
   * Ballad. It empties when that status ends or one of them is granted; with none up it holds nothing.
   * `max` is then the most it holds under any of them.
   */
  under?: { status: string; max: number }[];
  /**
   * What a point of it is worth to a search, in potency, in place of what the rule for gauges would
   * find: for a gauge every spell of the job pays, so that no action says what it is worth (a Black
   * Mage's MP, and the Umbral Hearts that save it).
   */
  worth?: number;
}

export interface Gain {
  resource: string;
  /** What it gives; 0 with `byStacks`, which says it then. */
  amount: number;
  /** Only when one of these statuses was up as the action was used. */
  whenStatus?: string | string[];
  /** Only on a critical hit: counted at the chance of one, so a gauge fills by fractions. */
  onCritical?: boolean;
  /** Its chance, from 0 to 1, as a whole gain at the average rate: see `Grant.chance`. */
  chance?: number;
  /**
   * What it gives by the stacks this status has as the action is used, from one, before the
   * action's own grants; nothing when the status is not up. The MP an ice spell restores under
   * Umbral Ice: 2,500, 5,000 and 10,000 for one, two and three stacks.
   */
  byStacks?: { status: string; amount: number[] };
}

/**
 * What a status makes of the job's actions of one aspect (`ActionSpec.aspect`), each table by its
 * stacks from one: `damage` multiplies what they deal, `cast` their cast time, `cost` what they cost
 * in the gauge `resource` (2 doubles it, 0 waives it). `spare`: a gauge whose point, when it holds
 * one, is spent instead, and the cost stays as it was (an Umbral Heart under Astral Fire).
 */
export interface AspectRule {
  damage?: number[];
  cast?: number[];
  cost?: { resource: string; factor: number[]; spare?: string };
}

export interface StatusDef {
  id: string;
  /** Its row in the game data, for its name; 0 for one the game has no row for (see `nameOf`). */
  raw: number;
  /** A status the game shows no row for, named after this action: the Automaton Queen being out. */
  nameOf?: number;
  duration: number;
  /** Granting it again adds to the time left, up to this many seconds. */
  maxDuration?: number;
  /** The stacks it is granted with. */
  stacks?: number;
  /** Damage dealt by the job's own actions while it lasts: 1.1 is 10% more. Pets do not get it. */
  damage?: number;
  /** While it lasts, each weaponskill or spell that hits spends a stack and gains these. */
  onGcd?: Gain[];
  /** ...and deals this much potency more: the shadow of Bunshin. */
  onGcdHit?: number;
  /** A status the job keeps up through the fight: the time it is down is a warning. */
  upkeep?: boolean;
  /** The potion's status: the main stat bonus of the potion in the settings. */
  potion?: boolean;
  /**
   * It ends when the next weaponskill or spell is used: Ready to Rip. "combo": only when one
   * that is part of a combo is (Raiju Ready and a Ninja's melee weaponskills). "weaponskill": only
   * when a weaponskill is, and a spell leaves it. Dualcast: a spell with a cast time spends it
   * (`swift`), one without leaves it, a weaponskill ends it.
   */
  endsOnGcd?: boolean | "combo" | "weaponskill";
  /** Granted a stack at a time: with all its stacks it turns into this status. */
  full?: string;
  /** Added to the rates of critical and direct hits of the job's own actions: 0.1 is 10 points. */
  critical?: number;
  directHit?: number;
  /** Percent it shortens the global cooldown, cast times and the auto-attack delay by. */
  haste?: number;
  /**
   * With `haste`: the status shortens the cast time and the global cooldown of these actions only,
   * and not the auto-attack delay. Inspiration, for Star Prism and the aetherhue spells.
   */
  hasteFor?: number[];
  /** Statuses of one group shut each other out: granting one ends the others (a Monk's forms). */
  group?: string;
  /**
   * The party buff of the catalogue this status is (Battle Litany for a Dragoon): the job gives
   * it itself, so the catalogue's is neither offered nor counted for it.
   */
  party?: string;
  /** While it lasts a weaponskill counts as continuing its combo, and spends a stack: Meikyo Shisui. */
  anyCombo?: boolean;
  /**
   * While it lasts, gauges fill by themselves every `every` seconds from when it was granted: a
   * Monk's chakra from the party under Brotherhood. With a `chance` (0 to 1) each tick only adds
   * to a hidden counter, and the tick's effect happens when the counter reaches 1: whole effects at
   * their average rate (a Bard's songs: an 80% chance of a Repertoire every 3 s). Statuses whose
   * ticks name the same `proc` share that counter. `reduce`: recasts the effect shortens (Mage's
   * Ballad's Repertoire takes 7.5 s off Heartbreak Shot). Such ticks stop when the status ends.
   */
  tick?: { every: number; gain: Gain[]; chance?: number; proc?: string; reduce?: { action: number; seconds: number }[] };
  /** Percent it shortens the auto-attack delay by, and nothing else: Riddle of Wind. */
  autoHaste?: number;
  /**
   * While it lasts, only actions that require this status can be used: Ten Chi Jin, with its
   * three ninjutsu.
   */
  exclusive?: boolean;
  /**
   * With `exclusive`: what does nothing for damage (`utility`, the role actions among them) and
   * the potion can still be used while it lasts. A Dancer's dances.
   */
  allowsUtility?: boolean;
  /**
   * While it lasts, the job's weaponskills that hit one enemy (no `targets`) deal this much more
   * potency, in a combo or not: Overheated's 20.
   */
  weaponskillPotency?: number;
  /**
   * It is on the target, and counts: each of the job's own weaponskills that lands while it is up
   * adds a stack, up to `max`. When it ends, or an action `detonates` it, it deals `potency` for
   * each stack, with the buffs and the potion that were up when it was granted: Wildfire.
   */
  detonate?: { potency: number; max: number };
  /**
   * Its stacks say how strong it is, not how many uses are left: it is granted with a count
   * (`Grant.stacksFrom`, `Grant.bySpend`), and an action that spends it spends it whole.
   */
  strength?: boolean;
  /** Damage dealt by the job's own actions by its stacks, from one: Radiant Finale, 1.02, 1.04 and 1.06 for one, two and three codas. */
  damageByStacks?: number[];
  /** Percent it shortens the global cooldown and the rest by (as `haste`), by its stacks from one: Army's Muse, 1, 2, 4 and 12. */
  hasteByStacks?: number[];
  /** Percent it shortens them by for each point of this gauge while it lasts: Army's Paeon, 4 for each Repertoire. */
  hastePer?: { resource: string; haste: number };
  /**
   * What it leaves when it runs out by itself (not when something ends it) with something in the
   * gauge `stacksFrom`: this status, with that many stacks. Army's Paeon leaves Army's Ethos.
   */
  leaves?: { status: string; stacksFrom: string };
  /**
   * While it lasts the next spell that would take a cast time takes none, and spends it (one stack,
   * or the status): Swiftcast, Triplecast, Dualcast. A list of action ids: only those spells
   * (Acceleration). Of several that are up, the first in the job's list of statuses is spent.
   */
  swift?: true | number[];
  /**
   * The job gets it each time it uses a spell that took a cast time; not one that a `swift` status
   * or a variant made instant. Dualcast. It is granted as the spell is used, after the spell's own
   * cast was decided: the spell that grants it is never made instant by it.
   */
  afterCast?: boolean;
  /**
   * Seconds it takes off the cast time of the job's spells while it lasts, after speed and haste,
   * never below none: Lightspeed's 2.5. A spell whose cast it brings to nothing is instant: no cast
   * and no 0.1 s after it, a status that makes the next spell instant (`swift`) is not spent by it,
   * and nothing that comes after a cast (`afterCast`) is granted.
   */
  castLess?: number;
  /**
   * With `damage`: it raises only the damage of actions that are not marked `physical`. Embolden
   * raises a Red Mage's own magic damage: not Fleche's.
   */
  magicOnly?: boolean;
  /** Not shown on the track nor in any list: a mark the model keeps (which summon comes next). */
  hidden?: boolean;
  /**
   * Whether the opener image draws it by default, against its rule (the job's own statuses that
   * raise damage, a hit rate or speed are drawn unless switched off): true, drawn though the rule
   * leaves it out (Inner Release); false, not drawn though the rule takes it (a Bard's songs). Every
   * status that is not `hidden` can be switched on or off in the image; a party buff the job gives,
   * one the job keeps up all fight and the potion are off by default whatever this says.
   */
  image?: boolean;
  /**
   * It is up when the fight starts, before anything is used (before the pull too), with its `stacks`
   * and for its `duration` from the pull, for good with a duration of 0: the hand of cards an
   * Astrologian begins a fight with.
   */
  start?: boolean;
  /**
   * The status granted at once when an action spends its last stack (not when it runs out, nor
   * when something else ends it): Hyperphantasia, whose fifth stack spent grants Rainbow Bright.
   */
  emptied?: string;
  /**
   * What it makes of the job's actions of an aspect (`ActionSpec.aspect`), by its stacks from one:
   * Astral Fire and Umbral Ice. All of it is taken from what is up as the action is used, before the
   * action's own grants (a Blizzard III cast under Astral Fire III deals 30% less, though it ends
   * Astral Fire); the damage of a cast travels with its hit. A use a variant makes free pays nothing
   * and spends no spare point, and a cost that takes all the gauge has (`Cost.takesAll`) is neither
   * multiplied nor spared.
   */
  aspects?: { [aspect: string]: AspectRule };
}

export interface Requirement {
  /** A status that must be active... */
  status?: string;
  /** ...or one of several, or all of several. */
  any?: string[];
  all?: string[];
  /** ...with exactly this many stacks. */
  stacks?: number;
  /** The status must not be active: the game shows another action in its place then. */
  not?: boolean;
}

export interface Cost {
  resource: string;
  amount: number;
  /** A status that pays instead, and is spent. */
  freeWith?: string;
  /**
   * The action can be used without it: when the gauge has it, it is spent and the action deals
   * this much more potency (Aeolian Edge and Kazematoi).
   */
  bonus?: number;
  /** With `bonus`: it takes all the gauge has, and the bonus counts for each `amount` of it (Six-sided Star). */
  all?: boolean;
  /**
   * It takes all the gauge has, at least `amount`, and the action's `hits` grow with what is
   * over: in a straight line from their potency at `amount` to this many times it with the gauge
   * full. Automaton Queen: 2, from 50 Battery to 100.
   */
  growHits?: number;
  /**
   * It takes all the gauge has, at least `amount`, and the action's potency grows with what it
   * took: in a straight line from `potency` at `amount` to this with the gauge full. Apex Arrow:
   * 140 at 20 Soul Voice to 700 at 100.
   */
  growTo?: number;
  /**
   * It takes all the gauge has, at least `amount`, and the action deals the potency of this table
   * for what it took, from 1: Pitch Perfect, 100, 220 and 360 for one, two and three Repertoire.
   */
  byAmount?: number[];
  /** It takes all the gauge has, at least `amount`, and changes nothing else: Despair, all the MP. */
  takesAll?: boolean;
  /**
   * With `takesAll`: when the gauge `with` holds something, that gauge is emptied instead, and the
   * cost leaves the first gauge what the community's rule leaves it, `mp - 2 * floor(mp / 3)` for a
   * `share` of a third (xivgear.app). Flare with Umbral Hearts.
   */
  leaves?: { with: string; share: number };
}

/** Gauges an action empties together: a Samurai's Sen for Iaijutsu. */
export interface Spend {
  of: string[];
  /** It needs exactly this many of them to hold something; without it, at least one. */
  exactly?: number;
  /** What each gauge it empties gives. */
  gain?: Gain;
}

export interface Grant {
  status: string;
  /** Seconds after the use. */
  delay?: number;
  /** The step option that must be on for it to happen. */
  option?: string;
  /** Only when this status was up as the action was used; not when that one was. */
  whenStatus?: string;
  unlessStatus?: string;
  /** Adds one stack to the status instead of granting it whole. */
  addStack?: boolean;
  /** Only prolongs the status by this many seconds, and only if it is up. */
  extend?: number;
  /**
   * Its chance, from 0 to 1. Each try adds the chance to a hidden counter of the effect, shared
   * by every action that grants this status by chance; when the counter reaches 1 the status is
   * granted and 1 is taken off. So a proc comes whole, at its average rate: Hawk's Eye at 35% on
   * every third Burst Shot. One that comes while the status is up only grants it again.
   */
  chance?: number;
  /**
   * It is granted with as many stacks as this gauge holds, or this status has, as the action is
   * used, and not at all when that is none: Army's Muse with the Repertoire of Army's Paeon.
   */
  stacksFrom?: { resource?: string; status?: string };
  /** It is granted with as many stacks as the gauges the action empties (`spend`): Radiant Finale, by its codas. */
  bySpend?: boolean;
  /** Only when this gauge held at least `amount` as the action was used: Blast Arrow Ready after Apex Arrow with 80 Soul Voice. */
  atLeast?: { resource: string; amount: number };
  /** It is granted with this many stacks, not the count the status has of its own: Transpose, one of Umbral Ice. */
  stacks?: number;
  /**
   * With `chance`: the grant is sure, and adds no try to the hidden counter, when this status made
   * the action's cast instant. Verfire Ready from a Verthunder III cast with Acceleration.
   */
  sureWith?: string;
  /**
   * With `chance`: the chance is this one instead while the gauge `less` holds less than the gauge
   * `than` as the action is used, before what it gains. A chance of 1 is sure and adds no try.
   * Verflare's Verfire Ready, sure when Black Mana is under White Mana.
   */
  chanceWhen?: { less: string; than: string; chance: number };
  /** With `whenStatus`: only when that status has exactly this many stacks (the Paradox marker, from Astral Fire III). */
  whenStacks?: number;
  /**
   * When the action takes a cast time the status comes as the cast ends, after the spell's own hit;
   * at once when it takes none. Enochian: the Fire III cast before the pull is not raised by it.
   */
  landed?: boolean;
}

/** What an action is while a status is up: Holy Spirit under Divine Might. The first that applies counts. */
export interface Variant {
  status: string;
  potency?: number;
  /** Its potency from the right side, for an action with a positional. */
  positional?: number;
  /** No cast time. */
  instant?: boolean;
  /** No cost. */
  free?: boolean;
  /** Always a critical hit, a direct hit. */
  critical?: boolean;
  direct?: boolean;
  /** The status is not spent by it; else it loses a stack, or ends. */
  keep?: boolean;
  /** It deals this much more: 1.3 for a ninjutsu under Kassatsu. */
  damage?: number;
  /** It strikes this many times, each with its potency: Refulgent Arrow under Barrage, three. */
  hits?: number;
  /** The global cooldown it starts, in seconds before speed, in place of its own: Rainbow Drip under Rainbow Bright. */
  global?: number;
}

/** A hit that lands later than the use: a pet's attack. */
export interface DelayedHit {
  delay: number;
  potency: number;
  /** How its damage spreads over targets, as `ActionDef.targets`. */
  targets?: "all" | number;
  /**
   * What an action that cuts the pet short (`cutsPet`) does with it, when it has not landed yet:
   * "drop" it (the Queen's Arm Punches), or "finish": it comes at once (Pile Bunker and Crowned
   * Collider, each as long after the first of them as it was). The hit of an action that is no pet
   * can be cut short so as well: an Earthly Star set off by Stellar Detonation.
   */
  cut?: "drop" | "finish";
  /**
   * Its delay counts from the moment of use, even before the pull; it never lands before the pull. A
   * timer (an Earthly Star placed 4 s before the pull goes off at 16 s), not a pet, which starts
   * acting at the pull and whose delay counts from then.
   */
  fromUse?: boolean;
}

export interface DotDef {
  /** Potency of one tick; ticks come every 3 seconds. */
  potency: number;
  duration: number;
  /** An area on the ground: its ticks take the buffs of the moment they land, not of the use. */
  ground?: boolean;
  /**
   * Seconds after the use before it is there: its ticks (and its `status`) count from then, not from
   * the use; used before the pull, from that long after the pull, as a grant's `delay`. Salted Earth,
   * whose patch comes 0.76 s after the cast. None: from the use.
   */
  delay?: number;
  /** Only when the action continues its combo: Chaotic Spring. */
  combo?: boolean;
  /**
   * The status on the target that shows it, granted with it for as long as it lasts: what tells
   * an action that starts it over (`ActionSpec.refresh`) that it is there.
   */
  status?: string;
  /**
   * The status that shows it on the track, when nothing in the model asks for it: Higanbana. It is
   * only drawn, from when the damage over time is there for as long as it lasts: it is written to
   * the simulation's log and never to its state, so nothing can require it, spend it or be decided
   * by it, a search least of all. A dot that has `status` is drawn by that, and has no `shows`.
   */
  shows?: string;
  /**
   * The job keeps it on the target all fight by casting the same action again: a White Mage's Dia.
   * It needs `status`. A search casts it only when it would otherwise lapse (when it would be over
   * before a cast of it one global cooldown later could land, Fill tries that action alone), never
   * earlier, not even at the end of a potion: by its worth a search would cast it again every 25 s or
   * so, a fifth cast every two minutes. A player who wants the early refresh of the charts moves it by
   * hand. Its ticks to come count as those of damage over time another action starts over do (whole
   * for the next 15 s, after that only what their buffs add). Improve and steps placed by hand are
   * not bound by it.
   */
  kept?: boolean;
  /**
   * The actions whose damage over time this one takes the place of on the target: putting it on ends
   * theirs, the ticks to come and the status that shows it. Eukrasian Dosis III and Eukrasian
   * Dyskrasia ("Effect cannot be stacked with ..."), each naming the other.
   */
  instead?: number[];
}

/** A switch on one step of a rotation, such as whether a shield breaks. */
export interface StepOptionDef {
  key: string;
  /** Translation key of its label. */
  label: string;
  default: boolean;
}

export interface ActionSpec {
  id: number;
  /** The name of its icon file, where that is not the action's English name letter for letter. */
  icon?: string;
  /** An action whose name is added to its own in brackets: the Raiton of Ten Chi Jin. */
  under?: number;
  /** It does not count as a weaponskill for the statuses that count them (`onGcd`). */
  noOnGcd?: boolean;
  potency?: number;
  /** Potency when it continues its combo, and what it gains and grants then. */
  combo?: { potency: number; gain?: Gain[]; grant?: Grant[] };
  /** What it is while a status is up. */
  when?: Variant[];
  /** Always a critical hit, a direct hit. */
  critical?: boolean;
  direct?: boolean;
  /** Recasts of other actions it shortens. */
  reduce?: { action: number; seconds: number }[];
  /** Hits every enemy for the same ("all"), or the others for this many percent less. */
  targets?: "all" | number;
  requires?: Requirement[];
  cost?: Cost[];
  gain?: Gain[];
  grant?: Grant[];
  /** Statuses it spends: one stack, or the status when it has none. */
  consume?: string[];
  hits?: DelayedHit[];
  /** The hits are a pet's: no job statuses, the stats the pet copied when it was called. */
  pet?: boolean;
  dot?: DotDef;
  options?: StepOptionDef[];
  /** Seconds before another action can be used, when not the usual. */
  lock?: number;
  /** Not one Fill adds: it does no damage and feeds nothing that does. */
  utility?: boolean;
  /** Its combo is not the game data's: the game tracks it another way. */
  noCombo?: boolean;
  /** The action its combo continues from, where the game data names what that one was at a lower level. */
  comboFrom?: number;
  /** For the combos it counts as this action: Raiden Thrust as True Thrust. */
  comboAs?: number;
  /** It can only be used as the next step of its combo, though the game data does not mark it. */
  mustCombo?: boolean;
  /** What it deals from the right side of the enemy; `potency` and `combo` are what it deals from elsewhere. */
  positional?: { side: "rear" | "flank"; potency?: number; combo?: number };
  spend?: Spend;
  /**
   * What gauges must look like for the game to show it: `empty`, these hold nothing (Perfect
   * Balance and the Beast Chakra); `notAllFull`, not every one of these is full (with both Nadi
   * open the game shows Phantom Rush in its place).
   */
  gauges?: { empty?: string[]; notAllFull?: string[] };
  /** Its cast time and its recast at level 100, where a trait changed what the game data has. */
  cast?: number;
  recast?: number;
  /** Seconds of global cooldown it starts, before speed, where the game data does not have it: Vicewinder's 3. */
  global?: number;
  /**
   * What the game shows after it, once each: Vicewinder readies Hunter's Coil and Swiftskin's
   * Coil. An action with `needsReady` can only be used when another readied it, and is then no
   * longer ready. An ability that is ready is so until the next weaponskill. A follow-up named twice
   * is readied for two uses, which every action that needs it shares: a Coil readies two Bites, and
   * Twinfang Bite and Twinblood Bite each take one ("These actions can be executed a total of two
   * times following Hunter's Coil": Twinfang Bite twice is allowed).
   */
  readies?: string[];
  needsReady?: string;
  /** A weaponskill whose own recast speed does not shorten: Soul Slice. */
  fixedRecast?: boolean;
  /**
   * The global cooldown it starts is not shortened by speed nor by haste; its cast time is. A
   * Motif: "Recast timer cannot be affected by status effects or gear attributes".
   */
  fixedGlobal?: boolean;
  /** It has no cast time before the pull: Soulsow, which the game casts at once outside a fight. */
  instantBefore?: boolean;
  /** It can only be used once the fight has started, not before the pull: Barrel Stabilizer. */
  inCombat?: boolean;
  /**
   * It cuts short the pet the action `of` called (Queen Overdrive), or the hits of that action that
   * can be cut (Stellar Detonation, an Earthly Star's): see `DelayedHit.cut`. `status`, the pet being
   * out, then ends with the pet's last hit.
   */
  cutsPet?: { of: number; status?: string };
  /** It ends this status at once, which deals what it holds (`StatusDef.detonate`): Detonator. */
  detonates?: string;
  /**
   * The actions whose damage over time it starts over, each only while it is on the target (its
   * `dot.status` is up): full duration, with the buffs and the potion of now. Iron Jaws.
   */
  refresh?: number[];
  /**
   * Statuses whose tick effect (`StatusDef.tick`) it brings about at once, for sure, for each that
   * is up: Empyreal Arrow gives the Repertoire of the song that is sung.
   */
  ticks?: string[];
  /** Its potency by the stacks of this status as it is used, from one: Radiant Encore, by the codas of the Finale before it. */
  potencyBy?: { status: string; potency: number[] };
  /** The action whose recast and charges it uses: a ninjutsu, the mudra's. */
  recastOf?: number;
  /**
   * Seconds on the global cooldown it takes whatever the game data says, and of those the seconds
   * before it lands (a ninjutsu's mudras). Speed does not shorten them.
   */
  fixed?: { global: number; cast?: number };
  /**
   * The button it is a form of. The game shows one form of a button at a time, the one whose
   * requirements are met. A step that names a form plays whichever form of its button can be used
   * at that moment (the first in the model's list when several can), so a loop repeats though the
   * forms take turns: Summon Bahamut and Summon Phoenix, the four Creature Motifs.
   */
  button?: string;
  /** Using it ends every combo in progress: Manafication. */
  endsCombos?: boolean;
  /**
   * Its hits are physical: a status with `magicOnly` does not raise them. A Red Mage's attacks whose
   * tooltips say "Delivers an attack" (Fleche), against the magic ones that "Deal ... damage".
   */
  physical?: boolean;
  /**
   * Its element, for the statuses that change the actions of one (`StatusDef.aspects`): "fire" or
   * "ice", a Black Mage's spells under Astral Fire and Umbral Ice.
   */
  aspect?: string;
}

export interface JobDef {
  job: string;
  mainStat: MainStat;
  /** "tank" changes how the main stat counts. */
  role: "tank" | "other";
  /** A tank or melee DPS: which side of an astrologian's cards it is on. */
  melee: boolean;
  /** The job's modifier of its main stat, in percent. */
  jobMod: number;
  /** The damage trait of the role: 1.2 ranged, 1.3 casters and healers, 1 others. */
  trait: number;
  /** Percent a trait shortens the global cooldown, cast times and the auto-attack delay by: Monk, Ninja. */
  haste?: number;
  /** A potency of 0: the job makes no auto-attacks at all, as casters in a rotation (xivgear.app's caster sims). */
  autoAttack: { potency: number; delay: number };
  /** "sks": skill speed shortens the global cooldown; "sps": spell speed. */
  speed: "sks" | "sps";
  defaultStats: RotationStats;
  /** Folder of the job's icons under assets/images/ffhqicons, and that of its role's actions. */
  icons: string;
  roleIcons: string;
  resources: ResourceDef[];
  statuses: StatusDef[];
  actions: ActionSpec[];
  /** How the stats of a pet differ from the player's. */
  pet?: { mainStatOffset: number; jobMod: number };
  /** Rotations to start from: the job's usual openers, the most usual first. */
  openers?: Opener[];
  /**
   * Actions that take turns, in this order: a Bard's songs. Fill uses the first one first, and
   * each next one once the one before has been used `after` seconds ago, in the first ability slot
   * from then on, and never one out of turn; Improve keeps their order. Placed by hand they are
   * played wherever they are. A loop Fill makes for such a job is as long as the turns, or one
   * weaponskill longer, never shorter: the first one comes round again only then.
   */
  order?: { id: number; after: number }[];
  /**
   * Abilities kept for a burst: Fill and Improve use them only within `within` seconds after the
   * action `after` was used, and an ability of them that is ready before waits. Without `after`
   * the burst starts each round of `order`, with its first action (a Bard's buffs, after the
   * Wanderer's Minuet); a Dancer's Devilment comes after Quadruple Technical Finish. Placed by
   * hand they are played wherever they are. A loop Fill makes for a job with a burst is as long as
   * asked, or one weaponskill longer, as for one with turns. In a weave Fill puts them before a refill
   * ability (`refill`), which would push the rest of the burst later. With `inOrder` Fill plays them
   * in the order listed: one waits for an ability listed before it that has a recast of its own, has
   * not been used in this burst yet and comes ready within its seconds (an Astrologian's Balance,
   * Lord of Crowns and Umbral Draw wait for Divination, so that Lord of Crowns gets its 6%). One that
   * cannot come within the burst is not waited for. Without it the abilities that are ready go first,
   * whatever their place in the list (a Bard's, a Dancer's).
   */
  burst?: { ids: number[]; within: number; after?: number; inOrder?: true };
  /**
   * Weaponskills Fill uses as soon as their recast and what they need allow, the first of the list
   * first: a player does not hold them, and a loop that holds one finds it back later in each pass
   * and loses a use of it (a Dancer's Technical Step, Standard Step and Finishing Move). Also one on
   * the global cooldown only that has a cost: it is used as soon as what it costs is there (a White
   * Mage's Afflatus Misery, as soon as the Blood Lily blooms; held, it lands anywhere and Lilies are
   * lost meanwhile). Improve and steps placed by hand are not bound by it.
   */
  onRecast?: number[];
  /**
   * An ability that fills a gauge the job's spells live on: Fill uses it as soon as it is ready once
   * the gauge holds `below` or less, in the first ability slot there is, and not while it holds more
   * (what it gives would be lost to the cap). When it comes ready between two global cooldowns, while
   * an ability still fits before the next one, it waits for its recast there rather than going to the
   * next gap; abilities of a burst (`burst`) go before it in a weave. Lucid Dreaming and MP. Improve and steps placed by hand
   * are not bound by it. Or a list of them, the first first: a Sage keeps its MP with Lucid Dreaming
   * and with Druochole, which spends an Addersgall for 700 MP. One that is due but cannot be used
   * (no Addersgall) is passed over.
   */
  refill?: RefillDef | RefillDef[];
  /**
   * Weaponskills or spells that deal nothing themselves and fill a gauge another one spends, for as
   * much as the fillers they took the place of would have dealt: three Afflatus Raptures and the
   * Afflatus Misery they feed are four Glare III, 1,400. To a search each is worth a little less than
   * a filler (what is held counts 3% less than what is dealt), so it would never cast one, the gauge
   * they pay with would sit at its cap, and the spender would come once. A player casts them between
   * bursts. So Fill casts the first of the list in place of a filler whenever it can be used now,
   * every gauge it pays with holds at least its cost and `keep` more (one Lily kept back: the Lily
   * clock does not move with the loop, and a loop must still play when a pass comes earlier), all it
   * gains still fits in its gauge, and nothing raises damage at that moment (the potion, the party's
   * buffs, the job's own damage statuses): the fillers are worth more then. A search tries them by
   * this rule only, never by their own worth: one with the spender after it (the Rapture that makes
   * the Blood Lily bloom, and Afflatus Misery) is worth a little more than two fillers, so by its worth
   * the gauge kept back would be spent. Improve and steps placed by hand are not bound by it.
   */
  feeders?: { id: number; keep: number }[];
  /**
   * What a global cooldown is worth to a search when nothing special is up, in potency, in place of
   * what the rule finds from the job's combos and plain spells: for a job each of whose spells has a
   * cost, so that the rule finds none (a Black Mage).
   */
  filler?: number;
  /**
   * What Fill puts before the pull of a rotation that has nothing there and no steps yet: the cast
   * a job starts a fight with, which no search finds (a Black Mage's Fire III takes longer than its
   * global cooldown from no element).
   */
  precast?: PrepullStep[];
}

/** An ability Fill uses to fill a gauge the job's spells live on (`JobDef.refill`). */
export interface RefillDef {
  id: number;
  resource: string;
  below: number;
}

/** A rotation to start from. */
export interface Opener {
  /** What its chart is called, for a job that has several. */
  name?: string;
  /**
   * The global cooldown its chart is made for, in seconds, of a 2.5 s weaponskill or spell: picking
   * it sets the rotation's speed to the lowest that gives it. None for a chart made for any speed.
   */
  gcd?: number;
  prepull: PrepullStep[];
  steps: number[];
}

/** An action ready for the simulation: the game data and the job model in one. */
export interface RotationAction {
  id: number;
  name: Translation;
  icon: string;
  kind: ActionKind;
  /** On the global cooldown. */
  gcd: boolean;
  /** Its own recast, for an action with one (`cd` >= 0). */
  recast: number;
  /** Seconds of global cooldown it starts, before speed: 0 for an ability. */
  global: number;
  cast: number;
  /** At least 1. */
  charges: number;
  /** Index of its recast group in the state, -1 for none (a plain global cooldown action). */
  cd: number;
  lock: number;
  potency: number;
  comboFrom: number;
  /** What the combos take it for: its own id, or the action it stands in for. */
  comboAs: number;
  comboPotency: number;
  comboGain: CompiledGain[];
  comboGrant: CompiledGrant[];
  /** Another action continues a combo from it. */
  comboStarter: boolean;
  preservesCombo: boolean;
  /** The combo it is part of, -1 for none: a job can have several going at once. */
  chain: number;
  /** It can only be used as the next step of its combo: an action the game swaps in. */
  mustCombo: boolean;
  when: { status: number; potency?: number; positional?: number; instant?: boolean; free?: boolean; critical?: boolean; direct?: boolean; keep?: boolean; damage?: number; hits?: number; global?: number }[];
  critical: boolean;
  direct: boolean;
  /** Recast groups it shortens. */
  reduce: { cd: number; seconds: number }[];
  targets?: "all" | number;
  /** It hits the boss: it waits while the boss cannot be targeted. */
  needsTarget: boolean;
  requires: CompiledRequirement[];
  cost: {
    resource: number; amount: number; freeWith: number; bonus: number; all: boolean; growHits: number; growTo: number; byAmount?: number[];
    /** `Cost.takesAll`, and `Cost.leaves` with its gauge looked up. */
    takesAll?: boolean;
    leaves?: { with: number; share: number };
  }[];
  gauges?: { empty: number[]; notAllFull: number[] };
  gain: CompiledGain[];
  /** Potency and combo potency from the right side, when it has one. */
  positional?: { potency: number; combo: number };
  spend?: { of: number[]; exactly: number; gain?: CompiledGain };
  /** Speed does not shorten its recast, its cast or the global cooldown it starts. */
  fixed: boolean;
  /**
   * The follow-ups it readies, one entry for each use (a follow-up named twice is readied for two),
   * and the one it needs to have been readied (-1 for none): indexes in the job's `ready`.
   */
  readies: number[];
  needsReady: number;
  grant: CompiledGrant[];
  consume: number[];
  hits: DelayedHit[];
  pet: boolean;
  dot?: DotDef;
  options: StepOptionDef[];
  utility: boolean;
  /** It cannot be used before the pull. */
  inCombat: boolean;
  /** The pet it cuts short: the action that called it, and the status of its being out (-1 for none). */
  cutsPet?: { of: number; status: number };
  /** The status it ends at once, -1 for none. */
  detonates: number;
  /** The status on the target that shows its damage over time, -1 for none. */
  dotStatus: number;
  /** The status that is only drawn for its damage over time (`DotDef.shows`), -1 for none. */
  dotShows: number;
  /** The actions whose damage over time it starts over (`ActionSpec.refresh`). */
  refresh: number[];
  /** The statuses whose tick effect it brings about (`ActionSpec.ticks`). */
  ticks: number[];
  /**
   * Its potency by the stacks of a status (`ActionSpec.potencyBy`). `usual`: what a search counts
   * on, the potency for the stacks the status is granted with (its `stacks`), or for one when it
   * gets them another way (Radiant Encore, by the codas).
   */
  potencyBy?: { status: number; potency: number[]; usual: number };
  /**
   * Its element (`ActionSpec.aspect`). `usual`: what a search counts its potency times, as a player
   * usually has it: the last damage factor of the status it needs, when that one has one for its
   * aspect (Fire IV under Astral Fire III, 1.8); for one that needs none, the lowest any status gives
   * its aspect (Fire III and Blizzard III, cast from the other element, 0.7); else 1. `cast`: the
   * same for its cast time (Fire III and Blizzard III, 0.5): what a search takes for its cast.
   */
  aspect?: { name: string; usual: number; cast: number };
  spec: ActionSpec;
}

/** A requirement with its statuses looked up: one of `statuses`, or with `all` every one. */
export interface CompiledRequirement {
  /** The first of `statuses`: the one a message names. */
  status: number;
  statuses: number[];
  all: boolean;
  stacks: number;
  not: boolean;
}

export interface CompiledGain {
  resource: number;
  amount: number;
  /** Statuses one of which must be up; empty for always. */
  when: number[];
  onCritical: boolean;
  /** Its chance, and its counter in `RotationJob.procs`; -1 for a sure gain. */
  chance: number;
  proc: number;
  /** `Gain.byStacks` with its status looked up: the amount then goes by its stacks. */
  byStacks?: { status: number; amount: number[] };
}

/** The key of the step option of an action with a positional: off when the side was missed. */
export const POSITIONAL = "positional";

/**
 * The key of the step option "Late weave", which any ability of the opener or the loop has: on,
 * the ability is used as late as the next weaponskill or spell allows, so that it is over just as
 * that one can start, instead of as early as it can. It applies only to the last ability before a
 * weaponskill or spell, alone in its gap or the second of two (the weaponskill before them used
 * after the pull), that is not held to a time of a log and is not the log's, and only where the
 * global cooldown runs on with no downtime ahead; elsewhere the option is passed over and the
 * ability is used early. The ability before it in the gap is used early. Off by default, so only
 * `true` is ever kept. The page sets it when the ability is dropped last in the right half of its
 * gap on the track, and takes it away in the left half (`withLateWeave`).
 */
export const LATE_WEAVE = "late";

/** A grant with its statuses looked up. */
export interface CompiledGrant {
  status: number;
  delay: number;
  option?: string;
  /** -1 for none. */
  whenStatus: number;
  unlessStatus: number;
  addStack: boolean;
  extend: number;
  /** Its chance, and its counter in `RotationJob.procs`; -1 for a sure grant. */
  chance?: number;
  proc?: number;
  /** The gauge, or the status, whose count it is granted with (-1 for none), or the gauges the action empties. */
  stacksFrom?: { resource: number; status: number };
  bySpend?: boolean;
  atLeast?: { resource: number; amount: number };
  /** The stacks it is granted with (`Grant.stacks`), when not the status's own. */
  stacks?: number;
  /** The status that makes it sure when it made the cast instant (`Grant.sureWith`), -1 for none. */
  sureWith?: number;
  /** `Grant.chanceWhen` with its gauges looked up. */
  chanceWhen?: { less: number; than: number; chance: number };
  /** `Grant.whenStacks` and `Grant.landed`. */
  whenStacks?: number;
  landed?: boolean;
}

export interface RotationStatus extends StatusDef {
  index: number;
  name: Translation;
  /**
   * The path of its icon, that of its full stacks for one that stacks. One the game has no row for
   * (`nameOf`) has the icon of the action it is named after.
   */
  icon?: string;
  /** The game's icon and how many counts it has pictures for: what gives the icon of a count (`statusIcon`). */
  gameIcon?: Pick<RawStatus, "icon" | "maxStacks">;
  onGcdGain: CompiledGain[];
  /** The status it turns into with all its stacks, -1 for none. */
  fullIndex: number;
  /** The status its last stack spent grants (`emptied`), -1 for none. */
  emptiedIndex: number;
  /** The other statuses of its group. */
  others: number[];
  tickGain: CompiledGain[];
  /** For a tick with a chance: its counter in `RotationJob.procs` (-1: a sure tick), and the recasts it shortens. */
  tickProc: number;
  tickReduce: { cd: number; seconds: number }[];
  /** `leaves` with its status and gauge looked up. */
  leavesTo?: { status: number; resource: number };
  /** `hastePer` with its gauge looked up. */
  hasteGauge?: { resource: number; haste: number };
  /** `aspects` with the gauges of their costs looked up (`spare`: -1 for none). */
  aspectRules?: { [aspect: string]: { damage?: number[]; cast?: number[]; cost?: { resource: number; factor: number[]; spare: number } } };
}

export interface RotationResource extends ResourceDef {
  index: number;
  /** The status that raises its maximum, -1 for none. */
  maxStatus: number;
  /** The status it needs to hold anything, -1 for none. */
  needsStatus: number;
  /** `under` with its statuses looked up; empty for none. */
  underStatuses: { status: number; max: number }[];
}

export interface RotationJob {
  def: JobDef;
  job: string;
  version: string;
  actions: RotationAction[];
  byId: Map<number, RotationAction>;
  statuses: RotationStatus[];
  resources: RotationResource[];
  /** Number of recast groups. */
  groups: number;
  /** For each combo of the job: true when using it leaves the other combos as they are. */
  chainKeeps: boolean[];
  /**
   * The follow-ups actions ready for each other, each with the first action that readies it
   * (for messages). `weave`: only abilities need it, and it is gone with the next weaponskill.
   */
  ready: { id: string; by: number; weave: boolean }[];
  /** The hidden counters of the effects that come by chance (`Grant.chance`), by a key of each. */
  procs: string[];
  /** The actions that take turns (`JobDef.order`), in their order. */
  order: { action: number; after: number }[];
  /**
   * The abilities kept for a burst (`JobDef.burst`), the action whose use starts it, and whether Fill
   * plays them in the order listed (`inOrder`); null for none.
   */
  burst: { actions: number[]; within: number; anchor: number; inOrder: boolean } | null;
  /** The weaponskills Fill uses as soon as it can (`JobDef.onRecast`), in their order. */
  onRecast: number[];
  /**
   * The abilities that fill a gauge the job's spells live on (`JobDef.refill`), each with that gauge's
   * index, in the job's order; empty for none. A search counts no cost in the gauge of any of them, and
   * that gauge as worth nothing.
   */
  refill: { action: number; resource: number; below: number }[];
  /** The actions Fill casts in place of a filler between bursts (`JobDef.feeders`), in their order; empty for none. */
  feeders: { action: number; keep: number }[];
  /** For each action that is a form of a button (`ActionSpec.button`): the button's other forms, in the model's order. */
  forms: Map<number, RotationAction[]>;
  potions: RawPotion[];
}

// ---------------------------------------------------------------- what a user builds

export interface RotationStats {
  weaponDamage: number;
  mainStat: number;
  determination: number;
  criticalHit: number;
  directHit: number;
  /** Skill speed or spell speed, whichever the job uses. */
  speed: number;
  tenacity: number;
}

export interface RotationStep {
  /** Action id; `POTION` for the potion. */
  a: number;
  /** Step options that differ from their default. */
  o?: Record<string, boolean>;
  /**
   * Its hold: seconds from the pull, above 0, before which it is not pressed. The time it was
   * pressed in an FFLogs log, so an imported rotation keeps the log's timing. A hold that is past
   * when the step comes changes nothing. Only steps of the opener and the loop have one.
   */
  t?: number;
  /**
   * The step is the log's, as the player used it: an FFLogs import marks every step it makes,
   * before the pull and after. The simulation uses it even where the job's model would not allow
   * it, and the page shows no warning on it. Moving it, changing it or releasing its hold makes it
   * the planner's step again (`withoutHold`), judged by the model.
   */
  log?: true;
  /** What its author says about using it here: plain text, shown at the step and beside the opener. */
  n?: string;
}

export interface PrepullStep extends RotationStep {
  /** Seconds from the pull, negative. */
  at: number;
}

/** A buff the user defines: what it adds, how long it lasts and how often it comes. */
export interface CustomBuff {
  name: string;
  duration: number;
  /** Seconds between its uses; 0 for a buff that comes once. */
  every: number;
  /** What it adds, as fractions: 0.05 is 5% more damage dealt, or 5 points of a hit rate. */
  damage: number;
  critical: number;
  directHit: number;
}

export interface PartyBuffSetting {
  /** Key of the buff in the catalogue of party buffs, or "custom:" and a number for the user's own. */
  buff: string;
  /** Seconds into the fight of its first use. */
  first: number;
  off?: boolean;
  /** Seconds each later use is held back: `delays[2]` before the third use. The uses after it move with it. */
  delays?: number[];
  /** What the buff is, when it is the user's own. */
  custom?: CustomBuff;
}

export interface RotationSettings {
  /** Fight length in seconds. */
  fight: number;
  stats: RotationStats;
  /** The gear set of xivgear.app the stats came from, when they came from one. */
  gear?: GearSource;
  /** The 5% main stat a full party gives. */
  partyBonus: boolean;
  /** Seconds an action locks the next one out: the animation plus latency. */
  lock: number;
  targets: number;
  /** Item id of the potion. */
  potion: number;
  party: PartyBuffSetting[];
  /** Times the boss cannot be targeted, [from, to] in seconds. */
  downtime: [number, number][];
}

export interface RotationDoc {
  v: 1;
  job: string;
  name: string;
  prepull: PrepullStep[];
  /** The opener, then the loop. */
  steps: RotationStep[];
  /** Index in `steps` where the loop starts; `steps.length` when there is no loop. */
  loopStart: number;
  settings: RotationSettings;
  /** The text about the rotation, in Markdown; its page shows it once it is published. Never in a link. */
  notes?: string;
  /**
   * It was imported from an FFLogs report that is not public: sharing its link asks first. Kept
   * in the browser, never put in a link.
   */
  fromPrivateReport?: true;
}

export const DEFAULT_LOCK = 0.5;
export const DEFAULT_FIGHT = 600;

export function defaultSettings(job: RotationJob): RotationSettings {
  return {
    fight: DEFAULT_FIGHT,
    stats: { ...job.def.defaultStats },
    partyBonus: true,
    lock: DEFAULT_LOCK,
    targets: 1,
    potion: job.potions[0]?.id ?? 0,
    party: [],
    downtime: [],
  };
}

export function emptyRotation(job: RotationJob, name = ""): RotationDoc {
  return { v: 1, job: job.job, name, prepull: [], steps: [], loopStart: 0, settings: defaultSettings(job) };
}
