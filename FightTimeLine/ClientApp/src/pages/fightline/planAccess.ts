import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom, Observable, Subject, Subscription } from "rxjs";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import { IFight } from "../../core/Models";
import { accessOfFight, accessProblemOf, accessViewOnly, inviteLink, inviteTokenOf, IPlanAccess } from "../../core/PlanAccess";
import { Utils } from "../../core/Utils";
import { confirmPrivateShare } from "../../helpers/privateShare";
import type { DialogService } from "../../services/DialogService";
import type { IFightService } from "../../services/fight/fight.service-interface";
import type { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import type { ShareApi } from "../../dialogs/shareDialog/share.model";

/** What who can change the plan needs of the page that shows it: the timeline or a table. */
export interface PlanAccessHost {
  controller(): FightTimeLineController | undefined;
  /** The fight the page works under; it changes when a new plan is saved the first time. */
  fightId(): string;
  fightService: IFightService;
  notification: Pick<ScreenNotificationsService, "info" | "success" | "warn" | "error">;
  dialogService: Pick<DialogService, "openLogin" | "openShare" | "confirm">;
  translate: Pick<TranslateService, "instant">;
  /** Who is signed in: the name, or nobody. */
  username(): string | null | undefined;
  /** Somebody signed in or out. */
  authenticatedChanged: Observable<void>;
  /** The plan became view-only for the user, or can be changed again: the page switches its parts. */
  switched(viewOnly: boolean): void;
  /** The plan's link, as Menu → Copy link copies it; none for a plan that has no lasting link yet. */
  link(): string;
  /** Menu → Copy link. */
  copyLink(): void;
}

/** Long enough to read why nothing happened, or what to do about an invite link. */
const MESSAGE_MS = 5000;

/**
 * Who can change the plan of a page, for the user who has it open. The server refuses what a
 * viewer does; here the page learns that the plan is view-only, and shows it so. The timeline and
 * the table page do it the same way; only the timeline takes invite links.
 */
export class PlanAccess {
  /** What the server said last; none before the plan is there. */
  private access: IPlanAccess | null = null;
  /** The plan was loaded: from then on it is said when it becomes view-only, or no longer is. */
  private known = false;
  /** Something changed while the plan was loading: its access is read once it is there. */
  private stale = false;
  /** There is no plan at the page's link: the empty page is view-only, as nothing done on it is kept. */
  private missing = false;
  /** Every question to the server gets a number: only the answer to the last one counts. */
  private asked = 0;
  /** How many times it was said that the plan can be changed now. */
  private saidCanChange = 0;
  private refusedAt = -Infinity;
  /** The token of the invite link the page was opened with. For the visit only: it is never stored. */
  private invite: string | null = null;
  private stopped = false;
  private readonly subs = new Subscription();
  /** The access was asked of the server again: the Share dialog, when it is open, reads what it shows again. */
  private readonly readAgain = new Subject<void>();

  constructor(private readonly host: PlanAccessHost) {}

  get viewOnly(): boolean {
    return accessViewOnly(this.access);
  }

  /** The plan is set to Only editors: whoever else opens its link sees it view-only. */
  get editorsOnly(): boolean {
    return !!this.access?.saved && this.access.editorsOnly;
  }

  /** The page shows a published copy, not a plan: nobody changes it, and nobody is let to. */
  get published(): boolean {
    return !!this.host.controller()?.data.fight?.published;
  }

  /** What the View only tag of the top bar says: who can change the plan, and what someone else can do. */
  get hint(): string {
    const { translate } = this.host;
    if (this.missing) {
      return translate.instant(marker("fightline.notFound"));
    }
    if (this.published) {
      return translate.instant(marker("fightline.viewOnly.publishedHint"));
    }
    const hint = translate.instant(marker("fightline.viewOnly.hint"), { owner: this.access?.owner || "" });
    return this.host.username() ? hint : hint + " " + translate.instant(marker("fightline.viewOnly.signIn"));
  }

  /** Follows signing in and out, and what the plan refuses. Once the page has its plan's controller. */
  start(): void {
    this.subs.add(this.host.authenticatedChanged.subscribe(() => {
      if (this.invite && this.known && this.host.username()) {
        this.accept();
      } else {
        this.read();
      }
    }));
    this.subs.add(this.host.controller().history.refused.subscribe(() => this.sayRefused()));
  }

  stop(): void {
    this.stopped = true;
    this.subs.unsubscribe();
  }

  /**
   * Takes the token of an invite link out of the address the page was opened with, before
   * anything else: the address bar, the browser's history and a link copied from there do not
   * have it any more.
   * @param address the page's address with what is after its "#"
   * @param replace shows this address in its place, without going there
   */
  takeInvite(address: string, replace: (address: string) => void): void {
    const at = address.indexOf("#");
    const token = at < 0 ? null : inviteTokenOf(address.slice(at));
    if (token) {
      this.invite = token;
      replace(address.slice(0, at));
    }
  }

  /**
   * The plan was loaded as this fight. Not before: loading a plan runs commands, which a
   * view-only plan refuses.
   */
  fromFight(fight: IFight): void {
    this.apply(accessOfFight(fight));
    this.known = true;
    if (this.invite) {
      this.takeUpInvite();
    } else if (this.stale) {
      this.read();
    }
  }

  /** The server has no plan with the id of the page's link. */
  notFound(): void {
    this.missing = true;
    this.apply({ editorsOnly: false, owner: null, role: "none", canEdit: false, saved: true });
  }

  /** The user saved the plan as this fight: it is theirs, whatever the plan was they saved it from. */
  saved(fight: IFight): void {
    this.missing = false;
    this.apply(accessOfFight(fight));
    this.known = true;
    this.read();
  }

  /**
   * Asks the server what the user may do with the plan now: its switch or its editors were
   * changed, or somebody signed in or out. Without an answer things stay as they are.
   */
  async read(): Promise<void> {
    const { host } = this;
    if (!host.controller()?.data.fight?.id) {
      // a plan still loading; a new one is read when it is saved
      this.stale = true;
      return;
    }
    if (this.published) {
      // it is view-only for everyone, its owner too, whoever signs in
      return;
    }
    this.stale = false;
    const fightId = host.fightId();
    const asked = ++this.asked;
    try {
      const access = await firstValueFrom(host.fightService.getAccess(fightId));
      if (access && asked === this.asked && !this.stopped && host.fightId() === fightId) {
        this.apply(access);
      }
    } catch (error) {
      console.error(error);
    }
    if (!this.stopped) {
      this.readAgain.next();
    }
  }

  /** Menu → Share. */
  async share(): Promise<void> {
    const { host } = this;
    const fight = host.controller()?.data.fight;
    const link = host.link();
    const left = await host.dialogService.openShare({
      planName: fight?.name || "",
      link,
      user: host.username() || null,
      // without its lasting link the plan is a draft nobody else has: there is nothing to ask of the server
      api: link ? this.api(host.fightId()) : null,
      changed: this.readAgain.asObservable(),
      copyLink: () => host.copyLink(),
      mayShare: () => confirmPrivateShare(!!host.controller()?.fromPrivateReport, host.fightId(), host.dialogService),
      copyText: (text) => copyText(text, navigator.clipboard),
      inviteLink: (token) => inviteLink(location.origin, host.fightId(), token),
      confirmLeave: () =>
        host.dialogService.confirm(
          marker("dialog.share.leaveTitle"),
          marker("dialog.share.leaveContent"),
          marker("dialog.share.leave"),
          // the name is another person's, and the question is put in the page as HTML
          { name: Utils.escapeHtml(fight?.name || "") }
        ),
    });
    if (left === "left") {
      await this.read();
    }
  }

  private api(fightId: string): ShareApi {
    const { fightService } = this.host;
    return {
      access: () => firstValueFrom(fightService.getAccess(fightId)),
      setEditorsOnly: async (editorsOnly) => {
        const access = await firstValueFrom(fightService.setEditorsOnly(fightId, editorsOnly));
        if (!this.stopped && this.host.fightId() === fightId) {
          // an answer asked for before the switch is late now
          this.asked++;
          this.apply(access);
        }
        return access;
      },
      editors: () => firstValueFrom(fightService.getEditors(fightId)),
      addEditor: (name) => firstValueFrom(fightService.addEditor(fightId, name)),
      removeEditor: (name) => firstValueFrom(fightService.removeEditor(fightId, name)),
      invites: () => firstValueFrom(fightService.getInvites(fightId)),
      createInvite: () => firstValueFrom(fightService.createInvite(fightId)),
      removeInvite: (id) => firstValueFrom(fightService.removeInvite(fightId, id)),
    };
  }

  private apply(access: IPlanAccess): void {
    const { host } = this;
    const was = this.viewOnly;
    this.access = access;
    const now = this.viewOnly;
    const controller = host.controller();
    if (controller) {
      controller.history.viewOnly = now;
    }
    if (was === now) {
      return;
    }
    host.switched(now);
    if (!this.known) {
      return;
    }
    if (now) {
      host.notification.info(host.translate.instant(marker("fightline.viewOnly.on")), MESSAGE_MS);
    } else {
      this.sayCanChange();
    }
  }

  private sayCanChange(): void {
    this.saidCanChange++;
    this.host.notification.info(this.host.translate.instant(marker("fightline.viewOnly.off")), MESSAGE_MS);
  }

  /** At most once in 5 seconds: one drag or one key held down is refused many times. */
  private sayRefused(): void {
    const now = Date.now();
    if (now - this.refusedAt < MESSAGE_MS) {
      return;
    }
    this.refusedAt = now;
    this.host.notification.info(this.host.translate.instant(marker("fightline.viewOnly.refused")));
  }

  private takeUpInvite(): void {
    if (this.host.username()) {
      this.accept();
    } else {
      this.askToSignIn();
    }
  }

  private askToSignIn(): void {
    this.host.notification.info(this.host.translate.instant(marker("fightline.invite.signIn")), MESSAGE_MS);
    this.host.dialogService.openLogin();
  }

  private async accept(): Promise<void> {
    const { host } = this;
    const token = this.invite;
    this.invite = null;
    const fightId = host.fightId();
    const said = this.saidCanChange;
    this.asked++;
    try {
      const access = await firstValueFrom(host.fightService.acceptInvite(fightId, token));
      if (this.stopped || host.fightId() !== fightId) {
        return;
      }
      this.stale = false;
      this.apply(access);
      // said already when the plan was view-only until now
      if (this.saidCanChange === said) {
        this.sayCanChange();
      }
    } catch (error) {
      console.error(error);
      if (this.stopped) {
        return;
      }
      if ((error as { status?: number } | null)?.status === 401) {
        // the sign-in had ended: the invite is taken up with the next one
        this.invite = token;
        this.askToSignIn();
        return;
      }
      host.notification.warn(host.translate.instant(inviteProblemKey(error)), MESSAGE_MS);
      if (this.stale) {
        this.read();
      }
    }
  }
}

/** Why the invite link did not make the user an editor. */
function inviteProblemKey(error: unknown): string {
  switch (accessProblemOf(error)) {
    case "inviteInvalid":
      return marker("fightline.invite.invalid");
    case "tooManyEditors":
      return marker("dialog.share.error.tooManyEditors");
    default:
      return marker("fightline.invite.failed");
  }
}

/** Puts the text on the clipboard; false when the browser does not allow it. */
export async function copyText(text: string, clipboard: Pick<Clipboard, "writeText"> | undefined): Promise<boolean> {
  try {
    if (!clipboard) {
      return false;
    }
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
