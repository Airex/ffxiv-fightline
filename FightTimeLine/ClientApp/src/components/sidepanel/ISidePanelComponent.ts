import { InjectionToken } from "@angular/core";
import { Observable } from "rxjs";
import { IForSidePanel } from "src/core/Holders/BaseHolder";

/**
 * Where the panel is: on the timeline, in a table, or on a plan that is view-only for the user,
 * where nothing in it changes the plan.
 */
export type SidePanelMode = "default" | "table" | "view";

/** Text a view has that is typed and not saved: the panel asks before it shows something else or closes. */
export interface UnsavedText {
  readonly unsaved: boolean;
  /** Asks whether the text can go; true when it can. */
  leave(): Promise<boolean>;
}

export type SidepanelParams = {
  items: IForSidePanel[],
  mode: SidePanelMode,
  refresh: Observable<void>,
  /** The view tells the panel of the text it can have. */
  keeps?: (text: UnsavedText) => void
};

export const SIDEPANEL_DATA = new InjectionToken<SidepanelParams>('SIDEPANEL_DATA');

export interface ISidePanelComponent {
  refresh(): void;
}
