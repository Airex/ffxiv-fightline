// first: breaks the UndoRedo <-> CombinedCommand cycle the holders reach
import "../tests/testFunctions";
import { LanguageService } from "./LanguageService";
import { LocalStorageService } from "./LocalStorageService";
import { VisStorageService } from "./VisStorageService";

describe("LanguageService", () => {
  beforeEach(() => localStorage.clear());

  it("is English when nothing is stored", () => {
    expect(new LanguageService().current).toBe("en");
  });

  it("stores the language and tells it at once", () => {
    const language = new LanguageService();
    const told: string[] = [];
    language.changed.subscribe((lang) => told.push(lang));

    language.set("de");

    expect(localStorage.getItem("lang")).toBe("de");
    expect(language.current).toBe("de");
    expect(told).toEqual(["de"]);
  });

  it("is followed by the plan's texts before the caller goes on", () => {
    const language = new LanguageService();
    const vis = new VisStorageService(new LocalStorageService(), language);
    const abilities = jest.spyOn(vis.holders.abilities, "update");
    const jobs = jest.spyOn(vis.holders.jobs, "update");

    language.set("ja");

    expect(vis.presenter.language).toBe("ja");
    expect(abilities).toHaveBeenCalled();
    expect(jobs).toHaveBeenCalled();
  });
});
