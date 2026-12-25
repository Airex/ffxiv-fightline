import { TestBed } from "@angular/core/testing";
import { PlanNotesService } from "../services/PlanNotesService";
import { routes } from "./app.routes";
import { leaveNotes } from "./leaveNotes";

describe("leaving the page of a plan", () => {
  it("asks about notes that are not saved, and stays when they are not let go", async () => {
    const leave = jest.fn(() => Promise.resolve(false));
    TestBed.configureTestingModule({ providers: [{ provide: PlanNotesService, useValue: { leave } }] });
    const answer = TestBed.runInInjectionContext(() => leaveNotes(null, null, null, null));
    expect(await answer).toBe(false);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("does so for every page that shows a plan: the timeline and the tables", () => {
    const asked = routes.filter((r) => r.canDeactivate?.includes(leaveNotes)).map((r) => r.path);
    expect(asked).toEqual([
      "fflogs/:code/:fight", "fflogs/:code", "boss/:boss", "table/fflogs/:code/:fight/:template", "table/:fightId/:template", ":fightId",
    ]);
  });
});
