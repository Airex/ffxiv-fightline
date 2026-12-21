import { ChangeDetectorRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { FeedbackError, FeedbackService } from "../../services/FeedbackService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { FeedbackDialogComponent } from "./feedbackDialog.component";

const PAGE = "https://www.ffxiv-fightline.com/abc#plan";

describe("FeedbackDialogComponent", () => {
  let send: jest.Mock;
  let answer: { resolve: () => void; reject: (error: unknown) => void };
  let ref: { destroy: jest.Mock };
  let notification: { success: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  const open = (href = PAGE) => new FeedbackDialogComponent(
    { send } as unknown as FeedbackService,
    notification as unknown as ScreenNotificationsService,
    { instant: (key: string) => key, getCurrentLang: () => "de" } as unknown as TranslateService,
    ref as unknown as NzModalRef,
    cdr as unknown as ChangeDetectorRef,
    { location: { href } } as unknown as Document);

  /** Lets the answer of the server reach the dialog. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    send = jest.fn(() => new Promise<void>((resolve, reject) => answer = { resolve, reject }));
    ref = { destroy: jest.fn() };
    notification = { success: jest.fn() };
    cdr = { markForCheck: jest.fn() };
  });

  it("sends nothing without a text", () => {
    const dialog = open();

    for (const text of ["", "   \n "]) {
      dialog.text = text;
      expect(dialog.canSend).toBe(false);
      dialog.onSend();
    }

    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing over the limits", () => {
    const dialog = open();

    dialog.text = "a".repeat(2001);
    expect(dialog.canSend).toBe(false);
    dialog.text = "a".repeat(2000);
    expect(dialog.canSend).toBe(true);
    dialog.contact = "c".repeat(101);
    expect(dialog.canSend).toBe(false);
  });

  it("sends the text, the contact, the page it was opened on and the language, then closes", async () => {
    const dialog = open();
    dialog.text = "  The shield looks wrong \n";
    dialog.contact = " someone ";

    dialog.onSend();
    expect(send).toHaveBeenCalledWith({ text: "The shield looks wrong", contact: "someone", page: PAGE, language: "de" });
    expect(dialog.sending).toBe(true);
    expect(dialog.canSend).toBe(false);
    dialog.onSend();
    expect(send).toHaveBeenCalledTimes(1);

    answer.resolve();
    await settle();
    expect(notification.success).toHaveBeenCalledWith("dialog.feedback.sent");
    expect(ref.destroy).toHaveBeenCalledWith(true);
  });

  it("sends no contact when none was typed", () => {
    const dialog = open();
    dialog.text = "Idea";
    dialog.contact = "   ";

    dialog.onSend();

    expect(send.mock.calls[0][0].contact).toBeUndefined();
  });

  it.each([
    [new FeedbackError("rateLimited"), "rateLimited"],
    [new FeedbackError("failed"), "failed"],
    [new Error("?"), "failed"],
  ])("stays open with the text kept when it was not sent, and marks the view: %s", async (error, failure) => {
    const dialog = open();
    dialog.text = "The shield looks wrong";

    dialog.onSend();
    answer.reject(error);
    await settle();

    expect(dialog.failure).toBe(failure);
    expect(dialog.sending).toBe(false);
    expect(dialog.text).toBe("The shield looks wrong");
    expect(dialog.canSend).toBe(true);
    expect(ref.destroy).not.toHaveBeenCalled();
    expect(notification.success).not.toHaveBeenCalled();
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("closes without sending on Cancel", () => {
    open().onCancel();

    expect(ref.destroy).toHaveBeenCalledWith(false);
    expect(send).not.toHaveBeenCalled();
  });

  describe("drawn", () => {
    function draw() {
      TestBed.configureTestingModule({
        imports: [FeedbackDialogComponent],
        providers: [
          provideTranslateService(),
          { provide: FeedbackService, useValue: { send } },
          { provide: ScreenNotificationsService, useValue: notification },
          // the footer goes to the modal: here it is only handed over
          { provide: NzModalRef, useValue: { ...ref, updateConfig: jest.fn() } },
        ],
      });
      const fixture = TestBed.createComponent(FeedbackDialogComponent);
      fixture.autoDetectChanges();
      return fixture;
    }

    it("counts the characters of the text against the limit", async () => {
      const fixture = draw();
      const root: HTMLElement = fixture.nativeElement;
      const textarea = root.querySelector<HTMLTextAreaElement>("textarea");

      expect(root.querySelector(".feedback-count").textContent.trim()).toBe("0 / 2000");
      expect(textarea.maxLength).toBe(2000);
      // ngModel takes its first value after the first draw
      await fixture.whenStable();
      textarea.value = "Hello";
      textarea.dispatchEvent(new Event("input"));
      await fixture.whenStable();

      expect(root.querySelector(".feedback-count").textContent.trim()).toBe("5 / 2000");
      expect(fixture.componentInstance.canSend).toBe(true);
    });

    it("shows the page that is sent, read-only, and links the privacy policy", () => {
      const root: HTMLElement = draw().nativeElement;
      const page = root.querySelector<HTMLInputElement>("#feedback-page");

      expect(page.readOnly).toBe(true);
      expect(page.value).toBe(document.location.href);
      expect(root.querySelector(".feedback-note a").getAttribute("href")).toBe("/privacy");
    });

    it("says when there were too many messages", async () => {
      const fixture = draw();
      const dialog = fixture.componentInstance;
      dialog.text = "Hello";

      dialog.onSend();
      answer.reject(new FeedbackError("rateLimited"));
      await settle();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector("nz-alert").textContent).toContain("dialog.feedback.rateLimited");
    });
  });
});
