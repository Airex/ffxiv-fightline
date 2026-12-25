/** Whether an ability with these bounds is there at the level: [levelAcquired, levelRemoved]. */
export function isLevelInRange(
  abilityLevel: [number?, number?],
  level: number
): boolean {
  if (!abilityLevel) {
    return true;
  }

  // [levelAcquired, levelRemoved]: both bounds have to hold,
  // and the ability is gone once the level reaches levelRemoved
  const [from, to] = abilityLevel;
  if (from !== undefined && from !== null && from > level) {
    return false;
  }
  if (to !== undefined && to !== null && to <= level) {
    return false;
  }
  return true;
}
