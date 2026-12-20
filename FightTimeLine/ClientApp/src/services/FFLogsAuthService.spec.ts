import { HttpErrorResponse } from "@angular/common/http";
import { of, Subject, throwError } from "rxjs";
import { FFLogsAuthService, FFLOGS_CACHES } from "./FFLogsAuthService";

describe("FFLogsAuthService", () => {
  let get: jest.Mock;
  let post: jest.Mock;
  let confirm: jest.Mock;
  let afterClose: Subject<void>;
  let service: FFLogsAuthService;

  beforeEach(() => {
    localStorage.clear();
    get = jest.fn(() => of({ configured: true, connected: true, name: "User" }));
    post = jest.fn(() => of(null));
    afterClose = new Subject<void>();
    confirm = jest.fn(() => ({ afterClose }));
    const translate = { instant: (key: string) => key };
    service = new FFLogsAuthService({ get, post } as any, { confirm } as any, translate as any);
  });

  it("asks the server for the status once", async () => {
    const first = await service.load();
    const second = await service.load();

    expect(first).toEqual({ configured: true, connected: true, name: "User" });
    expect(second).toBe(first);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/api/fflogs/status");
    expect(service.status()).toEqual(first);
  });

  it("asks once for loads made at the same time", async () => {
    await Promise.all([service.refresh(), service.refresh()]);

    expect(get).toHaveBeenCalledTimes(1);
  });

  it("takes a server that does not answer for one without FFLogs", async () => {
    get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 504 })));

    expect(await service.load()).toEqual({ configured: false, connected: false, name: null });
  });

  it("takes only the fields it knows from the answer", async () => {
    get.mockReturnValue(of({ configured: 1, connected: 0, extra: "x" }));

    expect(await service.load()).toEqual({ configured: true, connected: false, name: null });
  });

  it("disconnects with the header and forgets the FFLogs data kept here, but not the zones", async () => {
    FFLOGS_CACHES.forEach(key => localStorage.setItem(key, "[]"));
    await service.load();

    expect(await service.disconnect()).toBe(true);

    expect(post).toHaveBeenCalledWith("/api/fflogs/logout", null, { headers: { "X-FTL-Request": "1" } });
    expect(localStorage.getItem("events_cache")).toBeNull();
    expect(localStorage.getItem("fights_cache")).toBeNull();
    // the report statistics' summaries of pulls name the players too
    expect(localStorage.getItem("pullstats_cache")).toBeNull();
    expect(localStorage.getItem("zones_cache")).toBe("[]");
    expect(service.status()).toEqual({ configured: true, connected: false, name: null });
  });

  it("asks the status again when disconnecting fails", async () => {
    await service.load();
    post.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    expect(await service.disconnect()).toBe(false);
    expect(get).toHaveBeenCalledTimes(2);
    expect(service.status()?.connected).toBe(true);
  });

  it("marks the browser disconnected", async () => {
    await service.load();

    service.markDisconnected();

    expect(service.status()).toEqual({ configured: true, connected: false, name: null });
  });

  it("asks to connect once however many loads need it, and resolves false when cancelled", async () => {
    const first = service.askToConnect();
    const second = service.askToConnect();

    expect(second).toBe(first);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toMatchObject({ nzTitle: "fflogs.connect.title", nzOkText: "fflogs.connect.button" });

    afterClose.next();
    expect(await first).toBe(false);

    service.askToConnect();
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("connects when the user agrees", async () => {
    jest.spyOn(service, "connect").mockResolvedValue({ configured: true, connected: true, name: "User" });

    const asked = service.askToConnect();
    confirm.mock.calls[0][0].nzOnOk();
    afterClose.next();

    expect(await asked).toBe(true);
  });

  describe("connect", () => {
    let open: jest.SpyInstance;
    let popup: { closed: boolean };

    beforeEach(() => {
      jest.useFakeTimers();
      popup = { closed: false };
      open = jest.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    });

    afterEach(() => {
      jest.useRealTimers();
      open.mockRestore();
    });

    it("opens the server's login in a popup that ends on the done page", () => {
      service.connect();

      expect(open.mock.calls[0][0]).toBe("/api/fflogs/login?returnUrl=%2Fapi%2Ffflogs%2Fdone");
    });

    it("asks the status again once the popup is closed", async () => {
      const connecting = service.connect();
      popup.closed = true;
      jest.advanceTimersByTime(600);

      expect(await connecting).toEqual({ configured: true, connected: true, name: "User" });
    });

    it("asks the status again when the popup says it is done", async () => {
      const connecting = service.connect();
      window.dispatchEvent(new MessageEvent("message", { origin: location.origin, source: popup as any, data: { type: "fflogs" } }));

      expect(await connecting).toEqual({ configured: true, connected: true, name: "User" });
      expect(get).toHaveBeenCalledTimes(1);
    });

    it("ignores messages from other origins", () => {
      service.connect();
      window.dispatchEvent(new MessageEvent("message", { origin: "https://example.com", source: popup as any, data: { type: "fflogs" } }));

      expect(get).not.toHaveBeenCalled();
    });
  });
});
