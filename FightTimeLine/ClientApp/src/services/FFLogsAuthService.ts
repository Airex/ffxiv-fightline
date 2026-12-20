import { HttpClient } from "@angular/common/http";
import { Injectable, signal } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { NzModalService } from "ng-zorro-antd/modal";
import { firstValueFrom } from "rxjs";

/** Whether this browser is connected to an FFLogs account (GET /api/fflogs/status). */
export interface FFLogsStatus {
  /** False when the server has no FFLogs client, or cannot be reached. */
  configured: boolean;
  connected: boolean;
  /** The FFLogs user name. */
  name: string | null;
}

/** Where the site's FFLogs api is: the same server, or the dev server's proxy to it. */
export const FFLOGS_API = "/api/fflogs/";

/** The header every call of the FFLogs api carries: the server refuses calls without it. */
export const FFLOGS_HEADERS = { "X-FTL-Request": "1" };

/** The FFLogs data kept in this browser by FFLogsService: private reports may be among them. */
export const FFLOGS_CACHES = ["events_cache", "fights_cache", "zones_cache", "pullstats_cache"];

const NOT_CONNECTED: FFLogsStatus = { configured: true, connected: false, name: null };
const UNAVAILABLE: FFLogsStatus = { configured: false, connected: false, name: null };

/** The page the popup ends on: it tells this page how connecting went, and closes. */
const DONE_PATH = "/api/fflogs/done";

/**
 * The connection of this browser to the user's FFLogs account. The server keeps the FFLogs token
 * in a cookie the page cannot read; the page only knows whether there is one, and as whom.
 */
@Injectable({ providedIn: "root" })
export class FFLogsAuthService {
  /** Null until asked; then whether the browser is connected. */
  readonly status = signal<FFLogsStatus | null>(null);

  private pending: Promise<FFLogsStatus> | null = null;
  private asking: Promise<boolean> | null = null;

  constructor(
    private http: HttpClient,
    private modal: NzModalService,
    private translate: TranslateService) {
  }

  /** The status, asked of the server once; refresh() asks again. */
  load(): Promise<FFLogsStatus> {
    const known = this.status();
    return known ? Promise.resolve(known) : this.refresh();
  }

  refresh(): Promise<FFLogsStatus> {
    this.pending ??= firstValueFrom(this.http.get<FFLogsStatus>(FFLOGS_API + "status"))
      .then(status => ({ configured: !!status?.configured, connected: !!status?.connected, name: status?.name ?? null }))
      // no server (ng serve without it), or no answer: nothing to connect to
      .catch(() => UNAVAILABLE)
      .then(status => {
        this.status.set(status);
        return status;
      })
      .finally(() => this.pending = null);
    return this.pending;
  }

  /**
   * Opens FFLogs in a popup to connect, and resolves once the popup is done. Call it from a click:
   * a popup opened later is blocked. Without a popup, the page itself goes to FFLogs and back.
   */
  connect(): Promise<FFLogsStatus> {
    const popup = window.open(
      FFLOGS_API + "login?returnUrl=" + encodeURIComponent(DONE_PATH),
      "fflogs-connect",
      "popup,width=640,height=780");
    if (!popup) {
      window.location.assign(FFLOGS_API + "login?returnUrl=" + encodeURIComponent(location.pathname + location.search));
      return new Promise(() => { /* the page is leaving */ });
    }

    return new Promise(resolve => {
      let channel: BroadcastChannel | null = null;
      const finish = () => {
        window.clearInterval(timer);
        window.removeEventListener("message", onMessage);
        channel?.close();
        resolve(this.refresh());
      };
      const onMessage = (event: MessageEvent) => {
        if (event.origin === location.origin && event.source === popup && event.data?.type === "fflogs") {
          finish();
        }
      };
      window.addEventListener("message", onMessage);
      try {
        channel = new BroadcastChannel("fflogs");
        channel.onmessage = event => {
          if (event.data?.type === "fflogs") {
            finish();
          }
        };
      } catch {
        channel = null;
      }
      // FFLogs' pages may cut the popup from this page, and the dev server's popup is on another
      // origin: closing it is the sign that always comes
      const timer = window.setInterval(() => {
        if (popup.closed) {
          finish();
        }
      }, 500);
    });
  }

  /**
   * Forgets the FFLogs account in this browser, with the FFLogs data kept here (zones are public).
   * Resolves to whether the browser is disconnected: when the server cannot be reached, the
   * status is asked again rather than shown as disconnected.
   */
  async disconnect(): Promise<boolean> {
    FFLOGS_CACHES.filter(key => key !== "zones_cache").forEach(key => localStorage.removeItem(key));
    try {
      await firstValueFrom(this.http.post(FFLOGS_API + "logout", null, { headers: FFLOGS_HEADERS }));
      this.status.set(this.status()?.configured === false ? UNAVAILABLE : NOT_CONNECTED);
      return true;
    } catch {
      return !(await this.refresh()).connected;
    }
  }

  /** The server said the browser is not connected (any more): FFLogs refused the token. */
  markDisconnected(): void {
    this.status.set(NOT_CONNECTED);
  }

  /**
   * Asks the user to connect FFLogs before an import goes on, and connects when they agree.
   * Resolves to true once connected. Asked once at a time, however many loads need it.
   */
  askToConnect(): Promise<boolean> {
    this.asking ??= new Promise<boolean>(resolve => {
      let connecting = false;
      const ref = this.modal.confirm({
        nzTitle: this.translate.instant(marker("fflogs.connect.title")),
        nzContent: this.translate.instant(marker("fflogs.connect.text")),
        nzOkText: this.translate.instant(marker("fflogs.connect.button")),
        nzCancelText: this.translate.instant(marker("dialog.cancel")),
        nzOnOk: () => {
          connecting = true;
          this.connect().then(status => resolve(status.connected));
        },
      });
      ref.afterClose.subscribe(() => {
        if (!connecting) {
          resolve(false);
        }
      });
    }).finally(() => this.asking = null);
    return this.asking;
  }
}
