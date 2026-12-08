import { ElementRef } from "@angular/core";
import { IJob, SupportedLanguages } from "../../../core/Models";
import { IGameService } from "../../../services/game.service-interface";
import { FFXIVJobRegistryService } from "../../../services/jobregistry-ffxiv.service";
import { VisStorageService } from "../../../services/VisStorageService";
import { AddJobComponent } from "./addJob.component";

describe("AddJobComponent", () => {
  const registry = new FFXIVJobRegistryService();
  let presenter: { language: SupportedLanguages };
  /** The jobs of the plan, as the page keeps them. */
  let plan: { id: string; index: number; job: IJob }[];
  let added: string[];
  let panel: HTMLElement;

  const inPlan = (name: string, index: number) => ({ id: "j" + index, index, job: registry.getJob(name) });

  const create = (addsToPlan = true) => {
    const component = new AddJobComponent(
      { presenter, holders: { jobs: { getAll: () => plan } } } as unknown as VisStorageService,
      { jobRegistry: registry } as unknown as IGameService);
    // the page adds the job to the plan as soon as it is told
    component.added.subscribe(name => {
      added.push(name);
      if (addsToPlan) {
        const index = Math.max(0, ...plan.map(j => j.index)) + 100;
        plan = [...plan, inPlan(name, index)];
      }
    });
    return component;
  };

  /** The component with its panel open and drawn: a button for each job. */
  const opened = () => {
    const component = create();
    component.onOpenChange(true);
    panel = document.createElement("div");
    component.columns.forEach(c => c.jobs.forEach(j => {
      const button = document.createElement("button");
      button.setAttribute("data-job", j.name);
      panel.appendChild(button);
    }));
    document.body.appendChild(panel);
    component.panel = new ElementRef(panel);
    return component;
  };

  const press = (component: AddJobComponent, key: string, init: Partial<KeyboardEvent> = {}) => {
    const event = { key, target: document.activeElement, preventDefault: jest.fn(), ...init } as unknown as KeyboardEvent;
    component.onKey(event);
    return event;
  };

  const focused = () => document.activeElement?.getAttribute("data-job") || null;

  beforeEach(() => {
    presenter = { language: SupportedLanguages.en };
    plan = [];
    added = [];
  });

  afterEach(() => {
    panel?.remove();
    jest.useRealTimers();
  });

  describe("the jobs", () => {
    it("are listed by role when the panel opens", () => {
      const component = create();
      expect(component.columns).toEqual([]);

      component.onOpenChange(true);

      expect(component.open).toBe(true);
      expect(component.columns.map(c => c.id)).toEqual(["tank", "healer", "melee", "ranged", "caster"]);
      expect(component.columns.flatMap(c => c.jobs)).toHaveLength(21);
    });

    // the popup showed the abbreviations only, the same in every language
    it("have their names in the language the site is in when the panel opens", () => {
      const component = create();
      component.onOpenChange(true);
      expect(component.columns[0].jobs[0]).toMatchObject({ name: "WAR", abbr: "WAR", fullName: "Warrior" });

      component.onOpenChange(false);
      presenter.language = SupportedLanguages.de;
      component.onOpenChange(true);

      expect(component.columns[0].jobs[0]).toMatchObject({ name: "WAR", abbr: "KRG", fullName: "Krieger" });
    });
  });

  describe("adding", () => {
    it("tells the page the job and stays open for the next one", () => {
      const component = opened();
      const [war, pld] = component.columns[0].jobs;

      component.add(war);
      component.add(pld);
      component.add(war);

      expect(added).toEqual(["WAR", "PLD", "WAR"]);
      expect(component.open).toBe(true);
    });

    it("shows the plan's jobs in the order of their rows, and how many of each there are", () => {
      plan = [inPlan("WHM", 300), inPlan("WAR", 100), inPlan("WAR", 200)];
      const component = opened();

      expect(component.party.map(m => m.name)).toEqual(["WAR", "WAR", "WHM"]);
      expect(component.party.map(m => m.id)).toEqual(["j100", "j200", "j300"]);
      expect(component.counts).toEqual({ WAR: 2, WHM: 1 });

      component.add(component.columns[1].jobs[0]);

      expect(component.party.map(m => m.name)).toEqual(["WAR", "WAR", "WHM", "AST"]);
      expect(component.counts.AST).toBe(1);
    });

    it("knows which job of the plan the last click made", () => {
      plan = [inPlan("WAR", 100)];
      const component = opened();

      component.add(component.columns[0].jobs[0]);

      expect(component.lastAdded).toMatchObject({ name: "WAR", fullName: "Warrior" });
      expect(component.lastId).toBe("j200");
    });

    it("has no such job when the page did not add one", () => {
      const component = create(false);
      component.onOpenChange(true);

      component.add(component.columns[0].jobs[0]);

      expect(component.lastAdded).toMatchObject({ name: "WAR" });
      expect(component.lastId).toBeNull();
    });

    it("forgets the last job when it opens again", () => {
      const component = opened();
      component.add(component.columns[0].jobs[0]);

      component.onOpenChange(false);
      component.onOpenChange(true);

      expect(component.lastAdded).toBeNull();
    });
  });

  describe("the keyboard", () => {
    it("goes to the first job on an arrow key, then moves between the jobs", () => {
      const component = opened();

      expect(press(component, "ArrowDown").preventDefault).toHaveBeenCalled();
      expect(focused()).toBe("WAR");

      press(component, "ArrowDown");
      expect(focused()).toBe("PLD");

      press(component, "ArrowRight");
      expect(focused()).toBe("SCH");

      press(component, "ArrowUp");
      expect(focused()).toBe("AST");
    });

    it("stays where it is at an end, and leaves the key to the page", () => {
      const component = opened();
      press(component, "ArrowDown");

      const event = press(component, "ArrowUp");

      expect(focused()).toBe("WAR");
      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it("goes to the job whose name is typed", () => {
      const component = opened();

      press(component, "w");
      expect(focused()).toBe("WAR");

      press(component, "h");
      expect(focused()).toBe("WHM");
    });

    it("starts a new name after a pause", () => {
      jest.useFakeTimers();
      const component = opened();
      press(component, "w");

      jest.advanceTimersByTime(1000);
      press(component, "s");

      expect(focused()).toBe("SCH");
    });

    it("starts a new name with a letter that fits no job", () => {
      const component = opened();
      press(component, "w");

      // no job starts with "wp"
      press(component, "p");

      expect(focused()).toBe("PLD");
    });

    it("starts a new name after a job is added", () => {
      const component = opened();
      press(component, "w");

      component.add(component.columns[0].jobs[0]);
      press(component, "h");

      // "h" alone, not "wh": no job starts with it, so the focus stays
      expect(focused()).toBe("WAR");
    });

    it("leaves shortcuts and Space alone", () => {
      const component = opened();

      press(component, "w", { ctrlKey: true });
      expect(focused()).toBeNull();

      press(component, "w");
      press(component, " ");
      press(component, "h");
      expect(focused()).toBe("WHM");
    });
  });

  describe("the panel", () => {
    it("closes on Escape, and gives the focus back to its button", () => {
      const component = opened();
      const button = document.createElement("button");
      document.body.appendChild(button);
      component.trigger = new ElementRef(button);

      component.onEscape();

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(button);
      button.remove();
    });

    it("gives the focus back to its button when it closes with the focus in it", () => {
      const component = opened();
      const button = document.createElement("button");
      document.body.appendChild(button);
      component.trigger = new ElementRef(button);
      press(component, "ArrowDown");

      component.onOpenChange(false);

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(button);
      button.remove();
    });

    // a click on the timeline closes the panel: the keys that follow are for the timeline
    it("does not take the focus when a click on the page closes it", () => {
      const component = opened();
      const button = document.createElement("button");
      document.body.appendChild(button);
      component.trigger = new ElementRef(button);

      component.onOpenChange(false);

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(document.body);
      button.remove();
    });

    it("does nothing on Escape while it is closed", () => {
      const component = create();

      component.onEscape();

      expect(component.open).toBe(false);
    });
  });
});
