import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { defaultView, IView } from "../../../core/Models";

export interface ViewOption {
  key: keyof IView;
  labelKey: string;
  /** One line on what the option draws. */
  hintKey: string;
}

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
        key: "verticalBossAttacks",
        labelKey: marker("view.verticalBossAttacks"),
        hintKey: marker("fightline.toolbar.view.hint.verticalBossAttacks")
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
        key: "lethalAttacks",
        labelKey: marker("view.lethalAttacks"),
        hintKey: marker("fightline.toolbar.view.hint.lethalAttacks")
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
export function setViewOption(view: IView | undefined, key: keyof IView, value: boolean): IView {
  return { ...defaultView(), ...view, [key]: value };
}
