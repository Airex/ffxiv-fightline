import { ChangeDetectorRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { of, throwError } from "rxjs";
import { PublishedPlan, PublishSource } from "../../core/Gallery";
import { IFightSerializeData } from "../../core/SerializeController";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { confirmUnpublish, findsFight, PublishApi, PublishDialogData } from "./publish.model";
import { PublishDialogComponent } from "./publishDialog.component";

const ZONES = [
  { id: 70, name: "Heavyweight (Savage)", brackets: { min: 8, max: 8 }, encounters: [{ id: 101, name: "Vamp Fatale" }, { id: 104, name: "Lindwurm" }] },
  { id: 65, name: "Futures Rewritten", brackets: { min: 8, max: 8 }, encounters: [{ id: 1079, name: "Fatebreaker and Usurper" }] },
];

const planData = (level = 100): IFightSerializeData =>
  ({ level, jobs: [{ id: "j1", name: "WAR", order: 1, actorName: "Alice Warrior" }], abilities: [], stances: [], abilityMaps: [] }) as never;

const copyOf = (change: Partial<PublishedPlan> = {}): PublishedPlan => ({
  id: "c".repeat(32), title: "Clean P1", description: "Two mits", owner: "Alice", reference: 101, fightName: "Vamp Fatale", jobs: ["WAR"],
  level: 100, attacks: 2, length: 60, likes: 7, liked: false, bookmarked: false, updatedSince: false,
  published: "2026-12-20T10:00:00Z", modified: "2026-12-24T10:00:00Z", mine: true, canRemove: true, removed: null, ...change,
});

describe("PublishDialogComponent", () => {
  let api: { [K in keyof PublishApi]: jest.Mock };
  let source: PublishSource;
  let mayPublish: jest.Mock;
  let confirm: jest.Mock;
  let copyText: jest.Mock;
  let getZones: jest.Mock;
  let ref: { destroy: jest.Mock };

  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const dataWith = (change: Partial<PublishDialogData> = {}): PublishDialogData => ({
    planName: "My plan",
    user: "Alice",
    api: api as unknown as PublishApi,
    reference: 0,
    plan: () => source,
    mayPublish,
    confirmUnpublish: confirm,
    link: (id) => "https://site/" + id,
    copyText,
    ...change,
  });
  const open = async (change: Partial<PublishDialogData> = {}) => {
    const dialog = new PublishDialogComponent(
      ref as unknown as NzModalRef,
      dataWith(change),
      { dataService: { getZones } } as unknown as IGameService,
      { getCurrentLang: () => "en" } as unknown as TranslateService,
      { markForCheck: jest.fn() } as unknown as ChangeDetectorRef
    );
    await settle();
    return dialog;
  };

  beforeEach(() => {
    source = { fight: "f1", data: planData(), summary: { jobs: ["WAR"], attacks: 2, length: 60 } };
    api = {
      source: jest.fn(() => Promise.resolve(null)),
      copy: jest.fn(() => Promise.resolve(planData())),
      publish: jest.fn((request) => Promise.resolve(copyOf({ title: request.title, description: request.description, reference: request.reference }))),
      unpublish: jest.fn(() => Promise.resolve()),
    };
    mayPublish = jest.fn(() => Promise.resolve(true));
    confirm = jest.fn(() => Promise.resolve(true));
    copyText = jest.fn(() => Promise.resolve(true));
    getZones = jest.fn(() => of(ZONES));
    ref = { destroy: jest.fn() };
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  describe("when the plan cannot be published", () => {
    it("says to sign in, and to save the plan, and asks the server nothing", async () => {
      expect((await open({ user: null })).lineKey).toBe("dialog.publish.signedOut");
      expect((await open({ api: null })).lineKey).toBe("dialog.publish.notSaved");
      expect(api.source).not.toHaveBeenCalled();
      expect(getZones).not.toHaveBeenCalled();
    });

    it("says that only the owner can, when the server says so", async () => {
      api.source.mockRejectedValueOnce({ status: 403 });
      expect((await open()).lineKey).toBe("dialog.publish.notOwner");
    });

    it("offers to try again when the server did not answer", async () => {
      api.source.mockRejectedValueOnce(new Error("offline"));
      const dialog = await open();
      expect(dialog.state).toBe("loadFailed");

      await dialog.load();
      expect(dialog.state).toBe("new");
    });
  });

  describe("on a plan not published yet", () => {
    it("starts with the plan's name and the fight of its boss template", async () => {
      const dialog = await open({ reference: 1079 });
      expect(dialog.state).toBe("new");
      expect(dialog.form).toEqual({ title: "My plan", description: "", reference: 1079, fightName: "Fatebreaker and Usurper" });
    });

    it("has no title for a plan nobody named, and no fight for one it does not know", async () => {
      const dialog = await open({ planName: "New", reference: 5 });
      expect([dialog.form.title, dialog.form.reference]).toEqual(["", 0]);
    });

    it("asks for the title and the fight before it publishes", async () => {
      const dialog = await open({ planName: "" });
      await dialog.publish();
      expect(dialog.problem).toBe("title");
      dialog.form.title = "Clean P1";
      await dialog.publish();
      expect(dialog.problem).toBe("fight");
      expect(api.publish).not.toHaveBeenCalled();

      dialog.chooseFight(104);
      await dialog.publish();
      expect(api.publish).toHaveBeenCalledWith(expect.objectContaining({ title: "Clean P1", reference: 104, fightName: "Lindwurm" }));
    });

    it("sends the copy without the players' names, then shows its link", async () => {
      const dialog = await open({ reference: 101 });
      await dialog.publish();

      const request = api.publish.mock.calls[0][0];
      expect(request).toMatchObject({ fight: "f1", jobs: ["WAR"], level: 100, attacks: 2, length: 60, description: null });
      expect(request.data).not.toContain("Alice Warrior");
      expect([dialog.state, dialog.done, dialog.link]).toEqual(["published", "published", "https://site/" + "c".repeat(32)]);
      expect(dialog.upToDate).toBe(true);
    });

    it("asks first for a plan made from a private report, each time, and publishes nothing on a no", async () => {
      mayPublish.mockResolvedValueOnce(false);
      const dialog = await open({ reference: 101 });

      await dialog.publish();
      expect(api.publish).not.toHaveBeenCalled();
      expect([dialog.state, dialog.busy, dialog.failure]).toEqual(["new", null, null]);

      await dialog.publish();
      expect(mayPublish).toHaveBeenCalledTimes(2);
      expect(api.publish).toHaveBeenCalledTimes(1);
    });

    it("does not send a plan without a party, or one that is too large", async () => {
      const dialog = await open({ reference: 101 });
      source = { ...source, summary: { jobs: [] } };
      await dialog.publish();
      expect(dialog.failureKey).toBe("dialog.publish.error.jobs");

      source = { fight: "f1", data: { ...planData(), encounter: "x".repeat(8 * 1024 * 1024) }, summary: { jobs: ["WAR"] } };
      await dialog.publish();
      expect(dialog.failureKey).toBe("dialog.publish.error.tooLarge");
      expect(api.publish).not.toHaveBeenCalled();
      expect(mayPublish).not.toHaveBeenCalled();
    });

    it.each([
      [{ status: 409, error: { error: "limit" } }, "dialog.publish.error.limit"],
      [{ status: 409, error: { error: "removed" } }, "dialog.publish.error.removed"],
      [{ status: 413 }, "dialog.publish.error.tooLarge"],
      [{ status: 403 }, "dialog.publish.notOwner"],
      [{ status: 404 }, "dialog.publish.notSaved"],
      [{ status: 401 }, "dialog.publish.signedOut"],
      [{ status: 400, error: { error: "title" } }, "dialog.publish.error.title"],
      [{ status: 400, error: { error: "description" } }, "dialog.publish.error.description"],
      [{ status: 400, error: { error: "fight" } }, "dialog.publish.error.fight"],
      [{ status: 400, error: { error: "jobs" } }, "dialog.publish.error.jobs"],
      [{ status: 400, error: { error: "data" } }, "dialog.publish.error.data"],
      [{ status: 500 }, "dialog.publish.error.failed"],
    ])("says why the server refused it, and keeps what was typed: %j", async (error, key) => {
      const dialog = await open({ reference: 101 });
      dialog.form.description = "Typed";
      api.publish.mockRejectedValueOnce(error);

      await dialog.publish();

      expect([dialog.failureKey, dialog.state, dialog.form.description, dialog.busy]).toEqual([key, "new", "Typed", null]);
      dialog.touched();
      expect(dialog.failureKey).toBeNull();
    });
  });

  describe("on a published plan", () => {
    beforeEach(() => api.source.mockResolvedValue(copyOf()));

    it("shows the copy, with nothing to update while the plan is the same", async () => {
      const dialog = await open();
      expect(dialog.form).toEqual({ title: "Clean P1", description: "Two mits", reference: 101, fightName: "Vamp Fatale" });
      expect(api.copy).toHaveBeenCalledWith("c".repeat(32));
      expect([dialog.changed, dialog.upToDate]).toEqual([false, true]);
      await dialog.publish();
      expect(api.publish).not.toHaveBeenCalled();
    });

    it("can be updated when the plan has changed, or a field was", async () => {
      source.data = planData(90);
      const changed = await open();
      expect([changed.changed, changed.upToDate]).toEqual([true, false]);
      await changed.publish();
      expect([changed.done, changed.changed, changed.upToDate]).toEqual(["updated", false, true]);

      source.data = planData();
      const renamed = await open();
      renamed.form.title = "Cleaner P1";
      expect([renamed.changed, renamed.upToDate]).toEqual([false, false]);
      renamed.form.title = "Clean P1 ";
      expect(renamed.upToDate).toBe(true);
      renamed.chooseFight(104);
      expect(renamed.upToDate).toBe(false);
    });

    it("can be updated when the copy could not be read, without saying that the plan changed", async () => {
      api.copy.mockRejectedValueOnce(new Error("offline"));
      const dialog = await open();
      expect([dialog.state, dialog.changed, dialog.upToDate]).toEqual(["published", undefined, false]);
    });

    it("keeps its fight when the fights do not list it, or could not be loaded", async () => {
      api.source.mockResolvedValue(copyOf({ reference: 9, fightName: "Old fight" }));
      expect((await open()).form).toMatchObject({ reference: 9, fightName: "Old fight" });

      getZones.mockReturnValueOnce(throwError(() => new Error("503")));
      const dialog = await open();
      expect([dialog.zonesFailed, dialog.form.fightName]).toEqual([true, "Old fight"]);
    });

    it("unpublishes after asking, and can be published again", async () => {
      const dialog = await open();
      confirm.mockResolvedValueOnce(false);
      await dialog.unpublish();
      expect(api.unpublish).not.toHaveBeenCalled();
      expect(dialog.state).toBe("published");

      await dialog.unpublish();
      expect(api.unpublish).toHaveBeenCalledWith("c".repeat(32));
      expect([dialog.state, dialog.done, dialog.form.title, dialog.upToDate]).toEqual(["new", "unpublished", "Clean P1", false]);
    });

    it("copies its link, and says when the browser did not", async () => {
      const dialog = await open();
      await dialog.copyLink();
      expect(copyText).toHaveBeenCalledWith("https://site/" + "c".repeat(32));
      expect(dialog.linkCopied).toBe(true);
      copyText.mockResolvedValueOnce(false);
      await dialog.copyLink();
      expect(dialog.linkCopied).toBe(false);
    });
  });

  it("offers only to take a copy a moderator removed off the list, which asks nothing more", async () => {
    api.source.mockResolvedValue(copyOf({ removed: { reason: "Names in it", date: "2026-12-24T10:00:00Z" } }));
    const dialog = await open();
    expect(dialog.state).toBe("removed");
    expect(api.copy).not.toHaveBeenCalled();

    await dialog.unpublish();
    expect(confirm).not.toHaveBeenCalled();
    expect(api.unpublish).toHaveBeenCalled();
    expect(dialog.state).toBe("new");
  });

  it("does not close while the server is asked", async () => {
    const dialog = await open();
    dialog.busy = "publish";
    dialog.close();
    expect(ref.destroy).not.toHaveBeenCalled();
    dialog.busy = null;
    dialog.close();
    expect(ref.destroy).toHaveBeenCalled();
  });

  describe("as it is drawn", () => {
    const draw = async (change: Partial<PublishDialogData> = {}) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [PublishDialogComponent],
        providers: [
          provideTranslateService(),
          provideNoopAnimations(),
          { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
          { provide: NZ_MODAL_DATA, useValue: dataWith(change) },
          { provide: NzModalRef, useValue: { ...ref, updateConfig: jest.fn() } },
          { provide: gameServiceToken, useValue: { dataService: { getZones } } },
        ],
      });
      const fixture = TestBed.createComponent(PublishDialogComponent);
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };

    it("has the three fields and what is left out", async () => {
      const element = await draw({ reference: 101 });
      expect(element.querySelector("#publish-title")).not.toBeNull();
      expect(element.querySelector("nz-select")).not.toBeNull();
      expect(element.querySelector("#publish-description")).not.toBeNull();
      expect(element.textContent).toContain("dialog.publish.note");
      expect(element.querySelector("#publish-link")).toBeNull();
    });

    it("has the link of the copy, and says that the plan has changed", async () => {
      api.source.mockResolvedValue(copyOf());
      source.data = planData(90);
      const element = await draw();
      expect(element.querySelector<HTMLInputElement>("#publish-link").value).toBe("https://site/" + "c".repeat(32));
      expect(element.querySelector<HTMLAnchorElement>("a.open-copy").getAttribute("href")).toBe("https://site/" + "c".repeat(32));
      expect(element.querySelector(".changed").textContent).toContain("dialog.publish.changed");
    });

    it("has no field for a removed copy, nor for a visitor", async () => {
      api.source.mockResolvedValue(copyOf({ removed: { reason: "Names in it", date: "2026-12-24T10:00:00Z" } }));
      expect((await draw()).querySelector("#publish-title")).toBeNull();
      const visitor = await draw({ user: null });
      expect(visitor.querySelector("#publish-title")).toBeNull();
      expect(visitor.querySelector(".who-line").textContent).toContain("dialog.publish.signedOut");
    });
  });
});

describe("the fights of the Publish dialog", () => {
  it("are found by their name and by their zone's", () => {
    const zones = ZONES as never;
    expect(findsFight(zones, "vamp", 101, "Vamp Fatale")).toBe(true);
    expect(findsFight(zones, "savage", 101, "Vamp Fatale")).toBe(true);
    expect(findsFight(zones, "futures", 1079, "Fatebreaker and Usurper")).toBe(true);
    expect(findsFight(zones, "futures", 101, "Vamp Fatale")).toBe(false);
  });
});

it("asks before a copy goes with its likes and bookmarks", async () => {
  const confirm = jest.fn(() => Promise.resolve(false));
  expect(await confirmUnpublish({ confirm })).toBe(false);
  expect(confirm).toHaveBeenCalledWith("dialog.publish.unpublishTitle", "dialog.publish.unpublishContent", "dialog.publish.unpublish");
});
