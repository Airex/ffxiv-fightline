import type { Router, UrlTree } from "@angular/router";
import { isChoiceOptionsSetting, ITableOptionsSetting, TableOptionSettingType } from "../../core/ExportModels";
// a type only: the plan page reads this file, and does not load the tables
import type { CheatSheetOptions } from "../../core/ExportTemplates/CheatSheetTemplate";
import {
  TableAction,
  TableActionChoice,
  TableActionHost,
  TableActionPlace,
  TableActionTarget,
} from "../../core/TableActions";

/** A line of an action menu. */
export type MenuEntry = {
  action: TableAction;
  enabled: boolean;
  /** for an action with choices: what it can do here (none: it shows its emptyLabel) */
  choices?: TableActionChoice[];
};

/** Lines of a menu shown together; a divider goes between groups. */
export type MenuGroup = MenuEntry[];

/**
 * The menu for a target: one group per place, in the order given, with the actions of
 * that place that apply. Groups with nothing in them are left out.
 */
export function buildMenu(
  actions: TableAction[],
  target: TableActionTarget,
  host: TableActionHost,
  places: TableActionPlace[]
): MenuGroup[] {
  return places
    .map((place) =>
      actions
        .filter((a) => a.place === place && a.appliesTo(target, host))
        .map((action) => ({
          action,
          enabled: !action.enabled || action.enabled(target, host),
          choices: action.choices ? action.choices(target, host) : undefined,
        }))
    )
    .filter((group) => group.length > 0);
}

/** Whether a place has an action for the target, as for showing the + of a cell. */
export function hasActions(
  actions: TableAction[],
  target: TableActionTarget,
  host: TableActionHost,
  place: TableActionPlace
): boolean {
  return actions.some((a) => a.place === place && a.appliesTo(target, host));
}

type KeyLike = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
};

/**
 * A key as actions name them: "Delete", "Enter", "Ctrl+C", "Ctrl+Shift+Z". Backspace is
 * "Delete" (it is the delete key of a Mac) and Cmd is Ctrl. Null for a key no action takes.
 */
export function keyOf(event: KeyLike): string | null {
  if (event.altKey) {
    return null;
  }
  const ctrl = event.ctrlKey || event.metaKey;
  if (!ctrl) {
    if (event.key === "Delete" || event.key === "Backspace") return "Delete";
    if (event.key === "Enter") return "Enter";
    return null;
  }
  if (!event.key || event.key.length !== 1) {
    return null;
  }
  return "Ctrl+" + (event.shiftKey ? "Shift+" : "") + event.key.toUpperCase();
}

export const UNDO_KEYS = ["Ctrl+Z"];
export const REDO_KEYS = ["Ctrl+Y", "Ctrl+Shift+Z"];

/**
 * The action a key runs on the selection: an action of the item first (a cooldown),
 * then of the row (its attack). Only actions that apply and are enabled.
 */
export function actionForKey(
  actions: TableAction[],
  key: string,
  target: TableActionTarget,
  host: TableActionHost
): TableAction | undefined {
  for (const place of ["item", "row"] as TableActionPlace[]) {
    const found = actions.find(
      (a) =>
        a.place === place &&
        a.keys?.includes(key) &&
        a.appliesTo(target, host) &&
        (!a.enabled || a.enabled(target, host))
    );
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** Whether keys typed there are text: a text box, a list or something editable. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return (
    !!el &&
    (!!el.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
  );
}

/** Whether the element is in a dialog, menu or popover (they are drawn in the overlay). */
export function isInOverlay(target: EventTarget | null): boolean {
  const el = target as Element | null;
  return !!el?.closest?.(".cdk-overlay-container");
}

/**
 * The jobs a jobs filter shows after the party changed: those chosen that are still in
 * the party, and every job that joined it (a job is new when it was not there before).
 */
export function mergeJobsFilter(
  chosen: string[] | undefined,
  before: string[],
  now: string[]
): string[] {
  if (!chosen) {
    return [...now];
  }
  return now.filter((id) => chosen.includes(id) || !before.includes(id));
}

/** The link of a plan in a table. */
export function tableLink(fightId: string, template: string): string {
  return "/table/" + encodeURIComponent(fightId) + "/" + encodeURIComponent(template);
}

/** The link that makes a new plan from a fight of a report, in a table. */
export function fflogsTableLink(code: string, fight: string | number, template: string): string {
  return "/table/fflogs/" + [code, String(fight), template].map(encodeURIComponent).join("/");
}

/**
 * The query of a table's link with its options as they are now: what is not an option stays, as
 * the pull of a pull comparison, the pulls of the report statistics and the two versions compared.
 * @param search the query of the link now
 * @param options the options that differ from their defaults (see Utils.serializeOptions)
 * @param names the names of all the options of the table
 */
export function tableQuery(search: string | undefined, options: string, names: readonly string[]): string {
  const kept = new URLSearchParams();
  new URLSearchParams(search || "").forEach((value, name) => {
    if (!names.includes(name)) {
      kept.append(name, value);
    }
  });
  return [kept.toString(), options].filter(Boolean).join("&");
}

/** The option of the cheat sheet that picks the player: the template's name for it, checked by its type. */
const CHEAT_SHEET_PLAYER: (typeof CheatSheetOptions)["Player"] = "p";

/**
 * The link of a player's cheat sheet: the plan in the Cheat sheet table, with the job chosen.
 * A plan not saved yet has no link of its own, so the table opens on "dummy" (as Open as Table does).
 */
export function cheatSheetUrl(
  router: Pick<Router, "createUrlTree">,
  fightId: string | undefined,
  jobId: string
): UrlTree {
  return router.createUrlTree(["/table", fightId || "dummy", "cheatSheet"], {
    queryParams: { [CHEAT_SHEET_PLAYER]: jobId },
  });
}

/**
 * Whether an option can take this value, from the link or from before the party changed: a
 * choice only one of its list (a player who left the party is not), any other option any value.
 */
export function acceptsValue(setting: ITableOptionsSetting, value: unknown): boolean {
  return !isChoiceOptionsSetting(setting) || setting.options.items.some((item) => item.id === value);
}

/** The value of an option as the link of a table gives it (see Utils.serializeOptions). */
export function parseOptions(type: TableOptionSettingType, p: string): any {
  switch (type) {
    case TableOptionSettingType.Boolean:
      return p === "true";
    case TableOptionSettingType.NumberRange:
      return +p;
    case TableOptionSettingType.Tags:
      return p.split(",");
    case TableOptionSettingType.LimitedNumberRange:
      return p.split(",").map((x) => +x);
    case TableOptionSettingType.Choice:
      return p;
  }
}
