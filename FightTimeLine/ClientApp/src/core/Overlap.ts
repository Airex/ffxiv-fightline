import { checkpointsOf, resetsOf, samePart } from "./Checkpoints";
import { AbilityUsageMap } from "./Maps";
import { IOverlapCheckContext, IOverlapStrategy } from "./Models";

/** Whether the use blocks the time checked: it does not when a checkpoint between the two gives the recast back. */
const overlaps = (context: IOverlapCheckContext) => {
    const resets = resetsOf(checkpointsOf(context.holders), context.ability);
    return (x: AbilityUsageMap): boolean =>
        x.start < context.end && x.end > context.start && samePart(resets, x.start, context.start);
};

export class BaseOverlapStrategy implements IOverlapStrategy {
    getDependencies(): string[] {
        return null;
    }

    check(context: IOverlapCheckContext): boolean {

        const chargesBased = !!context.ability.charges;
        if (chargesBased) { return false; }

        const result = context.holders.itemUsages
            .getByAbility(context.jobAbilityId)
            .filter(x => !context.selectionRegistry || context.selectionRegistry.indexOf(x.id) === -1)
            .some(overlaps(context));
        return result;
    }
}

export class SharedOverlapStrategy implements IOverlapStrategy {
    getDependencies(): string[] {
        return this.sharesWith;
    }

    constructor(private sharesWith: string[]) {

    }
    check(context: IOverlapCheckContext): boolean {
        const chargesBased = !!context.ability.charges;
        if (chargesBased) { return false; }

        const map = context.holders.abilities.get(context.jobAbilityId);
        const items = context.holders.itemUsages.getByAbility(context.jobAbilityId);
        // todo: possible multiple shares
        const sharedAbility = context.holders.abilities.getByParentAndAbility(map.job.id, this.sharesWith[0]);
        const sharedItems = context.holders.itemUsages.getByAbility(sharedAbility.id);

        const checkResult = [...items, ...sharedItems]
            .filter(x => !context.selectionRegistry || context.selectionRegistry.indexOf(x.id) === -1)
            .some(overlaps(context));
        return checkResult;
    }
}

export class ChargesBasedOverlapStrategy implements IOverlapStrategy {
    getDependencies(): string[] {
        return null;
    }

    check(context: IOverlapCheckContext): boolean {

        return false;
    }
}

export class AllowOverlapStrategy implements IOverlapStrategy {
    getDependencies(): string[] {
        return null;
    }

    check(context: IOverlapCheckContext): boolean {
        return false;
    }
}
