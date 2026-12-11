import { Injectable } from "@angular/core";
import { BehaviorSubject } from "rxjs";

/**
 * Whether the visitor allows Google Analytics. Until they answer, Google's consent mode keeps
 * analytics_storage "denied" (set in index.html before Tag Manager loads): no analytics cookies.
 * Ads storage is always denied: the site has no ads.
 */
export type AnalyticsChoice = "granted" | "denied";

/** The localStorage key of the choice. index.html reads it too, before Tag Manager starts. */
export const CONSENT_KEY = "consent";

/**
 * Raise it when the site starts using analytics for something new: every visitor is asked again.
 * index.html compares with the same number.
 */
export const CONSENT_VERSION = 1;

/** The choice as it is kept: also the visitor's record of what they agreed to, and when. */
export interface ConsentRecord {
  analytics: AnalyticsChoice;
  /** When the choice was made, in UTC (ISO 8601). */
  date: string;
  version: number;
}

/** The stored choice, or null when the visitor has not answered the current version. */
export function readConsent(storage: Pick<Storage, "getItem"> | undefined | null): ConsentRecord | null {
  try {
    const record = JSON.parse(storage?.getItem(CONSENT_KEY) || "null") as ConsentRecord | null;
    if (!record || record.version !== CONSENT_VERSION
      || (record.analytics !== "granted" && record.analytics !== "denied")) {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export function consentRecord(analytics: AnalyticsChoice, now: Date): ConsentRecord {
  return { analytics, date: now.toISOString(), version: CONSENT_VERSION };
}

/** The names of the Google Analytics cookies: _ga, and _ga_<measurement id>. */
export function isAnalyticsCookie(name: string): boolean {
  return name === "_ga" || name.startsWith("_ga_") || name === "_gid" || name === "_gat" || name.startsWith("_gat_");
}

/**
 * The domains a cookie of this host may be set on: the host and each parent domain with a dot
 * ("www.ffxiv-fightline.com" → itself, ".ffxiv-fightline.com"). Google Analytics sets its cookies
 * on the highest one it may.
 */
export function cookieDomains(host: string): string[] {
  const parts = host.split(".");
  const domains = [host];
  for (let i = 1; i < parts.length - 1; i++) {
    domains.push("." + parts.slice(i).join("."));
  }
  return domains;
}

/** Removes the analytics cookies set while analytics was allowed. */
export function clearAnalyticsCookies(doc: Pick<Document, "cookie"> & { location?: { hostname: string } }): void {
  const names = (doc.cookie || "")
    .split(";")
    .map((pair) => pair.split("=")[0].trim())
    .filter(isAnalyticsCookie);
  const domains = cookieDomains(doc.location?.hostname || "");
  for (const name of names) {
    doc.cookie = `${name}=; Max-Age=0; path=/`;
    for (const domain of domains) {
      doc.cookie = `${name}=; Max-Age=0; path=/; domain=${domain}`;
    }
  }
}

type Gtag = (...args: unknown[]) => void;

/**
 * Keeps the visitor's analytics choice and tells Google's consent mode about it. Tag Manager is
 * loaded on every page (Google's advice): while the choice is "denied" it sets no cookies.
 */
@Injectable({ providedIn: "root" })
export class ConsentService {
  /** True while the banner should ask: no answer yet, or the visitor opened Cookie settings. */
  readonly asking = new BehaviorSubject<boolean>(false);

  constructor() {
    this.asking.next(readConsent(this.storage) === null);
  }

  /** The current choice; "denied" until the visitor allows analytics. */
  get analytics(): AnalyticsChoice {
    return readConsent(this.storage)?.analytics || "denied";
  }

  /** Whether the visitor has answered at all. */
  get answered(): boolean {
    return readConsent(this.storage) !== null;
  }

  choose(analytics: AnalyticsChoice): void {
    try {
      this.storage?.setItem(CONSENT_KEY, JSON.stringify(consentRecord(analytics, new Date())));
    } catch {
      // no storage: the choice holds until the page is left, and the banner asks again next time
    }
    this.gtag?.("consent", "update", { analytics_storage: analytics });
    if (analytics === "denied") {
      clearAnalyticsCookies(document);
    }
    this.asking.next(false);
  }

  /** Help → Cookie settings: the banner asks again, showing the current choice. */
  reopen(): void {
    this.asking.next(true);
  }

  /** Closes the banner a visitor reopened without changing their choice. */
  dismiss(): void {
    if (this.answered) {
      this.asking.next(false);
    }
  }

  private get storage(): Storage | undefined {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  }

  private get gtag(): Gtag | undefined {
    const gtag = (window as unknown as { gtag?: Gtag }).gtag;
    return typeof gtag === "function" ? gtag : undefined;
  }
}
