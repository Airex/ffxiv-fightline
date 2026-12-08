import { Inject, Injectable, NgZone } from "@angular/core";
import { DOCUMENT } from "@angular/common";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom } from "rxjs";

/** Google Identity Services: the Sign in with Google button. */
export const GOOGLE_IDENTITY_SCRIPT = "https://accounts.google.com/gsi/client";

/** What the button gives the page: an ID token that the server checks with Google. */
export type GoogleCredentialResponse = { credential: string };

/** The part of google.accounts.id this site uses. */
export interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
}

export type GoogleButtonOptions = {
  /** signin_with on the login dialog, continue_with where an account is linked. */
  text?: "signin_with" | "continue_with";
  dark?: boolean;
  /** The language of the site: en, de, fr, ja or cn. */
  language?: string;
};

/** Why the server refused a Google request; "unknown" when it did not say. */
export type GoogleErrorCode =
  | "invalidCredential"
  | "invalidUsername"
  | "usernameTaken"
  | "alreadyRegistered"
  | "linkedToOtherAccount"
  | "accountHasOtherGoogle"
  | "unknown";

const KNOWN_ERRORS: GoogleErrorCode[] = [
  "invalidCredential", "invalidUsername", "usernameTaken", "alreadyRegistered",
  "linkedToOtherAccount", "accountHasOtherGoogle",
];

export function googleErrorCode(error: unknown): GoogleErrorCode {
  const code = error instanceof HttpErrorResponse ? error.error?.error : undefined;
  return KNOWN_ERRORS.includes(code) ? code : "unknown";
}

/** The translation key of the message for a refused Google request. */
export function googleErrorKey(error: unknown): string {
  return "google.error." + googleErrorCode(error);
}

/** The locale of the button for a language of the site: Google says "zh-CN" where the site says "cn". */
export function googleLocale(language: string | undefined): string | undefined {
  if (!language) {
    return undefined;
  }
  return language === "cn" ? "zh-CN" : language;
}

/** Google allows a button 200 to 400 pixels wide. */
export function googleButtonWidth(available: number): number {
  return Math.max(200, Math.min(400, Math.floor(available) || 240));
}

const accountsId = (document: Document): GoogleAccountsId | undefined =>
  (document.defaultView as any)?.google?.accounts?.id;

/**
 * Shows the Sign in with Google button. The script of Google is loaded only when the
 * site offers Google sign-in (the server has a client id), and only once.
 *
 * Google is initialised once for the page, so one button at a time receives credentials:
 * the one rendered last.
 */
@Injectable()
export class GoogleIdentityService {
  private clientIdRequest?: Promise<string | null>;
  private ready?: Promise<GoogleAccountsId | null>;
  private handler?: (credential: string) => void;
  /** The button rendered last, while Google loads: released, or replaced by a later one, it is not shown. */
  private claim?: { onCredential: (credential: string) => void };

  constructor(
    private readonly http: HttpClient,
    @Inject("BASE_URL") private readonly basePath: string,
    private readonly zone: NgZone,
    @Inject(DOCUMENT) private readonly document: Document) {
  }

  /** The client id of the site, or null when Google sign-in is off or the server cannot be reached. */
  clientId(): Promise<string | null> {
    if (!this.clientIdRequest) {
      this.clientIdRequest = firstValueFrom(this.http.get<{ clientId: string | null }>(this.basePath + "api/google/config"))
        .then((config) => config?.clientId || null)
        .catch(() => {
          // asked again next time: the server may be back
          this.clientIdRequest = undefined;
          return null;
        });
    }
    return this.clientIdRequest;
  }

  available(): Promise<boolean> {
    return this.clientId().then((id) => !!id);
  }

  /**
   * Shows the button in the element; a credential the user gives goes to onCredential.
   * Resolves false, showing nothing, when Google sign-in is not available.
   */
  async renderButton(
    element: HTMLElement,
    onCredential: (credential: string) => void,
    options: GoogleButtonOptions = {}): Promise<boolean> {
    const claim = { onCredential };
    this.claim = claim;
    const id = await this.load();
    // its dialog closed while Google loaded, or another button was rendered since
    if (this.claim !== claim) {
      return false;
    }
    this.claim = undefined;
    if (!id) {
      return false;
    }
    this.handler = onCredential;
    id.renderButton(element, {
      type: "standard",
      size: "large",
      shape: "rectangular",
      logo_alignment: "left",
      text: options.text || "signin_with",
      theme: options.dark ? "filled_black" : "outline",
      width: googleButtonWidth(element.clientWidth),
      locale: googleLocale(options.language),
    });
    return true;
  }

  /** Stops giving credentials to the handler, as its dialog closes. */
  release(onCredential: (credential: string) => void): void {
    if (this.handler === onCredential) {
      this.handler = undefined;
    }
    if (this.claim?.onCredential === onCredential) {
      this.claim = undefined;
    }
  }

  private load(): Promise<GoogleAccountsId | null> {
    if (!this.ready) {
      this.ready = this.clientId()
        .then(async (clientId) => {
          if (!clientId) {
            // asked again next time: clientId() remembers a site without Google, not a failed request
            this.ready = undefined;
            return null;
          }
          await this.loadScript();
          const id = accountsId(this.document);
          if (!id) {
            throw new Error("Google Identity Services did not load");
          }
          id.initialize({
            client_id: clientId,
            // Google calls back outside of Angular
            callback: (response) => this.zone.run(() => this.handler?.(response.credential)),
            auto_select: false,
            cancel_on_tap_outside: true,
          });
          return id;
        })
        .catch(() => {
          // tried again next time: a blocked or failed script is not remembered
          this.ready = undefined;
          return null;
        });
    }
    return this.ready;
  }

  private loadScript(): Promise<void> {
    if (accountsId(this.document)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const script = this.document.createElement("script");
      script.src = GOOGLE_IDENTITY_SCRIPT;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error("Unable to load " + GOOGLE_IDENTITY_SCRIPT));
      };
      this.document.head.appendChild(script);
    });
  }
}
