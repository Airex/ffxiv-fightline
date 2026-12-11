import { Holders } from "../Holders";
import { AbilityUsageMap } from "../Maps";

type UsagesById = Record<string, AbilityUsageMap>;

/**
 * The plan's data with the uses changed, for the calculation only: the plan's own uses,
 * and its timeline, are not changed.
 */
function planWithUsages(holders: Holders, change: (items: UsagesById) => UsagesById): Holders {
  const usages = Object.create(holders.itemUsages);
  usages.items = change({ ...(holders.itemUsages as unknown as { items: UsagesById }).items });
  const copy = Object.create(holders) as Holders;
  copy.itemUsages = usages;
  return copy;
}

/** The plan with one more use, as for a use tried out. */
export function planWith(holders: Holders, use: AbilityUsageMap): Holders {
  return planWithUsages(holders, (items) => ({ ...items, [use.id]: use }));
}

/** The plan without one of its uses, as for what a use changes. */
export function planWithout(holders: Holders, usageId: string): Holders {
  return planWithUsages(holders, (items) => {
    delete items[usageId];
    return items;
  });
}
