import { inject } from "@angular/core";
import { CanDeactivateFn } from "@angular/router";
import { PlanNotesService } from "../services/PlanNotesService";

/** Leaving the page of a plan inside the app: notes that were typed and not saved are asked about first. */
export const leaveNotes: CanDeactivateFn<unknown> = () => inject(PlanNotesService).leave();
