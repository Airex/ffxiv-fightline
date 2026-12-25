import { EventEmitter } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of, throwError } from "rxjs";
import { PublishedPlan } from "../../../core/Gallery";
import type { ReasonDialogData } from "../../../dialogs/reasonDialog/reasonDialog.component";
import { authenticationServiceToken } from "../../../services/authentication/authentication.service-provider";
import { DialogService } from "../../../services/DialogService";
import { FeedbackService } from "../../../services/FeedbackService";
import { fightServiceToken } from "../../../services/fight/fight.service-provider";
import { ScreenNotificationsService } from "../../../services/ScreenNotificationsService";
import { PublishedBarComponent } from "./publishedBar.component";

const planOf = (change: Partial<PublishedPlan> = {}): PublishedPlan => ({
  id: "p1", title: "Clean P1", description: null, owner: "Alice", reference: 101, fightName: "Vamp Fatale", jobs: ["WAR"], level: 100, attacks: 2,
  length: 60, likes: 7, liked: false, bookmarked: false, updatedSince: false, published: "2026-12-20T10:00:00Z", modified: "2026-12-24T10:00:00Z",
  mine: false, canRemove: false, removed: null, ...change,
});

describe("the bar of a published plan", () => {
  let auth: { authenticated: boolean; authenticatedChanged: EventEmitter<void> };
  let service: Record<string, jest.Mock>;
  let dialogs: { openLogin: jest.Mock; openReason: jest.Mock };
  let notification: { success: jest.Mock; error: jest.Mock };
  let feedback: boolean;
  let fixture: ComponentFixture<PublishedBarComponent>;

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const element = () => fixture.nativeElement as HTMLElement;
  const button = (name: string) => element().querySelector<HTMLButtonElement>("button." + name);
  const buttons = () => [...element().querySelectorAll("button.act")].map((b) => b.classList[1]);

  const open = async (plan: PublishedPlan) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublishedBarComponent],
      providers: [
        provideTranslateService(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: fightServiceToken, useValue: service },
        { provide: authenticationServiceToken, useValue: auth },
        { provide: DialogService, useValue: dialogs },
        { provide: FeedbackService, useValue: { enabled: () => Promise.resolve(feedback) } },
        { provide: ScreenNotificationsService, useValue: notification },
      ],
    });
    fixture = TestBed.createComponent(PublishedBarComponent);
    fixture.componentRef.setInput("published", plan);
    fixture.detectChanges();
    await settle();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    auth = { authenticated: true, authenticatedChanged: new EventEmitter<void>() };
    service = {
      likePlan: jest.fn(() => of({ likes: 8, liked: true })),
      bookmarkPlan: jest.fn(() => of({ bookmarked: true })),
      seenPlan: jest.fn(() => of(undefined)),
      getPublishedPlan: jest.fn(() => of(planOf({ liked: true }))),
      sendComplaint: jest.fn(() => of(undefined)),
      unpublishPlan: jest.fn(() => of(undefined)),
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
    await open(planOf());
    expect(element().textContent).toContain("Clean P1");
    expect(element().textContent).toContain("Vamp Fatale");
    expect(element().textContent).toContain("gallery.by");
    expect(buttons()).toEqual(["like", "bookmark", "save-copy", "report"]);
    expect(button("like").textContent).toContain("7");
  });

  it("has no Report where the site takes no feedback", async () => {
    feedback = false;
    await open(planOf());
    expect(buttons()).toEqual(["like", "bookmark", "save-copy"]);
  });

  it("offers a moderator Unpublish, and tells the owner where the plan is changed", async () => {
    await open(planOf({ canRemove: true }));
    expect(buttons()).toEqual(["like", "bookmark", "save-copy", "report", "unpublish"]);

    await open(planOf({ canRemove: true, mine: true }));
    expect(buttons()).toEqual(["bookmark", "save-copy"]);
    expect(element().querySelector(".say").textContent).toContain("gallery.bar.mine");
    expect(element().querySelector(".count").textContent).toContain("7");
  });

  it("gives the reason of a removed plan, which is not liked nor reported any more", async () => {
    await open(planOf({ mine: true, canRemove: true, removed: { reason: "Names", date: "2026-12-24T10:00:00Z" } }));
    expect(buttons()).toEqual(["save-copy"]);
    expect(element().querySelector(".say.removed").textContent).toContain("gallery.bar.removed");
  });

  it("likes and bookmarks the plan", async () => {
    await open(planOf());
    button("like").click();
    await settle();
    expect(service.likePlan).toHaveBeenCalledWith("p1", true);
    expect(button("like").getAttribute("aria-pressed")).toBe("true");
    expect(button("like").textContent).toContain("8");
    button("bookmark").click();
    await settle();
    expect(service.bookmarkPlan).toHaveBeenCalledWith("p1", true);
    expect(button("bookmark").getAttribute("aria-pressed")).toBe("true");
  });

  it("asks a visitor to sign in for both, then reads the plan as it is for them", async () => {
    auth.authenticated = false;
    const bar = await open(planOf());
    button("like").click();
    button("bookmark").click();
    expect(dialogs.openLogin).toHaveBeenCalledTimes(2);
    expect(service.likePlan).not.toHaveBeenCalled();

    auth.authenticated = true;
    auth.authenticatedChanged.emit();
    await settle();
    expect(service.getPublishedPlan).toHaveBeenCalledWith("p1");
    expect(bar.plan.liked).toBe(true);
  });

  it("says when a like did not work", async () => {
    service.likePlan.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    const bar = await open(planOf());
    await bar.like();
    expect(notification.error).toHaveBeenCalledWith("gallery.failed");
    expect([bar.plan.liked, bar.busy]).toEqual([false, false]);
  });

  it("tells the server that a bookmarked plan was opened, for a signed-in user only", async () => {
    await open(planOf());
    expect(service.seenPlan).not.toHaveBeenCalled();
    await open(planOf({ bookmarked: true }));
    expect(service.seenPlan).toHaveBeenCalledTimes(1);
    expect(service.seenPlan).toHaveBeenCalledWith("p1");
    // the page gives the same plan on every check
    fixture.detectChanges();
    expect(service.seenPlan).toHaveBeenCalledTimes(1);

    auth.authenticated = false;
    await open(planOf({ bookmarked: true }));
    expect(service.seenPlan).toHaveBeenCalledTimes(1);
  });

  it("asks the page to save a copy", async () => {
    const bar = await open(planOf());
    const saved = jest.fn();
    bar.saveCopy.subscribe(saved);
    button("save-copy").click();
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it("reports the plan with a reason, says thank you, and why one was not sent", async () => {
    await open(planOf());
    button("report").click();
    await settle();
    const data = dialogs.openReason.mock.calls[0][0] as ReasonDialogData;
    expect([data.subject, data.maxLength]).toEqual(["Clean P1", 1000]);
    expect(service.sendComplaint).toHaveBeenCalledWith("p1", "Names in it");
    expect(notification.success).toHaveBeenCalledWith("gallery.complaint.sent");
    expect(data.failureKey({ status: 429 })).toBe("gallery.complaint.rateLimited");
    expect(data.failureKey({ status: 502 })).toBe("gallery.complaint.failed");

    dialogs.openReason.mockResolvedValueOnce(undefined);
    button("report").click();
    await settle();
    expect(notification.success).toHaveBeenCalledTimes(1);
  });

  it("unpublishes for a moderator with a reason, and shows the plan as removed", async () => {
    const bar = await open(planOf({ canRemove: true }));
    button("unpublish").click();
    await settle();
    expect((dialogs.openReason.mock.calls[0][0] as ReasonDialogData).maxLength).toBe(500);
    expect(service.unpublishPlan).toHaveBeenCalledWith("p1", "Names in it");
    expect(bar.plan.removed.reason).toBe("Names in it");
    expect(buttons()).toEqual(["save-copy"]);
  });
});
