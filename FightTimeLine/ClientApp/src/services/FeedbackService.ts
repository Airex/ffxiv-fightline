import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { FFLOGS_HEADERS } from "./FFLogsAuthService";

/** Where our server takes the messages of Send feedback, for the site's Discord channel. */
export const FEEDBACK_API = "/api/feedback";

/** The most the server takes; Discord's own limit is the same. */
export const FEEDBACK_LIMITS = { text: 2000, contact: 100 } as const;

/** A message of Send feedback. The page and the language are attached by the dialog. */
export interface FeedbackMessage {
  text: string;
  contact?: string;
  page?: string;
  language?: string;
}

/** Why a message was not sent: too many of them, or anything else. */
export type FeedbackFailure = "rateLimited" | "failed";

export class FeedbackError extends Error {
  constructor(readonly reason: FeedbackFailure) {
    super(`Feedback not sent: ${reason}`);
    this.name = "FeedbackError";
  }
}

/**
 * Send feedback, through our server: the browser never sees the Discord webhook. The menu offers
 * it only when the server has one.
 */
@Injectable({ providedIn: "root" })
export class FeedbackService {
  private enabledRequest?: Promise<boolean>;

  constructor(private http: HttpClient) {}

  /** Whether the site takes feedback; asked once. False when the server cannot be reached. */
  enabled(): Promise<boolean> {
    if (!this.enabledRequest) {
      this.enabledRequest = firstValueFrom(this.http.get<{ enabled?: boolean }>(FEEDBACK_API + "/enabled"))
        .then((answer) => answer?.enabled === true)
        .catch(() => {
          // asked again next time: the server may be back
          this.enabledRequest = undefined;
          return false;
        });
    }
    return this.enabledRequest;
  }

  /** Sends the message; fails with a FeedbackError that says why it was not sent. */
  async send(message: FeedbackMessage): Promise<void> {
    try {
      // (the header the server asks of every call of the page, the FFLogs ones first)
      await firstValueFrom(this.http.post(FEEDBACK_API, message, { headers: FFLOGS_HEADERS }));
    } catch (error) {
      throw new FeedbackError(error instanceof HttpErrorResponse && error.status === 429 ? "rateLimited" : "failed");
    }
  }
}
