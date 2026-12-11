import {
  clearAnalyticsCookies,
  CONSENT_KEY,
  CONSENT_VERSION,
  ConsentService,
  consentRecord,
  cookieDomains,
  isAnalyticsCookie,
  readConsent
} from "./ConsentService";

describe("readConsent", () => {
  const storage = (value: string | null) => ({ getItem: (key: string) => (key === CONSENT_KEY ? value : null) });

  it("is null before the visitor answers", () => {
    expect(readConsent(storage(null))).toBeNull();
    expect(readConsent(undefined)).toBeNull();
  });

  it("reads a choice of the current version", () => {
    const record = consentRecord("granted", new Date(Date.UTC(2026, 11, 11, 10, 0, 0)));

    expect(readConsent(storage(JSON.stringify(record)))).toEqual({
      analytics: "granted", date: "2026-12-11T10:00:00.000Z", version: CONSENT_VERSION
    });
  });

  it("asks again after the version changes, and ignores anything it cannot read", () => {
    expect(readConsent(storage(JSON.stringify({ analytics: "granted", date: "x", version: CONSENT_VERSION - 1 })))).toBeNull();
    expect(readConsent(storage(JSON.stringify({ analytics: "yes", date: "x", version: CONSENT_VERSION })))).toBeNull();
    expect(readConsent(storage("{not json"))).toBeNull();
  });
});

describe("analytics cookies", () => {
  it("are the Google Analytics ones only", () => {
    expect(["_ga", "_ga_ABC123", "_gid", "_gat", "_gat_UA1"].every(isAnalyticsCookie)).toBe(true);
    expect(["lang", "_gab", "ga", "theme"].some(isAnalyticsCookie)).toBe(false);
  });

  it("are removed on the host and on each parent domain below the top one", () => {
    expect(cookieDomains("www.ffxiv-fightline.com")).toEqual(["www.ffxiv-fightline.com", ".ffxiv-fightline.com"]);
    expect(cookieDomains("localhost")).toEqual(["localhost"]);
  });

  it("are expired one by one, other cookies left alone", () => {
    const written: string[] = [];
    const doc = {
      location: { hostname: "ffxiv-fightline.com" },
      get cookie() { return "_ga=GA1.1.1; lang=en; _ga_XYZ=GS1.1"; },
      set cookie(value: string) { written.push(value); }
    };

    clearAnalyticsCookies(doc);

    expect(written).toEqual([
      "_ga=; Max-Age=0; path=/",
      "_ga=; Max-Age=0; path=/; domain=ffxiv-fightline.com",
      "_ga_XYZ=; Max-Age=0; path=/",
      "_ga_XYZ=; Max-Age=0; path=/; domain=ffxiv-fightline.com",
    ]);
  });
});

describe("ConsentService", () => {
  let gtag: jest.Mock;

  beforeEach(() => {
    localStorage.clear();
    gtag = jest.fn();
    (window as any).gtag = gtag;
  });

  afterEach(() => delete (window as any).gtag);

  it("asks a visitor who has not answered, and analytics stays denied", () => {
    const service = new ConsentService();

    expect(service.asking.value).toBe(true);
    expect(service.answered).toBe(false);
    expect(service.analytics).toBe("denied");
  });

  it("keeps the choice with its date, tells consent mode, and stops asking", () => {
    const service = new ConsentService();

    service.choose("granted");

    expect(gtag).toHaveBeenCalledWith("consent", "update", { analytics_storage: "granted" });
    expect(readConsent(localStorage)?.analytics).toBe("granted");
    expect(readConsent(localStorage)?.date).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    expect(service.asking.value).toBe(false);
    expect(new ConsentService().asking.value).toBe(false);
  });

  it("can be asked again and changed, and closed without changing", () => {
    const service = new ConsentService();
    service.choose("granted");

    service.reopen();
    expect(service.asking.value).toBe(true);
    service.dismiss();
    expect(service.asking.value).toBe(false);
    expect(service.analytics).toBe("granted");

    service.reopen();
    service.choose("denied");
    expect(gtag).toHaveBeenLastCalledWith("consent", "update", { analytics_storage: "denied" });
    expect(service.analytics).toBe("denied");
  });

  it("cannot be closed before the first answer", () => {
    const service = new ConsentService();

    service.dismiss();

    expect(service.asking.value).toBe(true);
  });

  it("works where Tag Manager did not load", () => {
    delete (window as any).gtag;
    const service = new ConsentService();

    expect(() => service.choose("granted")).not.toThrow();
    expect(service.analytics).toBe("granted");
  });
});
