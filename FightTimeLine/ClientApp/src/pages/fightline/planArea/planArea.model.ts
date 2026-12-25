import { addMinutes, startOffsetConst } from "../../../core/Utils";

/**
 * A phone: a touch screen that is narrow in portrait or short in landscape.
 * A plan opens there to be read: items are not dragged or removed by touch, so panning
 * across a shared plan cannot move a cooldown by accident.
 */
export const COMPACT_QUERY =
  "(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 500px)";

/** The span a plan first shows on a phone: the narrowest the timeline zooms to. */
export const COMPACT_WINDOW_MINUTES = 3;

/** The boss timeline's share of the page height, in percent. */
export const BOSS_AREA_SIZE = { regular: 8, compact: 20 } as const;

type MediaWindow = { matchMedia?: (query: string) => { matches: boolean } };

export function isCompactScreen(win: MediaWindow | undefined): boolean {
  return !!win?.matchMedia?.(COMPACT_QUERY).matches;
}

/** Minutes from the start of the fight the plan shows when it opens. */
export function initialWindowMinutes(lastMinute: number, compact: boolean): number {
  return compact ? COMPACT_WINDOW_MINUTES : Math.max(lastMinute, COMPACT_WINDOW_MINUTES);
}

/** Timeline options for a phone: nothing is dragged, removed or reordered, and the first minutes show. */
export function compactOptions<T extends object>(options: T): T {
  return {
    ...options,
    editable: false,
    groupEditable: false,
    end: addMinutes(startOffsetConst, COMPACT_WINDOW_MINUTES),
  };
}

/**
 * The planned use a pull mark is for, from the click's event: the timeline reports a click on
 * a background item as one on the background, so the mark is found from what was clicked.
 */
export function pullMarkUse(event: { target?: unknown; srcEvent?: { target?: unknown } } | undefined): string | undefined {
  const target = (event?.srcEvent?.target ?? event?.target) as Element | undefined;
  const mark = typeof target?.closest === "function" ? target.closest("[data-pull-use]") : null;
  return mark?.getAttribute("data-pull-use") || undefined;
}

/**
 * Where the party timeline puts its rows (View → Party at the top). The time axis stays at the
 * bottom; with the option on the rows start right under the boss row and the empty space, when
 * they do not fill the timeline, goes to the bottom instead of between the boss row and the party.
 */
export function partyOrientation(atTop: boolean): { axis: "bottom"; item: "top" | "bottom" } {
  return { axis: "bottom", item: atTop ? "top" : "bottom" };
}

/** What a plan the user can change lets do with its items: drag and remove them; adding is a double click's. */
export function editOptions(): { editable: { remove: boolean; updateTime: boolean; add: boolean } } {
  return { editable: { remove: true, updateTime: true, add: false } };
}

/** The same option on a plan that is view-only: nothing is dragged or removed. Rows still are arranged: that is each viewer's. */
export function viewOnlyOptions(): { editable: false } {
  return { editable: false };
}
