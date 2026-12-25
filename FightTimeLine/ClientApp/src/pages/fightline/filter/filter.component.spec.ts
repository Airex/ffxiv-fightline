import { TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { ElementRef } from "@angular/core";
import { defaultFilter, defaultView, IBossAbility, IFilter, IPresetTemplate } from "../../../core/Models";
import { PresenterManager } from "../../../core/PresentationManager";
import { LocalStorageService } from "../../../services/LocalStorageService";
import { VisStorageService } from "../../../services/VisStorageService";
import { FilterComponent } from "./filter.component";
import { ABILITY_TYPE_GROUPS, ABILITY_TYPE_KEYS, OTHER } from "./filter.model";

describe("FilterComponent", () => {
  let storage: LocalStorageService;
  let presenter: PresenterManager;
  let attacks: Partial<IBossAbility>[];
  let changes: (string | undefined)[];

  const preset = (): IPresetTemplate => ({ filter: defaultFilter(), view: defaultView(), jobFilters: {} });

  const create = (init = true) => {
    const holders = {
      bossAttacks: { getAll: () => attacks.map(attack => ({ attack })) },
      jobs: { get: () => undefined, getAll: () => [] },
    };
    const component = new FilterComponent({ presenter, holders } as unknown as VisStorageService, storage);
    component.fightId = "fight";
    component.filterChanged.subscribe(source => changes.push(source));
    if (init) {
      component.ngOnInit();
    }
    return component;
  };

  beforeEach(() => {
    localStorage.clear();
    storage = new LocalStorageService();
    presenter = new PresenterManager(storage);
    // a plan that shows everything
    ABILITY_TYPE_KEYS.forEach(k => presenter.filter.abilities[k] = true);
    attacks = [];
    changes = [];
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe("ability types", () => {
    it("counts nothing hidden for a plan that shows everything", () => {
      expect(create().hidden).toBe(0);
    });

    it("hides one type, tells the page and counts it", () => {
      const component = create();
      const before = presenter.filter;

      component.setAbilities(["enmity"], false);

      expect(presenter.filter.abilities.enmity).toBe(false);
      expect(changes).toEqual(["ability"]);
      expect(component.hidden).toBe(1);
      // a preset or a saved plan may still hold the filter that was there
      expect(before.abilities.enmity).toBe(true);
    });

    it("switches a group, and shows it as some when part of it is on", () => {
      const component = create();
      const healing = ABILITY_TYPE_GROUPS.find(g => g.options.some(o => o.key === "healing"))!;

      component.setGroup(healing, false);
      expect(component.groupState(healing)).toBe("none");

      component.setAbilities(["healing"], true);
      expect(component.groupState(healing)).toBe("some");
    });

    // the plans of older versions have no value for the types added later: All skipped them
    it("shows every type with All, also those the plan has no value for", () => {
      presenter.filter = { abilities: { selfDefence: true, unused: false } };
      const component = create();

      component.setAllTypes(true);

      expect(ABILITY_TYPE_KEYS.every(k => presenter.filter.abilities[k] === true)).toBe(true);
      expect(presenter.filter.abilities.unused).toBe(false);
    });

    it("hides every type with None", () => {
      const component = create();

      component.setAllTypes(false);

      expect(ABILITY_TYPE_KEYS.some(k => presenter.filter.abilities[k])).toBe(false);
      expect(component.hidden).toBe(ABILITY_TYPE_KEYS.length);
    });
  });

  describe("boss attacks", () => {
    it("lists the tags and sources of the plan with Other", () => {
      presenter.addSource("Boss");
      const component = create();

      expect(component.tagChips.map(c => c.value)).toEqual(["Tank Buster", "AoE", "Share Damage", OTHER]);
      expect(component.sourceChips).toEqual([{ value: "Boss", on: true }, { value: OTHER, on: true }]);
      expect(component.showSources).toBe(true);
    });

    it("leaves the sources out of a plan that names none", () => {
      expect(create().showSources).toBe(false);
    });

    it("hides the attacks of a tag and brings them back", () => {
      const component = create();

      component.toggleTag("AoE");
      expect(presenter.filter.attacks!.tags).toEqual(["Tank Buster", "Share Damage", OTHER]);

      component.toggleTag("AoE");
      expect(presenter.filter.attacks!.tags).toEqual(["Tank Buster", "AoE", "Share Damage", OTHER]);
      expect(changes).toEqual(["boss", "boss"]);
    });

    it("hides the attacks of a source and of a damage type", () => {
      presenter.addSource("Boss");
      const component = create();

      component.toggleSource(OTHER);
      component.toggleDamageType("isPhysical");

      expect(presenter.filter.attacks!.sources).toEqual(["Boss"]);
      expect(presenter.filter.attacks!.isPhysical).toBe(false);
      expect(component.hidden).toBe(2);
    });

    // such a plan used to break the menu as soon as it was opened
    it("works for a plan saved before boss attacks could be filtered", () => {
      presenter.filter = { abilities: presenter.filter.abilities } as IFilter;
      const component = create();

      expect(component.hidden).toBe(0);
      expect(component.tagChips.every(c => c.on)).toBe(true);

      component.toggleTag("AoE");

      expect(presenter.filter.attacks!.tags).toEqual(["Tank Buster", "Share Damage", OTHER]);
      expect(presenter.filter.attacks!.isMagical).toBe(true);
    });

    it("shows everything again", () => {
      presenter.addSource("Boss");
      const component = create();
      component.setAllTypes(false);
      component.setAbilities(["unused"], false);
      component.toggleTag("AoE");
      component.toggleSource("Boss");
      component.toggleDamageType("isMagical");
      changes.length = 0;

      component.showAll();

      expect(component.hidden).toBe(0);
      expect(changes).toEqual([undefined]);
    });
  });

  describe("where FFLogs attacks are timed from", () => {
    it("is offered only for a plan with imported attacks", () => {
      attacks = [{ name: "Raidwide" }];
      const component = create();
      expect(component.showFflogsSource).toBe(false);

      attacks = [{ name: "Raidwide", fflogsAttackSource: "cast" }];
      expect(component.showFflogsSource).toBe(true);
    });

    it("is offered for a plan opened from a report", () => {
      const component = create();
      component.fromFFlogs = true;

      expect(component.showFflogsSource).toBe(true);
    });

    it("switches between the cast and the damage", () => {
      const component = create();
      expect(component.fflogsSource).toBe("damage");

      component.setFflogsSource("cast");

      expect(presenter.filter.attacks!.fflogsSource).toBe("cast");
      expect(presenter.fflogsSource).toBe(true);
      expect(changes).toEqual(["boss"]);

      component.setFflogsSource("cast");
      expect(changes).toEqual(["boss"]);
    });
  });

  describe("fight level", () => {
    it("sets the level and tells the page", () => {
      const component = create();

      component.setLevel(70);

      expect(presenter.fightLevel).toBe(70);
      expect(changes).toEqual(["level"]);
    });

    it("does nothing for the level the plan has", () => {
      const component = create();

      component.setLevel(100);

      expect(changes).toEqual([]);
    });

    it("moves with the arrow keys and stops at the ends", () => {
      const component = create();
      const group = document.createElement("div");
      const key = (name: string) => {
        const event = { key: name, preventDefault: jest.fn(), currentTarget: group } as unknown as KeyboardEvent;
        component.onLevelKey(event);
        return event;
      };

      expect(key("ArrowLeft").preventDefault).toHaveBeenCalled();
      expect(presenter.fightLevel).toBe(90);

      key("ArrowRight");
      key("ArrowRight");
      expect(presenter.fightLevel).toBe(100);

      expect(key("Tab").preventDefault).not.toHaveBeenCalled();
    });
  });

  describe("presets", () => {
    it("starts with the presets of this browser", () => {
      storage.setObject("presets", { Tanks: preset(), Healers: preset() });

      const component = create();

      expect(component.presets).toEqual(["Healers", "Tanks"]);
    });

    it("starts without presets when an older version kept them as a list", () => {
      storage.setObject("presets", [preset()]);

      expect(create().presets).toEqual([]);
    });

    // the id of the plan was shown as its preset, and could be attached to the plan
    it("has no chosen preset when none has the name the plan keeps", () => {
      storage.setObject("presets", { Tanks: preset() });
      const component = create();

      presenter.selectedPreset = "0f8fad5b-d9cb-469f-a165-70867728950e";
      expect(component.selected).toBeUndefined();

      presenter.selectedPreset = "Tanks";
      expect(component.selected).toBe("Tanks");
    });

    it("asks the page to apply the chosen preset, or to drop the choice", () => {
      const component = create();
      const chosen: (string | undefined)[] = [];
      component.presetChanged.subscribe(name => chosen.push(name));

      component.selectPreset("Tanks");
      component.selectPreset(null);

      expect(chosen).toEqual(["Tanks", undefined]);
    });

    it("saves how the plan looks as a new preset and chooses it", () => {
      const component = create();
      component.setAbilities(["enmity"], false);
      presenter.view.compactView = true;

      component.startNaming();
      component.newName = "  Raid night ";
      component.saveNew();

      const stored = storage.getObject<Record<string, IPresetTemplate>>("presets");
      expect(Object.keys(stored)).toEqual(["Raid night"]);
      expect(stored["Raid night"].filter.abilities.enmity).toBe(false);
      expect(stored["Raid night"].view.compactView).toBe(true);
      expect(component.selected).toBe("Raid night");
      expect(component.newName).toBeNull();
      expect(component.status).toEqual({ kind: "saved", name: "Raid night" });
      // the choice is kept with the plan
      expect(storage.getObject<{ name: string }>("presenter_fight").name).toBe("Raid night");
    });

    it("does not save without a name or under the name of another preset", () => {
      storage.setObject("presets", { Tanks: preset() });
      const component = create();

      component.startNaming();
      expect(component.nameError).toBe("required");
      component.saveNew();

      component.newName = "Tanks";
      expect(component.nameError).toBe("taken");
      component.saveNew();

      expect(component.newName).toBe("Tanks");
      expect(Object.keys(storage.getObject<object>("presets"))).toEqual(["Tanks"]);
    });

    it("forgets the name when naming is cancelled", () => {
      const component = create();
      component.startNaming();
      component.newName = "Half";

      component.cancelNaming();

      expect(component.newName).toBeNull();
      expect(storage.getObject("presets")).toBeFalsy();
    });

    it("updates the chosen preset with how the plan looks now", () => {
      storage.setObject("presets", { Tanks: preset(), Healers: preset() });
      const component = create();
      presenter.selectedPreset = "Tanks";
      component.toggleTag("AoE");

      component.updatePreset();

      const stored = storage.getObject<Record<string, IPresetTemplate>>("presets");
      expect(stored.Tanks.filter.attacks!.tags).not.toContain("AoE");
      expect(stored.Healers.filter.attacks!.tags).toContain("AoE");
      expect(component.status).toEqual({ kind: "updated", name: "Tanks" });
    });

    it("keeps a stored preset apart from the filter the plan goes on with", () => {
      const component = create();
      component.startNaming();
      component.newName = "Now";
      component.saveNew();

      component.setAbilities(["enmity"], false);

      expect(presenter.presets.Now.filter.abilities.enmity).toBe(true);
    });

    it("attaches the chosen preset to the plan", () => {
      storage.setObject("presets", { Tanks: preset() });
      const component = create();
      presenter.selectedPreset = "Tanks";
      const attached: { name: string; preset: IPresetTemplate }[] = [];
      component.attachPresetEvent.subscribe(a => attached.push(a));

      component.attachPreset();

      expect(attached.map(a => a.name)).toEqual(["Tanks"]);
      expect(attached[0].preset.filter).toEqual(presenter.filter);
      expect(component.status).toEqual({ kind: "attached", name: "Tanks" });
    });

    it("does not update or attach without a chosen preset", () => {
      const component = create();
      const attached: unknown[] = [];
      component.attachPresetEvent.subscribe(a => attached.push(a));

      component.updatePreset();
      component.attachPreset();

      expect(attached).toEqual([]);
      expect(component.status).toBeNull();
      expect(storage.getObject("presets")).toBeFalsy();
    });

    it("asks the page for the settings of the presets, and closes", () => {
      const component = create();
      const asked = jest.fn();
      component.managePresetsEvent.subscribe(asked);
      component.onOpenChange(true);

      component.managePresets();

      expect(asked).toHaveBeenCalledTimes(1);
      expect(component.open).toBe(false);
    });
  });

  describe("the panel", () => {
    it("starts clean each time it opens", () => {
      const component = create();
      component.startNaming();
      component.status = { kind: "saved", name: "Old" };

      component.onOpenChange(true);

      expect(component.open).toBe(true);
      expect(component.newName).toBeNull();
      expect(component.status).toBeNull();
    });

    it("closes on Escape, and gives the focus back to its button", () => {
      const component = create();
      const button = document.createElement("button");
      document.body.appendChild(button);
      component.trigger = new ElementRef(button);
      component.onOpenChange(true);

      component.onEscape();

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(button);
      button.remove();
    });

    it("gives the focus back to its button when it closes with the focus in it", () => {
      const component = create();
      const button = document.createElement("button");
      const panel = document.createElement("div");
      const row = document.createElement("button");
      panel.appendChild(row);
      document.body.append(button, panel);
      component.trigger = new ElementRef(button);
      component.panel = new ElementRef(panel);
      component.onOpenChange(true);
      row.focus();

      component.onOpenChange(false);

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(button);
      button.remove();
      panel.remove();
    });

    // a click on the timeline closes the panel: the keys that follow are for the timeline
    it("does not take the focus when a click on the page closes it", () => {
      const component = create();
      const button = document.createElement("button");
      document.body.appendChild(button);
      component.trigger = new ElementRef(button);
      component.onOpenChange(true);

      component.onOpenChange(false);

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(document.body);
      button.remove();
    });

    it("leaves the focus where a click outside the panel put it", () => {
      const component = create();
      const button = document.createElement("button");
      const elsewhere = document.createElement("input");
      document.body.append(button, elsewhere);
      component.trigger = new ElementRef(button);
      component.onOpenChange(true);
      elsewhere.focus();

      component.onOpenChange(false);

      expect(document.activeElement).toBe(elsewhere);
      button.remove();
      elsewhere.remove();
    });

    it("keeps open on the Escape that closes the list of presets", () => {
      jest.useFakeTimers();
      const component = create();
      component.onOpenChange(true);
      component.onPresetListOpen(true);

      // the list closes first, the key reaches the page after
      component.onPresetListOpen(false);
      component.onEscape();
      expect(component.open).toBe(true);

      jest.runAllTimers();
      component.onEscape();
      expect(component.open).toBe(false);
      jest.useRealTimers();
    });

    it("does nothing on Escape while it is closed", () => {
      const component = create();

      component.onEscape();

      expect(component.open).toBe(false);
    });
  });

  describe("on a view-only plan", () => {
    const draw = (viewOnly: boolean) => {
      presenter.presets = { Mine: preset() };
      storage.setObject("presets", presenter.presets);
      presenter.selectedPreset = "Mine";
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [FilterComponent],
        providers: [
          provideTranslateService(),
          provideNoopAnimations(),
          { provide: LocalStorageService, useValue: storage },
          { provide: VisStorageService, useValue: { presenter, holders: { bossAttacks: { getAll: () => [] }, jobs: { get: () => undefined, getAll: () => [] } } } },
          {
            provide: NzIconService,
            useValue: {
              getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")),
              changeAssetsSource: () => undefined,
            },
          },
        ],
      });
      const fixture = TestBed.createComponent(FilterComponent);
      fixture.componentRef.setInput("viewOnly", viewOnly);
      fixture.detectChanges();
      fixture.componentInstance.onOpenChange(true);
      fixture.detectChanges();
      const text = document.querySelector(".tp-panel.filter")!.textContent!;
      fixture.destroy();
      return text;
    };

    it("does not offer to attach a preset to the plan, and keeps the user's own controls", () => {
      expect(draw(false)).toContain("fightline.toolbar.filter.attachPreset");

      const text = draw(true);
      expect(text).not.toContain("fightline.toolbar.filter.attachPreset");
      for (const own of ["updatePreset", "newPreset", "managePresets", "fightLevel", "bossAttackTags", "showAll"]) {
        expect(text).toContain("fightline.toolbar.filter." + own);
      }
    });

    it("attaches nothing, and still chooses a preset", () => {
      const component = create();
      presenter.presets = { Mine: preset() };
      presenter.selectedPreset = "Mine";
      const attached = jest.fn();
      const chosen = jest.fn();
      component.attachPresetEvent.subscribe(attached);
      component.presetChanged.subscribe(chosen);
      component.viewOnly = true;

      component.attachPreset();
      component.selectPreset("Mine");

      expect(attached).not.toHaveBeenCalled();
      expect(component.status).toBeNull();
      expect(chosen).toHaveBeenCalledWith("Mine");
    });
  });
});
