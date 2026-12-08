import { HttpErrorResponse } from "@angular/common/http";
import { NgZone } from "@angular/core";
import { Observable, of, Subject, throwError } from "rxjs";
import {
  GOOGLE_IDENTITY_SCRIPT, GoogleAccountsId, GoogleCredentialResponse, GoogleIdentityService,
  googleButtonWidth, googleErrorCode, googleErrorKey, googleLocale,
} from "./GoogleIdentityService";

class FakeGoogle implements GoogleAccountsId {
  initialized: { client_id: string; callback: (r: GoogleCredentialResponse) => void }[] = [];
  rendered: { parent: HTMLElement; options: Record<string, unknown> }[] = [];

  initialize(config: { client_id: string; callback: (r: GoogleCredentialResponse) => void }): void {
    this.initialized.push(config);
  }

  renderButton(parent: HTMLElement, options: Record<string, unknown>): void {
    this.rendered.push({ parent, options });
  }

  /** The user picks an account: Google calls the page back. */
  signIn(credential: string): void {
    this.initialized[this.initialized.length - 1].callback({ credential });
  }
}

const zone = { run: (fn: () => unknown) => fn() } as unknown as NgZone;

function service(config: () => Observable<{ clientId: string | null }>): { service: GoogleIdentityService; requests: () => number } {
  let requests = 0;
  const http = { get: () => { requests++; return config(); } } as any;
  return { service: new GoogleIdentityService(http, "/", zone, document), requests: () => requests };
}

const scriptTags = () => document.querySelectorAll(`script[src="${GOOGLE_IDENTITY_SCRIPT}"]`).length;

describe("GoogleIdentityService", () => {
  let google: FakeGoogle;

  beforeEach(() => {
    google = new FakeGoogle();
    (window as any).google = { accounts: { id: google } };
  });

  afterEach(() => {
    delete (window as any).google;
    document.querySelectorAll(`script[src="${GOOGLE_IDENTITY_SCRIPT}"]`).forEach((s) => s.remove());
  });

  it("is not available when the server has no client id", async () => {
    const { service: s } = service(() => of({ clientId: null }));

    expect(await s.available()).toBe(false);
    expect(await s.renderButton(document.createElement("div"), () => { })).toBe(false);
    expect(google.initialized).toEqual([]);
  });

  it("does not load the script of Google when the site does not offer it", async () => {
    delete (window as any).google;
    const { service: s } = service(() => of({ clientId: null }));

    await s.renderButton(document.createElement("div"), () => { });

    expect(scriptTags()).toBe(0);
  });

  it("asks the server for the client id once", async () => {
    const { service: s, requests } = service(() => of({ clientId: "id" }));

    await s.available();
    await s.available();
    await s.renderButton(document.createElement("div"), () => { });

    expect(requests()).toBe(1);
  });

  it("asks again when the server could not be reached", async () => {
    let fail = true;
    const { service: s, requests } = service(() => fail ? throwError(() => new Error("offline")) : of({ clientId: "id" }));

    expect(await s.renderButton(document.createElement("div"), () => { })).toBe(false);
    fail = false;
    expect(await s.renderButton(document.createElement("div"), () => { })).toBe(true);

    expect(requests()).toBe(2);
  });

  it("initialises Google once, with the client id, and renders each button", async () => {
    const { service: s } = service(() => of({ clientId: "id" }));
    const first = document.createElement("div");
    const second = document.createElement("div");

    await s.renderButton(first, () => { });
    await s.renderButton(second, () => { }, { text: "continue_with", dark: true, language: "cn" });

    expect(google.initialized.map((c) => c.client_id)).toEqual(["id"]);
    expect(google.rendered.map((r) => r.parent)).toEqual([first, second]);
    expect(google.rendered[1].options).toEqual(expect.objectContaining({
      text: "continue_with", theme: "filled_black", locale: "zh-CN",
    }));
  });

  it("gives a credential to the button rendered last", async () => {
    const { service: s } = service(() => of({ clientId: "id" }));
    const received: string[] = [];

    await s.renderButton(document.createElement("div"), (c) => received.push("first " + c));
    await s.renderButton(document.createElement("div"), (c) => received.push("second " + c));
    google.signIn("token");

    expect(received).toEqual(["second token"]);
  });

  it("gives no credential to a handler released", async () => {
    const { service: s } = service(() => of({ clientId: "id" }));
    const received: string[] = [];
    const handler = (c: string) => received.push(c);

    await s.renderButton(document.createElement("div"), handler);
    s.release(handler);
    google.signIn("token");

    expect(received).toEqual([]);
  });

  it("keeps the handler of another button when an old one is released", async () => {
    const { service: s } = service(() => of({ clientId: "id" }));
    const received: string[] = [];
    const old = () => received.push("old");

    await s.renderButton(document.createElement("div"), old);
    await s.renderButton(document.createElement("div"), (c) => received.push(c));
    s.release(old);
    google.signIn("token");

    expect(received).toEqual(["token"]);
  });

  it("shows nothing, and takes no credential, for a dialog closed while Google loads", async () => {
    const config = new Subject<{ clientId: string | null }>();
    const { service: s } = service(() => config);
    const received: string[] = [];
    const handler = (c: string) => received.push(c);

    const rendered = s.renderButton(document.createElement("div"), handler);
    s.release(handler);
    config.next({ clientId: "id" });
    config.complete();

    expect(await rendered).toBe(false);
    expect(google.rendered).toEqual([]);
    google.signIn("token");
    expect(received).toEqual([]);
  });

  it("shows only the button rendered last when the first is still loading", async () => {
    const config = new Subject<{ clientId: string | null }>();
    const { service: s } = service(() => config);
    const received: string[] = [];
    const first = document.createElement("div");
    const second = document.createElement("div");

    const firstRendered = s.renderButton(first, (c) => received.push("first " + c));
    const secondRendered = s.renderButton(second, (c) => received.push("second " + c));
    config.next({ clientId: "id" });
    config.complete();

    expect(await firstRendered).toBe(false);
    expect(await secondRendered).toBe(true);
    expect(google.rendered.map((r) => r.parent)).toEqual([second]);
    google.signIn("token");
    expect(received).toEqual(["second token"]);
  });

  it("shows the button on its way when the dialog of an older one closes", async () => {
    const { service: s } = service(() => of({ clientId: "id" }));
    const received: string[] = [];
    const old = () => received.push("old");
    const element = document.createElement("div");
    await s.renderButton(document.createElement("div"), old);

    const rendered = s.renderButton(element, (c) => received.push(c));
    s.release(old);

    expect(await rendered).toBe(true);
    expect(google.rendered[google.rendered.length - 1].parent).toBe(element);
    google.signIn("token");
    expect(received).toEqual(["token"]);
  });

  it("loads the script of Google when it is not on the page", async () => {
    delete (window as any).google;
    const { service: s } = service(() => of({ clientId: "id" }));

    const rendered = s.renderButton(document.createElement("div"), () => { });
    await new Promise((resolve) => setTimeout(resolve));
    const script = document.querySelector(`script[src="${GOOGLE_IDENTITY_SCRIPT}"]`) as HTMLScriptElement;
    (window as any).google = { accounts: { id: google } };
    script.onload!(new Event("load"));

    expect(await rendered).toBe(true);
    expect(google.initialized.length).toBe(1);
  });

  it("shows nothing, and tries again later, when the script cannot be loaded", async () => {
    delete (window as any).google;
    const { service: s } = service(() => of({ clientId: "id" }));

    const rendered = s.renderButton(document.createElement("div"), () => { });
    await new Promise((resolve) => setTimeout(resolve));
    const script = document.querySelector(`script[src="${GOOGLE_IDENTITY_SCRIPT}"]`) as HTMLScriptElement;
    script.onerror!(new Event("error"));

    expect(await rendered).toBe(false);
    expect(scriptTags()).toBe(0);
  });
});

describe("googleErrorCode", () => {
  const refused = (error: string) => new HttpErrorResponse({ status: 409, error: { error } });

  it("takes the reason the server gave", () => {
    expect(googleErrorCode(refused("usernameTaken"))).toBe("usernameTaken");
    expect(googleErrorKey(refused("linkedToOtherAccount"))).toBe("google.error.linkedToOtherAccount");
  });

  it("does not take a reason it does not know", () => {
    expect(googleErrorCode(refused("somethingElse"))).toBe("unknown");
    expect(googleErrorCode(new HttpErrorResponse({ status: 0 }))).toBe("unknown");
    expect(googleErrorCode(new Error("The server did not sign in"))).toBe("unknown");
  });
});

describe("googleLocale", () => {
  it("names Chinese as Google does", () => {
    expect(googleLocale("cn")).toBe("zh-CN");
    expect(googleLocale("ja")).toBe("ja");
    expect(googleLocale(undefined)).toBeUndefined();
  });
});

describe("googleButtonWidth", () => {
  it("keeps to the 200 to 400 pixels Google allows", () => {
    expect(googleButtonWidth(217)).toBe(217);
    expect(googleButtonWidth(120)).toBe(200);
    expect(googleButtonWidth(900)).toBe(400);
    expect(googleButtonWidth(0)).toBe(240);
  });
});
