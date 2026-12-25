import { ChangeDetectorRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { ReasonDialogComponent, ReasonDialogData } from "./reasonDialog.component";

describe("ReasonDialogComponent", () => {
  let send: jest.Mock;
  let ref: { close: jest.Mock; destroy: jest.Mock };
  let data: ReasonDialogData;
  const open = () => new ReasonDialogComponent(ref as unknown as NzModalRef, data, { markForCheck: jest.fn() } as unknown as ChangeDetectorRef);

  beforeEach(() => {
    send = jest.fn(() => Promise.resolve());
    ref = { close: jest.fn(), destroy: jest.fn() };
    data = {
      titleKey: "gallery.complaint.title", subject: "Clean <b>P1</b>", labelKey: "gallery.complaint.reason", noteKey: "gallery.complaint.note",
      okKey: "gallery.complaint.send", maxLength: 10, send, failureKey: () => "gallery.complaint.rateLimited",
    };
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("sends nothing without a reason or with one that is too long", async () => {
    const dialog = open();
    for (const reason of ["", "  \n ", "x".repeat(11)]) {
      dialog.reason = reason;
      expect(dialog.canSend).toBe(false);
      await dialog.send();
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("sends the reason without the spaces around it, and closes with it", async () => {
    const dialog = open();
    dialog.reason = "  Spam ";

    await dialog.send();

    expect(send).toHaveBeenCalledWith("Spam");
    expect(ref.close).toHaveBeenCalledWith("Spam");
  });

  it("stays open with the reason when it was not sent, and says why", async () => {
    send.mockRejectedValueOnce({ status: 429 });
    const dialog = open();
    dialog.reason = "Spam";

    await dialog.send();
    expect(ref.close).not.toHaveBeenCalled();
    expect([dialog.reason, dialog.failure, dialog.sending]).toEqual(["Spam", "gallery.complaint.rateLimited", false]);

    await dialog.send();
    expect(ref.close).toHaveBeenCalledWith("Spam");
  });

  it("shows what it is about as text", () => {
    TestBed.configureTestingModule({
      imports: [ReasonDialogComponent],
      providers: [provideTranslateService(), { provide: NZ_MODAL_DATA, useValue: data }, { provide: NzModalRef, useValue: { ...ref, updateConfig: jest.fn() } }],
    });
    const fixture = TestBed.createComponent(ReasonDialogComponent);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector(".subject").textContent).toBe("Clean <b>P1</b>");
    expect(element.querySelector("textarea").maxLength).toBe(10);
  });
});
