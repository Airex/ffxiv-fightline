import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { GoogleIdentityService } from "../../services/GoogleIdentityService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { GoogleLinkDialogComponent } from "./googleLinkDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("GoogleLinkDialogComponent", () => {
  let link: Subject<unknown>;
  let googleShown: { resolve: (shown: boolean) => void };
  let cdr: { markForCheck: jest.Mock };

  const open = () => {
    const dialog = new GoogleLinkDialogComponent(
      { linkGoogle: () => link } as unknown as IAuthenticationService,
      {
        renderButton: () => new Promise<boolean>((resolve) => (googleShown = { resolve })),
        release: jest.fn(),
      } as unknown as GoogleIdentityService,
      { error: jest.fn(), success: jest.fn() } as unknown as ScreenNotificationsService,
      { instant: (key: string) => key, getCurrentLang: () => "en" } as unknown as TranslateService,
      { destroy: jest.fn() } as unknown as NzModalRef,
      cdr as unknown as ChangeDetectorRef);
    dialog.googleButton = new ElementRef(document.createElement("div"));
    dialog.ngAfterViewInit();
    return dialog;
  };

  beforeEach(() => {
    link = new Subject();
    cdr = { markForCheck: jest.fn() };
  });

  it("marks the view when Google cannot show its button", async () => {
    const dialog = open();

    googleShown.resolve(false);
    await Promise.resolve();

    expect(dialog.unavailable).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("marks the view when Google hands a credential and when the link fails", () => {
    const dialog = open();

    dialog.onGoogleCredential("token");
    expect(dialog.loading).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    link.error(new Error("refused"));
    expect(dialog.loading).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(2);
  });
});
