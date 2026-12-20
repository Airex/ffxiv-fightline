import * as BaseHolder from "./BaseHolder";
import { DataSetDataGroup, DataGroup } from "vis-timeline";
import { AbilityMap } from "../Maps/AbilityMap";
import * as Models from "../Models";

const filterMap: { [ab in keyof Models.IAbilityFilter]: Models.AbilityType | Models.AbilityType[] } =
{
  selfDefence: [Models.AbilityType.SelfDefense, Models.AbilityType.SelfShield, Models.AbilityType.TargetDefense],
  partyDefence: [Models.AbilityType.PartyDefense, Models.AbilityType.PartyShield],
  selfDamageBuff: Models.AbilityType.SelfDamageBuff,
  partyDamageBuff: Models.AbilityType.PartyDamageBuff,
  damage: Models.AbilityType.Damage,
  healingBuff: Models.AbilityType.HealingBuff,
  partyHealingBuff: Models.AbilityType.PartyHealingBuff,
  healing: Models.AbilityType.Healing,
  partyHealing: Models.AbilityType.PartyHealing,
  utility: Models.AbilityType.Utility,
  enmity: Models.AbilityType.Enmity,
};

export class AbilitiesMapHolder extends BaseHolder.BaseHolder<string, DataGroup, AbilityMap> {

  constructor(private visItems: DataSetDataGroup) {
    super();
  }

  /**
   * The abilities by job and upper-case name, for getByParentAndAbility: the calculation asks
   * for them at every hit. Built when first asked, dropped whenever the abilities change.
   */
  private byJobAndName: Map<string, AbilityMap> | null = null;

  add(i: AbilityMap): void {
    super.add(i);
    this.byJobAndName = null;
    this.visItems.add(this.itemOf(i));
  }

  remove(ids: string[]): void {
    super.remove(ids);
    this.byJobAndName = null;
    this.visItems.remove(ids);
  }

  clear(): void {
    this.visItems.remove(this.getIds());
    this.byJobAndName = null;
    super.clear();

  }

  getByParentId(parentId: string): AbilityMap[] {
    return this.filter((b: AbilityMap) => b.job.id === parentId);
  }

  isBossTargetForGroup(group: string): boolean {
    return this.values.some((b: AbilityMap) =>
      group === b.id &&
      b.ability.settings &&
      b.ability.settings.some(s => s.name === Models.settings.changesTarget.name) &&
      b.job.id !== "boss");
  }

  getParent(group: string): string {
    return this.get(group).job.id;
  }

  getByParentAndAbility(jobId: string, ability: string): AbilityMap {
    if (!this.byJobAndName) {
      const index = new Map<string, AbilityMap>();
      for (const b of this.values) {
        const key = b.ability && `${b.job.id}\n${b.ability.name.toUpperCase()}`;
        // the first one wins, as find() gave it
        if (key && !index.has(key)) {
          index.set(key, b);
        }
      }
      this.byJobAndName = index;
    }
    const found = this.byJobAndName.get(`${jobId}\n${ability.toUpperCase()}`);
    // the index is only a shortcut: an ability changed in place since it was built is looked up again
    if (found && this.get(found.id) === found && found.job.id === jobId &&
      found.ability?.name.toUpperCase() === ability.toUpperCase()) {
      return found;
    }
    return this.values.find((b: AbilityMap) =>
      b.job.id === jobId &&
      b.ability &&
      b.ability.name.toUpperCase() === ability.toUpperCase());
  }

  /**
   * Finds an ability of a job by its name in any supported language, or by a name it had before
   * a rename (`formerNames`). Fights saved before ability names were serialized in English hold
   * the name translated to the UI language of whoever saved them. A current name wins over a
   * former one.
   */
  getByParentAndTranslatedAbility(jobId: string, name: string): AbilityMap {
    if (!name) {
      return undefined;
    }
    const upperName = name.toUpperCase();
    const named = (names: readonly string[] | undefined) =>
      !!names && names.some(t => !!t && t.toUpperCase() === upperName);
    const ofJob = this.values.filter((b: AbilityMap) => b.job.id === jobId && !!b.ability);
    return ofJob.find((b: AbilityMap) => b.ability.translation && named(Object.values(b.ability.translation))) ||
      ofJob.find((b: AbilityMap) => named(b.ability.formerNames));
  }

  getStancesAbility(jobGroup: string): AbilityMap {
    return this.values.find((b: AbilityMap) => b.job.id === jobGroup && b.isStance);
  }

  getNonStancesAbilities(): AbilityMap[] {
    return this.filter(it => !it.isStance);
  }


  update(items: AbilityMap[]): void {
    // console.log("update AbilityMap")
    this.visItems.update(this.itemsOf(items));
  }

  applyFilter(used: (a) => boolean) {
    // console.log("AbilitiesMapHolder ApplyFilter")
    this.values.forEach(value => {
      const jobMap = value.job;
      const jobFilter = jobMap.presenter.jobFilter(jobMap.id);
      const visible = this.abilityFilter(
        value,
        jobMap.presenter.filter?.abilities,
        jobFilter?.filter,
        used,
        jobMap.presenter.fightLevel);
      value.applyData({ filtered: !visible });
    });
    this.update(this.values);
  }

  private abilityFilter(
    value: AbilityMap,
    filter: Models.IAbilityFilter,
    jobFilter: Models.IAbilityFilter,
    used: (a: string) => boolean,
    fightLevel: number): boolean {
    const filterUnit = (f: Models.IAbilityFilter, jf: Models.IAbilityFilter) =>
      (aType: Models.AbilityType | Models.AbilityType[], key: keyof Models.IAbilityFilter) => {
        let v = false;
        const valueArray = Array.isArray(aType) ? aType : [aType];
        if (valueArray.some(it => value.hasValue(it))) {
          v = f[key];
          if (jf[key] !== undefined) {
            v = jf[key];
          }
        }
        return v;
      };

    if (!filter || !value.ability) {
      return true;
    }

    if (value.ability.levelAcquired > fightLevel) {
      return false;
    }

    if (value.ability.levelRemoved <= fightLevel) {
      return false;
    }

    jobFilter = jobFilter || {};
    const filterFn = filterUnit(filter, jobFilter);

    let visible = false;

    for (const fm of Object.keys(filterMap)) {
      visible ||= filterFn(filterMap[fm], fm as keyof Models.IAbilityFilter);
      if (visible) { break; }
    }

    if (!filter.unused ||
      (jobFilter.unused !== undefined && !jobFilter.unused)) {
      if (!jobFilter.unused) {
        visible = visible && used(value.id);
      }
    }

    return visible;
  }


}
