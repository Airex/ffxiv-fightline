import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from "@angular/core";
import { DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { IPlanVersion, MAX_VERSION_NAME_LENGTH, versionNameProblem, versionProblemOf } from "../../core/PlanVersions";
import { newestFirst, olderFirst, ownerHintKey, problemKey, VersionsDialogData, VersionsDialogResult } from "./versions.model";

/**
 * The named versions of a saved plan: its owner keeps the plan as it is under a name, renames,
 * deletes and restores versions; anyone who can open the plan compares a version with the plan
 * as it is, or two versions with each other. Comparing and restoring are done by the page once
 * the dialog closed with what to do.
 */
@Component({
  selector: "versionsDialog",
  templateUrl: "./versionsDialog.component.html",
  styleUrls: ["./versionsDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    DatePipe, FormsModule, TranslatePipe, NzModalFooterDirective, NzAlertComponent, NzButtonComponent, NzCheckboxComponent,
    ɵNzTransitionPatchDirective, NzWaveDirective, NzIconDirective, NzInputDirective, NzTooltipDirective,
  ],
})
export class VersionsDialogComponent implements AfterViewInit {
  readonly maxLength = MAX_VERSION_NAME_LENGTH;
  readonly ownerHint: string | null;
  readonly isOwner: boolean;

  versions: IPlanVersion[] = [];
  loading = true;
  loadFailed = false;

  /** The name of a new version. */
  name = "";
  /** Set by the first Save, so a missing name is shown only once there was a try. */
  submitted = false;
  saving = false;
  /** Why the last change was refused, as a text key; null when it went through. */
  errorKey: string | null = null;

  /** The version being renamed, and its new name. */
  renaming: string | null = null;
  newName = "";
  /** The versions ticked to compare two of them. */
  picked = new Set<string>();

  constructor(
    private dialogRef: NzModalRef<VersionsDialogComponent, VersionsDialogResult>,
    @Inject(NZ_MODAL_DATA) public data: VersionsDialogData,
    // the modal container is OnPush: the answers of the server do not redraw the dialog by themselves
    private cdr: ChangeDetectorRef
  ) {
    this.ownerHint = ownerHintKey(data.owner);
    this.isOwner = data.owner === "owner";
    this.load();
  }

  ngAfterViewInit(): void {
    if (this.isOwner) {
      setTimeout(() => document.getElementById("version-name")?.focus());
    }
  }

  get problem() {
    return versionNameProblem(this.name);
  }

  get canCompareTwo(): boolean {
    return this.picked.size === 2;
  }

  async load(): Promise<void> {
    this.loading = true;
    this.loadFailed = false;
    try {
      this.versions = newestFirst(await this.data.api.list());
      // a ticked version that is gone is not ticked any more
      const ids = new Set(this.versions.map((v) => v.id));
      this.picked = new Set([...this.picked].filter((id) => ids.has(id)));
    } catch (e) {
      console.error(e);
      this.loadFailed = true;
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  /** Keeps the plan as it is now under the name typed. */
  async save(): Promise<void> {
    if (this.saving || !this.isOwner) {
      return;
    }
    this.submitted = true;
    if (this.problem) {
      return;
    }
    await this.run(async () => {
      const version = await this.data.api.create(this.name.trim());
      this.versions = newestFirst([version, ...this.versions]);
      this.name = "";
      this.submitted = false;
    });
  }

  startRename(version: IPlanVersion): void {
    this.renaming = version.id;
    this.newName = version.name;
    this.errorKey = null;
    setTimeout(() => {
      const input = document.getElementById("version-rename") as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }

  cancelRename(): void {
    this.renaming = null;
  }

  async rename(version: IPlanVersion): Promise<void> {
    const name = this.newName.trim();
    if (versionNameProblem(name)) {
      this.errorKey = problemKey(versionNameProblem(name));
      return;
    }
    if (name === version.name) {
      this.renaming = null;
      return;
    }
    await this.run(async () => {
      const renamed = await this.data.api.rename(version.id, name);
      this.versions = this.versions.map((v) => (v.id === version.id ? { ...v, ...renamed } : v));
      this.renaming = null;
    });
  }

  async remove(version: IPlanVersion): Promise<void> {
    if (!(await this.data.confirmRemove(version.name))) {
      return;
    }
    await this.run(async () => {
      await this.data.api.remove(version.id);
      this.versions = this.versions.filter((v) => v.id !== version.id);
      this.picked.delete(version.id);
    });
  }

  togglePick(version: IPlanVersion, on: boolean): void {
    if (on) {
      this.picked.add(version.id);
    } else {
      this.picked.delete(version.id);
    }
  }

  compare(version: IPlanVersion): void {
    this.dialogRef.close({ action: "compare", version });
  }

  compareTwo(): void {
    const [x, y] = this.versions.filter((v) => this.picked.has(v.id));
    if (x && y) {
      this.dialogRef.close({ action: "compareTwo", ...olderFirst(x, y) });
    }
  }

  restore(version: IPlanVersion): void {
    this.dialogRef.close({ action: "restore", version });
  }

  close(): void {
    if (!this.saving) {
      this.dialogRef.destroy();
    }
  }

  /** Enter in a name: true to go on, false while a character is still being composed (an IME). */
  onEnter(event: Event): boolean {
    if ((event as KeyboardEvent).isComposing) {
      return false;
    }
    event.preventDefault();
    return true;
  }

  /** One change on the server at a time; a refusal is said in the dialog, which stays open. */
  private async run(change: () => Promise<void>): Promise<void> {
    if (this.saving) {
      return;
    }
    this.saving = true;
    this.errorKey = null;
    try {
      await change();
    } catch (e) {
      console.error(e);
      this.errorKey = problemKey(versionProblemOf(e));
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }
}
