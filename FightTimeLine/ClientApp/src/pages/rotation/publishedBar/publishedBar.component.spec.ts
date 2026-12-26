import { EventEmitter } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of, throwError } from "rxjs";
import { PublishedRotation } from "../../../core/RotationGallery";
import type { ReasonDialogData } from "../../../dialogs/reasonDialog/reasonDialog.component";
import { phoneWindow } from "../../../helpers/phone.testing";
import { authenticationServiceToken } from "../../../services/authentication/authentication.service-provider";
import { DialogService } from "../../../services/DialogService";
import { FeedbackService } from "../../../services/FeedbackService";
import { rotationGalleryServiceToken } from "../../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../../services/ScreenNotificationsService";
import { PublishedRotationBarComponent } from "./publishedBar.component";

const rotationOf = (change: Partial<PublishedRotation> = {}): PublishedRotation => ({
  id: "r1", title: "Standard opener", description: null, owner: "Alice", job: "DRK", level: 100, preview: "{}", pps: 812.4, gcd: 250, opener: 31,
  loop: 0, buffs: false, likes: 7, liked: false, bookmarked: false, updatedSince: false, published: "2026-12-20T10:00:00Z",
  modified: "2026-12-24T10:00:00Z", mine: false, canRemove: false, removed: null, ...change,
});

describe("the bar of a published rotation", () => {
  let auth: { authenticated: boolean; authenticatedChanged: EventEmitter<void> };
  let service: Record<string, jest.Mock>;
  let dialogs: { openLogin: jest.Mock; openReason: jest.Mock };
  let notification: { success: jest.Mock; error: jest.Mock };
  let feedback: boolean;
  let fixture: ComponentFixture<PublishedRotationBarComponent>;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const element = () => fixture.nativeElement as HTMLElement;
  const button = (name: string) => element().querySelector<HTMLButtonElement>("button." + name);
  const buttons = () => [...element().querySelectorAll("button.rb-act")].map((b) => b.classList[1]);

  const open = async (rotation: PublishedRotation) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublishedRotationBarComponent],
      providers: [
        provideTranslateService(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: rotationGalleryServiceToken, useValue: service },
        { provide: authenticationServiceToken, useValue: auth },
        { provide: DialogService, useValue: dialogs },
        { provide: FeedbackService, useValue: { enabled: () => Promise.resolve(feedback) } },
        { provide: ScreenNotificationsService, useValue: notification },
      ],
    });
    fixture = TestBed.createComponent(PublishedRotationBarComponent);
    fixture.componentRef.setInput("published", rotation);
    fixture.detectChanges();
    await settle();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    auth = { authenticated: true, authenticatedChanged: new EventEmitter<void>() };
    service = {
      like: jest.fn(() => of({ likes: 8, liked: true })),
      bookmark: jest.fn(() => of({ bookmarked: true })),
      seen: jest.fn(() => of(undefined)),
      get: jest.fn(() => of({ rotation: rotationOf({ liked: true, bookmarked: true }), data: "{}" })),
      complain: jest.fn(() => of(undefined)),
      unpublish: jest.fn(() => of(undefined)),
    };
    // the dialog sends the reason itself, and closes with it
    const send = async (data: ReasonDialogData) => {
      await data.send("Names in it");
      return "Names in it";
    };
    dialogs = { openLogin: jest.fn(), openReason: jest.fn(send) };
    notification = { success: jest.fn(), error: jest.fn() };
    feedback = true;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("says what it is and whose, and offers a visitor what they can do with it", async () => {
    auth.authenticated = false;
    await open(rotationOf({ title: "<b>Standard</b>" }));
    expect(element().querySelector(".rb-title").textContent).toBe("<b>Standard</b>");
    expect(element().textContent).toContain("rotation.published.by");
    expect(buttons()).toEqual(["like", "bookmark", "keep", "report"]);
    expect(button("like").textContent).toContain("7");
  });

  it("shows the description after the owner as text, and nothing without one", async () => {
    const description = "Holds both <b>charges</b>";
    await open(rotationOf({ description }));
    const line = element().querySelector<HTMLElement>(".rb-by + .rb-description");
    expect([line.textContent, line.title, line.children.length]).toEqual([description, description, 0]);
    await open(rotationOf());
    expect(element().querySelector(".rb-description")).toBeNull();
  });

  it("has no Report where the site takes no feedback", async () => {
    feedback = false;
    await open(rotationOf());
    expect(buttons()).toEqual(["like", "bookmark", "keep"]);
  });

  it("offers a moderator Unpublish, and tells the owner where the rotation is changed", async () => {
    await open(rotationOf({ canRemove: true }));
    expect(buttons()).toEqual(["like", "bookmark", "keep", "report", "unpublish"]);

    await open(rotationOf({ canRemove: true, mine: true }));
    expect(buttons()).toEqual(["bookmark", "keep"]);
    expect(element().querySelector(".rb-say").textContent).toContain("rotation.published.mine");
    expect(element().querySelector(".rb-count").textContent).toContain("7");
  });

  it("gives its owner the reason of a removed rotation, which can still be kept", async () => {
    await open(rotationOf({ mine: true, canRemove: true, removed: { reason: "Names", date: "2026-12-24T10:00:00Z" } }));
    expect(buttons()).toEqual(["keep"]);
    expect(element().querySelector(".rb-say.removed").textContent).toContain("rotation.published.removed");
  });

  it("likes and bookmarks the rotation, and says when one did not work", async () => {
    const bar = await open(rotationOf());
    button("like").click();
    await settle();
    expect(service.like).toHaveBeenCalledWith("r1", true);
    expect(button("like").getAttribute("aria-pressed")).toBe("true");
    expect(button("like").textContent).toContain("8");
    button("bookmark").click();
    await settle();
    expect(service.bookmark).toHaveBeenCalledWith("r1", true);
    expect(button("bookmark").getAttribute("aria-pressed")).toBe("true");

    service.like.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    await bar.like();
    expect(notification.error).toHaveBeenCalledWith("gallery.failed");
    expect([bar.rotation.liked, bar.busy]).toEqual([true, false]);
  });

  it("asks a visitor to sign in for both, then reads the rotation as it is for them", async () => {
    auth.authenticated = false;
    const bar = await open(rotationOf());
    button("like").click();
    button("bookmark").click();
    expect(dialogs.openLogin).toHaveBeenCalledTimes(2);
    expect(service.like).not.toHaveBeenCalled();

    auth.authenticated = true;
    auth.authenticatedChanged.emit();
    await settle();
    expect(service.get).toHaveBeenCalledWith("r1");
    expect(bar.rotation.liked).toBe(true);
    // it is one of their bookmarks, and open
    expect(service.seen).toHaveBeenCalledWith("r1");
  });

  it("asks the planner to keep it", async () => {
    const bar = await open(rotationOf());
    const kept = jest.fn();
    bar.keep.subscribe(kept);
    button("keep").click();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("reports the rotation with a reason, and says why one was not sent", async () => {
    await open(rotationOf());
    button("report").click();
    await settle();
    const data = dialogs.openReason.mock.calls[0][0] as ReasonDialogData;
    expect([data.titleKey, data.subject, data.maxLength]).toEqual(["rotation.published.reportTitle", "Standard opener", 1000]);
    expect(service.complain).toHaveBeenCalledWith("r1", "Names in it");
    expect(notification.success).toHaveBeenCalledWith("gallery.complaint.sent");
    expect(data.failureKey({ status: 429 })).toBe("gallery.complaint.rateLimited");
    expect(data.failureKey({ status: 502 })).toBe("gallery.complaint.failed");
  });

  it("unpublishes for a moderator with a reason, and shows the rotation as removed", async () => {
    const bar = await open(rotationOf({ canRemove: true }));
    button("unpublish").click();
    await settle();
    expect((dialogs.openReason.mock.calls[0][0] as ReasonDialogData).maxLength).toBe(500);
    expect(service.unpublish).toHaveBeenCalledWith("r1", "Names in it");
    expect(bar.rotation.removed.reason).toBe("Names in it");
    expect(buttons()).toEqual(["keep"]);
  });

  it("is icons with their names on a phone, without the description", async () => {
    const win = phoneWindow(true);
    try {
      await open(rotationOf({ canRemove: true, description: "Holds both charges" }));
      expect(element().querySelector(".rb-description")).toBeNull();
      expect(element().querySelector(".rb-title").textContent).toBe("Standard opener");
      expect(element().querySelector(".rb-by").textContent).toBe("rotation.published.by");
      const mark = element().querySelector<HTMLElement>(".rb-tag");
      expect([mark.getAttribute("role"), mark.getAttribute("aria-label"), mark.title, mark.textContent.trim()])
        .toEqual(["img", "rotation.published.tag", "rotation.published.tag", ""]);
      const seen = () => ["like", "bookmark", "keep", "report", "unpublish"]
        .map((name) => [button(name).getAttribute("aria-label"), button(name).title, button(name).textContent.trim()]);
      expect(seen()).toEqual([
        ["gallery.like, gallery.likes", "gallery.like", "7"],
        ["gallery.bookmark", "gallery.bookmark", ""],
        ["rotation.saved.keep", "rotation.saved.keep", ""],
        ["rotation.published.report", "rotation.published.report", ""],
        ["gallery.unpublish", "gallery.unpublish", ""],
      ]);

      // a wider window
      win.change(false);
      fixture.detectChanges();
      expect(element().querySelector(".rb-description")).not.toBeNull();
      expect(seen()[1]).toEqual([null, "", "gallery.bookmark"]);
      fixture.destroy();
      expect(win.listeners).toBe(0);
    } finally {
      win.restore();
    }
  });
});
