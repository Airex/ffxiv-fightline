import { AttackHit, hitOf, isHitGroup } from "./HitPattern";
import { DamageType, IBossAbility } from "./Models";
import { Utils } from "./Utils";

/**
 * The boss attacks a plan already has, each listed once, so that another one of them is added
 * without typing it again. A plan is of one boss, so these are that boss's attacks.
 *
 * Attacks are told apart by more than their name: two attacks with one name that differ in
 * damage type, in who they hit, in their source or in whether the boss can be targeted are two
 * entries. Their raw damage does not tell them apart: an attack imported from FFLogs has a
 * different one each time.
 */
export interface KnownAttack {
  /** Tells the entries apart: entries with one name have different keys. */
  key: string;
  name: string;
  /** How many of the plan's attacks are this one; none for an attack offered from a catalog. */
  count: number;
  /**
   * The one the values are taken from: the latest at or before the time asked for, else the
   * first after it. So an attack that grows over the fight is added as it is at that time.
   */
  attack: IBossAbility;
  /** The name of the attack before the time asked for, when this one has come right after it before. */
  after?: string;
  /** The catalog the attack is offered from, for one the plan does not have (see AttackCatalogs). */
  catalog?: string;
}

const time = (a: IBossAbility): number => Utils.getDateFromOffset(a.offset || "00:00").valueOf();

const nameOf = (a: IBossAbility): string => (a.name || "").trim();

/** What tells two attacks with one name apart. */
export function attackKey(attack: IBossAbility): string {
  const hit = hitOf(attack);
  return JSON.stringify([
    nameOf(attack).toLowerCase(),
    attack.type ?? null,
    hit.pattern,
    [...new Set(hit.targets)].sort(),
    !!attack.untargetable,
    (attack.source || "").trim().toLowerCase(),
  ]);
}

/**
 * The attack as another one of it starts: its name, damage type, hit, tags, source, raw
 * damage, colour and description. Left out is what is told for each attack on its own: its
 * time, its FFLogs sync rule and phases, what FFLogs recorded of it, who is not healed before
 * it and whether it is pinned.
 */
export function definitionOf(attack: IBossAbility): Omit<IBossAbility, "offset"> {
  const kept: (keyof IBossAbility)[] = [
    "name",
    "type",
    "tags",
    "hitPattern",
    "hitTargets",
    "source",
    "rawDamage",
    "untargetable",
    "color",
    "description",
  ];
  const result: Partial<IBossAbility> = {};
  kept.forEach((k) => {
    const value = attack[k];
    const empty = value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length);
    // a damage type of 0 is unaspected and is kept; a raw damage of 0 is none
    if (!empty && value !== false && !(k === "rawDamage" && !(+value > 0))) {
      (result as Record<string, unknown>)[k] = Utils.clone(value);
    }
  });
  return result;
}

/** Another one of the known attack, at the time. */
export function placeKnown(known: KnownAttack, offset: IBossAbility["offset"]): IBossAbility {
  return { ...definitionOf(known.attack), offset };
}

/**
 * The plan's attacks, each once, in the order they are worth offering at the time: first the
 * ones that came right after the attack before that time, the most often first; then the
 * others, the ones the plan has most of first, then by name. Attacks without a name are left
 * out. Without a time, the values are those of the last attack of each and nothing is foreseen.
 */
export function knownAttacks(attacks: readonly IBossAbility[], offset?: string): KnownAttack[] {
  const named = attacks.filter((a) => nameOf(a)).sort((a, b) => time(a) - time(b));
  const at = offset === undefined ? Number.POSITIVE_INFINITY : Utils.getDateFromOffset(offset).valueOf();

  const entries = new Map<string, KnownAttack>();
  named.forEach((a) => {
    const key = attackKey(a);
    const entry = entries.get(key);
    if (!entry) {
      entries.set(key, { key, name: nameOf(a), count: 1, attack: a });
      return;
    }
    entry.count++;
    // the latest one that is not after the time; until there is one, the first of all
    if (time(a) <= at) {
      entry.attack = a;
      entry.name = nameOf(a);
    }
  });

  const follows = offset === undefined ? new Map<string, number>() : followers(named, at);
  const before = named.filter((a) => time(a) <= at).pop();
  follows.forEach((_, key) => {
    entries.get(key).after = nameOf(before);
  });

  return [...entries.values()].sort(
    (a, b) =>
      (follows.get(b.key) || 0) - (follows.get(a.key) || 0) || b.count - a.count || a.name.localeCompare(b.name)
  );
}

/**
 * How often each attack came right after the attack that is last before the time, counting
 * the earlier times that attack was made. What is after the time now is not counted: it is
 * in the plan already.
 */
function followers(sorted: readonly IBossAbility[], at: number): Map<string, number> {
  const result = new Map<string, number>();
  const past = sorted.filter((a) => time(a) <= at);
  const before = past[past.length - 1];
  if (!before) {
    return result;
  }
  const key = attackKey(before);
  past.forEach((a, i) => {
    if (a === before || attackKey(a) !== key) {
      return;
    }
    // the next one later than it: attacks of the same second are one moment, not a sequence.
    // It can be the attack before the time itself, when the attack repeats.
    const next = past.slice(i + 1).find((n) => time(n) > time(a));
    if (next) {
      const k = attackKey(next);
      result.set(k, (result.get(k) || 0) + 1);
    }
  });
  return result;
}

/**
 * The known attacks that fit what is typed, in their order: the names that start with it,
 * then the names with a word that starts with it, then the names that contain it. Nothing
 * typed fits them all.
 */
export function suggestAttacks(known: readonly KnownAttack[], text: string, limit = 8): KnownAttack[] {
  const t = (text || "").trim().toLowerCase();
  if (!t) {
    return known.slice(0, limit);
  }
  const rank = (k: KnownAttack): number => {
    const name = k.name.toLowerCase();
    if (name.startsWith(t)) {
      return 0;
    }
    if (name.split(/[\s\-_/:.,()]+/).some((word) => word.startsWith(t))) {
      return 1;
    }
    return name.includes(t) ? 2 : -1;
  };
  return known
    .map((k, i) => ({ k, i, r: rank(k) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.k);
}

/** The known attacks with exactly the name, whatever its capitals. */
export function withName(known: readonly KnownAttack[], name: string): KnownAttack[] {
  const n = (name || "").trim().toLowerCase();
  return n ? known.filter((k) => k.name.toLowerCase() === n) : [];
}

/**
 * The ids of the plan's attacks by what they are (attackKey): the copies of each attack, in
 * the order of the fight. Attacks without a name are left out, as they are from the known ones.
 */
export function copiesOf(attacks: readonly { id: string; attack: IBossAbility }[]): Map<string, string[]> {
  const copies = new Map<string, string[]>();
  attacks
    .filter((a) => nameOf(a.attack))
    .slice()
    .sort((a, b) => time(a.attack) - time(b.attack))
    .forEach((a) => {
      const key = attackKey(a.attack);
      copies.set(key, [...(copies.get(key) || []), a.id]);
    });
  return copies;
}

/** What a list says of an attack beside its name, which is how attacks with one name are told apart. */
export interface AttackSummary {
  /** "physical", "magical" or "unaspected". */
  type: "physical" | "magical" | "unaspected";
  pattern: AttackHit["pattern"];
  /** The players and groups picked; none for a raidwide. */
  targets: string[];
  rawDamage: number | null;
  source: string | null;
  untargetable: boolean;
}

export function summaryOf(attack: IBossAbility): AttackSummary {
  const hit = hitOf(attack);
  return {
    type: attack.type === DamageType.Physical ? "physical" : attack.type === DamageType.Magical ? "magical" : "unaspected",
    pattern: hit.pattern,
    targets: [...new Set(hit.targets)],
    rawDamage: typeof attack.rawDamage === "number" && attack.rawDamage > 0 ? attack.rawDamage : null,
    source: (attack.source || "").trim() || null,
    untargetable: !!attack.untargetable,
  };
}

/**
 * Who the attack hits, in a few words: "Raidwide", "Targeted: Boss's target", "Stack: Tanks,
 * Alice +1". `say` translates a key; `playerName` names a player of the plan, and a player
 * the plan no longer has is left out. At most `named` are named, the rest is a number.
 */
export function hitLabel(
  attack: IBossAbility,
  playerName: (id: string) => string | undefined,
  say: (key: string, params?: Record<string, unknown>) => string,
  named = 2
): string {
  const { pattern, targets } = summaryOf(attack);
  const patternText = say("hitPicker.pattern." + pattern);
  const names = targets.map((t) => (isHitGroup(t) ? say("hitPicker.group." + t.slice(1)) : playerName(t))).filter(Boolean);
  if (!names.length) {
    return patternText;
  }
  const shown = names.slice(0, named).join(", ");
  const who = names.length > named ? `${shown} +${names.length - named}` : shown;
  return say("knownAttack.hitWho", { pattern: patternText, who });
}
