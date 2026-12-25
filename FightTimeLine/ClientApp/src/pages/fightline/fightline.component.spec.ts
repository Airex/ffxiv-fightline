// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import "../../tests/testFunctions";
import { FightLineComponent } from "./fightline.component";

// the page is not made here: it needs the timeline and every service, and this is one method of it
describe("a change of the filter on the timeline page", () => {
  const change = (source?: string) => {
    const page = {
      fightId: "f",
      visStorage: { holders: { level: 100 } },
      presenterManager: { fightLevel: 70, save: jest.fn() },
      fightLineController: { view: { applyFilter: jest.fn() } },
      sidepanel: { refresh: jest.fn() },
      scheduleWarnings: jest.fn(),
    };
    FightLineComponent.prototype.updateFilter.call(page, source);
    return page;
  };

  // the default stats and the formulas are the level's: the deaths of the level before stayed
  it("works the warnings out again when the fight level changed", () => {
    const page = change("level");

    expect(page.visStorage.holders.level).toBe(70);
    expect(page.scheduleWarnings).toHaveBeenCalledTimes(1);
  });

  it("does not for what only shows and hides rows", () => {
    for (const source of [undefined, "ability", "boss"]) {
      expect(change(source).scheduleWarnings).not.toHaveBeenCalled();
    }
  });
});

describe("the timeline page on a view-only plan", () => {
  /** The page's own getters and methods over what they read. */
  const page = (options: { viewOnly?: boolean; compact?: boolean } = {}) =>
    Object.assign(Object.create(FightLineComponent.prototype), {
      planAccess: { viewOnly: !!options.viewOnly },
      planArea: { compact: !!options.compact },
      presenterManager: { view: { attackChips: true } },
      paletteOpen: true,
      toolsManager: { handleAction: jest.fn(() => true) },
      areaActions: { handle: jest.fn() },
    });

  it("offers nothing that changes the plan, as on a phone, and gives it back after", () => {
    const offered = (p: any) => [p.canChange, p.paletteHome, p.chipsShown];
    expect(offered(page())).toEqual([true, "palette", true]);
    expect(offered(page({ viewOnly: true }))).toEqual([false, null, false]);
    expect(offered(page({ compact: true }))).toEqual([false, null, false]);

    const p = page({ viewOnly: true });
    p.planAccess.viewOnly = false;
    expect(offered(p)).toEqual([true, "palette", true]);
  });

  it("gives what would change the plan to no tool and does not do it, and does the rest", () => {
    const p = page({ viewOnly: true });
    p.onAction({ name: "doubleClickEmpty", source: "boss", payload: {} });
    expect(p.areaActions.handle).not.toHaveBeenCalled();

    const select = { name: "selected", source: "boss", payload: {} };
    p.onAction(select);
    expect(p.areaActions.handle).toHaveBeenCalledWith(select);
    expect(p.toolsManager.handleAction).not.toHaveBeenCalled();
  });
});
