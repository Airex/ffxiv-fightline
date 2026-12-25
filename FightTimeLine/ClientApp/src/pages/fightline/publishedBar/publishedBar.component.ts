import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Inject, Input, OnDestroy, OnInit, Output } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { firstValueFrom, Subscription } from "rxjs";
import { GALLERY_LIMITS, PublishedPlan } from "../../../core/Gallery";
import { localeFor } from "../../../helpers/locale";
import { IAuthenticationService } from "../../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../../services/authentication/authentication.service-provider";
import { DialogService } from "../../../services/DialogService";
import { FeedbackService } from "../../../services/FeedbackService";
import { IFightService } from "../../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../../services/fight/fight.service-provider";
import { ScreenNotificationsService } from "../../../services/ScreenNotificationsService";

/**
 * The bar under the toolbar of a published plan, on the timeline and on a table: what it is and
 * whose, and what a visitor can do with it: like it, bookmark it, save a copy, report it. A
 * moderator unpublishes it here; its owner is told where it is changed. On a phone the buttons
 * go under the name.
 */
@Component({
  selector: "publishedBar",
  templateUrl: "./publishedBar.component.html",
  styleUrls: ["./publishedBar.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, NzIconDirective, ɵNzTransitionPatchDirective],
})
export class PublishedBarComponent implements OnInit, OnDestroy {
  plan: PublishedPlan | undefined;
  /** The site takes feedback, where the reports go too. */
  reportable = false;
  /** A like or a bookmark is on its way. */
  busy = false;

  /** The published plan as it was loaded. */
  @Input() set published(plan: PublishedPlan | undefined) {
    // the page gives the same one on every check: what changed here since is kept
    if (plan !== this.given) {
      this.given = plan;
      this.take(plan);
    }
  }

  /** Menu → Save: a plan of the user's own. */
  @Output() saveCopy = new EventEmitter<void>();

  private given: PublishedPlan | undefined;
  private sub?: Subscription;
  private destroyed = false;

  constructor(
    @Inject(fightServiceToken) private fights: IFightService,
    @Inject(authenticationServiceToken) private auth: IAuthenticationService,
    private dialogs: DialogService,
    private feedback: FeedbackService,
    private notification: ScreenNotificationsService,
    private translate: TranslateService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.feedback.enabled().then((enabled) => {
      this.reportable = enabled;
      this.draw();
    });
    // whether it is liked, bookmarked and the user's own is each account's
    this.sub = this.auth.authenticatedChanged.subscribe(() => this.readAgain());
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.sub?.unsubscribe();
  }

  /** What a visitor does with a plan: not with one a moderator removed. */
  get open(): boolean {
    return !!this.plan && !this.plan.removed;
  }

  async like(): Promise<void> {
    await this.mark(async (plan) => {
      const { likes, liked } = await firstValueFrom(this.fights.likePlan(plan.id, !plan.liked));
      return { likes, liked };
    });
  }

  async bookmark(): Promise<void> {
    await this.mark(async (plan) => {
      const { bookmarked } = await firstValueFrom(this.fights.bookmarkPlan(plan.id, !plan.bookmarked));
      return { bookmarked };
    });
  }

  /** Report this plan: the reason goes to the moderators. */
  async report(): Promise<void> {
    const { plan } = this;
    const sent = await this.dialogs.openReason({
      titleKey: marker("gallery.complaint.title"),
      subject: plan.title,
      labelKey: marker("gallery.complaint.reason"),
      noteKey: marker("gallery.complaint.note"),
      okKey: marker("gallery.complaint.send"),
      maxLength: GALLERY_LIMITS.complaint,
      send: (reason) => firstValueFrom(this.fights.sendComplaint(plan.id, reason)),
      failureKey: (error) =>
        (error as { status?: number } | null)?.status === 429
          ? marker("gallery.complaint.rateLimited")
          : marker("gallery.complaint.failed"),
    });
    if (sent) {
      this.notification.success(this.translate.instant(marker("gallery.complaint.sent")));
    }
  }

  /** A moderator removes the plan, with the reason its owner will see. */
  async unpublish(): Promise<void> {
    const { plan } = this;
    const reason = await this.dialogs.openReason({
      titleKey: marker("gallery.moderate.title"),
      subject: plan.title,
      labelKey: marker("gallery.moderate.reason"),
      noteKey: marker("gallery.moderate.note"),
      okKey: marker("gallery.unpublish"),
      danger: true,
      maxLength: GALLERY_LIMITS.reason,
      send: (text) => firstValueFrom(this.fights.unpublishPlan(plan.id, text)),
      failureKey: () => marker("gallery.failed"),
    });
    if (reason && this.plan === plan) {
      this.plan = { ...plan, removed: { reason, date: new Date().toISOString() } };
      this.draw();
    }
  }

  date(value: string): string {
    const date = new Date(value);
    return isNaN(date.valueOf())
      ? ""
      : new Intl.DateTimeFormat(localeFor(this.translate.getCurrentLang()), { dateStyle: "medium" }).format(date);
  }

  private take(plan: PublishedPlan | undefined): void {
    this.plan = plan;
    if (plan?.bookmarked && this.auth.authenticated) {
      // the list then says when it is updated after this
      this.fights.seenPlan(plan.id).subscribe({ error: (error) => console.error(error) });
    }
  }

  /** Somebody signed in or out: the plan is read again as it is for them. */
  private async readAgain(): Promise<void> {
    const { given } = this;
    if (!given) {
      return;
    }
    try {
      const plan = await firstValueFrom(this.fights.getPublishedPlan(given.id));
      if (this.given === given && !this.destroyed) {
        this.take(plan);
        this.draw();
      }
    } catch (error) {
      console.error(error);
    }
  }

  /** A like or a bookmark, one at a time: of an account, so a visitor signs in first. */
  private async mark(change: (plan: PublishedPlan) => Promise<Partial<PublishedPlan>>): Promise<void> {
    if (!this.auth.authenticated) {
      this.dialogs.openLogin();
      return;
    }
    const { plan } = this;
    if (this.busy || !plan) {
      return;
    }
    this.busy = true;
    try {
      const changed = await change(plan);
      if (this.plan?.id === plan.id) {
        this.plan = { ...this.plan, ...changed };
      }
    } catch (error) {
      console.error(error);
      this.notification.error(this.translate.instant(marker("gallery.failed")));
    } finally {
      this.busy = false;
      this.draw();
    }
  }

  private draw(): void {
    if (!this.destroyed) {
      this.cdr.markForCheck();
    }
  }
}
