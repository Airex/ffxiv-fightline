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
