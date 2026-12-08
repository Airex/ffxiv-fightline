import { IAbilityFilter, IBossAttackFilter, IFilter, IPresetStorage } from "../../../core/Models";
import {
  ABILITY_FILTER_GROUPS,
  AbilityFilterGroup,
  checkState,
  DAMAGE_TYPES,
  PresetNameError
} from "../../../dialogs/settingsDialog/settings.model";

/** The tag and the source that stand for the boss attacks that have none. */
export const OTHER = "Other";

/** The levels a fight can be planned at. */
export const FIGHT_LEVELS: readonly number[] = [50, 60, 70, 80, 90, 100];

type AbilityKey = keyof IAbilityFilter;

/**
 * The ability types, grouped as in the settings. "Show unused" is not a type: it says whether
 * the rows of the types that are on are shown when the plan does not use them.
 */
export const ABILITY_TYPE_GROUPS: readonly AbilityFilterGroup[] = ABILITY_FILTER_GROUPS
  .map(g => ({ ...g, options: g.options.filter(o => o.key !== "unused") }))
  .filter(g => g.options.length > 0);

export const ABILITY_TYPE_KEYS: readonly AbilityKey[] =
  ABILITY_TYPE_GROUPS.flatMap(g => g.options.map(o => o.key));

/** A tag or a source of boss attacks, with whether the filter shows its attacks. */
export interface Chip {
  value: string;
  on: boolean;
}

const unique = (values: readonly string[]): string[] => values.filter((v, i) => !!v && values.indexOf(v) === i);

/** Every value the plan knows and `OTHER`, in that order. */
export const allValues = (known: readonly string[] | undefined): string[] => unique([...(known || []), OTHER]);

/**
 * The values the plan knows and `OTHER`, each with whether it is among the shown ones.
 * Without a list of shown values, all are: that is how the timeline reads such a filter.
 */
export function chips(known: readonly string[] | undefined, shown: readonly string[] | undefined): Chip[] {
  return allValues(known).map(value => ({ value, on: !shown || shown.includes(value) }));
}

/** The shown values after `value` is switched. */
export function toggleValue(known: readonly string[] | undefined, shown: readonly string[] | undefined, value: string): string[] {
  return chips(known, shown).filter(c => (c.value === value ? !c.on : c.on)).map(c => c.value);
}

/** Whether all, none or some of the group's types are shown. A type the filter has no value for is hidden. */
export function groupState(abilities: IAbilityFilter | undefined, group: AbilityFilterGroup): "all" | "none" | "some" {
  return checkState(group.options.map(o => abilities?.[o.key]));
}

/** The ability filter with the given types set. Types an older plan has no value for get one. */
export function setTypes(abilities: IAbilityFilter | undefined, keys: readonly AbilityKey[], value: boolean): IAbilityFilter {
  const result: IAbilityFilter = { ...abilities };
  keys.forEach(k => result[k] = value);
  return result;
}

/**
 * The boss attack filter of a plan saved before it had one: everything is shown. A filter saved
 * without a source for imported attacks gets the one the panel shows, damage.
 */
function attacksOf(filter: IFilter | undefined, tags: readonly string[], sources: readonly string[]): IBossAttackFilter {
  return {
    tags: allValues(tags),
    sources: allValues(sources),
    isMagical: true,
    isPhysical: true,
    isUnaspected: true,
    keywords: [],
    ...filter?.attacks,
    fflogsSource: filter?.attacks?.fflogsSource === "cast" ? "cast" : "damage"
  };
}

/** The filter with a boss attack part, for the plans that were saved without one. */
export function withAttacks(filter: IFilter | undefined, tags: readonly string[], sources: readonly string[]): IFilter {
  return { ...filter, abilities: { ...filter?.abilities }, attacks: attacksOf(filter, tags, sources) };
}

/**
 * How many things the filter switches off: ability types, unused abilities, tags, sources and
 * damage types. Zero means the plan is shown whole.
 */
export function hiddenCount(filter: IFilter | undefined, tags: readonly string[], sources: readonly string[]): number {
  const abilities = filter?.abilities || {};
  const attacks = attacksOf(filter, tags, sources);
  return ABILITY_TYPE_KEYS.filter(k => !abilities[k]).length
    + (abilities.unused ? 0 : 1)
    + chips(tags, attacks.tags).filter(c => !c.on).length
    + chips(sources, attacks.sources).filter(c => !c.on).length
    + DAMAGE_TYPES.filter(d => !attacks[d.key]).length;
}

/** The filter that shows the plan whole. Where FFLogs attacks are timed from stays as it is. */
export function showAll(filter: IFilter | undefined, tags: readonly string[], sources: readonly string[]): IFilter {
  return {
    ...filter,
    abilities: { ...setTypes(filter?.abilities, ABILITY_TYPE_KEYS, true), unused: true },
    attacks: {
      ...attacksOf(filter, tags, sources),
      tags: allValues(tags),
      sources: allValues(sources),
      isMagical: true,
      isPhysical: true,
      isUnaspected: true
    }
  };
}

/**
 * Whether the sources are worth a row: the plan names at least one, or the attacks without a
 * source are hidden and the row is the only place to bring them back.
 */
export function sourcesMatter(sourceChips: readonly Chip[]): boolean {
  return sourceChips.length > 1 || sourceChips.some(c => !c.on);
}

export const presetNames = (presets: IPresetStorage | null | undefined): string[] =>
  Object.keys(presets || {}).sort((a, b) => a.localeCompare(b));

/** The chosen preset, if there is still a preset of that name. */
export function selectedPreset(selected: string | undefined, presets: IPresetStorage | null | undefined): string | undefined {
  return selected && Object.prototype.hasOwnProperty.call(presets || {}, selected) ? selected : undefined;
}

/** Why `name` cannot be the name of a new preset, or null if it can. */
export function newPresetNameError(name: string, presets: IPresetStorage | null | undefined): PresetNameError {
  const trimmed = (name || "").trim();
  if (!trimmed) {
    return "required";
  }
  return Object.prototype.hasOwnProperty.call(presets || {}, trimmed) ? "taken" : null;
}
