import { IAbilityFilter } from "../../core/Models";

/** What the side panel can show, by the `sidePanelComponentName` of the items or by name. */
export type SidePanelContent = "ability" | "bossAbility" | "job" | "jobAbility" | "downtime" | "warnings" | "palette" | "notes";

/**
 * Names the selection whatever order its items come in, so that showing the same items again
 * keeps the panel (and what is typed in it) instead of building it anew.
 */
export const selectionKey = (items: readonly { id: string | number }[]): string =>
  items.map(i => String(i.id)).sort().join("|");

/**
 * The items the plan still has, as the plan has them now (an undo puts back an item as a new
 * object under the same id), in the order they were selected.
 */
export const stillThere = <T extends { id: string | number }>(
  items: readonly T[],
  find: (ids: (string | number)[]) => T[]
): T[] => {
  const found = new Map(find(items.map(i => i.id)).map(i => [String(i.id), i] as const));
  return items.map(i => found.get(String(i.id))).filter((i): i is T => !!i);
};

/** The key of the line at the top of the panel that says what it shows. */
export const kindKey = (content: string | undefined, count: number): string | undefined => {
  switch (content) {
    case "ability":
      return count > 1 ? "component.sidepanel.kind.abilities" : "component.sidepanel.kind.ability";
    case "bossAbility":
      return count > 1 ? "component.sidepanel.kind.attacks" : "component.sidepanel.kind.attack";
    case "downtime":
      return count > 1 ? "component.sidepanel.kind.phases" : "component.sidepanel.kind.phase";
    case "job":
      return "component.sidepanel.kind.job";
    case "jobAbility":
      return "component.sidepanel.kind.row";
    case "warnings":
      return "component.sidepanel.kind.warnings";
    case "palette":
      return "component.sidepanel.kind.palette";
    case "notes":
      return "component.sidepanel.kind.notes";
    default:
      return undefined;
  }
};

export const PANEL_WIDTH = { min: 320, initial: 360, key: "sidepanel.width" } as const;

/** Keeps the panel wide enough to read and narrow enough to leave some of the timeline. */
export const clampWidth = (width: number, viewport: number): number => {
  const max = Math.max(PANEL_WIDTH.min, Math.round(viewport * 0.8));
  if (!Number.isFinite(width)) {
    return Math.min(PANEL_WIDTH.initial, max);
  }
  return Math.min(Math.max(Math.round(width), PANEL_WIDTH.min), max);
};

export const loadWidth = (storage: Pick<Storage, "getItem"> | undefined, viewport: number): number => {
  const stored = storage ? Number(storage.getItem(PANEL_WIDTH.key)) : NaN;
  return clampWidth(stored > 0 ? stored : PANEL_WIDTH.initial, viewport);
};

/** A type in the filter of one job: as the plan's filter says, or always shown or hidden. */
export type JobFilterState = "plan" | "show" | "hide";

export const jobFilterState = (filter: IAbilityFilter, key: keyof IAbilityFilter): JobFilterState =>
  filter[key] === undefined ? "plan" : filter[key] ? "show" : "hide";

/** Changes the filter of the job in place: the job's filter is the object the plan saves. */
export const setJobFilterState = (filter: IAbilityFilter, key: keyof IAbilityFilter, state: JobFilterState): void => {
  if (state === "plan") {
    delete filter[key];
  } else {
    filter[key] = state === "show";
  }
};

/** How many types the job decides for itself. */
export const jobFilterOverrides = (filter: IAbilityFilter, keys: readonly (keyof IAbilityFilter)[]): number =>
  keys.filter(k => filter[k] !== undefined).length;

/** The time between two moments of the fight as mm:ss, minutes past the hour included. */
export const formatGap = (a: number, b: number): string => {
  const seconds = Math.round(Math.abs(a - b) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
};

/** A share such as 0.155 as the whole percent "16%"; nothing for no value. */
export const percent = (value: number | undefined): string =>
  value ? `${Math.round(value * 100)}%` : "–";

/** Whether a section of the panel is open: open until it is closed once. */
export const sectionOpen = (storage: Pick<Storage, "getItem"> | undefined, id: string): boolean =>
  !storage || storage.getItem("sidepanel.section." + id) !== "closed";

export const keepSectionOpen = (storage: Pick<Storage, "setItem"> | undefined, id: string, open: boolean): void => {
  storage?.setItem("sidepanel.section." + id, open ? "open" : "closed");
};

/** The colours a boss attack can have, as the timeline draws them (see styles.css). */
export const ATTACK_COLORS: readonly { name: string; fill: string; edge: string }[] = [
  { name: "red", fill: "rgb(255 106 106)", edge: "rgb(255 0 0)" },
  { name: "orange", fill: "rgb(255 166 0)", edge: "rgb(165 78 8)" },
  { name: "green", fill: "rgb(75 255 68)", edge: "rgb(0 112 9)" },
  { name: "blue", fill: "rgb(146 181 255)", edge: "rgb(53 56 255)" },
  { name: "purple", fill: "rgb(234 165 255)", edge: "rgb(231 0 220)" },
  { name: "pink", fill: "pink", edge: "palevioletred" },
  { name: "silver", fill: "rgb(168 168 168)", edge: "rgb(119 118 118)" },
];

/** The colour every item has, "" when none has one, and undefined when they differ. */
export const sharedColor = (colors: readonly (string | undefined | null)[]): string | undefined => {
  const first = colors[0] || "";
  return colors.every(c => (c || "") === first) ? first : undefined;
};

/** The field of a description from XIVAPI in a language; one it does not have is read in English. */
export const descriptionField = (language: string | undefined): string => {
  switch (language) {
    case "en":
    case "de":
    case "fr":
    case "ja":
      return "Description_" + language;
    default:
      return "Description";
  }
};

/** Line breaks of a description, as text or as HTML, as single breaks of HTML. */
export const descriptionLines = (text: string): string =>
  text.replace(/\n+/g, "<br/>").replace(/(<br\s*\/?>\s*)+/gi, "<br/>");

const KNOWN_SETTINGS = ["target", "changesTarget", "improvisationStacks", "healShield", "note", "activation", "critical", "endsAfter"];

/** The keys of the label and the hint of a setting of an ability; a setting not known keeps its own words. */
export const settingKeys = (name: string): { label?: string; hint?: string } =>
  KNOWN_SETTINGS.includes(name)
    ? { label: `component.singleAbility.setting.${name}`, hint: `component.singleAbility.setting.${name}Hint` }
    : {};

/** Colours for a phase: see-through, as the band is drawn over the boss row. */
export const PHASE_COLORS: readonly string[] = [
  "rgba(255, 0, 0, 0.4)",
  "rgba(255, 165, 0, 0.4)",
  "rgba(255, 255, 0, 0.4)",
  "rgba(0, 128, 0, 0.4)",
  "rgba(0, 255, 255, 0.4)",
  "rgba(53, 56, 255, 0.4)",
  "rgba(231, 0, 220, 0.4)",
  "rgba(255, 192, 203, 0.4)",
  "rgba(128, 128, 128, 0.4)",
];

/** Where the colour picker starts for a phase that has no colour yet: a light, see-through blue. */
export const DEFAULT_PHASE_COLOR = "rgba(213, 221, 246, 0.4)";

/** Colours written apart ("rgba(0,128,0,.4)" and "rgba(0, 128, 0, 0.4)") are the same one. */
export const sameColor = (a: string | undefined | null, b: string | undefined | null): boolean => {
  const norm = (c: string | undefined | null) =>
    (c || "").toLowerCase().replace(/\s+/g, "").replace(/(^|[,(])\.(\d)/g, "$10.$2");
  return norm(a) === norm(b);
};
