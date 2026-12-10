/*
 * Close calls: a player who survives a hit with little HP left. Worked out from the results the
 * plan already has (hpLeft and maxHp of each player at each hit), nothing new is calculated.
 * The share below which a hit is a close call is the user's setting, not the plan's: it only
 * changes what one user is warned about.
 */

/** The setting when the user has not set it: a hit that leaves less than 10% of max HP. */
export const DEFAULT_CLOSE_CALL_PERCENT = 10;
/** The highest setting the dialog takes: above half of max HP every hit would warn. */
export const MAX_CLOSE_CALL_PERCENT = 50;

/** The setting as a share of max HP: 0.1 for 10%, 0 (no close calls) for 0 or less. */
export function closeCallShare(percent: number | null | undefined): number {
  const value = percent ?? DEFAULT_CLOSE_CALL_PERCENT;
  if (!Number.isFinite(value)) {
    return DEFAULT_CLOSE_CALL_PERCENT / 100;
  }
  return Math.min(Math.max(value, 0), MAX_CLOSE_CALL_PERCENT) / 100;
}

/** Whether a hit the player survives leaves less than the share of max HP. A death is not a close call. */
export function isCloseCall(hpLeft: number | undefined, maxHp: number | undefined, share: number): boolean {
  return (
    share > 0 &&
    hpLeft !== undefined &&
    maxHp !== undefined &&
    maxHp > 0 &&
    hpLeft > 0 &&
    hpLeft / maxHp < share
  );
}

/** The HP left as a whole percent of max HP, rounded down: "4", or "<1" below one percent. */
export function hpLeftPercent(hpLeft: number, maxHp: number): string {
  const percent = Math.floor((hpLeft / maxHp) * 100);
  return percent < 1 ? "<1" : String(percent);
}
