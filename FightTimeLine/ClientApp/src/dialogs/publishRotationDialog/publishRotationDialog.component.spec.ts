import { EventEmitter } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { mergeMap, of, throwError, timer } from "rxjs";
import { Role } from "../../core/Models";
import { loadRotationJob } from "../../core/Rotation/jobs";
import type { RotationDoc, RotationJob } from "../../core/Rotation/model";
import { simulate } from "../../core/Rotation/simulate";
import { exampleOf } from "../../core/Rotation/testing";
import { PublishedRotation, publishedRotationCopy, PublishRotationRequest } from "../../core/RotationGallery";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import type { PublishRotationData } from "./publishRotation.model";
import { PublishRotationDialogComponent } from "./publishRotationDialog.component";

const ID = "c".repeat(32);

const rotationOf = (change: Partial<PublishedRotation> = {}): PublishedRotation => ({
  id: ID, title: "Standard", description: "Two weaves", owner: "Alice", job: "DRK", level: 100, preview: "{}", pps: 812.4, gcd: 250, opener: 31,
  loop: 0, buffs: false, likes: 7, liked: false, bookmarked: false, updatedSince: false, published: "2026-12-20T10:00:00Z",
  modified: "2026-12-24T10:00:00Z", mine: true, canRemove: true, removed: null, ...change,
});

describe("the Publish dialog of a rotation", () => {
  let job: RotationJob;
  let doc: RotationDoc;
  let auth: { authenticated: boolean; username: string; authenticatedChanged: EventEmitter<void> };
  let service: Record<string, jest.Mock>;
  let dialogs: { openLogin: jest.Mock; confirm: jest.Mock };
  let ref: { destroy: jest.Mock; updateConfig: jest.Mock };
  let mark: jest.Mock;
  let fixture: ComponentFixture<PublishRotationDialogComponent>;

  const element = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };
  const open = async (change: Partial<PublishRotationData> = {}) => {
    const rotation = change.doc || doc;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublishRotationDialogComponent],
      providers: [
        provideTranslateService(), provideNoopAnimations(), LanguageService,
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: NZ_MODAL_DATA, useValue: { job, doc: rotation, result: simulate(job, rotation), errors: 0, published: null, mark, ...change } },
        { provide: NzModalRef, useValue: ref },
        { provide: rotationGalleryServiceToken, useValue: service },
        { provide: authenticationServiceToken, useValue: auth },
        { provide: DialogService, useValue: dialogs },
        { provide: gameServiceToken, useValue: { jobRegistry: { getJob: (name: string) => ({ name, role: Role.Tank, icon: "drk.png", fullName: "Dark Knight" }) } } },
      ],
    });
    fixture = TestBed.createComponent(PublishRotationDialogComponent);
    fixture.detectChanges();
    await settle();
    return fixture.componentInstance;
  };
  const sent = (): PublishRotationRequest => service.publish.mock.calls.at(-1)[0];

  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  beforeEach(() => {
    doc = { ...exampleOf(job), name: "My opener" };
    auth = { authenticated: true, username: "Alice", authenticatedChanged: new EventEmitter<void>() };
    service = {
      list: jest.fn(() => of({ items: [], total: 0, page: 0, pageSize: 24 })),
      get: jest.fn(() => of({ rotation: rotationOf(), data: JSON.stringify(publishedRotationCopy(doc, "Standard")) })),
      publish: jest.fn((r: PublishRotationRequest) => of(rotationOf({ id: r.id || ID, title: r.title, description: r.description }))),
      unpublish: jest.fn(() => of(undefined)),
    };
    dialogs = { openLogin: jest.fn(), confirm: jest.fn(() => Promise.resolve(true)) };
    ref = { destroy: jest.fn(), updateConfig: jest.fn() };
    mark = jest.fn();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    fixture?.destroy();
    jest.restoreAllMocks();
  });

  it("asks a visitor to sign in, and goes on once they have", async () => {
    auth.authenticated = false;
    const dialog = await open();
    expect([dialog.state, element().querySelector(".who-line").textContent.trim()]).toEqual(["signedOut", "dialog.publishRotation.signedOut"]);
    expect(element().querySelector("#publish-rotation-title")).toBeNull();
    expect(service.list).not.toHaveBeenCalled();
    element().querySelector<HTMLButtonElement>(".sign-in").click();
    expect(dialogs.openLogin).toHaveBeenCalled();

    auth.authenticated = true;
    auth.authenticatedChanged.emit();
    await settle();
    expect(dialog.state).toBe("new");
    expect(element().querySelector("published-rotation .by")).not.toBeNull();
  });

  it("offers to try again when the server did not answer", async () => {
    service.list.mockReturnValueOnce(throwError(() => new Error("offline")));
    const dialog = await open();
    expect(dialog.state).toBe("loadFailed");
    element().querySelector<HTMLButtonElement>(".retry").click();
    await settle();
    expect(dialog.state).toBe("new");
  });

  it("says that the notes are published too, only when the rotation or an ability of it has some", async () => {
    const said = () => element().querySelector(".with-notes")?.textContent.trim();
    await open();
    expect(said()).toBeUndefined();
    await open({ doc: { ...doc, notes: "## Why" } });
    expect(said()).toBe("rotation.notes.publishHint");
    await open({ doc: { ...doc, steps: [{ ...doc.steps[0], n: "start" }, ...doc.steps.slice(1)] } });
    expect(said()).toBe("rotation.notes.publishHint");
  });

  describe("of a rotation not published yet", () => {
    it("starts with its name, shows how it will look, and has no choice for a user without published rotations", async () => {
      const dialog = await open();
      expect(service.list).toHaveBeenCalledWith({ list: "mine", job: "DRK", q: "", sort: "new" }, 0);
      expect(dialog.form).toEqual({ title: "My opener", description: "" });
      expect(element().querySelector("published-rotation .title").textContent.trim()).toBe("My opener");
      expect(element().querySelectorAll("published-rotation rotation-rail img")).toHaveLength(23);
      expect(element().querySelector(".as")).toBeNull();
      expect(element().querySelector(".caution")).toBeNull();
      expect(element().textContent).toContain("dialog.publishRotation.note");
    });

    it("shows the title and the description as they are typed, as text", async () => {
      await open();
      const look = () => element().querySelector("published-rotation");
      const type = async (id: string, text: string) => {
        const field = element().querySelector<HTMLInputElement>(id);
        field.value = text;
        field.dispatchEvent(new Event("input"));
        await settle();
      };
      expect(look().querySelector(".description")).toBeNull();
      await type("#publish-rotation-title", "Typed title");
      await type("#publish-rotation-description", "Two <b>weaves</b>");
      expect(look().querySelector(".title").textContent.trim()).toBe("Typed title");
      expect(look().querySelector(".description").textContent).toBe("Two <b>weaves</b>");
      await type("#publish-rotation-description", "  ");
      expect(look().querySelector(".description")).toBeNull();
    });

    it("starts without a title for a rotation nobody named, and asks for one", async () => {
      doc = { ...doc, name: "", steps: doc.steps.slice(2) };
      const dialog = await open();
      expect(dialog.form.title).toBe("");
      await dialog.publish();
      await settle();
      expect(service.publish).not.toHaveBeenCalled();
      expect(element().querySelector(".note.error").textContent.trim()).toBe("dialog.publishRotation.error.title");
    });

    it("sends the copy, marks the rotation, and shows the link", async () => {
      doc = { ...doc, fromPrivateReport: true, settings: { ...doc.settings, gear: { page: "bis|drk|current", set: 0, name: "2.50" } } };
      const dialog = await open();
      dialog.form = { title: " Standard ", description: "Two weaves" };
      await dialog.publish();
      await settle();

      expect(sent()).toMatchObject({ id: null, title: "Standard", description: "Two weaves", job: "DRK", level: 100, loop: 0, buffs: false });
      expect(sent().data).not.toMatch(/bis\|drk|fromPrivateReport/);
      expect(mark).toHaveBeenCalledWith(ID);
      expect([dialog.state, dialog.done, dialog.upToDate]).toEqual(["published", "published", true]);
      expect(element().querySelector<HTMLInputElement>("#publish-rotation-link").value).toBe(location.origin + "/rotations/" + ID);
    });

    it("can be put in place of one of the user's, but not of a removed one", async () => {
      const first = rotationOf({ id: "1".repeat(32), title: "First" });
      service.list
        .mockReturnValueOnce(of({ items: [first], total: 3, page: 0, pageSize: 1 }))
        .mockReturnValueOnce(of({ items: [rotationOf({ id: "2".repeat(32) }), rotationOf({ removed: { reason: "x", date: "" } })], total: 3, page: 1, pageSize: 2 }));
      const dialog = await open();
      expect(service.list).toHaveBeenCalledTimes(2);
      const choices = [...element().querySelectorAll<HTMLInputElement>(".as input")];
      expect(choices).toHaveLength(3);
      await settle();
      expect(choices.map((c) => c.checked)).toEqual([true, false, false]);

      choices[1].click();
      await dialog.publish();
      expect(sent().id).toBe(first.id);
      expect(mark).toHaveBeenCalledWith(first.id);
      expect(dialog.done).toBe("updated");
    });

    it("is offered as a new one when the one to replace is gone", async () => {
      service.list.mockReturnValueOnce(of({ items: [rotationOf()], total: 1, page: 0, pageSize: 24 }));
      const dialog = await open();
      dialog.replace = ID;
      service.publish.mockReturnValueOnce(throwError(() => ({ status: 404 })));
      await dialog.publish();
      expect([dialog.failureText.key, dialog.state, dialog.replace, dialog.others]).toEqual(["dialog.publishRotation.error.gone", "new", null, []]);
      // it was no mark of this rotation
      expect(mark).not.toHaveBeenCalled();
    });

    it("says how many of its abilities cannot be used where they are", async () => {
      await open({ errors: 3 });
      expect(element().querySelector(".caution").textContent).toContain("dialog.publishRotation.cannotBeUsed");
    });

    it("does not send one that is too large", async () => {
      doc = { ...doc, steps: Array.from({ length: 3000 }, () => ({ a: 3617, o: { ["x".repeat(200)]: true } })) };
      const dialog = await open({ doc, result: simulate(job, exampleOf(job)) });
      await dialog.publish();
      expect(service.publish).not.toHaveBeenCalled();
      expect(dialog.failureText.key).toBe("dialog.publishRotation.error.tooLarge");
    });

    it.each([
      [{ status: 400, error: { error: "title" } }, "dialog.publishRotation.error.title", 80],
      [{ status: 400, error: { error: "description" } }, "dialog.publish.error.description", 500],
      [{ status: 400, error: { error: "job" } }, "dialog.publishRotation.error.data", undefined],
      [{ status: 400, error: { error: "data" } }, "dialog.publishRotation.error.data", undefined],
      [{ status: 400, error: { error: "preview" } }, "dialog.publishRotation.error.data", undefined],
      [{ status: 401 }, "dialog.publishRotation.signedOut", undefined],
      [{ status: 403 }, "dialog.publishRotation.error.notOwner", undefined],
      [{ status: 409, error: { error: "limit" } }, "dialog.publishRotation.error.limit", 50],
      [{ status: 409, error: { error: "removed" } }, "dialog.publish.error.removed", undefined],
      [{ status: 413 }, "dialog.publishRotation.error.tooLarge", undefined],
      [{ status: 500 }, "dialog.publish.error.failed", undefined],
    ])("says why the server refused it, and keeps what was typed: %j", async (error, key, max) => {
      const dialog = await open();
      dialog.form.description = "Typed";
      service.publish.mockReturnValueOnce(throwError(() => error));
      await dialog.publish();
      await settle();
      expect(dialog.failureText).toEqual(max ? { key, max } : { key });
      expect(element().querySelector("nz-alert").textContent).toContain(key);
      expect([dialog.state, dialog.form.description, dialog.busy]).toEqual(["new", "Typed", null]);
      expect(mark).not.toHaveBeenCalled();
      dialog.touched();
      expect(dialog.failureText).toBeNull();
    });
  });

  describe("of a published rotation", () => {
    it("shows the copy, with nothing to update while the rotation is the same", async () => {
      const dialog = await open({ published: ID });
      expect(service.get).toHaveBeenCalledWith(ID);
      expect(service.list).not.toHaveBeenCalled();
      expect(dialog.form).toEqual({ title: "Standard", description: "Two weaves" });
      expect([dialog.state, dialog.changed, dialog.upToDate]).toEqual(["published", false, true]);
      expect(element().querySelector(".changed")).toBeNull();
      await dialog.publish();
      expect(service.publish).not.toHaveBeenCalled();
      dialog.form.title = "Better";
      expect(dialog.upToDate).toBe(false);
    });

    it("says when the rotation has changed since, and updates the copy under its id", async () => {
      const dialog = await open({ published: ID, doc: { ...doc, steps: doc.steps.slice(0, 5), loopStart: 5 } });
      expect(element().querySelector(".changed").textContent).toContain("dialog.publishRotation.changed");
      await dialog.publish();
      expect(sent()).toMatchObject({ id: ID, title: "Standard" });
      expect([dialog.done, dialog.changed, dialog.upToDate]).toEqual(["updated", false, true]);
    });

    it("forgets a published one that is gone, and offers a new publish", async () => {
      // an answer comes later, as the server's does
      service.get.mockReturnValueOnce(timer(0).pipe(mergeMap(() => throwError(() => ({ status: 404 })))));
      const dialog = await open({ published: ID });
      await settle();
      expect(mark).toHaveBeenCalledWith(null);
      expect([dialog.state, dialog.form.title]).toEqual(["new", "My opener"]);
      await dialog.publish();
      expect(sent().id).toBeNull();
    });

    it("offers a new publish for one of another account, whose mark stays", async () => {
      service.get.mockReturnValueOnce(of({ rotation: rotationOf({ mine: false }), data: "{}" }));
      const dialog = await open({ published: ID });
      expect([dialog.state, dialog.published]).toEqual(["new", null]);
      expect(mark).not.toHaveBeenCalled();
    });

    it("unpublishes after asking, takes the mark away, and can be published again", async () => {
      const dialog = await open({ published: ID });
      dialogs.confirm.mockResolvedValueOnce(false);
      await dialog.unpublish();
      expect(service.unpublish).not.toHaveBeenCalled();

      await dialog.unpublish();
      await settle();
      expect(service.unpublish).toHaveBeenCalledWith(ID);
      expect(mark).toHaveBeenCalledWith(null);
      expect([dialog.state, dialog.form.title, dialog.upToDate]).toEqual(["new", "Standard", false]);
      expect(element().querySelector(".done").textContent).toContain("dialog.publishRotation.done.unpublished");
    });

    it("says when it could not be unpublished, and takes one that is gone already for unpublished", async () => {
      const dialog = await open({ published: ID });
      service.unpublish.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      await dialog.unpublish();
      expect([dialog.state, dialog.failureText.key]).toEqual(["published", "dialog.publish.error.failed"]);
      service.unpublish.mockReturnValueOnce(throwError(() => ({ status: 404 })));
      await dialog.unpublish();
      expect([dialog.state, dialog.done]).toEqual(["new", "unpublished"]);
    });

    it("copies its link, and says when the browser did not", async () => {
      const writeText = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      const dialog = await open({ published: ID });
      await dialog.copyLink();
      expect(writeText).toHaveBeenCalledWith(location.origin + "/rotations/" + ID);
      expect(dialog.linkCopied).toBe(true);
      await dialog.copyLink();
      expect(dialog.linkCopied).toBe(false);
    });
  });

  it("offers only to take a copy a moderator removed off the list, which asks nothing more", async () => {
    service.get.mockReturnValue(of({ rotation: rotationOf({ removed: { reason: "Names", date: "2026-12-24T10:00:00Z" } }), data: "{}" }));
    const dialog = await open({ published: ID });
    expect(dialog.state).toBe("removed");
    expect(element().querySelector(".who-line").textContent).toContain("dialog.publishRotation.removed");
    expect(element().querySelector("#publish-rotation-title")).toBeNull();
    await dialog.unpublish();
    expect(dialogs.confirm).not.toHaveBeenCalled();
    expect(service.unpublish).toHaveBeenCalledWith(ID);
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
});
