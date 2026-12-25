import * as _ from "lodash";
import { AddAbilityCommand } from "../commands/AddAbilityCommand";
import { ChangeAbilitySettingsCommand } from "../commands/ChangeAbilitySettingsCommand";
import { CombinedCommand } from "../commands/CombinedCommand";
import { RemoveAbilityCommand } from "../commands/RemoveAbilityCommand";
import { SetAutoPlanCommand } from "../commands/SetAutoPlanCommand";
import { checkpointsOf, nextCheckpoint, samePart } from "../Checkpoints";
import { isLevelInRange } from "../Defensives/functions";
import { AbilityMap, AbilityUsageMap } from "../Maps";
import * as M from "../Models";
import { AUTO_PLAN_SETTING, AutoPlanResult, autoUseSettings } from "../Survival/AutoPlan";
import { AutoPlanPlanData } from "../Survival/AutoPlanSettings";
import { Command } from "../UndoRedo";
import { Utils, startOffsetConst } from "../Utils";
import { PlanContext } from "./PlanContext";

/** Whether the value of Ends after ends a use by hand: a number of seconds, one at least. */
const isEndsAfter = (value: unknown): value is number => typeof value === "number" && value >= 1;

/**
 * The uses of the party's abilities: placing them where they fit, with their follow-ups when
 * Settings → Add follow-up abilities automatically is on, and filling or auto-planning rows.
 */
export class AbilityUseEditor {
  constructor(private readonly ctx: PlanContext) {}

  /**
   * Adds a use of the ability at the time. Placed by hand (`loaded` false), it is refused where
   * the ability's recast does not allow it; loaded from a save, it is added wherever it is.
   */
  addClassAbility(
    id: string,
    map: AbilityMap,
    rawTime: Date | M.TimeOffset,
    loaded: boolean,
    settings: string = null
  ): void {
    const time = rawTime instanceof Date ? rawTime : Utils.getDateFromOffset(rawTime);
    if (!map) {
      return;
    }
    if (map.ability.requiresBossTarget && time < new Date(startOffsetConst)) {
      return;
    }
    // a use loaded from a save stays where it was saved, even inside the recast of another use
    // (a recast made longer since, say): the warnings list it (usagesInsideRecast)
    if (!loaded && this.overlaps(map, id, time)) {
      return;
    }
    const add = new AddAbilityCommand(
      id || this.ctx.idgen.getNextId(M.EntryType.AbilityUsage),
      null,
      map.job.id,
      map.ability.name,
      time,
      loaded,
      JSON.parse(settings),
      loaded
    );
    // placed by hand, not loaded from a save or a log: its follow-ups too, as one step to undo
    const followUps = loaded ? [] : this.followUpsToAdd(map, time);
    this.ctx.history.execute(followUps.length ? new CombinedCommand([add, ...followUps]) : add);
  }

  /** When the last ability use starts; the pull without any. */
  getLatestAbilityUsageTime(): Date | null {
    const filtered = this.ctx.holders.itemUsages.getAll();
    if (filtered.length === 0) {
      return new Date(startOffsetConst);
    }
    return filtered.reduce((a, b) => (a.start < b.start ? b : a)).start as Date;
  }

  updateAbilitySettings(id: string, settings: M.ISettingData[]): void {
    // an empty Ends after is the full time: kept, it would be a change between two versions
    const kept = settings?.filter((s) => s.name !== M.SettingsEnum.EndsAfter || isEndsAfter(s.value)) ?? null;
    this.ctx.history.execute(new ChangeAbilitySettingsCommand(id, kept));
  }

  /**
   * Ends the effect of the use by hand after these seconds; undefined lets it run its full time.
   * The other settings of the use stay. Nothing happens when that is what it does already.
   */
  setEndsAfter(id: string, seconds: number | undefined): void {
    const name = M.SettingsEnum.EndsAfter;
    const use = this.ctx.holders.itemUsages.get(id);
    if (!use?.getSetting(name)) {
      return;
    }
    const value = isEndsAfter(seconds) ? seconds : undefined;
    const before = use.getSettingData(name)?.value;
    if (value === (isEndsAfter(before) ? before : undefined)) {
      return;
    }
    // a use changed by hand is no longer Auto-plan's, as when its settings are saved in the side panel
    const others = (use.settings || []).filter((s) => s.name !== name && s.name !== AUTO_PLAN_SETTING);
    const settings = value === undefined ? others : [...others, { name, value }];
    // a use nothing was ever set on has none, not an empty list
    this.updateAbilitySettings(id, settings.length ? settings : null);
  }

  /**
   * Applies an auto-plan (see Survival/AutoPlan.ts): takes out and adds its uses, and keeps the
   * settings it ran with in the plan, as one step to undo. Returns how many uses it added.
   */
  applyAutoPlan(result: AutoPlanResult, data: AutoPlanPlanData): number {
    const { holders, idgen, history } = this.ctx;
    const commands: Command[] = result.remove.map((id) => new RemoveAbilityCommand(id, true));
    let added = 0;
    for (const use of result.add) {
      const map = holders.abilities.get(use.abilityId);
      if (!map) {
        continue;
      }
      commands.push(
        new AddAbilityCommand(
          idgen.getNextId(M.EntryType.AbilityUsage),
          null,
          map.job.id,
          map.ability.name,
          use.at,
          false,
          autoUseSettings(use.target)
        )
      );
      added++;
    }
    commands.push(new SetAutoPlanCommand(holders.autoPlan, data));
    history.execute(new CombinedCommand(commands));
    return added;
  }

  /** The commands that fill each long-cooldown row of the job that is shown, see `fillAbility`. */
  fillJob(id: string): Command[] {
    const abilities = this.ctx.holders.abilities
      .getByParentId(id)
      .filter((it) => !it.hidden && it.ability.cooldown > 10 && !it.filtered);
    return _.flatten(abilities.map((it) => this.fillAbility(it.id)));
  }

  /** The commands that add uses of the ability, one per cooldown, for 6 minutes after its last use. */
  fillAbility(id: string): Command[] {
    const { holders, idgen } = this.ctx;
    const map = holders.abilities.get(id);
    const usages = holders.itemUsages.getByAbility(id);
    const max = _.maxBy(usages, (it: AbilityUsageMap) => it.end) as AbilityUsageMap;
    const maxValue = (max && max.end) || new Date(startOffsetConst);
    const count = (6 * 60) / map.ability.cooldown;
    return _.range(count).map(
      (index) =>
        new AddAbilityCommand(
          idgen.getNextId(M.EntryType.AbilityUsage),
          null,
          map.job.id,
          map.ability.name,
          new Date(maxValue.valueOf() + index * map.ability.cooldown * 1000),
          false,
          null
        )
    );
  }

  /**
   * With Settings → Add follow-up abilities automatically, the uses of follow-ups that deleting
   * the uses `removed` leaves without a parent: those in a removed use's window that no use of
   * the parent left over allows.
   */
  followUpsToRemove(removed: string[]): string[] {
    if (!this.addsFollowUps) {
      return [];
    }
    const holders = this.ctx.holders;
    const checkpoints = checkpointsOf(holders);
    const gone = new Set(removed);
    const result = new Set<string>();
    for (const usage of holders.itemUsages.getByIds(removed)) {
      const parent = usage.ability;
      const left = holders.itemUsages
        .getByAbility(parent.id)
        .filter((u) => !gone.has(u.id))
        .map((u) => u.startAsNumber);
      for (const it of this.followUpsOf(parent)) {
        const window = it.ability.followUp.window * 1000;
        const covered = (t: number, starts: number[]) => starts.some((p) => p <= t && t < p + window && samePart(checkpoints, p, t));
        holders.itemUsages
          .getByAbility(it.id)
          .filter((u) => !gone.has(u.id))
          .filter((u) => covered(u.startAsNumber, [usage.startAsNumber]) && !covered(u.startAsNumber, left))
          .forEach((u) => result.add(u.id));
      }
    }
    return [...result];
  }

  private get addsFollowUps(): boolean {
    return !!this.ctx.settingsService.load().main?.addFollowUps;
  }

  /** Whether a use of the ability at `start` would overlap another use (`itemUsageId`: the use moved). */
  private overlaps(map: AbilityMap, itemUsageId: string | undefined, start: Date): boolean {
    return !!map.ability.overlapStrategy.check({
      ability: map.ability,
      globalStart: new Date(startOffsetConst),
      holders: this.ctx.holders,
      jobAbilityId: map.id,
      itemUsageId,
      start,
      end: new Date((start.valueOf() as number) + map.ability.cooldown * 1000),
    });
  }

  /** The follow-ups of the job's abilities whose parent is `parent`, at the job's level. */
  private followUpsOf(parent: AbilityMap): AbilityMap[] {
    const level = this.ctx.presenter.fightLevel;
    return this.ctx.holders.abilities
      .getByParentId(parent.job.id)
      .filter(
        (it) =>
          it.ability?.followUp?.of.toUpperCase() === parent.ability.name.toUpperCase() &&
          isLevelInRange([it.ability.levelAcquired, it.ability.levelRemoved], level)
      );
  }

  /**
   * With Settings → Add follow-up abilities automatically, the follow-ups of an ability placed
   * at `time`, each in the middle of its window, unless one is in that window already or it
   * cannot be placed there.
   */
  private followUpsToAdd(parent: AbilityMap, time: Date): AddAbilityCommand[] {
    if (!this.addsFollowUps) {
      return [];
    }
    const start = time.valueOf();
    // a checkpoint ends the window
    const reset = nextCheckpoint(checkpointsOf(this.ctx.holders), start) ?? Infinity;
    return this.followUpsOf(parent).flatMap((it) => {
      const window = Math.min(it.ability.followUp.window * 1000, reset - start);
      const inWindow = this.ctx.holders.itemUsages
        .getByAbility(it.id)
        .some((u) => u.startAsNumber >= start && u.startAsNumber < start + window);
      const at = new Date(start + Math.floor(window / 2000) * 1000);
      if (inWindow || this.overlaps(it, undefined, at)) {
        return [];
      }
      return [
        new AddAbilityCommand(this.ctx.idgen.getNextId(M.EntryType.AbilityUsage), null, it.job.id, it.ability.name, at, false, null),
      ];
    });
  }
}
