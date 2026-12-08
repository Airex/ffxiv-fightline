import { Component, inject, Inject, Input, OnDestroy, OnInit } from "@angular/core";
import { UntypedFormBuilder, UntypedFormControl } from "@angular/forms";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { IFight } from "../../core/Models";
import { IFightService } from "../../services/fight/fight.service-interface";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { Subscription } from "rxjs";
import { TranslateService } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

export interface IFightSaveDialogData {
  /** The fight as it was when the dialog was opened: its id and name are shown. */
  fight: IFight;
  /**
   * The fight as it is now. Others who follow the fight can change it while the dialog
   * is open: what is saved has to be the fight of the moment of saving.
   * Null when it cannot be saved now: changes made on the page have not reached the server.
   */
  current: () => Promise<IFight | null>;
}

/**
 * The fight as it is at the moment of saving.
 * @param dataFn the fight as it is when it is called
 * @param beforeSave what to wait for before the fight is taken. When it resolves with false
 * the fight is not taken: a save would not tell which commands are in it.
 */
export function fightForSave(
  dataFn: () => IFight,
  beforeSave?: () => Promise<boolean>
): () => Promise<IFight | null> {
  return async () => {
    if (beforeSave && !(await beforeSave())) {
      return null;
    }
    return dataFn();
  };
}

@Component({
  selector: "fightSaveDialog",
  templateUrl: "./fightSaveDialog.component.html",
  styleUrls: ["./fightSaveDialog.component.css"]
})

export class FightSaveDialogComponent implements OnDestroy {

  constructor(
    private formBuilder: UntypedFormBuilder,
    private notification: ScreenNotificationsService,
    public dialogRef: NzModalRef,
    @Inject(fightServiceToken) public service: IFightService,
    private translate: TranslateService
  ) {

  }

  fightNameControl = new UntypedFormControl();
  private input: IFightSaveDialogData = inject(NZ_MODAL_DATA);
  data: IFight = this.input.fight;
  submitted = false;
  private saving = false;
  // cancelled or closed: a save that is still taking the fight is not sent
  private closed = false;
  private request: Subscription = null;

  onSaveClick(): void {
    this.save(false);
  }

  onSaveAsNewClick(): void {
    this.save(true);
  }

  private async save(asNew: boolean): Promise<void> {
    this.submitted = true;
    if (!this.fightNameControl.valid) {
      this.fightNameControl.markAsTouched({ onlySelf: true });
      return;
    }
    // a second click while the first save is on its way would save twice
    if (this.saving) {
      return;
    }
    this.saving = true;

    try {
      const current = await this.input.current();
      if (this.closed) {
        return;
      }
      if (!current) {
        // the server does not have every change made here yet: a save would not tell
        // which commands it has in it, and loading it would execute some of them again
        this.saving = false;
        this.notification.error(this.translate.instant(marker("dialog.fightSave.notStored")));
        return;
      }
      const fight: IFight = {
        ...current,
        id: asNew ? "" : this.data.id,
        name: this.data.name,
      };
      this.request = this.service
        .saveFight(fight)
        .subscribe({
          next: (data) => {
            this.dialogRef.close(data);
          },
          error: (error) => {
            this.saving = false;
            this.handleSaveError(error);
          },
        });
    } catch (error) {
      this.saving = false;
      this.handleSaveError(error);
    }
  }

  handleSaveError(error: any) {
    // console.log(error);
    let text: string = (error && error.statusText) || "Unable to save Fight";
    // the fight belongs to another user: it can be saved as a new one
    if (error && error.status === 403) {
      text = this.translate.instant(marker("dialog.fightSave.notYours"));
    }
    this.notification.error(text);
  }

  onNoClick(): void {
    this.closed = true;
    this.dialogRef.destroy();
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.request?.unsubscribe();
    this.request = null;
  }

}
