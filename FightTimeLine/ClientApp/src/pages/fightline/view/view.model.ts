import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { defaultView, IView } from "../../../core/Models";

export interface ViewOption {
  key: keyof IView;
  labelKey: string;
  /** One line on what the option draws. */
  hintKey: string;
  /** For an option that is a choice rather than on or off: the values offered. */
  choices?: readonly ViewChoice[];
}

export interface ViewChoice {
  value: string;
  labelKey: string;
}

/** What the dot before a boss attack's name can show. */
export const ATTACK_COLOR_CHOICES: readonly ViewChoice[] = [
  { value: "damageType", labelKey: marker("view.attackColorBy.damageType") },
  { value: "hitPattern", labelKey: marker("view.attackColorBy.hitPattern") },
  { value: "none", labelKey: marker("view.attackColorBy.none") },
];

export interface ViewGroup {
  id: "layout" | "background" | "bars" | "panel";
  titleKey: string;
  options: readonly ViewOption[];
}

/** Every view option, grouped by what it changes on the timeline. */
export const VIEW_GROUPS: readonly ViewGroup[] = [
  {
    id: "layout",
    titleKey: marker("fightline.toolbar.view.group.layout"),
    options: [
      {
        key: "compactView",
        labelKey: marker("view.compactView"),
        hintKey: marker("fightline.toolbar.view.hint.compactView")
      },
      {
        key: "partyAtTop",
        labelKey: marker("view.partyAtTop"),
        hintKey: marker("fightline.toolbar.view.hint.partyAtTop")
      },
      {
        key: "checkpointClock",
        labelKey: marker("view.checkpointClock"),
        hintKey: marker("fightline.toolbar.view.hint.checkpointClock")
      },
      {
        key: "verticalBossAttacks",
        labelKey: marker("view.verticalBossAttacks"),
        hintKey: marker("fightline.toolbar.view.hint.verticalBossAttacks")
      },
      {
        key: "attackColorBy",
        labelKey: marker("view.attackColorBy._"),
        hintKey: marker("fightline.toolbar.view.hint.attackColorBy"),
        choices: ATTACK_COLOR_CHOICES
      },
      {
        key: "attackChips",
        labelKey: marker("view.attackChips"),
        hintKey: marker("fightline.toolbar.view.hint.attackChips")
      },
    ]
  },
  {
    id: "background",
    titleKey: marker("fightline.toolbar.view.group.background"),
    options: [
      {
        key: "showDowntimesInPartyArea",
        labelKey: marker("view.phasesInPartyArea"),
        hintKey: marker("fightline.toolbar.view.hint.showDowntimesInPartyArea")
      },
      {
        key: "buffmap",
        labelKey: marker("view.damageBuffsHeatmap"),
        hintKey: marker("fightline.toolbar.view.hint.buffmap")
      },
      {
        key: "mitigationCurve",
        labelKey: marker("view.mitigationCurve"),
        hintKey: marker("fightline.toolbar.view.hint.mitigationCurve")
      },
      {
        key: "showAbilityAvailablity",
        labelKey: marker("view.abiliesAvailability"),
        hintKey: marker("fightline.toolbar.view.hint.showAbilityAvailablity")
      },
    ]
  },
  {
    id: "bars",
    titleKey: marker("fightline.toolbar.view.group.bars"),
    options: [
      {
        key: "ogcdAsPoints",
        labelKey: marker("view.ogcdAsPoints"),
        hintKey: marker("fightline.toolbar.view.hint.ogcdAsPoints")
      },
      {
        key: "colorfulDurations",
        labelKey: marker("view.colorfullDurations"),
        hintKey: marker("fightline.toolbar.view.hint.colorfulDurations")
      },
      {
        key: "statusesAsRows",
        labelKey: marker("view.statusesAsRows"),
        hintKey: marker("fightline.toolbar.view.hint.statusesAsRows")
      },
      {
        key: "endedByHandMark",
        labelKey: marker("view.endedByHandMark"),
        hintKey: marker("fightline.toolbar.view.hint.endedByHandMark")
      },
      {
        key: "highlightLoaded",
        labelKey: marker("view.highlightLoaded"),
        hintKey: marker("fightline.toolbar.view.hint.highlightLoaded")
      },
      {
        key: "hpBars",
        labelKey: marker("view.hpBars"),
        hintKey: marker("fightline.toolbar.view.hint.hpBars")
      },
      {
        key: "closeCalls",
        labelKey: marker("view.closeCalls"),
        hintKey: marker("fightline.toolbar.view.hint.closeCalls")
      },
      {
        key: "lethalAttacks",
        labelKey: marker("view.lethalAttacks"),
        hintKey: marker("fightline.toolbar.view.hint.lethalAttacks")
      },
      {
        key: "pullComparison",
        labelKey: marker("view.pullComparison"),
        hintKey: marker("fightline.toolbar.view.hint.pullComparison")
      },
      {
        key: "reportStats",
        labelKey: marker("view.reportStats"),
        hintKey: marker("fightline.toolbar.view.hint.reportStats")
      },
      {
        key: "versionDiff",
        labelKey: marker("view.versionDiff"),
        hintKey: marker("fightline.toolbar.view.hint.versionDiff")
      },
    ]
  },
  {
    id: "panel",
    titleKey: marker("fightline.toolbar.view.group.panel"),
    options: [
      {
        key: "showUnavailableAbilities",
        labelKey: marker("view.showUnavailableAbilities"),
        hintKey: marker("fightline.toolbar.view.hint.showUnavailableAbilities")
      },
    ]
  },
];

/**
 * The view with one option set. A view kept by an older version has no value for the options
 * added since: they get their default.
 */
export function setViewOption<K extends keyof IView>(view: IView | undefined, key: K, value: IView[K]): IView {
  return { ...defaultView(), ...view, [key]: value };
}
