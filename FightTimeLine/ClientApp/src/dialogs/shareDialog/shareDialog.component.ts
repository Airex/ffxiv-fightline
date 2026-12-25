import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzRadioComponent, NzRadioGroupComponent } from "ng-zorro-antd/radio";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { Subscription } from "rxjs";
import { accessProblemOf, inviteHoursLeft, IPlanAccess, IPlanEditor, IPlanInvite } from "../../core/PlanAccess";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import {
  editorsByName,
  liveInvites,
  ShareDialogData,
  ShareDialogResult,
  shareProblemKey,
  ShareSections,
  shareSections,
} from "./share.model";

/** The part of the dialog a refusal is about: it is said there. */
type Part = "choice" | "editors" | "invites" | "leave";

/** All the dialog shows of the server. */
interface ShareState {
  access: IPlanAccess;
  sections: ShareSections;
  editors: IPlanEditor[];
  invites: IPlanInvite[];
}

/**
 * Who can change a saved plan. Its owner switches between anyone with the link and only the
 * editors, names the editors by account name and makes invite links; an editor sees them and can
 * leave; anyone else is told in a line. It asks the server when it opens and whenever that changed
 * elsewhere while it is open, so it is never out of date.
 */
@Component({
  selector: "shareDialog",
  templateUrl: "./shareDialog.component.html",
  styleUrls: ["./shareDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    DatePipe, FormsModule, TranslatePipe, NzModalFooterDirective, NzAlertComponent, NzButtonComponent, ɵNzTransitionPatchDirective,
    NzWaveDirective, NzIconDirective, NzInputDirective, NzRadioComponent, NzRadioGroupComponent, NzTooltipDirective,
    CustomScrollDirective,
  ],
})
export class ShareDialogComponent implements OnDestroy {
  access: IPlanAccess | null = null;
  sections: ShareSections;
  loading = false;
  loadFailed = false;

  /** The choice shown: the one just made while the server is asked, then what it answered. */
  editorsOnly = false;
  editors: IPlanEditor[] = [];
  invites: IPlanInvite[] = [];

  /** The account name typed to add an editor. */
  name = "";
  /** What the server is asked for now: one change at a time. */
  busy: Part | null = null;
  /** The last change that was refused, and why, as a text key. */
  failure: { part: Part; key: string } | null = null;
  /** The invite link just made was copied. */
  inviteCopied = false;
  /** The invite link just made, when the browser did not let the page copy it: its token is told only once. */
  inviteToCopy = "";

  /** Something changed elsewhere that is not read yet. */
  private outdated = false;
  /** What changed elsewhere is being read. */
  private following = false;
  /** Goes up with each change made here: an answer asked for before one is out of date. */
  private changesHere = 0;
  private closed = false;
  private sub?: Subscription;

  constructor(
    private dialogRef: NzModalRef<ShareDialogComponent, ShareDialogResult>,
    @Inject(NZ_MODAL_DATA) public data: ShareDialogData,
    // the modal container is OnPush: the answers of the server do not redraw the dialog by themselves
    private cdr: ChangeDetectorRef
  ) {
    this.sections = shareSections(null, data.user);
    if (data.api) {
      this.load();
      this.sub = data.changed.subscribe(() => this.follow());
    }
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.sub?.unsubscribe();
  }

  /** The plan's link; none for a draft, which gets another one when it is saved. */
  get link(): string {
    return this.access && !this.access.saved ? "" : this.data.link;
  }

  async load(): Promise<void> {
    this.loading = true;
    this.loadFailed = false;
    try {
      this.take(await this.ask());
    } catch (e) {
      console.error(e);
      this.loadFailed = true;
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
    this.catchUp();
  }

  /**
   * Reads again what was changed elsewhere, without showing that it does: what is typed, a refusal
   * and an invite link to copy stay, and without an answer all stays as it was. A change made
   * here goes first: this waits for it.
   */
  private async follow(): Promise<void> {
    this.outdated = true;
    if (this.busy || this.loading || this.following || this.closed) {
      return;
    }
    this.outdated = false;
    this.following = true;
    const changes = this.changesHere;
    try {
      const state = await this.ask();
      if (changes === this.changesHere) {
        this.take(state);
        this.loadFailed = false;
      } else {
        this.outdated = true;
      }
    } catch (e) {
      console.error(e);
      this.outdated ||= changes !== this.changesHere;
    } finally {
      this.following = false;
      this.cdr.markForCheck();
    }
    this.catchUp();
  }

  private catchUp(): void {
    if (this.outdated) {
      this.follow();
    }
  }

  private async ask(): Promise<ShareState> {
    const { api, user } = this.data;
    const access = await api.access();
    const sections = shareSections(access, user);
    const [editors, invites] = await Promise.all([
      sections.editors ? api.editors() : [],
      sections.invites ? api.invites() : [],
    ]);
    return { access, sections, editors: editorsByName(editors), invites: liveInvites(invites) };
  }

  private take(state: ShareState): void {
    Object.assign(this, state);
    this.editorsOnly = state.access.editorsOnly;
  }

  async switchTo(editorsOnly: boolean): Promise<void> {
    if (this.busy || this.sections.choice !== "switch" || editorsOnly === this.access.editorsOnly) {
      return;
    }
    this.editorsOnly = editorsOnly;
    await this.run("choice", async () => {
      this.access = await this.data.api.setEditorsOnly(editorsOnly);
    });
    // what the server answered, or as it was when it did not take it
    this.editorsOnly = this.access.editorsOnly;
  }

  async addEditor(): Promise<void> {
    const name = this.name.trim();
    if (!name) {
      return;
    }
    await this.run("editors", async () => {
      if (!(await this.data.mayShare())) {
        return;
      }
      const editor = await this.data.api.addEditor(name);
      this.editors = editorsByName([...this.editors, editor]);
      this.name = "";
    });
  }

  async removeEditor(editor: IPlanEditor): Promise<void> {
    await this.run("editors", async () => {
      await this.data.api.removeEditor(editor.userName);
      this.editors = this.editors.filter((e) => e !== editor);
    });
  }

  /** Makes an invite link and copies it. */
  async newInvite(): Promise<void> {
    await this.run("invites", async () => {
      if (!(await this.data.mayShare())) {
        return;
      }
      this.inviteCopied = false;
      this.inviteToCopy = "";
      const { token, ...invite } = await this.data.api.createInvite();
      this.invites = liveInvites([invite, ...this.invites]);
      const link = this.data.inviteLink(token);
      this.inviteCopied = await this.data.copyText(link);
      this.inviteToCopy = this.inviteCopied ? "" : link;
    });
  }

  async revoke(invite: IPlanInvite): Promise<void> {
    await this.run("invites", async () => {
      await this.data.api.removeInvite(invite.id);
      this.invites = this.invites.filter((i) => i !== invite);
      // the link just made may be this one
      this.inviteCopied = false;
      this.inviteToCopy = "";
    });
  }

  hoursLeft(invite: IPlanInvite): number {
    return inviteHoursLeft(invite);
  }

  /** An editor leaves the plan, once they said so. */
  async leave(): Promise<void> {
    if (this.busy || !(await this.data.confirmLeave())) {
      return;
    }
    await this.run("leave", async () => {
      await this.data.api.removeEditor(this.data.user);
      this.closed = true;
      this.dialogRef.close("left");
    });
  }

  close(): void {
    if (!this.busy) {
      this.dialogRef.destroy();
    }
  }

  /** Enter in the name: not while a character is still being composed (an IME). */
  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    this.addEditor();
  }

  /** One change on the server at a time; a refusal is said in the dialog, which stays open. */
  private async run(part: Part, change: () => Promise<void>): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = part;
    this.changesHere++;
    this.failure = null;
    try {
      await change();
    } catch (e) {
      console.error(e);
      this.failure = { part, key: shareProblemKey(accessProblemOf(e)) };
    } finally {
      this.busy = null;
      this.cdr.markForCheck();
    }
    this.catchUp();
  }
}
