import { attackKey, definitionOf, KnownAttack } from "./AttackLibrary";
import type { CatalogSequence } from "./AttackSequences";
import { hitOf, templateTargets } from "./HitPattern";
import { IBossAbility } from "./Models";
import { Utils } from "./Utils";

/**
 * Catalogs of boss attacks: named sets of the attacks of one boss, kept on the server apart
 * from any plan. A catalog holds what each attack is, without a time, and sequences: named
 * runs of attacks with the time between them (see AttackSequences). Its owner changes it; a
 * public one is read by everyone, who can use it and save a copy of their own.
 */

/** A boss attack of a catalog: what the attack is, without a time and without the plan's players. */
export type ICatalogAttack = Omit<IBossAbility, "offset">;

/** A catalog in a list: without its attacks. */
export interface IAttackCatalogSummary {
  id: string;
  name: string;
  owner: string;
  isPrivate: boolean;
  game: string;
  /** The boss: the id of its encounter. */
  ref: number;
  attackCount: number;
  /** How many sequences it has; missing from a server that does not know them. */
  sequenceCount?: number;
  /** The catalog of whoever is signed in. */
  mine: boolean;
  canRemove: boolean;
  createDate?: string;
  modifiedDate?: string;
}

/** A catalog with its attacks, as it is read and saved. */
export interface IAttackCatalog {
  /** None for a catalog that is not saved yet. */
  id?: string;
  name: string;
  owner?: string;
  isPrivate: boolean;
  game: string;
  ref: number;
  attacks: ICatalogAttack[];
  /** Its sequences of attacks; missing when it has none. */
  sequences?: CatalogSequence[];
  mine?: boolean;
  createDate?: string;
  modifiedDate?: string;
}

/** What the server accepts (AttackCatalogRules): checked here first, to say it before saving. */
export const CATALOG_LIMITS = { name: 100, attacks: 300, sequences: 50 } as const;

export type CatalogProblem = "nameRequired" | "nameTooLong" | "attacksRequired" | "tooManyAttacks" | "tooManySequences";

/** A catalog needs a name and something in it: an attack, or a sequence. */
export function catalogProblem(
  name: string,
  attacks: readonly ICatalogAttack[],
  sequences: readonly CatalogSequence[] = []
): CatalogProblem | null {
  const trimmed = (name || "").trim();
  if (!trimmed) {
    return "nameRequired";
  }
  if (trimmed.length > CATALOG_LIMITS.name) {
    return "nameTooLong";
  }
  if (!attacks.length && !sequences.length) {
    return "attacksRequired";
  }
  if (attacks.length > CATALOG_LIMITS.attacks) {
    return "tooManyAttacks";
  }
  return sequences.length > CATALOG_LIMITS.sequences ? "tooManySequences" : null;
}

const asAttack = (attack: ICatalogAttack): IBossAbility => ({ ...attack, offset: "00:00" });

/** What tells two attacks of a catalog apart: as in a plan (attackKey). */
export const catalogKey = (attack: ICatalogAttack): string => attackKey(asAttack(attack));

/**
 * An attack as a catalog keeps it: what it is, without its time and what else is told for
 * each attack of a plan. Who is hit is told by its pattern and the groups picked: players are
 * a plan's own and are left out, as in a boss template.
 */
export function catalogAttackOf(attack: IBossAbility): ICatalogAttack {
  const hit = hitOf(attack);
  const { hitTargets: _players, ...definition } = definitionOf(attack);
  const groups = hit.pattern === "raidwide" ? undefined : templateTargets(hit.targets);
  return {
    ...definition,
    name: (attack.name || "").trim(),
    hitPattern: hit.pattern,
    ...(groups ? { hitTargets: groups } : {}),
  };
}

/**
 * The plan's attacks as a catalog keeps them: each attack once, in the order they first come
 * in the fight, with the values of its last one. Who is hit is told by its pattern and the
 * groups picked: the players are the plan's own and are left out, as in a boss template.
 * Attacks that differed only in the players picked are one attack then.
 */
export function catalogAttacksOf(attacks: readonly IBossAbility[]): ICatalogAttack[] {
  const time = (a: IBossAbility) => Utils.getDateFromOffset(a.offset || "00:00").valueOf();
  const entries = new Map<string, ICatalogAttack>();
  attacks
    .filter((a) => (a.name || "").trim())
    .slice()
    .sort((a, b) => time(a) - time(b))
    .forEach((a) => {
      const entry = catalogAttackOf(a);
      // a later one of the same attack gives its values and keeps the place of the first
      entries.set(catalogKey(entry), entry);
    });
  return [...entries.values()];
}

/**
 * The catalog with the attack put at the place, or added at the end without one. An attack
 * that is the same as another one of the catalog takes its place too: a catalog has each
 * attack once. `replaced` tells that another attack went that way.
 */
export function withAttack(
  attacks: readonly ICatalogAttack[],
  attack: ICatalogAttack,
  index?: number
): { attacks: ICatalogAttack[]; replaced: boolean } {
  const key = catalogKey(attack);
  const at = index === undefined ? attacks.length : index;
  const kept = attacks.map((a, i) => (i === at ? attack : a));
  if (at >= attacks.length) {
    kept.push(attack);
  }
  const result = kept.filter((a, i) => i === at || catalogKey(a) !== key);
  return { attacks: result, replaced: result.length < kept.length };
}

/** The attacks the catalog does not have yet, of those given. */
export function missingFrom(catalog: readonly ICatalogAttack[], attacks: readonly ICatalogAttack[]): ICatalogAttack[] {
  const has = new Set(catalog.map(catalogKey));
  return attacks.filter((a) => !has.has(catalogKey(a)));
}

/** A catalog whose attacks are offered where an attack is added, and its sequences in the attack palette. */
export interface CatalogSource {
  id: string;
  name: string;
  attacks: readonly ICatalogAttack[];
  sequences?: readonly CatalogSequence[];
}

/**
 * The plan's known attacks, then the attacks of the catalogs that the plan does not have, by
 * name. An attack two catalogs have is offered once, from the first of them.
 */
export function withCatalogs(known: readonly KnownAttack[], sources: readonly CatalogSource[]): KnownAttack[] {
  const taken = new Set(known.map((k) => k.key));
  const added: KnownAttack[] = [];
  sources.forEach((source) =>
    source.attacks.forEach((attack) => {
      const name = (attack.name || "").trim();
      const key = catalogKey(attack);
      if (!name || taken.has(key)) {
        return;
      }
      taken.add(key);
      added.push({ key, name, count: 0, attack: asAttack(attack), catalog: source.name });
    })
  );
  added.sort((a, b) => a.name.localeCompare(b.name));
  return [...known, ...added];
}

/** The attacks of a catalog as a list shows them. */
export function knownOf(attacks: readonly ICatalogAttack[]): KnownAttack[] {
  return attacks.map((attack) => ({ key: catalogKey(attack), name: (attack.name || "").trim(), count: 0, attack: asAttack(attack) }));
}

// ---------------------------------------------------------------- the catalogs picked

/**
 * The catalogs picked for each boss: their attacks are offered in every plan of that boss.
 * Kept in the browser, for this device, by the game and the boss.
 */
export type CatalogPicks = Record<string, string[]>;

/** Where the picks are kept in the browser. */
export const CATALOG_PICKS_KEY = "attackCatalogs";

/** How many catalogs can be picked for one boss: each is read from the server. */
export const MAX_PICKED = 8;

export interface CatalogStore {
  getObject<T>(key: string): T;
  setObject(key: string, value: object): void;
}

const bossKey = (game: string, ref: number): string => `${game}:${ref}`;

export function loadPicks(store: CatalogStore): CatalogPicks {
  const stored = store.getObject<unknown>(CATALOG_PICKS_KEY);
  const picks: CatalogPicks = {};
  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    Object.entries(stored as Record<string, unknown>).forEach(([key, ids]) => {
      const valid = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && !!id) : [];
      if (valid.length) {
        picks[key] = [...new Set(valid)].slice(0, MAX_PICKED);
      }
    });
  }
  return picks;
}

export function savePicks(store: CatalogStore, picks: CatalogPicks): void {
  store.setObject(CATALOG_PICKS_KEY, picks);
}

export function pickedFor(picks: CatalogPicks, game: string, ref: number): string[] {
  return ref ? picks[bossKey(game, ref)] || [] : [];
}

/** The picks with the catalog picked or not for the boss. Past the most that can be picked, nothing changes. */
export function withPick(picks: CatalogPicks, game: string, ref: number, id: string, on: boolean): CatalogPicks {
  const key = bossKey(game, ref);
  const current = picks[key] || [];
  const next = on
    ? current.includes(id) || current.length >= MAX_PICKED ? current : [...current, id]
    : current.filter((c) => c !== id);
  const result = { ...picks };
  if (next.length) {
    result[key] = next;
  } else {
    delete result[key];
  }
  return result;
}
