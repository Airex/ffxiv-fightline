import { InjectionToken } from "@angular/core";
import { Observable } from "rxjs";
import { IForSidePanel } from "src/core/Holders/BaseHolder";

/**
 * Where the panel is: on the timeline, in a table, or on a plan that is view-only for the user,
 * where nothing in it changes the plan.
 */
export type SidePanelMode = "default" | "table" | "view";

export type SidepanelParams = {
  items: IForSidePanel[],
  mode: SidePanelMode,
  refresh: Observable<void>
};

export const SIDEPANEL_DATA = new InjectionToken<SidepanelParams>('SIDEPANEL_DATA');

export interface ISidePanelComponent {
  refresh(): void;
}
