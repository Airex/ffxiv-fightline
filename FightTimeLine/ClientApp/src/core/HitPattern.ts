import { DefaultTags, IBossAbility, Role } from "./Models";

/**
 * Who a boss attack hits:
 * - raidwide: everyone;
 * - targeted: the players picked, each takes the full damage;
 * - stack: the players picked share the damage evenly.
 */
export type HitPattern = "raidwide" | "targeted" | "stack";

export const HIT_PATTERNS: readonly HitPattern[] = ["raidwide", "targeted", "stack"];

/**
 * Groups that can be picked along with players. A boss template keeps them, as they mean
 * the same in every plan; it leaves out the players, who are the plan's own.
 */
export const HIT_GROUPS = ["@target", "@tanks", "@healers", "@dps"] as const;
export type HitGroup = (typeof HIT_GROUPS)[number];

export interface AttackHit {
  pattern: HitPattern;
  /** Job ids and groups; empty for a raidwide. */
  targets: string[];
}

const [TANK_BUSTER, AOE, SHARE_DAMAGE] = DefaultTags;

export const isHitGroup = (target: string): target is HitGroup =>
  (HIT_GROUPS as readonly string[]).includes(target);

/** The three tags that decided who an attack hits before hit patterns. */
export const isHitTag = (tag: string): boolean => DefaultTags.includes(tag);

/**
 * Who the attack hits. An attack saved before hit patterns has none, and is read from its
 * tags as they were read then: AoE hits everyone, Share Damage is shared by the tanks,
 * Tank Buster hits the boss's target; with none of them it hits everyone.
 */
export function hitOf(attack: IBossAbility | undefined): AttackHit {
  if (attack?.hitPattern) {
    return {
      pattern: attack.hitPattern,
      targets: attack.hitPattern === "raidwide" ? [] : [...(attack.hitTargets || [])],
    };
  }
  const tags = attack?.tags || [];
  if (tags.includes(AOE)) {
    return { pattern: "raidwide", targets: [] };
  }
  if (tags.includes(SHARE_DAMAGE)) {
    return { pattern: "stack", targets: ["@tanks"] };
  }
  if (tags.includes(TANK_BUSTER)) {
    return { pattern: "targeted", targets: ["@target"] };
  }
  return { pattern: "raidwide", targets: [] };
}

export function sameHit(a: AttackHit, b: AttackHit): boolean {
  if (a.pattern !== b.pattern) {
    return false;
  }
  const x = [...new Set(a.targets)].sort();
  const y = [...new Set(b.targets)].sort();
  return x.length === y.length && x.every((t, i) => t === y[i]);
}

/** The tag that tells an older version of the site about the hit, if one does. */
function tagOf(hit: AttackHit): string | undefined {
  switch (hit.pattern) {
    case "raidwide":
      return AOE;
    case "stack":
      return SHARE_DAMAGE;
    default:
      return hit.targets.includes("@target") ? TANK_BUSTER : undefined;
  }
}

/**
 * The tags with the three that decide who is hit set as the hit says, so that an older
 * version of the site reads the hit as near as it can. The other tags, and the place of a
 * tag that stays, are kept.
 */
export function tagsForHit(tags: readonly string[] | undefined, hit: AttackHit): string[] {
  const wanted = tagOf(hit);
  const kept = (tags || []).filter((t) => !isHitTag(t) || t === wanted);
  return wanted && !kept.includes(wanted) ? [...kept, wanted] : kept;
}

/** The attack with the hit stored on it, and its tags set to match. */
export function withHit(attack: IBossAbility, hit: AttackHit): IBossAbility {
  const { hitTargets: _, ...rest } = attack;
  const targets = hit.pattern === "raidwide" ? [] : [...new Set(hit.targets)];
  return {
    ...rest,
    hitPattern: hit.pattern,
    ...(targets.length ? { hitTargets: targets } : {}),
    tags: tagsForHit(attack.tags, hit),
  };
}

/** The picks a boss template keeps: the groups, not the plan's players. */
export const templateTargets = (targets: readonly string[] | undefined): string[] | undefined => {
  const groups = (targets || []).filter(isHitGroup);
  return groups.length ? groups : undefined;
};

/** What the hit needs to know of a player. */
export interface HitPlayer {
  id: string;
  role: Role;
}

/**
 * The players the attack hits, of those given: everyone for a raidwide, else the players
 * picked and the members of the groups picked. The boss's target is the player it targets
 * when the attack lands, if it targets one of them.
 */
export function playersHit(hit: AttackHit, players: readonly HitPlayer[], bossTarget?: string): Set<string> {
  if (hit.pattern === "raidwide") {
    return new Set(players.map((p) => p.id));
  }
  const picked = new Set(hit.targets);
  const isDps = (r: Role) => r !== Role.Tank && r !== Role.Healer;
  return new Set(
    players
      .filter(
        (p) =>
          picked.has(p.id) ||
          (picked.has("@target") && p.id === bossTarget) ||
          (picked.has("@tanks") && p.role === Role.Tank) ||
          (picked.has("@healers") && p.role === Role.Healer) ||
          (picked.has("@dps") && isDps(p.role))
      )
      .map((p) => p.id)
  );
}
