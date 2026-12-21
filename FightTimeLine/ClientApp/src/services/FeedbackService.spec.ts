import { HttpErrorResponse, provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";
import { FeedbackService } from "./FeedbackService";

describe("FeedbackService", () => {
  const message = { text: "The shield looks wrong", contact: "someone", page: "https://example.org/abc", language: "en" };

  const failing = (status: number) =>
    new FeedbackService({ post: () => throwError(() => new HttpErrorResponse({ status })) } as any).send(message);

  it("sends the message to our own server, with the header it needs", async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const sent = TestBed.inject(FeedbackService).send(message);

    const request = http.expectOne("/api/feedback");
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toEqual(message);
    expect(request.request.headers.get("X-FTL-Request")).toBe("1");
    request.flush(null, { status: 204, statusText: "No Content" });

    await expect(sent).resolves.toBeUndefined();
    http.verify();
  });

  it.each([
    [429, "rateLimited"],
    [400, "failed"],
    [404, "failed"],
    [502, "failed"],
    [0, "failed"],
  ])("says why a message was not sent: %s", async (status, reason) => {
    await expect(failing(status)).rejects.toMatchObject({ name: "FeedbackError", reason });
  });

  it("asks the server once whether feedback is on", async () => {
    const get = jest.fn(() => of({ enabled: true }));
    const service = new FeedbackService({ get } as any);

    expect(await service.enabled()).toBe(true);
    expect(await service.enabled()).toBe(true);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/api/feedback/enabled");
  });

  it.each([[{ enabled: false }], [{}], [null], [{ enabled: "true" }]])("is off when the server says so: %j", async (answer) => {
    expect(await new FeedbackService({ get: () => of(answer) } as any).enabled()).toBe(false);
  });

  it("is off when the server cannot be reached, and asks again next time", async () => {
    const get = jest.fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
      .mockReturnValueOnce(of({ enabled: true }));
    const service = new FeedbackService({ get } as any);

    expect(await service.enabled()).toBe(false);
    expect(await service.enabled()).toBe(true);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
