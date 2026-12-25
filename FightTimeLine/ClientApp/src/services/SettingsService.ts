import { Injectable } from "@angular/core";
import { IView, IFilter, DefaultTags, AbilityType, defaultView } from "../core/Models";
import { LocalStorageService } from "./LocalStorageService";
import type { AutoPlanPreset } from "../core/Survival/AutoPlanSettings";

/** The settings a browser starts with. A new object every call, so a caller may change it. */
export function defaultSettings(): ISettings {
  return {
    fflogsImport: {
      bossAttacksSource: FFLogsImportBossAttacksSource.Cast,
      sortOrderAfterImport: ["Tank", "Heal", "DD"],
      characterName: "",
      characterRegion: "",
      characterServer: "",
      translate: true
    },
    main: {
      defaultFilter: {
        abilities: {
          damage: true,
          healing: true,
          partyHealing: true,
          healingBuff: true,
          partyHealingBuff: true,
          partyDamageBuff: true,
          partyDefence: true,
          enmity: true,
          selfDamageBuff: true,
          selfDefence: true,
          unused: true,
          utility: true
        },
        attacks: {
          tags: DefaultTags.concat("Other"),
          sources: ["Other"],
          isPhysical: true,
          isMagical: true,
          isUnaspected: true,
          keywords: []
        }
      },
      defaultView: defaultView()
    },
    tableview: {},
    teamwork: {
      displayName: ""
    },
    colors: {
      SelfShield: "#ff9900",
      Healing: "#4ac312",
      HealingBuff: "#4ac312",
      PartyDamageBuff: "#b90b47",
      PartyDefense: "#0e4aad",
      PartyShield: "#c6b011",
      SelfDamageBuff: "#e74b81",
      SelfDefense: "#4083f2",
      TargetDefense: "#4083f2",
      // empty: the bar has the usual colour, as before these could be set
      PartyHealing: "",
      PartyHealingBuff: "",
      Damage: "",
      Enmity: "",
      Utility: "",
      // the dot of a boss attack: the damage type colours are those it always had
      AttackPhysical: "#e8383d",
      AttackMagical: "#2f5ff0",
      AttackRaidwide: "#8a63d2",
      AttackTargeted: "#ee8a00",
      AttackStack: "#2ea03b"
    }
  };
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Lays the stored settings over the defaults, object by object, so a setting added after the
 * browser last saved still gets its default. Arrays and values are taken whole from the stored
 * settings; `undefined` and `null` there leave the default.
 */
export function mergeSettings<T>(defaults: T, stored: unknown): T {
  if (!isPlainObject(defaults) || !isPlainObject(stored)) {
    return stored === undefined || stored === null ? defaults : (stored as T);
  }
  const result: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(stored)) {
    result[key] = key in defaults ? mergeSettings(defaults[key], stored[key]) : stored[key];
  }
  return result as T;
}

@Injectable({ providedIn: "root" })
export class SettingsService {
  private storageKey = "settings";

  constructor(private storage: LocalStorageService) {}

  public load(): ISettings {
    const stored = this.storage.getObject<ISettings>(this.storageKey);
    return mergeSettings(defaultSettings(), stored);
  }

  public save(settings: ISettings): void {
    this.storage.setObject(this.storageKey, settings);
  }
}

export interface ISettings {
  fflogsImport?: IFFlogsImportSettings;
  main?: IMainSettings;
  teamwork?: ITeamworkSettings;
  tableview?: ITableViewSettings;
  colors?: IColorsSettings;
}

export enum FFLogsImportBossAttacksSource {
  Cast = 'cast',
  Damage = 'damage'
}

export interface IMainSettings {
  defaultView?: IView;
  defaultFilter?: IFilter;
  /**
   * Placing Temperance, Neutral Sect or Summon Seraph by hand adds its follow-up (Divine
   * Caress, Sun Sign, Consolation) in the middle of its window, and deleting it deletes the
   * follow-ups no other use of it allows. Off when missing.
   */
  addFollowUps?: boolean;
  /**
   * A hit a player survives with less than this percent of max HP left is a close call: it
   * warns, and View → Close calls marks its HP bar. 10 when missing, none at 0.
   */
  closeCallPercent?: number;
  /** The warnings panel lists the uses that look wasted (Warnings.wasted). Off when missing. */
  showWasted?: boolean;
  /**
   * A use of a pull compared with the plan is on time within this many seconds of the plan
   * (set in the comparison bar). 3 when missing.
   */
  pullOnTimeSeconds?: number;
  /**
   * A pull compared with the plan, and each pull of the report statistics, follows the boss's
   * timeline of the plan (core/PullAlignment; set in their bars). On when missing.
   */
  pullAlign?: boolean;
  /** The user's own auto-plan presets (the built-in ones are not stored). None when missing. */
  autoPlanPresets?: AutoPlanPreset[];
}

// kept so settings saved by older versions still load; nothing is set here any more
export interface ITableViewSettings {

}

// -readonly: a mapped type over the enum object would keep its read-only members
export type IColorsSettings = {
  -readonly [t in keyof typeof AbilityType]?: string;
} & {
  [t in AttackColorKey]?: string;
};

/** The colours of the dot before a boss attack's name (View → Attack colors). */
export type AttackColorKey = "AttackPhysical" | "AttackMagical" | "AttackRaidwide" | "AttackTargeted" | "AttackStack";

export interface ITeamworkSettings {
  displayName?: string;
}

export interface IFFlogsImportSettings {
  bossAttacksSource?: FFLogsImportBossAttacksSource;
  sortOrderAfterImport?: string[];
  /**
   * The character of "Your latest parses", picked from those claimed on the connected FFLogs
   * account; name and server are kept with it for showing. When missing, the name, server and
   * region typed in below are used, and without those the account's first character.
   */
  characterId?: number | null;
  characterName: string;
  characterServer: string;
  characterRegion: string;
  translate?: boolean;
}
