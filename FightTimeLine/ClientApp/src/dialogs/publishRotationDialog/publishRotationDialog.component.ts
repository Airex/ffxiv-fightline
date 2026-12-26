import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { firstValueFrom, Subscription } from "rxjs";
import { PublishedRotationComponent } from "../../components/publishedRotation/publishedRotation.component";
import { hasNotes } from "../../core/Rotation/edit";
import {
  changedSincePublished,
  PublishedRotation,
  publishedRotationLink,
  PublishRotationFailure,
  publishRotationFailureOf,
  PublishRotationRequest,
  ROTATION_GALLERY_LIMITS,
  rotationTooLarge,
} from "../../core/RotationGallery";
import { localeFor } from "../../helpers/locale";
import { copyText } from "../../pages/fightline/planAccess";
import { PublishRotationForm, publishRotationRequest } from "../../pages/rotation/rotationPublish";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { IRotationGalleryService } from "../../services/rotationGallery/rotationGallery.service-interface";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { defaultTitle } from "../rotationImageDialog/rotationImage.model";
import {
  confirmUnpublishRotation,
  PublishRotationData,
  PublishRotationState,
  rotationFailureText,
  rotationFormProblem,
} from "./publishRotation.model";

/**
 * Publishes a rotation of the planner as a copy everyone can open and nobody can change, updates
 * the copy when the owner says so, and unpublishes it. Which published rotation the rotation has
 * is known to this browser only (`PublishRotationData.published`): without that mark the user can
 * put it in place of one of theirs.
 */
@Component({
  selector: "publishRotationDialog",
  templateUrl: "./publishRotationDialog.component.html",
  styleUrls: ["./publishRotationDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule, TranslatePipe, PublishedRotationComponent, NzModalFooterDirective, NzAlertComponent, NzButtonComponent,
    ɵNzTransitionPatchDirective, NzWaveDirective, NzIconDirective, NzInputDirective,
  ],
})
export class PublishRotationDialogComponent implements OnDestroy {
  readonly limits = ROTATION_GALLERY_LIMITS;

  state: PublishRotationState = "loading";
  /** The copy there is; none before the first Publish. */
  published: PublishedRotation | null = null;
  form: PublishRotationForm;
  /** The user's published rotations of this job, one of which this rotation can be put in place of. */
  others: PublishedRotation[] = [];
  /** The one of them chosen; null for a new published rotation. */
  replace: string | null = null;
  /** The rotation differs from its copy. */
  changed = false;
  /** What the server is asked for now. */
  busy: "publish" | "unpublish" | null = null;
  /** Set by the first Publish, so that what is missing is said only once there was a try. */
  submitted = false;
  failure: PublishRotationFailure | null = null;
  /** What was just done, said under the form. */
  done: "published" | "updated" | "unpublished" | null = null;
  linkCopied: boolean | null = null;
  /** The rotation as the page would list it, under the title and with the description typed. */
  look: PublishedRotation;
  /** The rotation has notes, or an ability of it has one: everyone reads them. */
  readonly hasNotes: boolean;

  /** The numbers and the rail as Publish sends them: what is typed changes neither. */
  private readonly shown: PublishRotationRequest;
  /** Every question to the server gets a number: only the answer to the last one counts. */
  private asked = 0;
  private closed = false;
  private readonly sub: Subscription;

  constructor(
    private dialogRef: NzModalRef<PublishRotationDialogComponent, void>,
    @Inject(NZ_MODAL_DATA) public data: PublishRotationData,
    @Inject(rotationGalleryServiceToken) private service: IRotationGalleryService,
    @Inject(authenticationServiceToken) private auth: IAuthenticationService,
    private dialogs: DialogService,
    private translate: TranslateService,
    // the modal container is OnPush: the answers of the server do not redraw the dialog by themselves
    private cdr: ChangeDetectorRef
  ) {
    this.form = { title: defaultTitle(data.job, data.doc).trim().slice(0, ROTATION_GALLERY_LIMITS.title), description: "" };
    this.shown = publishRotationRequest(this.form, data.job, data.result, data.doc, null);
    this.look = this.asListed();
    this.hasNotes = hasNotes(data.doc);
    // the published rotations are each account's
    this.sub = auth.authenticatedChanged.subscribe(() => this.load());
    this.load();
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.asked++;
    this.sub.unsubscribe();
  }

  /** The account the copy is shown with. */
  get user(): string {
    return this.auth.authenticated ? this.auth.username || "" : "";
  }

  get failureText(): { key: string; max?: number } | null {
    return this.failure && rotationFailureText(this.failure);
  }

  get problem(): "title" | "description" | null {
    return rotationFormProblem(this.form);
  }

  get link(): string {
    return this.published ? publishedRotationLink(this.published.id, globalThis.location?.origin ?? "") : "";
  }

  /** The published copy has nothing to take from the rotation or the form. */
  get upToDate(): boolean {
    const { published: p, form } = this;
    return !!p && !this.changed && form.title.trim() === p.title.trim() && form.description.trim() === (p.description || "").trim();
  }

  signIn(): void {
    this.dialogs.openLogin();
  }

  /** Reads the published rotation this one is marked with, or else those it can be put in place of. */
  async load(): Promise<void> {
    const asked = ++this.asked;
    this.failure = null;
    this.look = this.asListed();
    if (!this.auth.authenticated) {
      this.state = "signedOut";
      this.draw();
      return;
    }
    this.state = "loading";
    try {
      const marked = await this.readMarked();
      const others = marked ? [] : await this.readOthers();
      if (asked !== this.asked) {
        return;
      }
      this.others = others;
      this.replace = null;
      if (marked) {
        this.changed = !marked.rotation.removed && changedSincePublished(this.data.doc, marked.rotation.title, marked.data);
      }
      this.take(marked?.rotation || null);
    } catch (error) {
      console.error(error);
      if (asked !== this.asked) {
        return;
      }
      this.state = publishRotationFailureOf(error) === "signedOut" ? "signedOut" : "loadFailed";
    }
    this.draw();
  }

  /** The form was changed: what was said of the last try is old. */
  touched(): void {
    this.failure = null;
    this.done = null;
    this.look = this.asListed();
  }

  /** Publishes the rotation as it is now, or puts it in place of the copy. */
  async publish(): Promise<void> {
    if (this.busy || this.upToDate) {
      return;
    }
    this.submitted = true;
    this.touched();
    if (this.problem) {
      return;
    }
    const { job, result, doc } = this.data;
    const replace = this.published?.id || this.replace;
    const request = publishRotationRequest(this.form, job, result, doc, replace);
    if (rotationTooLarge(request)) {
      this.failure = "tooLarge";
      return;
    }
    this.busy = "publish";
    try {
      const published = await firstValueFrom(this.service.publish(request));
      this.data.mark(published.id);
      this.changed = false;
      this.take(published);
      this.done = replace ? "updated" : "published";
      this.submitted = false;
    } catch (error) {
      console.error(error);
      this.failure = publishRotationFailureOf(error);
      if (this.failure === "gone") {
        this.forget(replace);
      }
    } finally {
      this.busy = null;
      this.draw();
    }
  }

  /** Deletes the copy, once the owner said so; one a moderator removed goes without asking. */
  async unpublish(): Promise<void> {
    if (this.busy || !this.published) {
      return;
    }
    this.touched();
    this.busy = "unpublish";
    try {
      if (this.state === "removed" || (await confirmUnpublishRotation(this.dialogs))) {
        await firstValueFrom(this.service.unpublish(this.published.id));
        this.unpublished();
      }
    } catch (error) {
      console.error(error);
      const failure = publishRotationFailureOf(error);
      if (failure === "gone") {
        // it is gone already
        this.unpublished();
      } else {
        this.failure = failure;
      }
    } finally {
      this.busy = null;
      this.draw();
    }
  }

  async copyLink(): Promise<void> {
    this.linkCopied = await copyText(this.link, navigator.clipboard);
    this.draw();
  }

  date(value: string): string {
    const date = new Date(value);
    return isNaN(date.valueOf())
      ? ""
      : new Intl.DateTimeFormat(localeFor(this.translate.getCurrentLang()), { dateStyle: "medium" }).format(date);
  }

  close(): void {
    if (!this.busy) {
      this.dialogRef.destroy();
    }
  }

  /** The published rotation of the mark: null without a mark, and when it is another account's or gone. */
  private async readMarked(): Promise<{ rotation: PublishedRotation; data: string } | null> {
    const { published } = this.data;
    if (!published) {
      return null;
    }
    try {
      const found = await firstValueFrom(this.service.get(published));
      return found.rotation.mine ? found : null;
    } catch (error) {
      if (publishRotationFailureOf(error) !== "gone") {
        throw error;
      }
      this.data.mark(null);
      return null;
    }
  }

  /** The user's published rotations of this job, all pages of them, without those a moderator removed. */
  private async readOthers(): Promise<PublishedRotation[]> {
    const found: PublishedRotation[] = [];
    for (let page = 0; ; page++) {
      const { items, total } = await firstValueFrom(
        this.service.list({ list: "mine", job: this.data.job.job, q: "", sort: "new" }, page)
      );
      found.push(...items);
      if (!items.length || found.length >= total) {
        return found.filter((r) => !r.removed);
      }
    }
  }

  private take(published: PublishedRotation | null): void {
    this.published = published;
    this.linkCopied = null;
    this.state = !published ? "new" : published.removed ? "removed" : "published";
    if (published) {
      this.form = { title: published.title, description: published.description || "" };
    }
    this.look = this.asListed();
  }

  /** The copy is no more, and the rotation has no mark; the fields stay, to publish it again. */
  private unpublished(): void {
    this.forget(this.published.id);
    this.done = "unpublished";
  }

  /** The published rotation with the id is not there any more. */
  private forget(id: string | null): void {
    if (this.published) {
      this.data.mark(null);
    }
    this.others = this.others.filter((r) => r.id !== id);
    this.replace = null;
    this.take(null);
  }

  /** The rotation as the page would list it now. */
  private asListed(): PublishedRotation {
    const { data: _data, ...told } = this.shown;
    const now = new Date().toISOString();
    return {
      ...told, id: "", title: this.form.title.trim(), description: this.form.description.trim() || null, owner: this.user, likes: 0, liked: false, bookmarked: false, updatedSince: false,
      published: now, modified: now, mine: true, canRemove: true, removed: null,
    };
  }

  private draw(): void {
    if (!this.closed) {
      this.cdr.markForCheck();
    }
  }
}
