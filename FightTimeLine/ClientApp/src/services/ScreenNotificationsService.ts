import { Injectable } from "@angular/core";
import { NzMessageService } from "ng-zorro-antd/message";
import { NzNotificationService } from "ng-zorro-antd/notification";
import * as M from "../core/Models";
@Injectable({
  providedIn: "root"
})
export class ScreenNotificationsService {
  constructor(
    private message: NzMessageService,
    private notification: NzNotificationService
  ) {

  }

  public showSignInRequired(action: () => any) {
    this.warn("You must Sign in to proceed");

  }

  public showBossSaved() {
    this.success("Boss Saved");
  }

  public showBossNotSaved() {
    this.error("Unable to save Boss");
  }

  public showFightSaved() {
    this.success("Fight Saved");
  }

  public showFightNotSaved() {
    this.error("Unable to save Fight");
  }

  public showUnableToLoadFight(action: () => void) {
    this.error("Unable to load fight");
  }

  public showUnableToLoadFights() {
    this.error("Unable to load fights");
  }

  public showUnableToRemoveFights() {
    this.error("Unable to remove fights");
  }

  public showConnectedToSession() {
    // this.success("Connected");
  }

  public showConnectedToSessionError() {
    this.error("Unable to connected");
  }

  public showUnableToStartSession() {
    this.error("Unable to start session");
  }


  public showSessionStarted() {
    // this.success("Session successfuly started");
  }

  public showUnableToImport() {
    this.error("Unable to import from FFLogs");
  }

  public showUserConnected(user: M.IHubUser) {
    this.info(`${user.name} connected`);
  }

  public showUserDisconnected(user: M.IHubUser) {
    this.info(`${user.name} disconnected`);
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

  info(text: string) {
    this.message.info(text,
      {
        nzDuration: 2000
      }
    );
  }
}
