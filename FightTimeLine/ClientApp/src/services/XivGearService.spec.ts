import { HttpErrorResponse, provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";
import { XivGearService } from "./XivGearService";

describe("XivGearService", () => {
  const sheet = { page: "bis|war|current", name: "Warrior", sets: [] };
  const failing = (status: number, error: unknown) =>
    new XivGearService({ get: () => throwError(() => new HttpErrorResponse({ status, error })) } as any).sheet("bis|war|current", false);

  it("asks our own server, with the header it needs", async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const answer = TestBed.inject(XivGearService).sheet("bis|war|current", true);

    const request = http.expectOne((r) => r.url === "/api/xivgear/sheet");
    expect(request.request.method).toBe("GET");
    expect(request.request.urlWithParams).toBe("/api/xivgear/sheet?page=bis%7Cwar%7Ccurrent&party=true");
    expect(request.request.headers.get("X-FTL-Request")).toBe("1");
    request.flush(sheet);

    expect(await answer).toEqual(sheet);
    http.verify();
  });

  it.each([
    [404, { error: "notFound" }, "notFound"],
    [429, { error: "rateLimited" }, "rateLimited"],
    [502, { error: "unavailable" }, "unavailable"],
    [400, { error: "invalidRequest" }, "unavailable"],
    [0, null, "unavailable"],
    [500, "<html>", "unavailable"],
  ])("says why there is no sheet: %s %j", async (status, error, reason) => {
    await expect(failing(status, error)).rejects.toMatchObject({ name: "GearError", reason });
  });

  it("takes an answer without sets for none", async () => {
    await expect(new XivGearService({ get: () => of({}) } as any).sheet("bis|war|current", false)).rejects.toMatchObject({ reason: "unavailable" });
  });

  it("keeps nothing in the browser's storage", async () => {
    localStorage.clear();
    await new XivGearService({ get: () => of(sheet) } as any).sheet("bis|war|current", false);
    expect(localStorage.length).toBe(0);
  });
});
