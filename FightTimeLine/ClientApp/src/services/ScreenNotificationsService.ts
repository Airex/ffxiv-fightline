import { Injectable } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { NzMessageService } from "ng-zorro-antd/message";
import * as M from "../core/Models";
import { Utils } from "../core/Utils";

/** Short messages at the top of the page, in the language of the site. */
@Injectable({
  providedIn: "root"
})
export class ScreenNotificationsService {
  constructor(
    private message: NzMessageService,
    private translate: TranslateService
  ) {
  }

  public showFightSaved() {
    this.success(this.translate.instant(marker("notification.fightSaved")));
  }

  public showFightNotSaved() {
    this.error(this.translate.instant(marker("notification.fightNotSaved")));
  }

  public showUnableToLoadFight(action?: () => void) {
    this.error(this.translate.instant(marker("notification.unableToLoadFight")));
  }

  public showUnableToImport() {
    this.error(this.translate.instant(marker("notification.unableToImport")));
  }

  /** Names the jobs of the plan this version does not know; nothing for none. */
  public showUnknownJobs(names: string[]) {
    if (!names.length) {
      return;
    }
    // the names come from the plan, which can be anybody's, and the message is put in the page as HTML
    const jobs = names.map((n) => Utils.escapeHtml(n)).join(", ");
    this.warn(this.translate.instant(marker("notification.unknownJobs"), { jobs }), 10000);
  }

  /** A player's job was changed: how many uses went along. */
  public showJobChanged(from: string, to: string, uses: { carried: number; leftOut: number }) {
    this.info(this.translate.instant(marker("notification.jobChanged"), { from, to, ...uses }), 5000);
  }

  public showUserConnected(user: M.IHubUser) {
    this.info(this.translate.instant(marker("notification.userConnected"), { name: user.name }));
  }

  public showUserDisconnected(user: M.IHubUser) {
    this.info(this.translate.instant(marker("notification.userDisconnected"), { name: user.name }));
  }

  error(text: string) {
    this.message.error(text,
      {
        nzDuration: 2000
      }
    );
  }
  success(text: string) {
    this.message.success(text,
      {
        nzDuration: 2000
      }
    );
  }

  /** @param duration how long it is shown, in ms; 0 keeps it until the page is left */
  warn(text: string, duration = 2000) {
    this.message.warning(text,
      {
        nzDuration: duration
      }
    );
  }

  /** @param duration how long it is shown, in ms */
  info(text: string, duration = 2000) {
    this.message.info(text,
      {
        nzDuration: duration
      }
    );
  }
}
