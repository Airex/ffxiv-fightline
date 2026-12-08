import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { FFXIVApiService, XIVAPI_BASE_URL, XivDescriptions } from "./FFxivApiService";
import { SessionStorageService } from "./SessionStorageService";

const ALL_LANGUAGES = "Description@lang(en),Description@lang(de),Description@lang(fr),Description@lang(ja)";

const localized = {
  "Description@lang(en)": "Reduces damage taken by 20%.",
  "Description@lang(de)": "Du verringerst erlittenen Schaden um 20 %.",
  "Description@lang(fr)": "Réduit de 20% vos dégâts subis.",
  "Description@lang(ja)": "一定時間、自身の被ダメージを20％軽減させる。",
};

const expected: XivDescriptions = {
  Description: localized["Description@lang(en)"],
  Description_en: localized["Description@lang(en)"],
  Description_de: localized["Description@lang(de)"],
  Description_fr: localized["Description@lang(fr)"],
  Description_ja: localized["Description@lang(ja)"],
};

describe("FFXIVApiService", () => {
  let service: FFXIVApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [FFXIVApiService, SessionStorageService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FFXIVApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("reads action descriptions from the transient sheet", () => {
    let result: XivDescriptions | null = undefined;
    service.loadDescription(undefined, "7531").subscribe(r => result = r);

    const req = http.expectOne(r => r.url === `${XIVAPI_BASE_URL}/sheet/Action/7531`);
    expect(req.request.params.get("fields")).toBe("Name");
    expect(req.request.params.get("transient")).toBe(ALL_LANGUAGES);
    req.flush({ row_id: 7531, fields: { Name: "Rampart" }, transient: localized });

    expect(result).toEqual(expected);
  });

  it("reads item descriptions from the item fields", () => {
    let result: XivDescriptions | null = undefined;
    service.loadDescription("item", 27999).subscribe(r => result = r);

    const req = http.expectOne(r => r.url === `${XIVAPI_BASE_URL}/sheet/Item/27999`);
    expect(req.request.params.get("fields")).toBe(ALL_LANGUAGES);
    expect(req.request.params.has("transient")).toBe(false);
    req.flush({ row_id: 27999, fields: localized });

    expect(result).toEqual(expected);
  });

  it("serves a second request for the same row from the session cache", () => {
    service.loadDescription(undefined, "7531").subscribe();
    http.expectOne(r => r.url.endsWith("/sheet/Action/7531")).flush({ transient: localized });

    let result: XivDescriptions | null = undefined;
    service.loadDescription(undefined, "7531").subscribe(r => result = r);

    http.expectNone(r => r.url.endsWith("/sheet/Action/7531"));
    expect(result).toEqual(expected);
  });

  it("emits null and caches nothing when the row is missing", () => {
    let result: XivDescriptions | null = undefined;
    service.loadDescription(undefined, "99999999").subscribe(r => result = r);

    http.expectOne(r => r.url.endsWith("/sheet/Action/99999999"))
      .flush({ code: 404, message: "not found" }, { status: 404, statusText: "Not Found" });

    expect(result).toBeNull();
    service.loadDescription(undefined, "99999999").subscribe();
    http.expectOne(r => r.url.endsWith("/sheet/Action/99999999")).flush({ transient: localized });
  });
});
