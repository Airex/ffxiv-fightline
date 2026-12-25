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
import { NzOptionComponent, NzOptionGroupComponent, NzSelectComponent } from "ng-zorro-antd/select";
import { Subscription } from "rxjs";
import { first } from "rxjs/operators";
import {
  changedSincePublished,
  GALLERY_LIMITS,
  PublishedPlan,
  PublishFailure,
  publishFailureOf,
  PublishForm,
  publishRequest,
  tooLargeToPublish,
} from "../../core/Gallery";
import type { IFightSerializeData } from "../../core/SerializeController";
import { isPlaceholderName } from "../../core/PlanSummary";
import { localeFor } from "../../helpers/locale";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { findEncounter, raidZones, ZoneGroup } from "../bossTemplatesDialog/bossTemplates.model";
import {
  findsFight,
  formOf,
  formProblem,
  PUBLISH_LINES,
  PublishDialogData,
  publishFailureKey,
  PublishState,
  sameForm,
} from "./publish.model";

/**
 * Publishes the plan as a copy everyone can open and nobody can change, updates the copy when the
 * owner says so, and unpublishes it. It asks the server when it opens what is published of the
 * plan, and says when the plan has changed since.
 */
@Component({
  selector: "publishDialog",
  templateUrl: "./publishDialog.component.html",
  styleUrls: ["./publishDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule, TranslatePipe, NzModalFooterDirective, NzAlertComponent, NzButtonComponent, ɵNzTransitionPatchDirective, NzWaveDirective,
    NzIconDirective, NzInputDirective, NzOptionComponent, NzOptionGroupComponent, NzSelectComponent,
  ],
})
export class PublishDialogComponent implements OnDestroy {
  readonly limits = GALLERY_LIMITS;

  state: PublishState = "loading";
  /** The copy there is; none before the first Publish. */
  published: PublishedPlan | null = null;
  form: PublishForm;
  /** The plan differs from its copy; not known when the copy could not be read. */
  changed: boolean | undefined;
  /** What the server is asked for now. */
  busy: "publish" | "unpublish" | null = null;
  /** Set by the first Publish, so that what is missing is said only once there was a try. */
  submitted = false;
  failure: PublishFailure | null = null;
  /** What was just done, said under the form. */
  done: "published" | "updated" | "unpublished" | null = null;
  linkCopied: boolean | null = null;

  zones: ZoneGroup[] = [];
  zonesFailed = false;
  zonesLoading = false;

  private zonesSubscription?: Subscription;
  private closed = false;

  constructor(
    private dialogRef: NzModalRef<PublishDialogComponent, void>,
    @Inject(NZ_MODAL_DATA) public data: PublishDialogData,
    @Inject(gameServiceToken) private game: IGameService,
    private translate: TranslateService,
    // the modal container is OnPush: the answers of the server do not redraw the dialog by themselves
    private cdr: ChangeDetectorRef
  ) {
    this.form = this.firstForm();
    if (!data.user) {
      this.state = "signedOut";
    } else if (!data.api) {
      this.state = "notSaved";
    } else {
      this.load();
      this.loadZones();
    }
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.zonesSubscription?.unsubscribe();
  }

  /** The line in place of everything else, when there is nothing to do here. */
  get lineKey(): string | undefined {
    return PUBLISH_LINES[this.state];
  }

  get failureKey(): string | null {
    return this.failure && publishFailureKey(this.failure);
  }

  get problem(): "title" | "description" | "fight" | null {
    return formProblem(this.form);
  }

  get link(): string {
    return this.published ? this.data.link(this.published.id) : "";
  }

  /** The published copy has nothing to take from the plan or the form. */
  get upToDate(): boolean {
    return !!this.published && this.changed === false && sameForm(this.form, formOf(this.published));
  }

  get fightInZones(): boolean {
    return !!findEncounter(this.zones, this.form.reference);
  }

  /** The select's own search looks at names only: a zone's name finds its fights here. */
  readonly filterFight = (typed: string, item: { nzValue: unknown; nzLabel: unknown }): boolean =>
    findsFight(this.zones, typed, Number(item.nzValue), String(item.nzLabel ?? ""));

  /** Asks what is published of the plan, and compares the copy with the plan. */
  async load(): Promise<void> {
    const { api } = this.data;
    this.state = "loading";
    try {
      const plan = await api.source();
      this.changed = plan && !plan.removed ? await this.compare(plan.id) : undefined;
      this.take(plan);
    } catch (error) {
      console.error(error);
      const failure = publishFailureOf(error);
      this.state = failure === "notOwner" || failure === "notSaved" || failure === "signedOut" ? failure : "loadFailed";
    }
    this.draw();
  }

  loadZones(): void {
    this.zonesSubscription?.unsubscribe();
    this.zonesFailed = false;
    this.zonesLoading = true;
    this.zonesSubscription = this.game.dataService.getZones().pipe(first()).subscribe({
      next: (zones) => {
        this.zones = raidZones(zones);
        this.zonesLoading = false;
        this.nameFight();
        this.draw();
      },
      error: (error) => {
        console.error(error);
        this.zonesFailed = true;
        this.zonesLoading = false;
        this.draw();
      },
    });
  }

  chooseFight(reference: number | null): void {
    this.form.reference = reference || 0;
    this.form.fightName = findEncounter(this.zones, this.form.reference)?.encounter.name
      || (this.published?.reference === reference ? this.published.fightName : "");
    this.touched();
  }

  /** The form was changed: what was said of the last try is old. */
  touched(): void {
    this.failure = null;
    this.done = null;
  }

  /** Publishes the plan as it is now, or puts it in place of the copy. */
  async publish(): Promise<void> {
    if (this.busy || this.upToDate) {
      return;
    }
    this.submitted = true;
    this.touched();
    if (this.problem) {
      return;
    }
    const request = publishRequest(this.form, this.data.plan());
    if (!request.jobs.length) {
      this.failure = "jobs";
      return;
    }
    if (tooLargeToPublish(request)) {
      this.failure = "tooLarge";
      return;
    }
    const update = !!this.published;
    this.busy = "publish";
    try {
      if (await this.data.mayPublish()) {
        this.take(await this.data.api.publish(request));
        // the plan as it was sent: a change made meanwhile is told the next time
        this.changed = false;
        this.done = update ? "updated" : "published";
        this.submitted = false;
      }
    } catch (error) {
      console.error(error);
      this.failure = publishFailureOf(error);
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
      if (this.state === "removed" || (await this.data.confirmUnpublish())) {
        await this.data.api.unpublish(this.published.id);
        // the fields stay as they were: the plan can be published again
        this.take(null);
        this.done = "unpublished";
      }
    } catch (error) {
      console.error(error);
      if (publishFailureOf(error) === "notSaved") {
        // it is gone already
        this.take(null);
        this.done = "unpublished";
      } else {
        this.failure = publishFailureOf(error);
      }
    } finally {
      this.busy = null;
      this.draw();
    }
  }

  async copyLink(): Promise<void> {
    this.linkCopied = await this.data.copyText(this.link);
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

  private take(plan: PublishedPlan | null): void {
    this.published = plan;
    this.linkCopied = null;
    this.state = !plan ? "new" : plan.removed ? "removed" : "published";
    if (plan) {
      this.form = formOf(plan);
    }
  }

  private async compare(id: string): Promise<boolean | undefined> {
    try {
      const copy: IFightSerializeData = await this.data.api.copy(id);
      return changedSincePublished(this.data.plan().data, copy);
    } catch (error) {
      // without the copy the plan can still be updated
      console.error(error);
      return undefined;
    }
  }

  private firstForm(): PublishForm {
    const { planName, reference } = this.data;
    return {
      title: isPlaceholderName(planName) ? "" : planName.trim().slice(0, GALLERY_LIMITS.title),
      description: "",
      reference,
      fightName: "",
    };
  }

  /** The zones came: the plan's fight gets its name. One they do not list is for the user to choose. */
  private nameFight(): void {
    const found = findEncounter(this.zones, this.form.reference);
    if (found) {
      this.form.fightName = found.encounter.name;
    } else if (!this.form.fightName) {
      this.form.reference = 0;
    }
  }

  private draw(): void {
    if (!this.closed) {
      this.cdr.markForCheck();
    }
  }
}
