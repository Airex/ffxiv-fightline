import { ElementRef } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { IJob, SupportedLanguages } from "../../../core/Models";
import { IGameService } from "../../../services/game.service-interface";
import { gameServiceToken } from "../../../services/game.service-provider";
import en from "../../../assets/i18n/lang_en.json";
import { FFXIVJobRegistryService } from "../../../services/jobregistry-ffxiv.service";
import { VisStorageService } from "../../../services/VisStorageService";
import { LocalStorageService } from "../../../services/LocalStorageService";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { createMember, createParty, loadParties, saveParties } from "../../../core/Parties";
import { AddJobComponent } from "./addJob.component";

describe("AddJobComponent", () => {
  const registry = new FFXIVJobRegistryService();
  let presenter: { language: SupportedLanguages };
  /** The jobs of the plan, as the page keeps them. */
  let plan: { id: string; index: number; job: IJob; actorName?: string; stats?: object }[];
  let storage: LocalStorageService;
  /** Translations as their keys and values, to see which text was told. */
  const translate = { instant: (key: string, values?: object) => key + (values ? " " + JSON.stringify(values) : "") } as unknown as TranslateService;
  let added: string[];
  let panel: HTMLElement;

  const inPlan = (name: string, index: number) => ({ id: "j" + index, index, job: registry.getJob(name) });

  const create = (addsToPlan = true) => {
    const component = new AddJobComponent(
      { presenter, holders: { jobs: { getAll: () => plan } } } as unknown as VisStorageService,
      { jobRegistry: registry } as unknown as IGameService,
      storage,
      translate);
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

  /** The tile of a job or a role slot. */
  const tile = (component: AddJobComponent, name: string) => component.columns.flatMap(c => c.jobs).find(j => j.name === name)!;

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
    localStorage.clear();
    storage = new LocalStorageService();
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
      expect(component.columns.flatMap(c => c.jobs).filter(j => !j.slot)).toHaveLength(21);
    });

    it("come after the slots of their role: one for each, two for the healers", () => {
      const component = create();
      component.onOpenChange(true);

      expect(component.columns.map(c => c.jobs.filter(j => j.slot).map(j => j.name))).toEqual([
        ["Tank"], ["Pure healer", "Barrier healer"], ["Melee"], ["Ranged"], ["Caster"],
      ]);
      component.columns.forEach(c => {
        const slots = c.jobs.filter(j => j.slot).length;
        expect(c.jobs.slice(0, slots).every(j => j.slot)).toBe(true);
      });
    });

    // the popup showed the abbreviations only, the same in every language
    it("have their names in the language the site is in when the panel opens", () => {
      const component = create();
      component.onOpenChange(true);
      expect(tile(component, "WAR")).toMatchObject({ name: "WAR", abbr: "WAR", fullName: "Warrior" });

      component.onOpenChange(false);
      presenter.language = SupportedLanguages.de;
      component.onOpenChange(true);

      expect(tile(component, "WAR")).toMatchObject({ name: "WAR", abbr: "KRG", fullName: "Krieger" });
    });
  });

  describe("adding", () => {
    it("tells the page the job and stays open for the next one", () => {
      const component = opened();
      const [war, pld] = [tile(component, "WAR"), tile(component, "PLD")];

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

      component.add(tile(component, "AST"));

      expect(component.party.map(m => m.name)).toEqual(["WAR", "WAR", "WHM", "AST"]);
      expect(component.counts.AST).toBe(1);
    });

    it("adds a role slot by its name, more than once", () => {
      const component = opened();

      component.add(tile(component, "Tank"));
      component.add(tile(component, "Tank"));

      expect(added).toEqual(["Tank", "Tank"]);
      expect(component.counts).toEqual({ Tank: 2 });
      expect(component.party.map(m => m.icon)).toEqual(Array(2).fill("/assets/images/slots/tank.svg"));
    });

    it("knows which job of the plan the last click made", () => {
      plan = [inPlan("WAR", 100)];
      const component = opened();

      component.add(tile(component, "WAR"));

      expect(component.lastAdded).toMatchObject({ name: "WAR", fullName: "Warrior" });
      expect(component.lastId).toBe("j200");
    });

    it("has no such job when the page did not add one", () => {
      const component = create(false);
      component.onOpenChange(true);

      component.add(tile(component, "WAR"));

      expect(component.lastAdded).toMatchObject({ name: "WAR" });
      expect(component.lastId).toBeNull();
    });

    it("forgets the last job when it opens again", () => {
      const component = opened();
      component.add(tile(component, "WAR"));

      component.onOpenChange(false);
      component.onOpenChange(true);

      expect(component.lastAdded).toBeNull();
    });
  });

  describe("the keyboard", () => {
    it("goes to the first slot on an arrow key, then moves between the slots and the jobs", () => {
      const component = opened();

      expect(press(component, "ArrowDown").preventDefault).toHaveBeenCalled();
      expect(focused()).toBe("Tank");

      press(component, "ArrowDown");
      expect(focused()).toBe("WAR");

      press(component, "ArrowRight");
      expect(focused()).toBe("Barrier healer");

      press(component, "ArrowDown");
      expect(focused()).toBe("AST");
    });

    it("stays where it is at an end, and leaves the key to the page", () => {
      const component = opened();
      press(component, "ArrowDown");

      const event = press(component, "ArrowUp");

      expect(focused()).toBe("Tank");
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

      component.add(tile(component, "WAR"));
      press(component, "h");

      // "h" alone, not "wh" for the White Mage: only the healer slots have a word that starts with it
      expect(focused()).toBe("Pure healer");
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

  describe("parties", () => {
    const withParty = () => {
      const party = createParty("Static", [createMember("Ann", "WHM", { hp: 90000 }), createMember("Bob", "WAR")]);
      saveParties(storage, { version: 1, parties: [party] });
      return party;
    };

    it("loads the parties when it opens", () => {
      const party = withParty();
      const component = create();
      component.onOpenChange(true);

      expect(component.currentParty?.id).toBe(party.id);
      expect(component.roster.map(t => [t.member.name, t.job?.name, t.inPlan])).toEqual([["Ann", "WHM", false], ["Bob", "WAR", false]]);
    });

    it("adds the members the plan does not have, with their names and stats", () => {
      withParty();
      plan = [{ ...inPlan("WHM", 100), actorName: "ann" }];
      const component = create();
      component.onOpenChange(true);
      const emitted: unknown[] = [];
      component.addMembers.subscribe(jobs => emitted.push(jobs));

      expect(component.roster.map(t => t.inPlan)).toEqual([true, false]);
      component.addParty();

      expect(emitted).toEqual([[{ name: "WAR", actorName: "Bob", stats: undefined }]]);
    });

    it("adds one member the plan does not have", () => {
      withParty();
      plan = [];
      const component = create();
      component.onOpenChange(true);
      const emitted: unknown[] = [];
      component.addMembers.subscribe(jobs => emitted.push(jobs));

      component.toggleMember(component.roster[0]);

      expect(emitted).toEqual([[{ name: "WHM", actorName: "Ann", stats: { hp: 90000 } }]]);
    });

    it("removes a member the plan has, with every job of theirs, when clicked again", () => {
      withParty();
      plan = [
        { ...inPlan("WHM", 100), actorName: "Ann" },
        { ...inPlan("WAR", 200), actorName: "Bob" },
        { ...inPlan("SCH", 300), actorName: "ann" },
      ];
      const component = create();
      component.onOpenChange(true);
      const added: unknown[] = [];
      const removed: string[][] = [];
      component.addMembers.subscribe(jobs => added.push(jobs));
      component.removeJobs.subscribe(ids => removed.push(ids));

      component.toggleMember(component.roster[0]);

      expect(added).toEqual([]);
      expect(removed).toEqual([["j100", "j300"]]);
      expect(component.partyStatus).toBe('fightline.toolbar.addjob.party.removed {"name":"Ann"}');
    });

    it("saves the plan's jobs as a new party with a name no party has", () => {
      withParty();
      plan = [{ ...inPlan("SCH", 100), actorName: "Cid", stats: { hp: 70000 } }];
      const component = create();
      component.onOpenChange(true);

      component.startSaveParty();
      expect(component.newPartyName).toBe("fightline.toolbar.addjob.party.defaultName");
      component.newPartyName = " Alt ";
      component.saveParty();

      const stored = loadParties(storage);
      expect(stored.parties.map(p => p.name)).toEqual(["Static", "Alt"]);
      expect(stored.selected).toBe(stored.parties[1].id);
      expect(stored.parties[1].members[0]).toMatchObject({ name: "Cid", mainJob: "SCH", jobs: { SCH: { stats: { hp: 70000 }, source: "plan" } } });
      expect(component.newPartyName).toBeNull();
    });

    it("leaves the role slots out of a saved party, and saves none with slots only", () => {
      const party = withParty();
      plan = [{ ...inPlan("Tank", 100), actorName: "Eve", stats: {} }, { ...inPlan("SCH", 200), actorName: "Cid", stats: {} }];
      const component = create();
      component.onOpenChange(true);

      expect(component.partyJobs.map(j => j.job)).toEqual(["SCH"]);
      component.startSaveParty();
      component.newPartyName = "Alt";
      component.saveParty();
      expect(loadParties(storage).parties[1].members.map(m => m.name)).toEqual(["Cid"]);

      component.selectParty(loadParties(storage).parties[0]);
      component.updateParty();
      expect(loadParties(storage).parties[0].members.map(m => m.name)).toEqual(["Ann", "Bob", "Cid"]);

      const before = loadParties(storage);
      plan = [{ ...inPlan("Tank", 100), actorName: "Ann", stats: {} }];
      expect(component.partyJobs).toEqual([]);
      component.newPartyName = "Slots";
      component.saveParty();
      component.updateParty();
      expect(loadParties(storage)).toEqual(before);
      // a member in the plan as a slot is in the plan all the same
      component.selectParty(before.parties.find(p => p.id === party.id)!);
      expect(component.roster.map(t => [t.member.name, t.inPlan])).toEqual([["Ann", true], ["Bob", false], ["Cid", false]]);
    });

    it("updates the party from the plan and says what changed", () => {
      withParty();
      plan = [{ ...inPlan("WHM", 100), actorName: "Ann", stats: { hp: 95000 } }, { ...inPlan("DRG", 200), actorName: "Cid", stats: {} }];
      const component = create();
      component.onOpenChange(true);

      component.updateParty();

      const members = loadParties(storage).parties[0].members;
      expect(members.find(m => m.name === "Ann").jobs.WHM.stats.hp).toBe(95000);
      expect(members.map(m => m.name)).toEqual(["Ann", "Bob", "Cid"]);
      expect(component.partyStatus).toContain('"updated":1');
      expect(component.partyStatus).toContain('"added":1');
    });

    it("remembers the party chosen", () => {
      withParty();
      const other = createParty("Alt", [createMember("Eve", "SGE")]);
      saveParties(storage, { version: 1, parties: [...loadParties(storage).parties, other] });
      const component = create();
      component.onOpenChange(true);

      component.selectParty(other);

      expect(loadParties(storage).selected).toBe(other.id);
    });

    it("leaves letters typed in a name to the name", () => {
      const component = opened();
      const input = document.createElement("input");
      panel.appendChild(input);
      input.focus();

      const event = press(component, "w");

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(input);
    });
  });

  describe("the panel as it is drawn", () => {
    let fixture: ComponentFixture<AddJobComponent>;
    const render = () => {
      TestBed.configureTestingModule({
        imports: [AddJobComponent],
        providers: [
          provideTranslateService(),
          provideNoopAnimations(),
          { provide: VisStorageService, useValue: { presenter, holders: { jobs: { getAll: () => plan } } } },
          { provide: gameServiceToken, useValue: { jobRegistry: registry } },
          { provide: LocalStorageService, useValue: storage },
          {
            provide: NzIconService,
            useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: () => undefined },
          },
        ],
      });
      const translations = TestBed.inject(TranslateService);
      translations.setTranslation("en", en);
      translations.use("en");
      fixture = TestBed.createComponent(AddJobComponent);
      fixture.componentInstance.onOpenChange(true);
      fixture.detectChanges();
      return document.querySelector<HTMLElement>(".addjob");
    };
    afterEach(() => fixture?.destroy());

    it("tells a slot from a job, and what it is for", () => {
      const drawn = render();
      const tank = drawn.querySelector('[data-job="Tank"]');
      const healer = drawn.querySelector('[data-job="Pure healer"]');

      expect(tank.classList.contains("slot")).toBe(true);
      expect(tank.getAttribute("aria-label")).toBe("Add Any tank");
      expect(tank.getAttribute("title")).toContain("Role slot");
      expect([tank.querySelector(".job-abbr").textContent, tank.querySelector(".job-name").textContent]).toEqual(["Tank", "Any tank"]);
      // its two names are the same: once is enough
      expect([healer.querySelector(".job-abbr").textContent, healer.querySelector(".job-name")]).toEqual(["Pure healer", null]);
      const war = drawn.querySelector('[data-job="WAR"]');
      expect([war.classList.contains("slot"), war.getAttribute("title")]).toEqual([false, null]);
    });

    const saves = (drawn: HTMLElement) => [...drawn.querySelectorAll<HTMLButtonElement>(".parties-head .tp-link")].slice(0, 2).map(b => b.disabled);

    it("offers to save a party only with a job in the plan that is no slot", () => {
      saveParties(storage, { version: 1, parties: [createParty("Static", [createMember("Ann", "WHM")])] });
      plan = [inPlan("Tank", 100)];
      expect(saves(render())).toEqual([true, true]);
    });

    it("offers it with a slot and a job", () => {
      saveParties(storage, { version: 1, parties: [createParty("Static", [createMember("Ann", "WHM")])] });
      plan = [inPlan("Tank", 100), inPlan("WAR", 200)];
      expect(saves(render())).toEqual([false, false]);
    });
  });
});
