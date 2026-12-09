import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { VisTimelineService } from "ngx-vis";
import { NEVER, Observable, of, Subject, throwError } from "rxjs";
import { Zone } from "../../core/FFLogs";
import { IBoss, IBossSearchEntry } from "../../core/Models";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { IFightService } from "../../services/fight/fight.service-interface";
import { IGameService } from "../../services/game.service-interface";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { BossTemplatesData, BossTemplatesDialogComponent } from "./bossTemplatesDialog.component";

type Entry = IBossSearchEntry;

describe("BossTemplatesDialogComponent", () => {
  const zones = [
    { id: 62, name: "Arcadion (Savage)", brackets: { min: 6 }, encounters: [{ id: 93, name: "Black Cat" }, { id: 94, name: "Honey B. Lovely" }] },
    { id: 58, name: "Trials (Extreme)", brackets: { min: 6 }, encounters: [{ id: 1071, name: "Valigarmanda" }] },
  ] as unknown as Zone[];

  const templateData = JSON.stringify({
    attacks: [{ id: "1", ability: { name: "Raidwide", offset: "00:10", type: 2 } }],
    downTimes: [{ id: "d", start: "01:00", end: "01:30", color: "red" }],
  });
  const boss = (b: Partial<IBoss> = {}): IBoss =>
    ({ id: "t1", name: "Clean kill", userName: "Alice", data: templateData, isPrivate: false, ref: 93, game: "ffxiv", ...b });
  const entry = (e: Partial<Entry> = {}): Entry => ({ id: "t1", name: "Clean kill", owner: "Bob", ...e });

  let dialogRef: { destroy: jest.Mock };
  let dataService: { getZones: jest.Mock };
  let fightService: { getBosses: jest.Mock; getBoss: jest.Mock; removeBosses: jest.Mock };
  let vis: { createWithItems: jest.Mock; fit: jest.Mock; destroy: jest.Mock };
  let dispatcher: DispatcherService<DispatcherPayloads>;
  let auth: { authenticated: boolean; username: string | undefined };
  let notification: { success: jest.Mock; error: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let loads: DispatcherPayloads["bossTemplatesLoad"][];
  let saves: DispatcherPayloads["bossTemplateSave"][];
  let savesAsNew: DispatcherPayloads["bossTemplateSaveAsNew"][];

  const open = (data: BossTemplatesData = { needSave: false }) => {
    const dialog = new BossTemplatesDialogComponent(
      dialogRef as unknown as NzModalRef,
      { dataService } as unknown as IGameService,
      fightService as unknown as IFightService,
      vis as unknown as VisTimelineService,
      dispatcher,
      auth as unknown as IAuthenticationService,
      notification as unknown as ScreenNotificationsService,
      { instant: (key: string) => key } as unknown as TranslateService,
      cdr as unknown as ChangeDetectorRef,
      data);
    dialog.timeline = new ElementRef(document.createElement("div"));
    dialog.ngOnInit();
    return dialog;
  };

  /** The items the preview timeline was given: the data set the dialog made it with. */
  const timelineItems = () => (vis.createWithItems.mock.calls[0][2] as { length: number }).length;

  const openEncounter = (dialog: BossTemplatesDialogComponent, id: number) => {
    const zone = dialog.zones.find(z => z.encounters.some(e => e.id === id))!;
    dialog.selectEncounter(zone, zone.encounters.find(e => e.id === id)!);
  };

  const signIn = (username: string) => {
    auth.authenticated = true;
    auth.username = username;
  };

  beforeEach(() => {
    dialogRef = { destroy: jest.fn() };
    dataService = { getZones: jest.fn().mockReturnValue(of(zones)) };
    fightService = {
      getBosses: jest.fn().mockReturnValue(of([entry()])),
      getBoss: jest.fn().mockImplementation((id: string) => of(boss({ id }))),
      removeBosses: jest.fn().mockReturnValue(of(null)),
    };
    vis = { createWithItems: jest.fn(), fit: jest.fn(), destroy: jest.fn() };
    dispatcher = new DispatcherService<DispatcherPayloads>();
    auth = { authenticated: false, username: undefined };
    notification = { success: jest.fn(), error: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    loads = [];
    saves = [];
    savesAsNew = [];
    dispatcher.on("bossTemplatesLoad").subscribe(p => loads.push(p));
    dispatcher.on("bossTemplateSave").subscribe(p => saves.push(p));
    dispatcher.on("bossTemplateSaveAsNew").subscribe(p => savesAsNew.push(p));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  // The ng-zorro modal container is OnPush: without this a later answer is not drawn until a click.
  describe("redrawing when the server answers", () => {
    it("marks the view when the zones, the templates and the preview arrive", () => {
      const zonesAnswer = new Subject<Zone[]>();
      const templatesAnswer = new Subject<Entry[]>();
      const previewAnswer = new Subject<IBoss>();
      dataService.getZones.mockReturnValue(zonesAnswer);
      fightService.getBosses.mockReturnValue(templatesAnswer);
      fightService.getBoss.mockReturnValue(previewAnswer);
      const dialog = open();
      expect(cdr.markForCheck).not.toHaveBeenCalled();

      zonesAnswer.next(zones);
      expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

      openEncounter(dialog, 93);
      templatesAnswer.next([entry()]);
      expect(cdr.markForCheck).toHaveBeenCalledTimes(2);

      previewAnswer.next(boss());
      expect(cdr.markForCheck).toHaveBeenCalledTimes(3);
      expect(dialog.previewState).toBe("loaded");
    });

    it("marks the view when a request fails", () => {
      dataService.getZones.mockReturnValue(throwError(() => new Error("down")));
      open();
      expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
    });

    it("marks the view when a delete is answered and when a load fails", () => {
      const dialog = open();
      openEncounter(dialog, 93);
      signIn("Bob");
      cdr.markForCheck.mockClear();

      dialog.remove(dialog.templates[0]);
      expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

      openEncounter(dialog, 94);
      dialog.load();
      cdr.markForCheck.mockClear();
      loads[0].failed!();
      expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
    });
  });

  describe("zones and bosses", () => {
    it("lists the zones newest first, with the newest opened, and waits for a boss to be chosen", () => {
      const dialog = open();

      expect(dialog.zonesState).toBe("loaded");
      expect(dialog.zones.map(z => z.id)).toEqual([62, 58]);
      expect(dialog.isOpen(dialog.zones[0])).toBe(true);
      expect(dialog.isOpen(dialog.zones[1])).toBe(false);
      expect(dialog.encounter).toBeNull();
      expect(dialog.listState).toBe("none");
      expect(fightService.getBosses).not.toHaveBeenCalled();
    });

    it("opens and closes a zone", () => {
      const dialog = open();

      dialog.toggleZone(dialog.zones[1]);
      expect(dialog.isOpen(dialog.zones[1])).toBe(true);

      dialog.toggleZone(dialog.zones[1]);
      expect(dialog.isOpen(dialog.zones[1])).toBe(false);
    });

    it("shows what a search finds opened, and everything again when the search is cleared", () => {
      const dialog = open();

      dialog.onBossQuery("vali");
      expect(dialog.zones.map(z => z.id)).toEqual([58]);
      expect(dialog.isOpen(dialog.zones[0])).toBe(true);

      dialog.clearBossQuery();
      expect(dialog.bossQuery).toBe("");
      expect(dialog.zones.length).toBe(2);
      expect(dialog.isOpen(dialog.zones[1])).toBe(false);
    });

    // the pane used to stay empty, with a message that was gone after two seconds
    it("says when the zones cannot be loaded, and tries again", () => {
      dataService.getZones.mockReturnValueOnce(throwError(() => new Error("503")));
      const dialog = open();
      expect(dialog.zonesState).toBe("error");

      dialog.loadZones();

      expect(dialog.zonesState).toBe("loaded");
      expect(dialog.zones.length).toBe(2);
    });
  });

  describe("templates of a boss", () => {
    it("lists the templates of the chosen boss and shows the first one", () => {
      fightService.getBosses.mockReturnValue(of([entry({ id: "t1" }), entry({ id: "t2", name: "Week one" })]));
      const dialog = open();

      openEncounter(dialog, 94);

      expect(fightService.getBosses).toHaveBeenCalledWith(94, "", false);
      expect(dialog.zone!.id).toBe(62);
      expect(dialog.listState).toBe("loaded");
      expect(dialog.templateCount).toBe(2);
      expect(dialog.selected!.id).toBe("t1");
      expect(fightService.getBoss).toHaveBeenCalledWith("t1");
      expect(dialog.previewState).toBe("loaded");
      expect(dialog.preview).toEqual(expect.objectContaining({ attacks: 1, phases: 1, lastAttack: "00:10" }));
      expect(timelineItems()).toBe(2);
      expect(vis.fit).toHaveBeenCalled();
    });

    it("says when a boss has no templates", () => {
      fightService.getBosses.mockReturnValue(of([]));
      const dialog = open();

      openEncounter(dialog, 93);

      expect(dialog.listState).toBe("loaded");
      expect(dialog.templateCount).toBe(0);
      expect(dialog.selected).toBeNull();
      expect(dialog.canLoad).toBe(false);
    });

    it("says when the templates cannot be loaded, and tries again", () => {
      fightService.getBosses.mockReturnValueOnce(throwError(() => new Error("500")));
      const dialog = open();
      openEncounter(dialog, 93);
      expect(dialog.listState).toBe("error");

      dialog.loadTemplates();

      expect(dialog.listState).toBe("loaded");
      expect(dialog.templateCount).toBe(1);
    });

    // the templates of the boss chosen before used to stay listed under the new one
    it("shows the templates of the boss chosen last, whichever answer comes first", () => {
      const first = new Subject<Entry[]>();
      fightService.getBosses.mockReturnValueOnce(first).mockReturnValueOnce(of([entry({ id: "second" })]));
      const dialog = open();

      openEncounter(dialog, 93);
      openEncounter(dialog, 94);
      first.next([entry({ id: "first" })]);

      expect(dialog.encounter!.id).toBe(94);
      expect(dialog.templates.map(t => t.id)).toEqual(["second"]);
      expect(dialog.selected!.id).toBe("second");
    });

    it("forgets the templates, the selection and the search of the boss before", () => {
      const dialog = open();
      openEncounter(dialog, 93);
      dialog.onTemplateQuery("clean");
      fightService.getBosses.mockReturnValue(NEVER);

      openEncounter(dialog, 94);

      expect(dialog.listState).toBe("loading");
      expect(dialog.templates).toEqual([]);
      expect(dialog.templateQuery).toBe("");
      expect(dialog.selected).toBeNull();
      expect(dialog.canLoad).toBe(false);
      expect(timelineItems()).toBe(0);
    });

    it("does not load the templates again for the boss that is open", () => {
      const dialog = open();

      openEncounter(dialog, 93);
      openEncounter(dialog, 93);

      expect(fightService.getBosses).toHaveBeenCalledTimes(1);
    });

    // clearing the search used to leave the list filtered
    it("narrows the list with the search and brings it back when the search is cleared", () => {
      fightService.getBosses.mockReturnValue(of([entry({ id: "t1" }), entry({ id: "t2", name: "Week one", owner: "Carol" })]));
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.onTemplateQuery("week");
      expect(dialog.templates.map(t => t.id)).toEqual(["t2"]);
      expect(dialog.templateCount).toBe(2);

      dialog.onTemplateQuery("");
      expect(dialog.templates.length).toBe(2);
    });
  });

  describe("the preview", () => {
    const twoTemplates = () => fightService.getBosses.mockReturnValue(of([entry({ id: "t1" }), entry({ id: "t2" })]));

    // the answer that came last used to win, whichever template was selected
    it("shows the template selected last, whichever answer comes first", () => {
      twoTemplates();
      const first = new Subject<IBoss>();
      fightService.getBoss.mockReturnValueOnce(first).mockReturnValueOnce(of(boss({ id: "t2", data: JSON.stringify({ attacks: [] , downTimes: [{ start: "00:00", end: "00:05" }] }) })));
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.select(dialog.templates[1]);
      first.next(boss({ id: "t1" }));
      dialog.load();

      expect(dialog.selected!.id).toBe("t2");
      expect(timelineItems()).toBe(1);
      expect(loads[0].boss.id).toBe("t2");
    });

    it("does not load a template again that is shown", () => {
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.select(dialog.templates[0]);

      expect(fightService.getBoss).toHaveBeenCalledTimes(1);
    });

    it("says when a template cannot be loaded, and tries again", () => {
      fightService.getBoss.mockReturnValueOnce(throwError(() => new Error("404")));
      const dialog = open();
      openEncounter(dialog, 93);
      expect(dialog.previewState).toBe("error");
      expect(dialog.canLoad).toBe(false);

      dialog.loadPreview();

      expect(dialog.previewState).toBe("loaded");
      expect(dialog.canLoad).toBe(true);
    });

    // a template with broken data used to leave an empty preview and could still be loaded into the plan
    it("does not offer a template whose data cannot be read", () => {
      fightService.getBoss.mockReturnValue(of(boss({ data: "{broken" })));
      const dialog = open();

      openEncounter(dialog, 93);

      expect(dialog.previewState).toBe("error");
      expect(dialog.canLoad).toBe(false);
      expect(timelineItems()).toBe(0);
    });

    it("does not offer a template with nothing in it", () => {
      fightService.getBoss.mockReturnValue(of(boss({ data: JSON.stringify({ attacks: [], downTimes: [] }) })));
      const dialog = open();

      openEncounter(dialog, 93);

      expect(dialog.previewState).toBe("empty");
      expect(dialog.canLoad).toBe(false);
    });
  });

  describe("Load", () => {
    it("hands over the template that is shown, without asking the server for it again", () => {
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.load();

      expect(fightService.getBoss).toHaveBeenCalledTimes(1);
      expect(loads.length).toBe(1);
      expect(loads[0].boss).toEqual(boss({ id: "t1" }));
      expect(loads[0].encounter).toBe(93);

      loads[0].close();
      expect(dialogRef.destroy).toHaveBeenCalled();
    });

    // a plan aligns the template with its FFLogs pull by rewriting the data it was given
    it("hands over a copy, so the preview keeps its own", () => {
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.load();
      loads[0].boss.data = "changed";
      loads[0].failed!();
      dialog.load();

      expect(loads[1].boss.data).toBe(templateData);
    });

    // a second click used to load the template a second time
    it("loads once however often it is clicked, and again after the load failed", () => {
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.load();
      dialog.load();
      expect(loads.length).toBe(1);
      expect(dialog.loading).toBe(true);

      loads[0].failed!();
      expect(dialog.loading).toBe(false);
      dialog.load();
      expect(loads.length).toBe(2);
    });

    it("does nothing while no template is shown", () => {
      fightService.getBoss.mockReturnValue(NEVER);
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.load();

      expect(dialog.previewState).toBe("loading");
      expect(loads).toEqual([]);
    });
  });

  describe("deleting a template", () => {
    const mine = () => fightService.getBosses.mockReturnValue(
      of([entry({ id: "t1", owner: "Alice", canRemove: true }), entry({ id: "t2", owner: "Bob" })]));

    it("takes the template off the list and clears its preview", () => {
      signIn("Alice");
      mine();
      const dialog = open();
      openEncounter(dialog, 93);
      expect(dialog.selected!.id).toBe("t1");

      dialog.remove(dialog.templates[0]);

      expect(fightService.removeBosses).toHaveBeenCalledWith(["t1"]);
      expect(dialog.templates.map(t => t.id)).toEqual(["t2"]);
      expect(dialog.templateCount).toBe(1);
      expect(dialog.selected).toBeNull();
      expect(dialog.previewState).toBe("none");
      expect(dialog.canLoad).toBe(false);
      expect(timelineItems()).toBe(0);
      expect(notification.success).toHaveBeenCalledWith("dialog.bossTemplates.deleted");
    });

    // deleting any template used to drop the selection and leave its preview on screen
    it("keeps the selection when another template is deleted", () => {
      signIn("Alice");
      fightService.getBosses.mockReturnValue(
        of([entry({ id: "t1", owner: "Alice", canRemove: true }), entry({ id: "t2", owner: "Alice", canRemove: true })]));
      const dialog = open();
      openEncounter(dialog, 93);
      const selected = dialog.selected!.id;
      const other = dialog.templates.find(t => t.id !== selected)!;

      dialog.remove(other);

      expect(dialog.selected!.id).toBe(selected);
      expect(dialog.previewState).toBe("loaded");
      expect(dialog.canLoad).toBe(true);
    });

    it("keeps the template when it cannot be deleted", () => {
      signIn("Alice");
      mine();
      fightService.removeBosses.mockReturnValue(throwError(() => new Error("401")));
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.remove(dialog.templates[0]);

      expect(dialog.templates.length).toBe(2);
      expect(dialog.removing).toBeNull();
      expect(notification.error).toHaveBeenCalledWith("dialog.bossTemplates.deleteError");
    });

    it("deletes one template at a time", () => {
      signIn("Alice");
      mine();
      fightService.removeBosses.mockReturnValue(NEVER);
      const dialog = open();
      openEncounter(dialog, 93);

      dialog.remove(dialog.templates[0]);
      dialog.remove(dialog.templates[0]);

      expect(dialog.removing).toBe("t1");
      expect(fightService.removeBosses).toHaveBeenCalledTimes(1);
    });
  });

  describe("opened from a plan", () => {
    const plan = (b: Partial<IBoss> | null = {}): BossTemplatesData =>
      ({ needSave: true, boss: b ? boss({ id: "T1", ref: 94, ...b }) : undefined });

    it("opens at the plan's boss with the plan's template shown", () => {
      fightService.getBosses.mockReturnValue(of([entry({ id: "other" }), entry({ id: "t1", name: "Clean kill" })]));
      const dialog = open(plan());

      expect(fightService.getBosses).toHaveBeenCalledWith(94, "", false);
      expect(dialog.encounter).toEqual({ id: 94, name: "Honey B. Lovely" });
      expect(dialog.zone!.id).toBe(62);
      expect(dialog.isOpen(dialog.zone!)).toBe(true);
      expect(dialog.selected).toEqual(expect.objectContaining({ id: "t1", inPlan: true }));
      expect(dialog.planTemplate!.id).toBe("t1");
    });

    // only the plan's own template used to be listed: no other template could be loaded into the plan
    it("lists every template of the boss, and lets any boss be chosen", () => {
      fightService.getBosses.mockReturnValue(of([entry({ id: "other" }), entry({ id: "t1" })]));
      const dialog = open(plan());
      expect(dialog.templates.map(t => t.id)).toEqual(["t1", "other"]);

      openEncounter(dialog, 1071);
      dialog.load();

      expect(dialog.encounter!.id).toBe(1071);
      expect(fightService.getBosses).toHaveBeenLastCalledWith(1071, "", false);
      expect(loads.length).toBe(1);
      // the plan's template is still known while another boss is open
      expect(dialog.planTemplate!.id).toBe("t1");
    });

    // a plan that was saved and opened again has a boss without an id: it used to list no template at all
    it("lists the templates for a plan that has no template", () => {
      const dialog = open(plan({ id: "", name: "", ref: "" as never }));

      expect(dialog.encounter).toBeNull();
      expect(fightService.getBosses).not.toHaveBeenCalled();

      openEncounter(dialog, 93);

      expect(dialog.templates.map(t => t.id)).toEqual(["t1"]);
      expect(dialog.templates[0].inPlan).toBe(false);
      expect(dialog.planTemplate).toBeNull();
    });

    it("shows the plan's templates while the zones cannot be loaded", () => {
      dataService.getZones.mockReturnValue(throwError(() => new Error("503")));
      const dialog = open(plan({ name: "Clean kill" }));

      expect(dialog.zonesState).toBe("error");
      expect(dialog.encounterName).toBe("Clean kill");
      expect(dialog.listState).toBe("loaded");
      expect(dialog.selected!.id).toBe("t1");
    });

    describe("saving the plan's boss attacks", () => {
      it("asks a visitor to sign in", () => {
        const dialog = open(plan());

        expect(dialog.planInfo).toBe("signIn");
        expect(dialog.canSave).toBe(false);
        expect(dialog.canSaveAsNew).toBe(false);

        dialog.save();
        dialog.saveAsNew();
        expect(saves).toEqual([]);
        expect(savesAsNew).toEqual([]);
      });

      it("saves over the plan's template when it is the user's own", () => {
        signIn("Alice");
        fightService.getBosses.mockReturnValue(of([entry({ owner: "Alice" })]));
        const dialog = open(plan());

        expect(dialog.planInfo).toBe("yours");
        expect(dialog.canSave).toBe(true);

        dialog.save();

        expect(saves.length).toBe(1);
        expect(saves[0]).toEqual(expect.objectContaining({ name: "Clean kill", reference: 94, isPrivate: false }));
        saves[0].close();
        expect(dialogRef.destroy).toHaveBeenCalled();
      });

      // Save used to be offered for any template: the server sends the reader's name as the
      // template's user name, and then refused the save
      it("does not save over a template of someone else", () => {
        signIn("Alice");
        fightService.getBosses.mockReturnValue(of([entry({ owner: "Bob", canRemove: true })]));
        const dialog = open(plan({ userName: "Alice" }));

        expect(dialog.planInfo).toBe("other");
        expect(dialog.canSave).toBe(false);

        dialog.save();
        expect(saves).toEqual([]);
      });

      it("has nothing to save over when the plan's template is not on the server any more", () => {
        signIn("Alice");
        fightService.getBosses.mockReturnValue(of([entry({ id: "another", owner: "Alice" })]));
        const dialog = open(plan());

        expect(dialog.planInfo).toBe("none");
        expect(dialog.canSave).toBe(false);
        expect(dialog.canSaveAsNew).toBe(true);
      });

      it("has nothing to save over once the plan's template is deleted", () => {
        signIn("Alice");
        fightService.getBosses.mockReturnValue(of([entry({ owner: "Alice", canRemove: true })]));
        const dialog = open(plan());

        dialog.remove(dialog.templates[0]);

        expect(dialog.planTemplate).toBeNull();
        expect(dialog.canSave).toBe(false);
      });

      it("saves a new template for the boss that is open", () => {
        signIn("Alice");
        const dialog = open(plan());
        expect(dialog.canSaveAsNew).toBe(true);

        openEncounter(dialog, 1071);
        dialog.saveAsNew();

        expect(savesAsNew.length).toBe(1);
        expect(savesAsNew[0]).toEqual(expect.objectContaining({ name: "Valigarmanda", reference: 1071, isPrivate: false }));
      });

      // the name dialog suggests a name the user has not used, and warns of one they have
      it("tells the zone and the names of the user's templates of the boss", () => {
        signIn("Alice");
        fightService.getBosses.mockReturnValue(of([
          entry({ id: "a", name: "Clean kill", owner: "Alice" }),
          entry({ id: "b", name: "Prog", owner: "Bob" }),
        ]));
        const dialog = open(plan());

        openEncounter(dialog, 1071);
        dialog.saveAsNew();

        expect(savesAsNew[0]).toEqual(expect.objectContaining({ zone: "Trials (Extreme)", existing: ["Clean kill"] }));
      });

      // it used to be saved for no boss at all, and was never listed anywhere again
      it("does not save a new template before a boss is chosen", () => {
        signIn("Alice");
        const dialog = open(plan(null));

        expect(dialog.planInfo).toBe("none");
        expect(dialog.canSaveAsNew).toBe(false);
        dialog.saveAsNew();
        expect(savesAsNew).toEqual([]);

        openEncounter(dialog, 93);
        dialog.saveAsNew();
        expect(savesAsNew[0].reference).toBe(93);
      });
    });

    it("offers nothing to save on the home page", () => {
      signIn("Alice");
      const dialog = open();
      openEncounter(dialog, 93);

      expect(dialog.inPlan).toBe(false);
      expect(dialog.canSave).toBe(false);
      expect(dialog.canSaveAsNew).toBe(false);
    });
  });

  describe("search fields", () => {
    const escape = () => ({ stopPropagation: jest.fn() }) as unknown as Event & { stopPropagation: jest.Mock };

    it("Escape empties a search and is left alone when there is nothing to empty", () => {
      const dialog = open();
      dialog.onBossQuery("vali");

      const first = escape();
      dialog.onBossEscape(first);
      expect(dialog.bossQuery).toBe("");
      expect(first.stopPropagation).toHaveBeenCalled();

      const second = escape();
      dialog.onBossEscape(second);
      expect(second.stopPropagation).not.toHaveBeenCalled();
    });
  });

  describe("arrow keys", () => {
    const list = () => {
      const container = document.createElement("div");
      container.innerHTML = "<input data-nav><button data-nav>one</button><button>delete</button><button data-nav>two</button>";
      document.body.appendChild(container);
      return container;
    };
    const press = (dialog: BossTemplatesDialogComponent, container: HTMLElement, key: string) => {
      const event = { key, currentTarget: container, preventDefault: jest.fn() };
      dialog.onListKey(event as unknown as KeyboardEvent);
      return event;
    };

    afterEach(() => (document.body.innerHTML = ""));

    it("move from the search field into the list, between its items and back", () => {
      const dialog = open();
      const container = list();
      const [input, one, , two] = Array.from(container.children) as HTMLElement[];
      input.focus();

      expect(press(dialog, container, "ArrowDown").preventDefault).toHaveBeenCalled();
      expect(document.activeElement).toBe(one);

      press(dialog, container, "ArrowDown");
      expect(document.activeElement).toBe(two);

      // nothing below the last item
      expect(press(dialog, container, "ArrowDown").preventDefault).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(two);

      press(dialog, container, "ArrowUp");
      press(dialog, container, "ArrowUp");
      expect(document.activeElement).toBe(input);
    });

    it("leave other keys and other controls alone", () => {
      const dialog = open();
      const container = list();
      const remove = container.children[2] as HTMLElement;
      remove.focus();

      expect(press(dialog, container, "ArrowDown").preventDefault).not.toHaveBeenCalled();
      expect(press(dialog, container, "Enter").preventDefault).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(remove);
    });
  });

  it("makes the preview timeline when it opens and removes it when it closes", () => {
    fightService.getBosses.mockReturnValue(new Observable(() => undefined));
    const dialog = open({ needSave: true, boss: boss() });
    expect(vis.createWithItems).toHaveBeenCalledTimes(1);

    dialog.ngOnDestroy();

    expect(vis.destroy).toHaveBeenCalledTimes(1);
    expect(vis.destroy.mock.calls[0][0]).toBe(vis.createWithItems.mock.calls[0][0]);
  });

  it("closes without loading on Cancel", () => {
    const dialog = open();

    dialog.cancel();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(loads).toEqual([]);
  });
});
