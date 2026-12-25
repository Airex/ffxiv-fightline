import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Inject, Input, OnDestroy, OnInit, Output } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { firstValueFrom, Subscription } from "rxjs";
import { PublishedRotation, ROTATION_GALLERY_LIMITS } from "../../../core/RotationGallery";
import { localeFor } from "../../../helpers/locale";
import { IAuthenticationService } from "../../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../../services/authentication/authentication.service-provider";
import { DialogService } from "../../../services/DialogService";
import { FeedbackService } from "../../../services/FeedbackService";
import { IRotationGalleryService } from "../../../services/rotationGallery/rotationGallery.service-interface";
import { rotationGalleryServiceToken } from "../../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../../services/ScreenNotificationsService";

/**
 * The bar over a published rotation opened in the planner: what it is and whose, and what a
 * visitor can do with it: like it, bookmark it, keep it in their own rotations, report it. A
 * moderator unpublishes it here; its owner is told where it is changed.
 */
@Component({
  selector: "published-rotation-bar",
  templateUrl: "./publishedBar.component.html",
  styleUrls: ["./publishedBar.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, NzIconDirective, ɵNzTransitionPatchDirective],
})
export class PublishedRotationBarComponent implements OnInit, OnDestroy {
  rotation: PublishedRotation | undefined;
  /** The site takes feedback, where the reports go too. */
  reportable = false;
  /** A like or a bookmark is on its way. */
  busy = false;

  /** The published rotation as it was loaded. */
  @Input() set published(rotation: PublishedRotation | undefined) {
    // the page gives the same one on every check: what changed here since is kept
    if (rotation !== this.given) {
      this.given = rotation;
      this.rotation = rotation;
    }
  }

  /** Keep it in my rotations. */
  @Output() keep = new EventEmitter<void>();

  private given: PublishedRotation | undefined;
  private sub?: Subscription;
  private destroyed = false;

  constructor(
    @Inject(rotationGalleryServiceToken) private service: IRotationGalleryService,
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

  /** What a visitor does with a rotation: not with one a moderator removed. */
  get open(): boolean {
    return !!this.rotation && !this.rotation.removed;
  }

  async like(): Promise<void> {
    await this.mark(async (rotation) => {
      const { likes, liked } = await firstValueFrom(this.service.like(rotation.id, !rotation.liked));
      return { likes, liked };
    });
  }

  async bookmark(): Promise<void> {
    await this.mark(async (rotation) => {
      const { bookmarked } = await firstValueFrom(this.service.bookmark(rotation.id, !rotation.bookmarked));
      return { bookmarked };
    });
  }

  /** Report this rotation: the reason goes to the moderators. */
  async report(): Promise<void> {
    const { rotation } = this;
    const sent = await this.dialogs.openReason({
      titleKey: marker("rotation.published.reportTitle"),
      subject: rotation.title,
      labelKey: marker("gallery.complaint.reason"),
      noteKey: marker("gallery.complaint.note"),
      okKey: marker("gallery.complaint.send"),
      maxLength: ROTATION_GALLERY_LIMITS.complaint,
      send: (reason) => firstValueFrom(this.service.complain(rotation.id, reason)),
      failureKey: (error) =>
        (error as { status?: number } | null)?.status === 429
          ? marker("gallery.complaint.rateLimited")
          : marker("gallery.complaint.failed"),
    });
    if (sent) {
      this.notification.success(this.translate.instant(marker("gallery.complaint.sent")));
    }
  }

  /** A moderator removes the rotation, with the reason its owner will see. */
  async unpublish(): Promise<void> {
    const { rotation } = this;
    const reason = await this.dialogs.openReason({
      titleKey: marker("rotation.published.moderateTitle"),
      subject: rotation.title,
      labelKey: marker("gallery.moderate.reason"),
      noteKey: marker("rotation.published.moderateNote"),
      okKey: marker("gallery.unpublish"),
      danger: true,
      maxLength: ROTATION_GALLERY_LIMITS.reason,
      send: (text) => firstValueFrom(this.service.unpublish(rotation.id, text)),
      failureKey: () => marker("gallery.failed"),
    });
    if (reason && this.rotation?.id === rotation.id) {
      this.rotation = { ...this.rotation, removed: { reason, date: new Date().toISOString() } };
      this.draw();
    }
  }

  date(value: string): string {
    const date = new Date(value);
    return isNaN(date.valueOf())
      ? ""
      : new Intl.DateTimeFormat(localeFor(this.translate.getCurrentLang()), { dateStyle: "medium" }).format(date);
  }

  /** Somebody signed in or out: the rotation is read again as it is for them. */
  private async readAgain(): Promise<void> {
    const { given } = this;
    if (!given) {
      return;
    }
    try {
      const { rotation } = await firstValueFrom(this.service.get(given.id));
      if (this.given !== given || this.destroyed) {
        return;
      }
      this.rotation = rotation;
      this.draw();
      if (rotation.bookmarked && this.auth.authenticated) {
        // the list then says when it is updated after this
        await firstValueFrom(this.service.seen(rotation.id), { defaultValue: undefined });
      }
    } catch (error) {
      console.error(error);
    }
  }

  /** A like or a bookmark, one at a time: of an account, so a visitor signs in first. */
  private async mark(change: (rotation: PublishedRotation) => Promise<Partial<PublishedRotation>>): Promise<void> {
    if (!this.auth.authenticated) {
      this.dialogs.openLogin();
      return;
    }
    const { rotation } = this;
    if (this.busy || !rotation) {
      return;
    }
    this.busy = true;
    try {
      const changed = await change(rotation);
      if (this.rotation?.id === rotation.id) {
        this.rotation = { ...this.rotation, ...changed };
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
