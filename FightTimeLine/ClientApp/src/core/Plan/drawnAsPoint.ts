import { calculateDuration } from "../Durations/functions";
import * as M from "../Models";

/**
 * Whether a use of the ability is drawn as a point with "oGCDs as points" on: an ability
 * without an effect that deals damage or has (almost) no cooldown.
 */
export function drawnAsPoint(ability: M.IAbility, ogcdAsPoints: boolean): boolean {
  if (!ogcdAsPoints || calculateDuration(ability) !== 0) {
    return false;
  }
  return ability.cooldown <= 1 || (ability.abilityType & M.AbilityType.Damage) === M.AbilityType.Damage;
}
