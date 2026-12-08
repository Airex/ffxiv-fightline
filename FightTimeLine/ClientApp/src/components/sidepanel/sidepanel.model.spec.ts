import { IAbilityFilter } from "../../core/Models";
import {
  clampWidth,
  descriptionLines,
  formatGap,
  jobFilterOverrides,
  jobFilterState,
  keepSectionOpen,
  kindKey,
  loadWidth,
  percent,
  sectionOpen,
  selectionKey,
  setJobFilterState,
  stillThere,
} from "./sidepanel.model";

const memory = (values: Record<string, string> = {}) => ({
  getItem: (k: string) => (k in values ? values[k] : null),
  setItem: (k: string, v: string) => { values[k] = v; },
  values,
});

describe("side panel model", () => {
  describe("descriptionLines", () => {
    it("turns runs of line breaks of text into one break", () => {
      expect(descriptionLines("Reduces\n\ndamage\nby 20%")).toBe("Reduces<br/>damage<br/>by 20%");
    });

    it("turns runs of breaks of HTML into one break and keeps the colours", () => {
      expect(descriptionLines('Increases mind.<br><br><span style="color:red;">Duration:</span> 30s<br />x'))
        .toBe('Increases mind.<br/><span style="color:red;">Duration:</span> 30s<br/>x');
    });
  });

  describe("selectionKey", () => {
    it("is the same whatever order the items come in", () => {
      expect(selectionKey([{ id: "b" }, { id: "a" }])).toBe(selectionKey([{ id: "a" }, { id: "b" }]));
    });

    it("tells apart ids that would read the same run together", () => {
      expect(selectionKey([{ id: "a1" }, { id: "b" }])).not.toBe(selectionKey([{ id: "a" }, { id: "1b" }]));
    });

    it("does not reorder the items it is given", () => {
      const items = [{ id: "b" }, { id: "a" }];
      selectionKey(items);
      expect(items.map(i => i.id)).toEqual(["b", "a"]);
    });
  });

  describe("stillThere", () => {
    it("keeps the items the plan still has, in their order", () => {
      const items = [{ id: "c" }, { id: "a" }, { id: "b" }];
      const find = (ids: (string | number)[]) => ids.filter(id => id !== "a").map(id => ({ id }));
      expect(stillThere(items, find).map(i => i.id)).toEqual(["c", "b"]);
    });

    it("gives the items as the plan has them now", () => {
      const now = { id: "a", version: 2 };
      expect(stillThere([{ id: "a", version: 1 }], () => [now])[0]).toBe(now);
    });
  });

  describe("kindKey", () => {
    it("says one or many", () => {
      expect(kindKey("bossAbility", 1)).toBe("component.sidepanel.kind.attack");
      expect(kindKey("bossAbility", 3)).toBe("component.sidepanel.kind.attacks");
      expect(kindKey("ability", 2)).toBe("component.sidepanel.kind.abilities");
      expect(kindKey("downtime", 2)).toBe("component.sidepanel.kind.phases");
      expect(kindKey("warnings", 0)).toBe("component.sidepanel.kind.warnings");
    });

    it("has nothing to say about what it does not know", () => {
      expect(kindKey(undefined, 0)).toBeUndefined();
    });
  });

  describe("width", () => {
    it("stays between the narrowest that reads well and most of the window", () => {
      expect(clampWidth(100, 1600)).toBe(320);
      expect(clampWidth(1500, 1600)).toBe(1280);
      expect(clampWidth(500.4, 1600)).toBe(500);
    });

    it("is the narrowest in a window too small for anything else", () => {
      expect(clampWidth(500, 300)).toBe(320);
    });

    it("is read back from the last visit, and starts at 360", () => {
      expect(loadWidth(memory({ "sidepanel.width": "480" }), 1600)).toBe(480);
      expect(loadWidth(memory({ "sidepanel.width": "junk" }), 1600)).toBe(360);
      expect(loadWidth(undefined, 1600)).toBe(360);
    });
  });

  describe("the filter of one job", () => {
    it("reads a type the job does not decide as the plan's", () => {
      const filter: IAbilityFilter = { healing: false, utility: true };
      expect(jobFilterState(filter, "partyHealing")).toBe("plan");
      expect(jobFilterState(filter, "healing")).toBe("hide");
      expect(jobFilterState(filter, "utility")).toBe("show");
    });

    it("drops the type when it goes back to the plan's", () => {
      const filter: IAbilityFilter = { healing: false };
      setJobFilterState(filter, "healing", "plan");
      expect("healing" in filter).toBe(false);

      setJobFilterState(filter, "enmity", "show");
      setJobFilterState(filter, "utility", "hide");
      expect(filter).toEqual({ enmity: true, utility: false });
    });

    it("counts the types the job decides", () => {
      expect(jobFilterOverrides({ healing: false, unused: true }, ["healing", "utility"])).toBe(1);
    });
  });

  describe("formatGap", () => {
    it("is minutes and seconds either way round", () => {
      expect(formatGap(65_000, 0)).toBe("01:05");
      expect(formatGap(0, 65_000)).toBe("01:05");
    });

    it("keeps counting minutes past an hour", () => {
      expect(formatGap(0, 3_725_000)).toBe("62:05");
    });
  });

  it("writes a share as a whole percent, and nothing as a dash", () => {
    expect(percent(0.155)).toBe("16%");
    expect(percent(0)).toBe("–");
    expect(percent(undefined)).toBe("–");
  });

  describe("sections", () => {
    it("are open until closed once", () => {
      const storage = memory();
      expect(sectionOpen(storage, "similar")).toBe(true);
      keepSectionOpen(storage, "similar", false);
      expect(sectionOpen(storage, "similar")).toBe(false);
      keepSectionOpen(storage, "similar", true);
      expect(sectionOpen(storage, "similar")).toBe(true);
    });
  });
});
