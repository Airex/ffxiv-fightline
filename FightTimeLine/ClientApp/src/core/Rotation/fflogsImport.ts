import type { BaseEventFields, CombatantInfoEvent, Fight, ProcessedReportFightsResponse } from "../FFLogs";
import { jobOfFFLogsType } from "../FFLogsJobs";
import { gcdTime, speedForGcd } from "./formulas";
import { emptyRotation, PartyBuffSetting, POTION, PrepullStep, RotationAction, RotationDoc, RotationJob, RotationStats, RotationStep } from "./model";
import { CLOSED_POSITION, ENDING, ownBuffs, PARTY_BUFFS, PartyBuffDef } from "./partyBuffs";
import { buildConfig, PlacedStep, simulate, sortedPrepull, StepError, StepRef } from "./simulate";
import { cleanRotation, MAX_FIGHT, MAX_PREPULL, MAX_PREPULL_TIME, MAX_STEPS, MIN_FIGHT } from "./storage";
import potionData from "./data/potions.json";

/*
  A player's rotation from a pull of an FFLogs report: their casts in the order of the log, each
  step held to the time it was pressed (`RotationStep.t`), with the party's buffs of that pull.

  Pure: the events come loaded already (the v1 shapes of core/FFLogsV2's `toEvents`), and nothing
  here knows Angular or HTTP. Every step is marked as the log's (`RotationStep.log`): the simulation
  uses it as the player did, even where the job's model would not allow it (a proc it counts at its
  average rate, a recast or MP it counts otherwise), and the page shows no warning on it.

  Seen on live logs (four kills of 2026):
   - FFLogs sends nothing from before the pull, even when asked from earlier: the first event is at
     0. An action begun before the pull shows only by its end, near 0 (see `beginningBefore`), and
     by the later uses of its recast (`startForRecast`).
   - The potion's cast has the id `ITEM_BASE` + the item's id, and `HQ` more for high quality. The
     player's Medicated status (`STATUS_BASE` + 49) comes about 0.6 s after it, and stands for a
     potion only when no cast of one came just before.
   - Some actions log a second cast of another id with the same name, 0.5 to 1.3 s after the first:
     Pneuma (24318, then 27524), Star Prism (34681, then 34682), Quadruple Technical Finish (16196,
     then 33218). It is the same press (`SECOND_EVENT`).
   - Horoscope's second press (16558) comes 7.6 to 8.8 s after the first (16557): a press the model
     leaves out, skipped as a second event is (`LATER_PRESSES`).
  Not seen yet: a targetability event (The Tyrant has none), read as naming the enemy as its
  source, else as its target.
*/

/** The mudras of a Ninja (game data, ../data/NIN.json): the ninjutsu after them is the step, held to the first one. */
const MUDRAS = new Set([2259, 2261, 2263, 18805, 18806, 18807]);
/** A Dancer's steps (game data, ../data/DNC.json): the model's Standard and Technical Step hold them. */
const DANCE_STEPS = new Set([15999, 16000, 16001, 16002]);
/** Auto-attacks, Attack and Shot: no step, and not worth a line of the note. */
const AUTO_ATTACKS = new Set([7, 8]);
/** FFLogs counts statuses from this id on: the status's own id added to it. */
const STATUS_BASE = 1000000;
/** FFLogs counts the items used from this id on (2^25): the item's own id added to it. 34603667 is item 49235, high quality. */
const ITEM_BASE = 33554432;
/** What a high-quality item adds to its id in FFLogs, after `ITEM_BASE`. */
const HQ = 1000000;
/** How long before Medicated the cast of a potion is taken to have given it. */
const MEDICATED_AFTER = 3;
/** How far back a begincast still belongs to its cast. */
const CAST_WINDOW = 10;
/** Where a potion found only on the player at the pull is put before it, when the job's opener has none. */
const POTION_BEFORE = -1.5;
/** The seconds between the starts tried for a step begun before the pull, earlier than its end tells (`startForRecast`). */
const PREPULL_GRID = 0.05;
/**
 * How long after a cast of an action of the model a cast of another id with its name is the second
 * event of that one press (`secondEvent`). Seen on live logs: 0.5 to 1.3 s after it.
 */
const SECOND_EVENT = 1.5;
/**
 * Ids of a later press of an action the model has, which make no step: skipped as a second event is
 * (`SECOND_EVENT`), and not counted as left out, however long after the first press they come.
 * Horoscope's second press (16558) reads the cards a second time, a heal the model leaves out on
 * purpose (../jobs/AST.ts, "Not listed"); by its name it would be taken for Horoscope.
 */
const LATER_PRESSES = new Set([16558]);

/** What the note after an import tells. */
export interface RotationImport {
  doc: RotationDoc;
  /** Steps of the rotation, before the pull and after. */
  steps: number;
  /** Casts of actions the job's model does not have, by action. */
  skipped: { id: number; name: string; count: number }[];
  /** The party's buffs set from the pull: how often each came, and how many uses came earlier than the buff's rhythm can show. */
  buffs: { key: string; uses: number; early: number }[];
  /** The stats are the log's (only the player who logged has them). */
  statsFromLog: boolean;
  /** The speed was worked out from the time between weaponskills. */
  speedEstimated: boolean;
  /** The potion was on the player at the pull, and its time before the pull is a guess. */
  potionEstimated: boolean;
  /** The report is not public on FFLogs. */
  privateReport: boolean;
}

export interface RotationImportSource {
  /** The report, in v1 shape; `private` as core/FFLogsV2's `TranslatedReport` has it. */
  report: ProcessedReportFightsResponse & { private?: boolean };
  fight: number;
  /** The report's id of the player. */
  player: number;
  events: BaseEventFields[];
  job: RotationJob;
  /** The words of the rotation's name, in the page's language. */
  words?: { kill: string; wipe: string };
}

type LogEvent = BaseEventFields & {
  type: string;
  ability?: { guid: number; name: string };
  targetable?: number;
  auras?: CombatantInfoEvent["auras"];
};

interface Found {
  /** When its cast is in the log: what puts the steps in order. */
  order: number;
  hold: number;
  a: number;
  /** A spell cast before the pull whose end alone the log has: the time of that end. */
  castEnd?: number;
  /** Its start is worked out from its end (`beginningBefore`): the log does not have it. */
  cut?: boolean;
}

/** The item of a potion's cast id in FFLogs, of either quality; null for an id that is no item's. */
function itemOf(id: number): number | null {
  if (id < ITEM_BASE) {
    return null;
  }
  const rest = id - ITEM_BASE;
  return rest >= HQ ? rest - HQ : rest;
}

/** The items of every potion of the game data, of any main stat: one drunk by mistake is a potion still. */
const POTION_ITEMS = new Set((potionData as { id: number }[]).map((p) => p.id));

const round2 = (value: number) => Math.round(value * 100) / 100;
const round1 = (value: number) => Math.round(value * 10) / 10;

/** The rotation of `player` in the pull `fight`, with what the note after it tells. */
export function importRotation(source: RotationImportSource): RotationImport {
  const { report, job, player } = source;
  const fight = (report.fights || []).find((f) => f.id === source.fight);
  if (!fight) {
    throw new Error(`No pull ${source.fight} in the report`);
  }
  const start = fight.start_time;
  const length = Math.min(MAX_FIGHT, Math.max(MIN_FIGHT, (fight.end_time - start) / 1000));
  const time = (e: BaseEventFields) => (e.timestamp - start) / 1000;
  const events = (source.events as LogEvent[]).slice().sort((a, b) => a.timestamp - b.timestamp);
  const potionIds = new Set([...job.potions.map((p) => p.id), ...POTION_ITEMS]);
  const potionNames = new Set(job.potions.map((p) => p.name.en.toLowerCase()));
  const medicated = new Set(job.potions.map((p) => STATUS_BASE + ((p as { status?: number }).status ?? 49)));
  const isPotion = (id: number, name: string) => {
    const item = itemOf(id);
    return (item !== null && potionIds.has(item)) || potionNames.has((name || "").toLowerCase());
  };
  const isMedicated = (id: number, name: string) => medicated.has(id) || (name || "").toLowerCase() === "medicated";
  // a logged id the model does not have, whose name is that of one action of the model, is that action
  const byName = new Map<string, RotationAction | null>();
  for (const action of job.actions) {
    const key = action.name.en.toLowerCase();
    byName.set(key, byName.has(key) ? null : action);
  }
  const actionOf = (id: number, name: string): RotationAction | undefined =>
    job.byId.get(id) ?? (id > 0 && name ? byName.get(name.toLowerCase()) ?? undefined : undefined);
  // when each action of the model was last cast by its own id
  const ownCastAt = new Map<number, number>();
  /**
   * The cast is the second event of a press the log has already (`SECOND_EVENT`): an id the model
   * does not have, named as an action of the model that was cast by its own id just before. It
   * makes no step, and is not counted as left out.
   */
  const secondEvent = (id: number, name: string, at: number): boolean => {
    if (job.byId.has(id)) {
      ownCastAt.set(id, at);
      return false;
    }
    const named = id > 0 && name ? byName.get(name.toLowerCase()) : undefined;
    const last = named ? ownCastAt.get(named.id) : undefined;
    return last !== undefined && at - last <= SECOND_EVENT + 1e-6;
  };

  const found: Found[] = [];
  const skipped = new Map<number, { id: number; name: string; count: number }>();
  const potionCasts: number[] = [];
  const medicatedAt: number[] = [];
  let info: LogEvent | null = null;
  // the begincast waiting for its cast, and the first mudra waiting for its ninjutsu
  let casting: { ability: number; at: number } | null = null;
  let mudraAt: number | null = null;
  // no cast of the player has come yet: the next one is the first the log has
  let first = true;

  for (const e of events) {
    if (e.sourceID !== player) {
      continue;
    }
    const id = e.ability?.guid ?? 0;
    const name = e.ability?.name ?? "";
    const at = time(e);
    if (e.type === "combatantinfo") {
      info = info ?? e;
    } else if (e.type === "begincast") {
      // a new cast: one begun before it and not finished was cancelled
      casting = { ability: id, at };
    } else if (e.type === "applybuff" && isMedicated(id, name) && (e.targetID === undefined || e.targetID === player)) {
      medicatedAt.push(at);
    } else if (e.type === "cast") {
      if (AUTO_ATTACKS.has(id)) {
        continue;
      }
      if (LATER_PRESSES.has(id) || secondEvent(id, name, at)) {
        continue;
      }
      const opening = first;
      first = false;
      const begun = casting && casting.ability === id && at - casting.at <= CAST_WINDOW ? casting.at : null;
      const hold = begun ?? at;
      const action = actionOf(id, name);
      if (begun !== null || !action || action.gcd) {
        // an ability can be used at the end of a cast before its own cast is logged: it leaves the cast alone
        casting = null;
      }
      if (MUDRAS.has(id)) {
        mudraAt = mudraAt ?? hold;
        continue;
      }
      if (DANCE_STEPS.has(id)) {
        continue;
      }
      if (isPotion(id, name)) {
        potionCasts.push(at);
        found.push({ order: at, hold, a: POTION });
        continue;
      }
      // the ninjutsu after its mudras is pressed with the first of them
      const mudras = mudraAt;
      mudraAt = null;
      if (!action) {
        const entry = skipped.get(id) ?? { id, name: name || String(id), count: 0 };
        entry.count++;
        skipped.set(id, entry);
        continue;
      }
      const cut = opening && begun === null && mudras === null ? beginningBefore(action, at) : null;
      if (cut) {
        found.push({ order: at, a: action.id, ...cut, cut: true });
        continue;
      }
      found.push({ order: at, hold: mudras !== null && action.spec.recastOf ? mudras : hold, a: action.id });
    }
  }

  // a potion the log shows only as Medicated
  for (const at of medicatedAt) {
    if (!potionCasts.some((cast) => cast >= at - MEDICATED_AFTER && cast <= at)) {
      found.push({ order: at, hold: at, a: POTION });
    }
  }
  // one drunk before the pull, which the log does not have: on the player at the pull, where the job's opener drinks it
  let potionEstimated = false;
  const atPull = info?.auras?.some((aura) => isMedicated(aura.ability, aura.name)) ?? false;
  if (atPull && !found.some((f) => f.a === POTION && f.hold <= 2)) {
    const usual = job.def.openers?.[0]?.prepull.find((s) => s.a === POTION)?.at;
    found.push({ order: -Infinity, hold: usual ?? POTION_BEFORE, a: POTION });
    potionEstimated = true;
  }
  found.sort((a, b) => a.order - b.order);

  const before = found.filter((f) => f.hold < 0 && f.hold >= -MAX_PREPULL_TIME).slice(-MAX_PREPULL);
  // every step is the log's, before the pull and after
  const prepull: PrepullStep[] = before.map((f) => ({ a: f.a, at: round2(f.hold), log: true }));
  const steps: RotationStep[] = found
    .filter((f) => f.hold >= 0)
    .slice(0, MAX_STEPS)
    .map((f) => (round2(f.hold) > 0 ? { a: f.a, t: round2(f.hold), log: true } : { a: f.a, log: true }));

  const base = emptyRotation(job, nameOf(report, fight, source.words));
  const stats = statsOf(info, job);
  const party = partyOf(events, source, start, length);
  let doc: RotationDoc = {
    ...base,
    prepull,
    steps,
    loopStart: steps.length,
    settings: {
      ...base.settings,
      fight: round1(length),
      stats: stats ?? base.settings.stats,
      party: party.settings,
      downtime: downtimeOf(events, player, start, length),
    },
    ...(report.private === true ? { fromPrivateReport: true as const } : {}),
  };
  let speedEstimated = false;
  if (!stats) {
    const speed = estimateSpeed(job, doc);
    if (speed !== null) {
      doc = { ...doc, settings: { ...doc.settings, stats: { ...doc.settings.stats, speed } } };
      speedEstimated = true;
    }
  }
  // the start of a spell cast before the pull, now that the speed is known
  const precast = before.findIndex((f) => f.castEnd !== undefined);
  if (precast >= 0) {
    doc = { ...doc, prepull: doc.prepull.map((s, i) => (i === precast ? { ...s, at: precastAt(job, doc, i, before[i].castEnd) } : s)) };
  }
  // the start before the pull the log does not have, as early as the log's later uses of its recast need
  const cut = before.findIndex((f) => f.cut);
  if (cut >= 0) {
    const at = startForRecast(job, doc, cut);
    doc = { ...doc, prepull: doc.prepull.map((s, i) => (i === cut ? { ...s, at } : s)) };
  }
  // what the job's opener does before the pull, where a step of the log needs it
  doc = withOpenerBefore(job, doc);
  doc = cleanRotation(doc, job);
  return {
    doc,
    steps: doc.prepull.length + doc.steps.length,
    skipped: [...skipped.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    buffs: party.found,
    statsFromLog: !!stats,
    speedEstimated,
    potionEstimated,
    privateReport: report.private === true,
  };
}

/**
 * An action at the start whose beginning the log does not have: the first cast of the player, with
 * no begincast or mudras before it. FFLogs sends nothing from before the pull, so an action begun
 * then shows only by its end. Its start is that end less its length:
 *  - a step of a fixed length whose parts came first (a ninjutsu's mudras, a Eukrasia): less the
 *    seconds the parts take, which speed does not shorten. Before the pull it is placed there,
 *    else it is held to that time.
 *  - a spell whose end came before its own cast time could run from the pull: it was cast before
 *    the pull, and is placed there. Its time is worked out once the speed is known (`precastAt`);
 *    here it is the cast time of the game data.
 * Null for anything else, which starts where the log has it.
 */
function beginningBefore(action: RotationAction, at: number): Pick<Found, "hold" | "castEnd"> | null {
  if (action.cast <= 0) {
    return null;
  }
  if (action.fixed) {
    return { hold: at - action.cast };
  }
  // (one without a cast before the pull, Soulsow, has none in the log either)
  if (at < action.cast && !action.spec.instantBefore) {
    return { hold: Math.min(0, at - action.cast), castEnd: at };
  }
  return null;
}

/**
 * The time before the pull of the spell cast then whose end the log has at `castEnd`, the step
 * `index` of the rotation's `prepull`: where the job's opener casts it, when one does, else its
 * end less its cast time as the rotation plays it (at the speed and with the statuses of then).
 */
function precastAt(job: RotationJob, doc: RotationDoc, index: number, castEnd: number): number {
  const a = doc.prepull[index].a;
  const usual = (job.def.openers || []).map((o) => o.prepull.find((s) => s.a === a)?.at).find((at) => at !== undefined);
  if (usual !== undefined) {
    return Math.min(0, usual);
  }
  const placed = simulate(job, doc).placed.find((p) => p.part === "prepull" && p.index === index);
  const cast = placed && placed.cast > 0 ? placed.cast : job.byId.get(a)?.cast ?? 0;
  return Math.min(0, round2(castEnd - cast));
}

/**
 * The start before the pull of the step `index` of the rotation's `prepull`, one whose start the log
 * does not have (`beginningBefore`): the latest, no later than where it is and no earlier than
 * `MAX_PREPULL_TIME` before the pull, at which every later step of the log of its recast finds its
 * recast ready. The log's later uses show when it was begun: a Ninja's Suiton whose mudras began 3.27 s
 * before the pull or earlier, as the charges of a Raiton at 76.73 tell, though it lands at 0.45. Where it
 * is when it is no step of a recast, when nothing needs it earlier, or when no start helps.
 *
 * It looks on a grid of `PREPULL_GRID` seconds, by halves: an earlier start leaves the recast as ready
 * or more so for every later use.
 */
function startForRecast(job: RotationJob, doc: RotationDoc, index: number): number {
  const step = doc.prepull[index];
  const cd = job.byId.get(step.a)?.cd ?? -1;
  if (cd < 0) {
    return step.at;
  }
  const fits = (at: number) => {
    const tried = { ...doc, prepull: doc.prepull.map((s, i) => (i === index ? { ...s, at } : s)) };
    return !simulate(job, tried).placed.some((p) => p.part !== "prepull" && p.action?.cd === cd && p.overruled?.code === "notReady");
  };
  // the grid's steps from where it is: 0 is there, `last` as early as a step before the pull can be
  const last = Math.floor((step.at + MAX_PREPULL_TIME) / PREPULL_GRID + 1e-6);
  const atStep = (k: number) => round2(step.at - k * PREPULL_GRID);
  if (fits(step.at) || last <= 0 || !fits(atStep(last))) {
    return step.at;
  }
  // the latest step that fits lies in (late, early]
  let late = 0;
  let early = last;
  while (early - late > 1) {
    const middle = Math.floor((late + early) / 2);
    if (fits(atStep(middle))) {
      early = middle;
    } else {
      late = middle;
    }
  }
  return atStep(early);
}

/**
 * The rotation with what the job's opener does before the pull added there, where a step of the log
 * needs it: FFLogs sends nothing from before the pull, so a status granted then is not in the log
 * (a Dancer's Standard Step danced before the pull, which Double Standard Finish at the pull needs; a
 * Samurai's Meikyo Shisui, which grants the Tendo that Tendo Setsugekka needs). For each status, or
 * follow-up an action readies, that a step of the log needs and that nothing earlier in the log
 * gives: the steps of the first opener that gives it before the pull, up to and including the one
 * that does, marked as the log's, before the log's own. Once for each status or follow-up.
 *
 * They are as late as the log needs (`latestFor`): at the opener's times, or all later by the same
 * amount. When no opener gives a status, the job's own action that grants it for sure is added
 * alone, ending just before the rotation's first step before the pull (`FALLBACK_BEFORE`): a
 * Reaper's Soulsow, which Harvest Moon needs.
 */
function withOpenerBefore(job: RotationJob, doc: RotationDoc): RotationDoc {
  const openers = (job.def.openers || []).map((o) => sortedPrepull(o.prepull).map((s) => s.step));
  type Need = { status: number } | { ready: number };
  const gives = (action: RotationAction | undefined, need: Need) =>
    !!action &&
    ("status" in need
      ? [...action.grant, ...action.comboGrant].some((g) => g.status === need.status)
      : action.readies.includes(need.ready));
  const placed = simulate(job, doc).placed;
  const done = new Set<string>();
  // the steps added for each need, and the step of the log that needs them
  const groups: { steps: PrepullStep[]; by: PlacedStep; fallback: boolean }[] = [];
  const added: PrepullStep[] = [];
  placed.forEach((p, k) => {
    const why = p.overruled;
    const need: Need | null =
      why?.code === "status" && !why.not
        ? { status: why.status }
        : why?.code === "combo" && p.action.needsReady >= 0 && why.from === job.ready[p.action.needsReady].by
          ? { ready: p.action.needsReady }
          : null;
    const key = need && ("status" in need ? `status ${need.status}` : `ready ${need.ready}`);
    if (!need || done.has(key) || placed.slice(0, k).some((q) => gives(q.action, need))) {
      return;
    }
    done.add(key);
    for (const steps of openers) {
      const giver = steps.findIndex((s) => gives(job.byId.get(s.a), need));
      if (giver >= 0) {
        const mine = steps
          .slice(0, giver + 1)
          .filter((s) => !added.some((a) => a.a === s.a && a.at === s.at))
          .map((s): PrepullStep => ({ a: s.a, at: s.at, ...(s.o ? { o: s.o } : {}), log: true }));
        added.push(...mine);
        if (mine.length) {
          groups.push({ steps: mine, by: p, fallback: false });
        }
        return;
      }
    }
    // no opener gives it: the job's own action that grants it for sure, which may be used before the pull
    const grants = "status" in need ? job.actions.find((a) => !a.inCombat && a.grant.some((g) => g.status === need.status && !((g.proc ?? -1) >= 0))) : undefined;
    if (grants) {
      groups.push({ steps: [{ a: grants.id, at: 0, log: true }], by: p, fallback: true });
    }
  });
  const own = doc.prepull.length;
  let result = doc;
  for (const group of groups) {
    // (the step that needs them, where it is once the steps added so far are in front of the log's own)
    const by = { part: group.by.part, index: group.by.part === "prepull" ? group.by.index + result.prepull.length - own : group.by.index, pass: group.by.pass };
    const why = group.by.overruled;
    result = group.fallback ? withFallback(job, result, group.steps[0], by, why) : latestFor(job, result, group.steps, by);
  }
  if (result === doc) {
    return doc;
  }
  // the added steps in the order they are used, before the log's own
  const before = result.prepull.slice(0, result.prepull.length - own);
  return { ...result, prepull: [...sortedPrepull(before).map((s) => s.step), ...result.prepull.slice(result.prepull.length - own)] };
}

/** How long before the rotation's first step before the pull, or before the pull, the action added alone for a status ends (`withOpenerBefore`). */
const FALLBACK_BEFORE = 0.1;

const keyOf = (p: StepRef) => `${p.part}:${p.index}:${p.pass}`;

/**
 * The rotation with `steps` of an opener put in front of its steps before the pull, as late as the
 * log needs: all later than the opener's times by the same amount, the least on a grid of
 * `PREPULL_GRID` seconds with which the step `by` is not refused (`PlacedStep.overruled`), and no step
 * is refused that is not at the opener's times. They stay before the pull, and end before the other
 * steps before the pull that come after them start (a cast still running, the potion). At the
 * opener's times when those already do, or when no later time does.
 *
 * It looks by halves, as `startForRecast` does: a later start leaves a status up later, and the
 * recasts of the steps added ready later.
 */
function latestFor(job: RotationJob, doc: RotationDoc, steps: PrepullStep[], needing: StepRef): RotationDoc {
  const count = steps.length;
  // (a step before the pull comes after them in the rotation's list)
  const by = needing.part === "prepull" ? { ...needing, index: needing.index + count } : needing;
  const shifted = (k: number): RotationDoc => ({
    ...doc,
    prepull: [...steps.map((s) => ({ ...s, at: round2(s.at + k * PREPULL_GRID) })), ...doc.prepull],
  });
  const refused = (placed: PlacedStep[]) => new Set(placed.filter((p) => p.overruled).map(keyOf));
  const first = simulate(job, shifted(0)).placed;
  const before = refused(first);
  if (!before.has(keyOf(by))) {
    return shifted(0);
  }
  const refusedAt = (k: number) => refused(simulate(job, shifted(k)).placed);
  // as late as they can be: the last of them ends before the next step before the pull starts, or before the pull
  const last = Math.max(...steps.map((s) => s.at));
  const next = Math.min(0, ...doc.prepull.filter((s) => s.at >= last).map((s) => s.at));
  const end = Math.max(...first.filter((p) => p.part === "prepull" && p.index < count).map((p) => p.end));
  const latest = Math.floor((next - end) / PREPULL_GRID + 1e-6);
  if (latest <= 0 || refusedAt(latest).has(keyOf(by))) {
    return shifted(0);
  }
  // the least shift with which the step that needs them is not refused lies in (early, late]
  let early = 0;
  let late = latest;
  while (late - early > 1) {
    const middle = Math.floor((early + late) / 2);
    if (refusedAt(middle).has(keyOf(by))) {
      early = middle;
    } else {
      late = middle;
    }
  }
  // and it refuses nothing new (a later shift would only refuse more: a recast of theirs the log uses again)
  return [...refusedAt(late)].every((key) => before.has(key)) ? shifted(late) : shifted(0);
}

/**
 * The rotation with `step`, an action that grants a status the step `by` needs and no opener gives,
 * put alone in front of its steps before the pull: so that it ends, with its cast time before the
 * pull as the model has it, `FALLBACK_BEFORE` seconds before the first of them starts, or before the
 * pull. Not when the model would refuse it there, or when `by` would still be refused for what it was
 * (`why`).
 */
function withFallback(job: RotationJob, doc: RotationDoc, step: PrepullStep, needing: StepRef, why: StepError): RotationDoc {
  const action = job.byId.get(step.a);
  const cast = action.spec.instantBefore ? 0 : action.cast;
  const first = Math.min(0, ...doc.prepull.map((s) => s.at));
  const tried = { ...doc, prepull: [{ ...step, at: round2(first - FALLBACK_BEFORE - cast) }, ...doc.prepull] };
  const placed = simulate(job, tried).placed;
  const own = placed.find((p) => p.part === "prepull" && p.index === 0);
  const by = needing.part === "prepull" ? { ...needing, index: needing.index + 1 } : needing;
  const now = placed.find((p) => keyOf(p) === keyOf(by))?.overruled;
  const still = now?.code === "status" && why.code === "status" && now.status === why.status && !now.not;
  return own && !own.overruled && !still ? tried : doc;
}

/** "Boss · Kill · 2026-12-14", or "Boss · Wipe 45.2% · ...": no character's name, for the rotation can be shared. */
function nameOf(report: ProcessedReportFightsResponse, fight: Fight, words = { kill: "Kill", wipe: "Wipe" }): string {
  const outcome = fight.kill
    ? words.kill
    : typeof fight.bossPercentage === "number"
      ? `${words.wipe} ${Math.floor(fight.bossPercentage / 10) / 10}%`
      : words.wipe;
  const day = new Date((report.start || 0) + fight.start_time).toISOString().slice(0, 10);
  return [fight.name, outcome, day].filter(Boolean).join(" · ");
}

/** The stats of the log's own player, when the event has them: weapon damage stays the job's. */
function statsOf(info: LogEvent | null, job: RotationJob): RotationStats | null {
  const e = info as (LogEvent & Partial<CombatantInfoEvent>) | null;
  if (!e) {
    return null;
  }
  const main = { Strength: e.strength, Dexterity: e.dexterity, Intelligence: e.intelligence, Mind: e.mind }[job.def.mainStat];
  const speed = job.def.speed === "sps" ? e.spellSpeed : e.skillSpeed;
  const values = [main, e.determination, e.criticalHit, e.directHit, speed];
  if (!values.every((v) => typeof v === "number" && Number.isFinite(v) && v > 0)) {
    return null;
  }
  return {
    weaponDamage: job.def.defaultStats.weaponDamage,
    mainStat: main,
    determination: e.determination,
    criticalHit: e.criticalHit,
    directHit: e.directHit,
    speed,
    tenacity: typeof e.tenacity === "number" && e.tenacity > 0 ? e.tenacity : job.def.defaultStats.tenacity,
  };
}

/**
 * The speed whose global cooldown is the one the log shows most often between two weaponskills held
 * to their times, as picking an opener made for a global cooldown sets it; null when the log does
 * not show one. A pair is left out when one of them has no hold, the first takes a cast longer
 * than a global cooldown or a time of its own (a ninjutsu, a dance), or a status that changes the
 * global cooldown by its stacks or a gauge is up; a status that shortens it by a fixed share is
 * taken out of the time.
 */
function estimateSpeed(job: RotationJob, doc: RotationDoc): number | null {
  const cfg = buildConfig(job, doc.settings);
  const played = simulate(job, doc, cfg);
  const upAt = (status: number, at: number) => played.spans.some((s) => s.status === status && s.from <= at + 1e-6 && at < s.to - 1e-6);
  const hasteAt = (at: number, action: number): number | null => {
    let haste = cfg.haste;
    for (const status of cfg.hasteStatuses) {
      if (!upAt(status.index, at) || (status.for && !status.for.includes(action))) {
        continue;
      }
      if (status.byStacks || status.gauge) {
        return null;
      }
      haste += status.haste;
    }
    return haste;
  };
  const counts = new Map<string, { gcd: number; haste: number; count: number }>();
  let last: { step: RotationStep; action: RotationAction; index: number } | null = null;
  doc.steps.forEach((step, index) => {
    const action = job.byId.get(step.a);
    if (!action?.gcd) {
      return;
    }
    const before = last;
    last = { step, action, index };
    if (!before || before.step.t === undefined || step.t === undefined) {
      return;
    }
    const between = doc.steps.slice(before.index + 1, index).some((s) => job.byId.get(s.a)?.fixed);
    const odd = before.action.fixed || before.action.spec.fixedGlobal || before.action.global !== 2.5 || before.action.cast > 2.5;
    const gcd = round2(step.t - before.step.t);
    if (between || odd || gcd < 1.5 || gcd > 2.6) {
      return;
    }
    const haste = hasteAt(before.step.t, before.action.id);
    if (haste === null) {
      return;
    }
    const key = `${gcd}:${haste}`;
    const entry = counts.get(key) ?? { gcd, haste, count: 0 };
    entry.count++;
    counts.set(key, entry);
  });
  // a time a status shortened says less: the game rounds it, so it fits more than one speed
  const plain = [...counts.values()].filter((c) => c.haste === cfg.haste);
  const pool = plain.reduce((sum, c) => sum + c.count, 0) >= 3 ? plain : [...counts.values()];
  const best = pool.sort((a, b) => b.count - a.count || a.gcd - b.gcd)[0];
  if (!best || best.count < 3) {
    return null;
  }
  const current = doc.settings.stats.speed;
  if (Math.abs(gcdTime(2.5, current, best.haste) - best.gcd) < 1e-6) {
    return current;
  }
  // a global cooldown no speed gives exactly (a log's times are not the game's ticks): the nearest one that is
  for (const near of [0, 0.01, -0.01, 0.02, -0.02]) {
    const speed = speedForGcd(round2(best.gcd + near), best.haste);
    if (speed !== null) {
      return speed;
    }
  }
  return null;
}

/**
 * The time every enemy the player's casts hit cannot be targeted, from the log's targetability
 * events: an enemy with none can always be. Within the fight, joined where they touch.
 */
function downtimeOf(events: LogEvent[], player: number, start: number, length: number): [number, number][] {
  const targets = new Set<number>();
  for (const e of events) {
    if (e.sourceID === player && e.type === "cast" && typeof e.targetID === "number" && !e.targetIsFriendly && e.targetID !== player) {
      targets.add(e.targetID);
    }
  }
  if (!targets.size) {
    return [];
  }
  const windows = new Map<number, [number, number][]>();
  const open = new Map<number, number>();
  for (const e of events) {
    if (e.type !== "targetabilityupdate") {
      continue;
    }
    const enemy = typeof e.sourceID === "number" && targets.has(e.sourceID) ? e.sourceID : e.targetID;
    if (typeof enemy !== "number" || !targets.has(enemy)) {
      continue;
    }
    const at = Math.min(length, Math.max(0, (e.timestamp - start) / 1000));
    const list = windows.get(enemy) ?? [];
    windows.set(enemy, list);
    if (!e.targetable) {
      if (!open.has(enemy)) {
        open.set(enemy, at);
      }
    } else {
      // becoming targetable with no window open: it was not from the pull on
      const from = open.has(enemy) ? open.get(enemy) : list.length ? null : 0;
      open.delete(enemy);
      if (from !== null && at > from) {
        list.push([from, at]);
      }
    }
  }
  open.forEach((from, enemy) => windows.get(enemy).push([from, length]));
  // the time all of them are down
  let down: [number, number][] | null = null;
  for (const enemy of targets) {
    const list = windows.get(enemy) ?? [];
    down = down === null ? list : intersect(down, list);
  }
  return merge(down ?? [])
    .map(([from, to]) => [round1(from), round1(to)] as [number, number])
    .filter(([from, to]) => to > from)
    .slice(0, 30);
}

function intersect(a: [number, number][], b: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [af, at] of a) {
    for (const [bf, bt] of b) {
      const from = Math.max(af, bf);
      const to = Math.min(at, bt);
      if (to > from) {
        out.push([from, to]);
      }
    }
  }
  return out;
}

function merge(list: [number, number][]): [number, number][] {
  const sorted = list.slice().sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [from, to] of sorted) {
    const prev = out[out.length - 1];
    if (prev && from <= prev[1] + 1e-6) {
      prev[1] = Math.max(prev[1], to);
    } else {
      out.push([from, to]);
    }
  }
  return out;
}

/**
 * The party's buffs of the pull: for each buff of the catalogue the other players' uses of it (of
 * one player, the one who used it most). A buff for one player counts only when it was for the
 * imported one: a card cast on them, a dancer's buff while they were the dancer's partner. The
 * first use sets `first`; a later one that came after the buff's rhythm is held back by `delays`,
 * and one that came before it is counted as early (the rhythm cannot show it). A buff of a job of
 * the pull that no one used is off; the buffs the player's own job gives are the job model's.
 */
function partyOf(
  events: LogEvent[], source: RotationImportSource, start: number, length: number
): { settings: PartyBuffSetting[]; found: RotationImport["buffs"] } {
  const { player, job } = source;
  const own = new Set(ownBuffs(job));
  const fightId = source.fight;
  const present = new Set(
    (source.report.friendlies || [])
      .filter((f) => f.id !== player && (f.fights || []).some((x) => x.id === fightId))
      .map((f) => jobOfFFLogsType(String(f.type))?.jobName)
  );
  const byAction = new Map<number, PartyBuffDef[]>();
  for (const def of PARTY_BUFFS) {
    def.actions.forEach((id) => byAction.set(id, [...(byAction.get(id) ?? []), def]));
  }
  // a dancer's partner, by the dancer
  const partner = new Map<number, number | null>();
  const uses = new Map<string, Map<number, number[]>>();
  for (const e of events) {
    if (e.type !== "cast" || e.sourceID === player || typeof e.sourceID !== "number") {
      continue;
    }
    const id = e.ability?.guid ?? 0;
    if (id === CLOSED_POSITION) {
      partner.set(e.sourceID, e.targetID ?? null);
      continue;
    }
    if (id === ENDING) {
      partner.set(e.sourceID, null);
      continue;
    }
    for (const def of byAction.get(id) ?? []) {
      if (own.has(def.key)) {
        continue;
      }
      if (def.single) {
        const forPlayer = def.job === "DNC" ? partner.get(e.sourceID) === player : e.targetID === player;
        if (!forPlayer) {
          continue;
        }
      }
      const bySource = uses.get(def.key) ?? new Map<number, number[]>();
      uses.set(def.key, bySource);
      bySource.set(e.sourceID, [...(bySource.get(e.sourceID) ?? []), (e.timestamp - start) / 1000]);
    }
  }

  const settings: PartyBuffSetting[] = [];
  const found: RotationImport["buffs"] = [];
  for (const def of PARTY_BUFFS) {
    if (own.has(def.key)) {
      continue;
    }
    const lists = [...(uses.get(def.key)?.values() ?? [])].sort((a, b) => b.length - a.length);
    const times = (lists[0] ?? []).filter((at) => at < length).sort((a, b) => a - b);
    if (!times.length) {
      if (present.has(def.job)) {
        settings.push({ buff: def.key, first: def.first, off: true });
      }
      continue;
    }
    const first = round1(Math.max(0, times[0]));
    const delays: number[] = [0];
    let early = 0;
    // where the buff's rhythm has the use before, delays and all
    let at = first;
    for (let i = 1; i < times.length; i++) {
      const expected = at + def.every;
      const late = round1(Math.max(0, times[i] - expected));
      if (times[i] < expected - 0.05) {
        early++;
      }
      delays.push(late);
      at = expected + late;
    }
    settings.push({ buff: def.key, first, ...(delays.some((d) => d > 0) ? { delays } : {}) });
    found.push({ key: def.key, uses: times.length, early });
  }
  return { settings, found };
}
