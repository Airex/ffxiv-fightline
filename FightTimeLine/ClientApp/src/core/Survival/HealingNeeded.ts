import { checkpointsOf, samePart } from "../Checkpoints";
import type { Holders } from "../Holders";
import { attacksInOrder } from "../Defensives/functions";
import { MitigationsResult } from "../Defensives/types";

/** What one player must get back before a hit, after a chain of hits not healed between. */
export interface HealNeed {
  jobId: string;
  /** HP missing after the chain's last hit: max HP when that hit kills. */
  amount: number;
  /** The time between the chain's last hit and this one. */
  seconds: number;
  /** The chain's last hit. */
  afterAttackId: string;
  /** The chain's last hit kills: what is missing is a raise, not a heal. */
  dies: boolean;
}

/** What the party must get back before a hit; every number is an estimate. */
export interface HealingNeeded {
  attackId: string;
  players: HealNeed[];
  total: number;
  /** The sum of each player's amount over their own time: the healing per second it takes. */
  perSecond: number;
}

/**
 * The healing needed before each hit that ends a chain: FTL does not model healing, so a hit
 * not marked "not healed" starts from full HP. After a chain of hits marked so, that is the HP
 * the chain took, which must come back in the time before the next hit. Hits in the same second
 * go on from each other, as the HP bars count them. Only the players the hit reaches with HP set
 * count; a hit with none to heal has no entry. A checkpoint heals everyone: a chain ends there.
 */
export function healingNeeded(
  holders: Holders,
  results: ReadonlyMap<string, MitigationsResult>
): Map<string, HealingNeeded> {
  /** Each player's last hit: its time, its max HP, the HP missing after it, and whether it is in a chain. */
  const last = new Map<string, { attackId: string; at: number; maxHp: number; missing: number; dies: boolean; chain: boolean }>();
  const needed = new Map<string, HealingNeeded>();
  const checkpoints = checkpointsOf(holders);

  for (const attack of attacksInOrder(holders)) {
    const at = attack.startAsNumber;
    const hits = (results.get(attack.id)?.mitigations || []).filter((m) => m.hpLeft !== undefined && m.maxHp > 0);
    const players: HealNeed[] = [];
    for (const m of hits) {
      const before = last.get(m.id);
      const prev = before && samePart(checkpoints, before.at, at) ? before : undefined;
      const sameSecond = !!prev && Math.floor(prev.at / 1000) === Math.floor(at / 1000);
      const seconds = prev ? (at - prev.at) / 1000 : 0;
      if (prev && prev.chain && !m.notHealed && !sameSecond && seconds > 0 && prev.missing > 0) {
        players.push({
          jobId: m.id,
          amount: Math.min(prev.maxHp, prev.missing),
          seconds,
          afterAttackId: prev.attackId,
          dies: prev.dies,
        });
      }
      // a hit in the same second starts from full HP in its numbers, and goes on from the one before
      const carried = sameSecond && m.startHp >= m.maxHp ? prev.missing : 0;
      const missing = carried + m.maxHp - Math.min(m.maxHp, m.hpLeft);
      last.set(m.id, {
        attackId: attack.id,
        at,
        maxHp: m.maxHp,
        missing,
        dies: missing >= m.maxHp,
        chain: m.startHp < m.maxHp || (sameSecond && prev.chain),
      });
    }
    if (players.length) {
      needed.set(attack.id, {
        attackId: attack.id,
        players,
        total: players.reduce((sum, p) => sum + p.amount, 0),
        perSecond: players.reduce((sum, p) => sum + p.amount / p.seconds, 0),
      });
    }
  }
  return needed;
}
