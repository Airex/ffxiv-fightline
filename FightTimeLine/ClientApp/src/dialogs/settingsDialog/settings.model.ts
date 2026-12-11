import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import * as _ from "lodash";
import { IAbilityFilter, IBossAttackFilter, IPresetStorage, IView } from "../../core/Models";
import { IColorsSettings, ISettings } from "../../services/SettingsService";

/** The sections of the settings dialog, in the order of its menu. */
export type SettingsSectionId = "plan" | "fflogs" | "colors" | "presets" | "parties" | "teamwork" | "account";

/** What the settings dialog is opened with. */
export interface SettingsDialogData {
  /** The section to open at, instead of the first. */
  section?: SettingsSectionId;
}

export interface SettingsSection {
  id: SettingsSectionId;
  titleKey: string;
  hintKey: string;
  icon: string;
  /** The part of the settings the section edits and can restore; presets and parties are kept apart. */
  part?: keyof ISettings;
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    id: "plan", icon: "layout", part: "main",
    titleKey: marker("dialog.settings.tabs.main._"), hintKey: marker("dialog.settings.tabs.main.hint")
  },
  {
    id: "fflogs", icon: "cloud-download", part: "fflogsImport",
    titleKey: marker("dialog.settings.tabs.fflogs._"), hintKey: marker("dialog.settings.tabs.fflogs.hint")
  },
  {
    id: "colors", icon: "bg-colors", part: "colors",
    titleKey: marker("dialog.settings.tabs.colors._"), hintKey: marker("dialog.settings.tabs.colors.hint")
  },
  {
    id: "presets", icon: "appstore",
    titleKey: marker("dialog.settings.tabs.presets._"), hintKey: marker("dialog.settings.tabs.presets.hint")
  },
  {
    id: "parties", icon: "contacts",
    titleKey: marker("dialog.settings.tabs.parties._"), hintKey: marker("dialog.settings.tabs.parties.hint")
  },
  {
    id: "teamwork", icon: "team", part: "teamwork",
    titleKey: marker("dialog.settings.tabs.teamwork._"), hintKey: marker("dialog.settings.tabs.teamwork.hint")
  },
  // only while signed in; it holds no settings, so it is never changed and has nothing to restore
  {
    id: "account", icon: "user",
    titleKey: marker("dialog.settings.tabs.account._"), hintKey: marker("dialog.settings.tabs.account.hint")
  },
];

export interface LabeledKey<K extends string> {
  key: K;
  labelKey: string;
}

export interface AbilityFilterGroup {
  titleKey: string;
  options: LabeledKey<keyof IAbilityFilter>[];
}

/** Every ability type of the default filter, grouped as a player looks for them. */
export const ABILITY_FILTER_GROUPS: readonly AbilityFilterGroup[] = [
  {
    titleKey: marker("dialog.settings.tabs.main.group.defense"),
    options: [
      { key: "selfDefence", labelKey: marker("abilityFilter.selfDefence") },
      { key: "partyDefence", labelKey: marker("abilityFilter.partyDefence") },
    ]
  },
  {
    titleKey: marker("dialog.settings.tabs.main.group.damage"),
    options: [
      { key: "selfDamageBuff", labelKey: marker("abilityFilter.selfDamageBuff") },
      { key: "partyDamageBuff", labelKey: marker("abilityFilter.partyDamageBuff") },
      { key: "damage", labelKey: marker("abilityFilter.ogcdDamage") },
    ]
  },
  {
    titleKey: marker("dialog.settings.tabs.main.group.healing"),
    options: [
      { key: "healing", labelKey: marker("abilityFilter.healing") },
      { key: "partyHealing", labelKey: marker("abilityFilter.partyHealing") },
      { key: "healingBuff", labelKey: marker("abilityFilter.healingBuff") },
      { key: "partyHealingBuff", labelKey: marker("abilityFilter.partyHealingBuff") },
    ]
  },
  {
    titleKey: marker("dialog.settings.tabs.main.group.other"),
    options: [
      { key: "utility", labelKey: marker("abilityFilter.utility") },
      { key: "enmity", labelKey: marker("abilityFilter.enmity") },
      { key: "unused", labelKey: marker("abilityFilter.showUnused") },
    ]
  },
];

export type DamageTypeKey = keyof Pick<IBossAttackFilter, "isMagical" | "isPhysical" | "isUnaspected">;

export const DAMAGE_TYPES: readonly LabeledKey<DamageTypeKey>[] = [
  { key: "isMagical", labelKey: marker("damageType.magical") },
  { key: "isPhysical", labelKey: marker("damageType.physical") },
  { key: "isUnaspected", labelKey: marker("damageType.unaspected") },
];

/** Every option of the default view. */
export const VIEW_OPTIONS: readonly LabeledKey<keyof IView>[] = [
  { key: "showDowntimesInPartyArea", labelKey: marker("view.phasesInPartyArea") },
  { key: "buffmap", labelKey: marker("view.damageBuffsHeatmap") },
  { key: "mitigationCurve", labelKey: marker("view.mitigationCurve") },
  { key: "ogcdAsPoints", labelKey: marker("view.ogcdAsPoints") },
  { key: "verticalBossAttacks", labelKey: marker("view.verticalBossAttacks") },
  { key: "compactView", labelKey: marker("view.compactView") },
  { key: "highlightLoaded", labelKey: marker("view.highlightLoaded") },
  { key: "showAbilityAvailablity", labelKey: marker("view.abiliesAvailability") },
  { key: "colorfulDurations", labelKey: marker("view.colorfullDurations") },
  { key: "statusesAsRows", labelKey: marker("view.statusesAsRows") },
  { key: "hpBars", labelKey: marker("view.hpBars") },
  { key: "closeCalls", labelKey: marker("view.closeCalls") },
  { key: "lethalAttacks", labelKey: marker("view.lethalAttacks") },
  { key: "pullComparison", labelKey: marker("view.pullComparison") },
  { key: "showUnavailableAbilities", labelKey: marker("view.showUnavailableAbilities") },
];

/** The effect types that can have a colour of their own, in the order the dialog lists them. */
export const COLOR_TYPES: readonly LabeledKey<keyof IColorsSettings>[] = [
  { key: "SelfDefense", labelKey: marker("dialog.settings.tabs.colors.type.SelfDefense") },
  { key: "TargetDefense", labelKey: marker("dialog.settings.tabs.colors.type.TargetDefense") },
  { key: "PartyDefense", labelKey: marker("dialog.settings.tabs.colors.type.PartyDefense") },
  { key: "SelfShield", labelKey: marker("dialog.settings.tabs.colors.type.SelfShield") },
  { key: "PartyShield", labelKey: marker("dialog.settings.tabs.colors.type.PartyShield") },
  { key: "SelfDamageBuff", labelKey: marker("dialog.settings.tabs.colors.type.SelfDamageBuff") },
  { key: "PartyDamageBuff", labelKey: marker("dialog.settings.tabs.colors.type.PartyDamageBuff") },
  { key: "Healing", labelKey: marker("dialog.settings.tabs.colors.type.Healing") },
  { key: "PartyHealing", labelKey: marker("dialog.settings.tabs.colors.type.PartyHealing") },
  { key: "HealingBuff", labelKey: marker("dialog.settings.tabs.colors.type.HealingBuff") },
  { key: "PartyHealingBuff", labelKey: marker("dialog.settings.tabs.colors.type.PartyHealingBuff") },
  { key: "Damage", labelKey: marker("dialog.settings.tabs.colors.type.Damage") },
  { key: "Enmity", labelKey: marker("dialog.settings.tabs.colors.type.Enmity") },
  { key: "Utility", labelKey: marker("dialog.settings.tabs.colors.type.Utility") },
];

/** The title of the presets of the colour picker: the default colours. */
/** The colours of the dot before a boss attack's name, in the order the dialog lists them. */
export const ATTACK_COLOR_TYPES: readonly LabeledKey<keyof IColorsSettings>[] = [
  { key: "AttackPhysical", labelKey: marker("damageType.physical") },
  { key: "AttackMagical", labelKey: marker("damageType.magical") },
  { key: "AttackRaidwide", labelKey: marker("hitPicker.pattern.raidwide") },
  { key: "AttackTargeted", labelKey: marker("hitPicker.pattern.targeted") },
  { key: "AttackStack", labelKey: marker("hitPicker.pattern.stack") },
];

export const COLOR_PRESETS_KEY = marker("dialog.settings.tabs.colors.defaults");

/** The default colours, each once and in the order of the types, to offer in the colour picker. */
export function presetColors(defaults: IColorsSettings): string[] {
  return Array.from(new Set(COLOR_TYPES.map((t) => defaults[t.key]).filter((c): c is string => !!c)));
}

/** The roles of the import sort order, as stored in `sortOrderAfterImport`. */
export const ROLES: readonly { name: string; labelKey: string; icon: string }[] = [
  { name: "Tank", labelKey: marker("dialog.settings.tabs.fflogs.role.Tank"), icon: "/assets/images/JobIcons/clear_tank.png" },
  { name: "Heal", labelKey: marker("dialog.settings.tabs.fflogs.role.Heal"), icon: "/assets/images/JobIcons/clear_healer.png" },
  { name: "DD", labelKey: marker("dialog.settings.tabs.fflogs.role.DD"), icon: "/assets/images/JobIcons/clear_dps.png" },
];

/**
 * The FFXIV worlds by FFLogs region and data centre.
 * [VERIFY] against the FFLogs server list when a data centre opens or worlds move.
 */
export const SERVERS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  NA: {
    Aether: ["Adamantoise", "Cactuar", "Faerie", "Gilgamesh", "Jenova", "Midgardsormr", "Sargatanas", "Siren"],
    Crystal: ["Balmung", "Brynhildr", "Coeurl", "Diabolos", "Goblin", "Malboro", "Mateus", "Zalera"],
    Dynamis: ["Cuchulainn", "Golem", "Halicarnassus", "Kraken", "Maduin", "Marilith", "Rafflesia", "Seraph"],
    Primal: ["Behemoth", "Excalibur", "Exodus", "Famfrit", "Hyperion", "Lamia", "Leviathan", "Ultros"],
  },
  EU: {
    Chaos: ["Cerberus", "Louisoix", "Moogle", "Omega", "Phantom", "Ragnarok", "Sagittarius", "Spriggan"],
    Light: ["Alpha", "Lich", "Odin", "Phoenix", "Raiden", "Shiva", "Twintania", "Zodiark"],
    Shadow: ["Innocence", "Pixie", "Titania", "Tycoon"],
  },
  OC: {
    Materia: ["Bismarck", "Ravana", "Sephirot", "Sophia", "Zurvan"],
  },
  JP: {
    Elemental: ["Aegis", "Atomos", "Carbuncle", "Garuda", "Gungnir", "Kujata", "Tonberry", "Typhon"],
    Gaia: ["Alexander", "Bahamut", "Durandal", "Fenrir", "Ifrit", "Ridill", "Tiamat", "Ultima"],
    Mana: ["Anima", "Asura", "Chocobo", "Hades", "Ixion", "Masamune", "Pandaemonium", "Titan"],
    Meteor: ["Belias", "Mandragora", "Ramuh", "Shinryu", "Unicorn", "Valefor", "Yojimbo", "Zeromus"],
  },
};

export interface ServerOption {
  server: string;
  region: string;
  /** The value of the server select: the server and its region, as `serverValue` makes it. */
  value: string;
}

export interface DataCenter {
  name: string;
  region: string;
  servers: ServerOption[];
}

export const serverValue = (server: string, region: string): string =>
  server && region ? server + "|" + region : "";

export function parseServerValue(value: string): { server: string; region: string } {
  const [server, region] = (value || "").split("|");
  return server && region ? { server, region } : { server: "", region: "" };
}

/** The data centres of `SERVERS`, for a select grouped by data centre. */
export function dataCenters(servers = SERVERS): DataCenter[] {
  return Object.entries(servers).flatMap(([region, dcs]) =>
    Object.entries(dcs).map(([name, worlds]) => ({
      name,
      region,
      servers: worlds.map(server => ({ server, region, value: serverValue(server, region) }))
    })));
}

// names older versions of the list stored, by the name the world has
const SERVER_ALIASES: Readonly<Record<string, string>> = { tonbery: "Tonberry" };

/**
 * The option of the stored server, matched without case and with the old spellings of
 * `SERVER_ALIASES`, so a server saved by an older list is still selected. Null if none matches.
 */
export function findServerOption(server: string, region: string, dcs: readonly DataCenter[]): ServerOption | null {
  if (!server) {
    return null;
  }
  const lower = server.toLowerCase();
  const name = (SERVER_ALIASES[lower] || server).toLowerCase();
  const options = dcs.flatMap(dc => dc.servers).filter(s => s.server.toLowerCase() === name);
  return options.find(s => s.region === region) || options[0] || null;
}

/**
 * The roles in the stored sort order. A role the order lacks goes last and names it does not
 * know are dropped, so the list always has every role once.
 */
export function normalizeRoleOrder(order: readonly string[] | undefined, roles: readonly string[] = ROLES.map(r => r.name)): string[] {
  const known = (order || []).filter((r, i, all) => roles.includes(r) && all.indexOf(r) === i);
  return known.concat(roles.filter(r => !known.includes(r)));
}

/** A copy of the list with the item at `from` moved to `to`; out of range indexes change nothing. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const result = list.slice();
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) {
    return result;
  }
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

/** Whether all, none or some of the given flags are on. */
export function checkState(values: readonly (boolean | undefined)[]): "all" | "none" | "some" {
  const on = values.filter(v => !!v).length;
  return on === values.length ? "all" : on === 0 ? "none" : "some";
}

export const cloneSettings = (settings: ISettings): ISettings => _.cloneDeep(settings);

/** Whether the given part of two settings is the same. Without a part, the whole settings. */
export function sameSettings(a: ISettings, b: ISettings, part?: keyof ISettings): boolean {
  return part ? _.isEqual(a?.[part], b?.[part]) : _.isEqual(a, b);
}

/** A preset as the dialog shows it: renamed or deleted only when the settings are saved. */
export interface PresetEdit {
  /** The name it is stored under. */
  original: string;
  name: string;
  removed: boolean;
  jobs: number;
}

export const presetEdits = (storage: IPresetStorage | null | undefined): PresetEdit[] =>
  Object.entries(storage || {})
    .map(([name, preset]) => ({ original: name, name, removed: false, jobs: Object.keys(preset?.jobFilters || {}).length }))
    .sort((a, b) => a.name.localeCompare(b.name));

export const presetsChanged = (edits: readonly PresetEdit[]): boolean =>
  edits.some(e => e.removed || e.name !== e.original);

export type PresetNameError = "required" | "taken" | null;

/** Why `name` cannot be the new name of the preset stored as `original`, or null if it can. */
export function presetNameError(name: string, original: string, edits: readonly PresetEdit[]): PresetNameError {
  const trimmed = (name || "").trim();
  if (!trimmed) {
    return "required";
  }
  const taken = edits.some(e => e.original !== original && !e.removed && e.name === trimmed);
  return taken ? "taken" : null;
}

/** The stored presets after the edits: deleted ones dropped, renamed ones under their new name. */
export function applyPresetEdits(storage: IPresetStorage | null | undefined, edits: readonly PresetEdit[]): IPresetStorage {
  const source = storage || {};
  const result: IPresetStorage = {};
  const edited = new Map(edits.map(e => [e.original, e]));
  for (const [name, preset] of Object.entries(source)) {
    const edit = edited.get(name);
    if (edit?.removed) {
      continue;
    }
    result[edit ? edit.name.trim() : name] = preset;
  }
  return result;
}

/** The name the selected preset has after the edits, or undefined if it was deleted. */
export function renamedPreset(selected: string | undefined, edits: readonly PresetEdit[]): string | undefined {
  if (selected === undefined) {
    return undefined;
  }
  const edit = edits.find(e => e.original === selected);
  if (!edit) {
    return selected;
  }
  return edit.removed ? undefined : edit.name.trim();
}
