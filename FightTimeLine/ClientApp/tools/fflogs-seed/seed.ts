import { CATALOG_LIMITS, catalogAttackOf, catalogKey, ICatalogAttack } from "../../src/core/AttackCatalogs";
import { IBossAbility } from "../../src/core/Models";
import { Utils } from "../../src/core/Utils";

/*
 * What the script makes of the kills it read: an attack catalog from all of them, and a boss
 * template from the longest. No reading and no writing here.
 */

/** A kill as FFLogs' fight rankings list it. */
export interface RankedKill {
  /** The code of its report. */
  code: string;
  /** The fight of the report. */
  fightId: number;
  /** Milliseconds; 0 when not known yet (a kill named on the command line). */
  duration: number;
}

/** One page of FFLogs' fight rankings: 50 kills at most. */
export interface RankingsPage {
  kills: RankedKill[];
  hasMore: boolean;
}

/** No ranking is read past this page: a bound on the calls, far above what a boss has. */
export const MAX_RANKING_PAGE = 2048;

/** The most pages read back from the end of a ranking to have enough kills to try. */
const MAX_PAGES_BACK = 6;

/**
 * The slowest kills of a ranking sorted by speed, the longest first, one of each report.
 * A slow kill shows the most of the fight: the fastest ones end before the late attacks come.
 * The ranking does not say how long it is, so its last page is searched for: pages 1, 2, 4, 8…
 * until one is empty, then halfway between, about 2·log2(pages) calls.
 * @param count how many kills to have, when the ranking has them: more than are wanted, as
 * some turn out to be archived or of another boss
 */
export async function slowestKills(
  loadPage: (page: number) => Promise<RankingsPage>,
  count: number
): Promise<RankedKill[]> {
  const pages = new Map<number, RankingsPage>();
  const load = async (page: number): Promise<RankingsPage> => {
    let found = pages.get(page);
    if (!found) {
      found = await loadPage(page);
      pages.set(page, found);
    }
    return found;
  };

  const first = await load(1);
  if (!first.kills.length) {
    return [];
  }
  // the deepest page known to have kills, and the first known to have none (0: not known)
  let last = 1;
  let empty = first.hasMore ? 0 : 2;
  for (let page = 2; !empty && page <= MAX_RANKING_PAGE; page *= 2) {
    const found = await load(page);
    if (!found.kills.length) {
      empty = page;
      break;
    }
    last = page;
    if (!found.hasMore) {
      empty = page + 1;
    }
  }
  while (empty && empty - last > 1) {
    const middle = Math.floor((last + empty) / 2);
    const found = await load(middle);
    if (!found.kills.length) {
      empty = middle;
      continue;
    }
    last = middle;
    if (!found.hasMore) {
      empty = middle + 1;
    }
  }

  // from the last page backwards, until there are enough kills of different reports
  let candidates: RankedKill[] = [];
  for (let page = last; page >= 1 && last - page < MAX_PAGES_BACK; page--) {
    candidates = longestFirst([...candidates, ...(await load(page)).kills]);
    if (candidates.length >= count) {
      break;
    }
  }
  return candidates;
}

/** The kills, the longest first, with one kill of each report: its longest. */
export function longestFirst(kills: readonly RankedKill[]): RankedKill[] {
  const reports = new Set<string>();
  return kills
    .slice()
    .sort((a, b) => b.duration - a.duration)
    .filter((kill) => {
      if (reports.has(kill.code)) {
        return false;
      }
      reports.add(kill.code);
      return true;
    });
}

const nameOf = (attack: { name?: string }): string => (attack.name || "").trim();
const timeOf = (attack: IBossAbility): number => Utils.getDateFromOffset(attack.offset || "00:00").valueOf();

/** The attacks with a name, in the order of their time; attacks of one second stay as they came. */
function inOrder(attacks: readonly IBossAbility[]): IBossAbility[] {
  return attacks
    .filter((a) => nameOf(a))
    .map((attack) => ({ attack, at: timeOf(attack) }))
    .sort((a, b) => a.at - b.at)
    .map((it) => it.attack);
}

/** The middle value; of two in the middle, halfway between them. None for no values. */
export function median(values: readonly number[]): number | undefined {
  if (!values.length) {
    return undefined;
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** One time an attack came in a kill, as a catalog would keep it, with its damage apart. */
interface Occurrence {
  kill: number;
  entry: ICatalogAttack;
  /** What the hardest hit player took before mitigation; 0 when the log gave none. */
  raw: number;
}

/** What the import takes for one attack: its name, damage type and source. */
const identOf = (attack: ICatalogAttack): string =>
  JSON.stringify([nameOf(attack).toLowerCase(), attack.type ?? null, (attack.source || "").trim().toLowerCase()]);

/**
 * The catalog of the kills, the longest kill first: every attack seen in any of them, once.
 *
 * - An attack is listed from its hits: they tell its damage and who it hits. Its casts are left
 *   out; a cast is listed only when no kill has a hit of that name (a mechanic without damage).
 * - Who it hits is what most kills say. One kill can read an attack wrong (a raidwide that found
 *   two players alive looks like a tank buster), and the import tells that by name for the whole
 *   pull, so the kills are asked, not the hits.
 * - Its damage is the middle value of all its hits in all the kills: one party on one pull is
 *   noisy, with players who died or took the hit with a vulnerability.
 * - The order is that of the longest kill, then what only the other kills have.
 *
 * `dropped` counts the attacks past what a catalog may hold.
 */
export function catalogOf(
  kills: readonly (readonly IBossAbility[])[],
  limit: number = CATALOG_LIMITS.attacks
): { attacks: ICatalogAttack[]; dropped: number } {
  const ordered = kills.map(inOrder);
  const withHits = new Set<string>();
  ordered.forEach((attacks) =>
    attacks.forEach((a) => {
      if (a.fflogsAttackSource !== "cast") {
        withHits.add(nameOf(a).toLowerCase());
      }
    })
  );

  const groups = new Map<string, Occurrence[]>();
  ordered.forEach((attacks, kill) =>
    attacks.forEach((a) => {
      if (a.fflogsAttackSource === "cast" && withHits.has(nameOf(a).toLowerCase())) {
        return;
      }
      const { rawDamage, ...entry } = catalogAttackOf(a);
      const ident = identOf(entry);
      const group = groups.get(ident) || [];
      group.push({ kill, entry, raw: +rawDamage > 0 ? +rawDamage : 0 });
      groups.set(ident, group);
    })
  );

  const attacks = [...groups.values()].map(mergedAttack);
  return { attacks: attacks.slice(0, limit), dropped: Math.max(0, attacks.length - limit) };
}

function mergedAttack(occurrences: readonly Occurrence[]): ICatalogAttack {
  // by who is hit: the variant most kills have, then the one seen most often, then the first
  const variants = new Map<string, Occurrence[]>();
  occurrences.forEach((o) => {
    const key = catalogKey(o.entry);
    const variant = variants.get(key) || [];
    variant.push(o);
    variants.set(key, variant);
  });
  const weight = (variant: Occurrence[]): [number, number] => [new Set(variant.map((o) => o.kill)).size, variant.length];
  let best: Occurrence[] | undefined;
  variants.forEach((variant) => {
    if (!best) {
      best = variant;
      return;
    }
    const [kills, times] = weight(variant);
    const [bestKills, bestTimes] = weight(best);
    if (kills > bestKills || (kills === bestKills && times > bestTimes)) {
      best = variant;
    }
  });

  // its tags as most of its hits have them (the same hit can come with and without "AoE")
  const tagged = new Map<string, { entry: ICatalogAttack; times: number }>();
  best.forEach((o) => {
    const key = JSON.stringify(o.entry.tags || []);
    const found = tagged.get(key) || { entry: o.entry, times: 0 };
    found.times++;
    tagged.set(key, found);
  });
  const entry = [...tagged.values()].reduce((a, b) => (b.times > a.times ? b : a)).entry;

  const raw = median(best.map((o) => o.raw).filter((value) => value > 0));
  return { ...entry, ...(raw ? { rawDamage: raw } : {}) };
}

/** A boss template's data, as the app saves it (SerializeController.serializeBoss). */
export interface TemplateData {
  attacks: { id: string; ability: IBossAbility }[];
  /** The phases: none, a log does not tell them. */
  downTimes: unknown[];
}

/**
 * An attack as a boss template keeps one that was imported and left as it is: without what
 * FFLogs recorded of each player. Casts and hits are both kept, as an import keeps them: the
 * plan's filter shows one or the other.
 */
export function templateAttackOf(attack: IBossAbility): IBossAbility {
  const result: IBossAbility = {
    name: nameOf(attack),
    type: attack.type,
    tags: [...(attack.tags || [])],
    offset: attack.offset,
  };
  if ((attack.source || "").trim()) {
    result.source = attack.source.trim();
  }
  if (attack.rawDamage > 0) {
    result.rawDamage = Math.round(attack.rawDamage);
  }
  if (attack.fflogsAttackSource) {
    result.fflogsAttackSource = attack.fflogsAttackSource;
  }
  return result;
}

/** The boss template of one kill: its attacks at their times. */
export function templateOf(attacks: readonly IBossAbility[], nextId: () => string): TemplateData {
  return {
    attacks: inOrder(attacks).map((attack) => ({ id: nextId(), ability: templateAttackOf(attack) })),
    downTimes: [],
  };
}

/** The time of the last attack, as "mm:ss"; "00:00" without attacks. */
export function lengthOf(attacks: readonly IBossAbility[]): string {
  const times = attacks.map(timeOf);
  return times.length ? Utils.formatTime(new Date(Math.max(...times))) : "00:00";
}

/** What a boss's file holds: what was read of FFLogs for it, ready to look through and to publish. */
export interface BossSeed {
  version: 1;
  game: string;
  /** The boss: the id of its encounter on FFLogs, as a plan's boss has it. */
  ref: number;
  boss: string;
  zone: { id: number; name: string };
  /** FFLogs' difficulty of the kills (101 is Savage). */
  difficulty: number;
  /** When it was read, in UTC. */
  collectedAt: string;
  /**
   * The kills read, the longest first; the first is the template's. Public reports of FFLogs'
   * rankings: kept here to tell where the data is from, not published to the site.
   */
  kills: { report: string; fight: number; seconds: number; attacks: number }[];
  catalog: { attacks: ICatalogAttack[] };
  template: { length: string; data: TemplateData };
}

/** Whether what was read from a file is a boss's seed, as far as publishing needs it. */
export function isBossSeed(value: unknown): value is BossSeed {
  const seed = value as BossSeed;
  return (
    !!seed &&
    typeof seed === "object" &&
    seed.version === 1 &&
    typeof seed.game === "string" &&
    !!seed.game &&
    Number.isInteger(seed.ref) &&
    seed.ref > 0 &&
    typeof seed.boss === "string" &&
    Array.isArray(seed.catalog?.attacks) &&
    seed.catalog.attacks.every((a) => a && typeof a === "object" && typeof a.name === "string") &&
    Array.isArray(seed.template?.data?.attacks) &&
    seed.template.data.attacks.every((a) => a && typeof a === "object" && a.ability && typeof a.ability === "object")
  );
}
