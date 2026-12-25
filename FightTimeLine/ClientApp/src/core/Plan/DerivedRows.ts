import { AvailabilityController } from "../AvailabilityController";
import { calculateOffset } from "../Durations/functions";
import { AbilityUsageMap, BossAttackMap, BossTargetMap, HeatmapMap } from "../Maps";
import * as M from "../Models";
import { IUpdateOptions } from "../UndoRedo";
import { Utils, addSeconds, startOffsetConst } from "../Utils";
import { bossGroup, PlanContext } from "./PlanContext";

/**
 * The rows the timeline works out from the plan instead of storing them: who the boss
 * targets, the buff heatmap and when each ability is available. Redrawn after the commands
 * that change what they come from.
 */
export class DerivedRows {
  private readonly availability: AvailabilityController;

  constructor(private readonly ctx: PlanContext) {
    this.availability = new AvailabilityController(ctx.presenter, ctx.holders, ctx.idgen);
  }

  /** Redraws what a command changed, as its update options say. Filters are not part of it. */
  afterCommand(options: IUpdateOptions): void {
    const holders = this.ctx.holders;
    if (options.updateIntersectedWithBossAttackAtDate) {
      const intersected = holders.itemUsages.filter(
        (x) =>
          options.updateIntersectedWithBossAttackAtDate >= x.start &&
          options.updateIntersectedWithBossAttackAtDate <= x.end
      );
      holders.itemUsages.update(intersected);
    }

    if (options.abilityChanged) {
      this.updateAffectedAbilities(options.abilityChanged.ability);
      this.updateBuffHeatmap(this.ctx.presenter.view.buffmap, options.abilityChanged.ability);
      this.availability.updateAvailability(options.abilityChanged.ability);
    }

    if (options.updateBossTargets || options.abilityChanged?.getSettingOfType(M.SettingsEnum.ChangesTarget)) {
      this.recalculateBossTargets();
    }

    // the jobs changed: a job put in another's place has its row ids, and would keep its rows' marks
    if (options.updateBossTargets && this.ctx.presenter.view.showAbilityAvailablity) {
      this.availability.setAbilityAvailabilityView(true);
    }
  }

  /** View → Ability availability. */
  showAvailability(on: boolean): void {
    this.availability.setAbilityAvailabilityView(on);
  }

  updateAffectedAbilities(ability: M.IAbility): void {
    if (ability.relatedAbilities !== undefined && ability.relatedAbilities.affects !== undefined) {
      const foundItems = this.ctx.holders.itemUsages.filter((x) =>
        ability.relatedAbilities.affects.some(((value: string) => x.ability.ability.name === value) as any)
      );
      this.ctx.holders.itemUsages.update(foundItems);
    }
  }

  recalculateBossTargets(): void {
    const { holders, idgen, presenter } = this.ctx;
    holders.bossTargets.clear();

    if (holders.bossTargets.initialBossTarget === bossGroup) {
      return;
    }

    const date = new Date(startOffsetConst);
    date.setMinutes(30);
    const latestBossTime = date;

    const bossTargetChangeAbilities = holders.itemUsages
      .filter((a) => holders.abilities.isBossTargetForGroup(a.ability.id))
      .sort((a, b) => a.startAsNumber - b.startAsNumber);

    let start = Utils.getDateFromOffset(0);
    let target = holders.bossTargets.initialBossTarget;

    for (let i = 0; i < bossTargetChangeAbilities.length + 1; i++) {
      if (i < bossTargetChangeAbilities.length) {
        const setting = bossTargetChangeAbilities[i].getSettingData(M.settings.changesTarget.name);
        if (setting !== null && setting !== undefined && !setting.value) {
          continue;
        }
      }

      let end = i === bossTargetChangeAbilities.length ? latestBossTime : (bossTargetChangeAbilities[i].start as Date);
      end = end > latestBossTime ? latestBossTime : end;

      if (start >= end || start > latestBossTime) {
        return;
      }

      const id = idgen.getNextId(M.EntryType.BossTarget);
      holders.bossTargets.add(new BossTargetMap(presenter, id, target, { start, end }));

      if (i < bossTargetChangeAbilities.length) {
        target = bossTargetChangeAbilities[i].ability.job.id;
        start = end;
      }
    }
  }

  updateBuffHeatmap(active: boolean, ability: M.IAbility): void {
    const { holders, idgen, presenter } = this.ctx;
    holders.heatMaps.clear();

    if (active) {
      const maps = holders.itemUsages
        .getAll()
        .map((it) => {
          const a = it.ability;
          if (a && !a.hidden && !a.filtered && a.isDamage) {
            const start = addSeconds(it.start, calculateOffset(it.ability.ability));
            const lasts = addSeconds(start, this.calcDuration(it));
            const reset = it.resetAt;
            if (reset !== undefined && start.valueOf() >= reset) {
              return null;
            }
            const end = reset !== undefined && lasts.valueOf() > reset ? new Date(reset) : lasts;
            const id = idgen.getNextId(M.EntryType.BuffMap) + "_" + it.id;
            const group = a.isPartyDamage ? null : a.job.id;
            return new HeatmapMap(presenter, id, group, { start, end });
          }
          return null;
        })
        .filter((it) => it != null);
      holders.heatMaps.addRange(maps);
    }
  }

  /** How long the damage buff of the use lasts: a song ends at the next one, or where it is ended by hand. */
  private calcDuration(use: AbilityUsageMap): number {
    const holders = this.ctx.holders;
    const { start, ability: map } = use;
    const ability = map.ability;
    let duration = use.calculatedDuration;

    if (ability.relatedAbilities && ability.relatedAbilities.affectedBy) {
      const foundItems = holders.itemUsages
        .filter((x) => {
          const abilityMap = x.ability;
          return (
            (!ability.relatedAbilities.parentOnly || abilityMap.job.id === map.job.id) &&
            ability.relatedAbilities.affectedBy.some((value) => value === abilityMap.ability.name)
          );
        })
        .sort((a, b) => a.startAsNumber - b.startAsNumber);

      if (foundItems.length > 0) {
        const difference = foundItems
          .map((found) => {
            const diff = Math.round((found.startAsNumber - start.valueOf()) / 1000);
            if (diff >= 0 && diff < duration) {
              return diff;
            }
            return duration;
          })
          .reduce((a, b) => (a < b ? a : b));

        if (difference >= 0 && difference < duration) {
          duration = difference;
        }
      }
    }

    if (ability.extendDurationOnNextAbility !== undefined) {
      const items = holders.bossAttacks
        .filter((x: BossAttackMap) => x.isTankBuster && x.start >= start)
        .sort((a, b) => a.startAsNumber - b.startAsNumber);

      if (items.length > 0) {
        const found = items[0];
        const difference = Math.round((found.startAsNumber - start.valueOf()) / 1000);
        if (difference <= 0) {
          // todo: fix duration calcualtion
          duration = difference + ability.extendDurationOnNextAbility;
        }
      }
    }

    return duration;
  }
}
