import * as FF from "./FFLogs";
import { BossAttackFFlogs, DamageType, DefaultTags, IBossAbility } from "./Models";
import { startOffsetConst, Utils } from "./Utils";

/**
 * The boss attacks of a pull, from its FFLogs events: what the import puts in a plan. Kept free
 * of the plan's commands and of the page, so that a script reads a pull the same way
 * (tools/fflogs-seed).
 */

/** What the hits of one attack did to one target, added up. */
export interface TargetHits {
  hits: number;
  amount: number;
  unmitigated: number;
  mitigated?: number;
  absorbed?: number;
  /** The first hit's: the mitigation it had. */
  multiplier?: number;
  maxHp: number;
}

/**
 * The damage events of one attack (its hits within a second), added up for each target.
 * An attack that hits a player several times in that second counts all the hits, not the last.
 */
export function sumHits(events: FF.AbilityEvent[]): Map<number, TargetHits> {
  const result = new Map<number, TargetHits>();
  for (const e of events) {
    if (!FF.isDamageEvent(e)) continue;
    const t = result.get(e.targetID);
    if (!t) {
      result.set(e.targetID, {
        hits: 1,
        amount: e.amount || 0,
        unmitigated: e.unmitigatedAmount || 0,
        mitigated: e.mitigated,
        absorbed: e.absorbed,
        multiplier: e.multiplier,
        maxHp: e.targetResources?.maxHitPoints || 0,
      });
      continue;
    }
    t.hits++;
    t.amount += e.amount || 0;
    t.unmitigated += e.unmitigatedAmount || 0;
    t.mitigated = addOptional(t.mitigated, e.mitigated);
    t.absorbed = addOptional(t.absorbed, e.absorbed);
    t.maxHp = Math.max(t.maxHp, e.targetResources?.maxHitPoints || 0);
  }
  return result;
}

function addOptional(a: number | undefined, b: number | undefined): number | undefined {
  return a === undefined && b === undefined ? undefined : (a || 0) + (b || 0);
}

/** Whether the event's ability is an attack to plan for: named, not an auto-attack, not a DoT. */
export function isAttackAbility(data: FF.AbilityEvent): boolean {
  const ability = data.ability;
  return (
    ability &&
    ability.name.toLowerCase() !== "attack" &&
    ability.name.trim() !== "" &&
    ability.name.indexOf("Unknown_") < 0 &&
    ability.name.indexOf("unknown_") < 0 &&
    ability.name.indexOf("Combined DoTs") < 0 &&
    // exclude dots
    ability.type !== 1 &&
    ability.type !== 64
  );
}

/**
 * The events of the enemies, gathered into attacks: the casts, and the hits, of one name
 * within a second are one attack.
 */
export class BossAttackEvents {
  private groups: { [id: string]: FF.AbilityEvent[] } = {};
  private stamps: { [id: string]: number } = {};

  /** The group the event belongs to: its ability and kind, and the time its group began. */
  groupOf(data: FF.AbilityEvent): string {
    const key = `${data.ability.name}_${data.type}`;

    let tk = this.stamps[key] ?? data.timestamp;
    if (data.timestamp - tk > 1000) {
      tk = data.timestamp;
    }
    this.stamps[key] = tk;

    return `${key}_${tk}`;
  }

  /** Takes the event if an enemy made it and it is of an attack. */
  add(data: FF.AbilityEvent): void {
    if (data.sourceIsFriendly || !isAttackAbility(data)) {
      return;
    }
    const group = this.groupOf(data);
    this.groups[group] = this.groups[group] || [];
    this.groups[group].push(data);
  }

  /**
   * The attacks timed by casts, each at its first event in ms from the pull: what a pull is aligned
   * to the plan by (core/PullAlignment). Cut to whole seconds as the plan's attacks and the party's
   * casts are: a finer time on one side would move every shift by half a second.
   */
  casts(fightStart: number): { name: string; ms: number }[] {
    return Object.values(this.groups)
      .filter(([first]) => first?.type === "cast")
      .map(([first]) => ({
        name: first.ability.name,
        ms: (Utils.getDateFromOffset((first.timestamp - fightStart) / 1000).valueOf() as number) - startOffsetConst,
      }));
  }

  /**
   * The attacks, in the order their first events came.
   * @param fightStart the time of the pull, as the events tell time
   * @param playerOf the plan's id of the player with that FFLogs id, for what FFLogs recorded
   * of each player; without one, nothing is kept of that player
   */
  attacks(fightStart: number, playerOf: (targetId: number) => string | undefined = () => undefined): IBossAbility[] {
    const groups = Object.values(this.groups).filter((events) => events.length > 0);
    const summed = new Map(groups.map((events) => [events, sumHits(events)] as const));

    // a tank buster hits one or two players for most of their HP; then every attack of that name is one
    const tbs = groups
      .filter((events) => {
        const targets = summed.get(events);
        return (
          targets.size > 0 &&
          targets.size <= 2 &&
          [...targets.values()].some((t) => t.unmitigated > 0.8 * t.maxHp)
        );
      })
      .map((it) => it[0].ability.name);

    return groups.map((events) => {
      const attack = events[0];
      const targets = summed.get(events);
      const date = Utils.getDateFromOffset((attack.timestamp - fightStart) / 1000);
      const tags: string[] = [];

      // the players hit, not the hits: an attack hitting one player three times is not an AoE.
      // Casts have no damage, so for them it is the casts
      const spread = targets.size > 0 ? targets.size : events.length;
      if (spread > 2) {
        tags.push(DefaultTags[1]); // aoe tag
      }
      if (tbs.indexOf(attack.ability.name) >= 0) {
        tags.push(DefaultTags[0]); // tb tag
      }

      const fflogsData = {} as BossAttackFFlogs;
      targets.forEach((t, targetId) => {
        const player = playerOf(targetId);
        if (player) {
          fflogsData[player] = {
            amount: t.amount,
            unmitigated: t.unmitigated,
            mitigated: t.mitigated,
            absorbed: t.absorbed,
            multiplier: t.multiplier,
            ...(t.hits > 1 ? { hits: t.hits } : {}),
          };
        }
      });

      // what the hardest hit player took in all, so several quick hits count as much as they hurt
      const maxUnmitigated = [...targets.values()].reduce((max, t) => Math.max(max, t.unmitigated), 0);

      return {
        name: attack.ability.name,
        type: damageTypeOf(attack),
        offset: Utils.formatTime(date),
        tags,
        source: attack.source?.name,
        rawDamage: maxUnmitigated,
        fflogsAttackSource: attack.type === "cast" ? "cast" : "damage",
        fflogsData,
      } as IBossAbility;
    });
  }
}

function damageTypeOf(event: FF.AbilityEvent): DamageType {
  switch (event.ability.type) {
    case FF.AbilityType.PHYSICAL_DIRECT:
      return DamageType.Physical;
    case FF.AbilityType.MAGICAL_DIRECT:
      return DamageType.Magical;
    default:
      return DamageType.None;
  }
}
