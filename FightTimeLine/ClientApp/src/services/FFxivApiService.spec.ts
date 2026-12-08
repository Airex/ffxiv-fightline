import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { FFXIVApiService, XIVAPI_BASE_URL, XivDescriptions } from "./FFxivApiService";
import { SessionStorageService } from "./SessionStorageService";

const ALL_LANGUAGES =
  "Description@lang(en)@as(html),Description@lang(de)@as(html),Description@lang(fr)@as(html),Description@lang(ja)@as(html)";

// As XIVAPI answers: keyed by the decorated field, with breaks and colours as HTML.
const localized = {
  "Description@lang(en)@as(html)": 'Reduces damage taken by 20%.<br><span style="color:rgba(0,204,34,1);">Duration: </span>20s',
  "Description@lang(de)@as(html)": 'Du verringerst erlittenen Schaden um 20&nbsp;%.<br><span style="color:rgba(0,204,34,1);">Dauer: </span>20 Sek.',
  "Description@lang(fr)@as(html)": 'Réduit de 20% vos dégâts subis.<br><span style="color:rgba(255,255,102,1);">Durée&nbsp;:</span> 20s',
  "Description@lang(ja)@as(html)": '一定時間、自身の被ダメージを20％軽減させる。<br><span style="color:rgba(0,204,34,1);">効果時間：</span>20秒',
};

const expected: XivDescriptions = {
  Description: localized["Description@lang(en)@as(html)"],
  Description_en: localized["Description@lang(en)@as(html)"],
  Description_de: localized["Description@lang(de)@as(html)"],
  Description_fr: localized["Description@lang(fr)@as(html)"],
  Description_ja: localized["Description@lang(ja)@as(html)"],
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

  it("does not reuse plain-text descriptions cached by older builds", () => {
    sessionStorage.setItem("xivapi2_undefined_7531", JSON.stringify({ Description: "plain", Description_en: "plain" }));

    let result: XivDescriptions | null = undefined;
    service.loadDescription(undefined, "7531").subscribe(r => result = r);

    http.expectOne(r => r.url.endsWith("/sheet/Action/7531")).flush({ transient: localized });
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
