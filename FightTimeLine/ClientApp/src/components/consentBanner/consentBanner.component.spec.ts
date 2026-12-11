import { ChangeDetectorRef } from "@angular/core";
import { ConsentService } from "../../services/ConsentService";
import { ConsentBannerComponent } from "./consentBanner.component";
import { LegalFooterComponent } from "../legalFooter/legalFooter.component";

describe("ConsentBannerComponent", () => {
  let consent: ConsentService;
  let cdr: { markForCheck: jest.Mock };

  beforeEach(() => {
    localStorage.clear();
    consent = new ConsentService();
    cdr = { markForCheck: jest.fn() };
  });

  const open = () => {
    const banner = new ConsentBannerComponent(consent, cdr as unknown as ChangeDetectorRef);
    banner.ngOnInit();
    return banner;
  };

  it("shows until the visitor answers, with no answer chosen for them", () => {
    const banner = open();

    expect(banner.visible).toBe(true);
    expect(banner.current).toBeNull();

    banner.choose("denied");

    expect(banner.visible).toBe(false);
    expect(consent.analytics).toBe("denied");
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it("opens again from Cookie settings in the footer, showing the choice made", () => {
    const banner = open();
    banner.choose("granted");

    new LegalFooterComponent(consent).cookieSettings();

    expect(banner.visible).toBe(true);
    expect(banner.current).toBe("granted");
    banner.close();
    expect(banner.visible).toBe(false);
  });

  it("stops listening when it goes", () => {
    const banner = open();
    banner.ngOnDestroy();
    cdr.markForCheck.mockClear();

    consent.reopen();

    expect(cdr.markForCheck).not.toHaveBeenCalled();
  });
});
