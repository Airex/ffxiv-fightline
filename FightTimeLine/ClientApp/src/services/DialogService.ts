import { Injectable } from "@angular/core";
import { LocalStorageService } from "./LocalStorageService";
import { firstValueFrom } from "rxjs";
import * as D from "../dialogs";
import { IFightSaveDialogData, fightForSave } from "../dialogs/fightSaveDialog/fightSave.model";
import { IHelpDialogData } from "../dialogs/helpDialog/helpDialog.component";
import { LoginDialogResult } from "../dialogs/loginDialog/loginDialog.component";
import { RegisterDialogResult } from "../dialogs/registerDialog/register.model";
import { FFLogsImportData, FFLogsImportResult } from "../dialogs/ffLogsImportDialog/ffLogsImportDialog.component";
import { BossTemplatesData } from "../dialogs/bossTemplatesDialog/bossTemplatesDialog.component";
import { SettingsDialogData, SettingsSectionId } from "../dialogs/settingsDialog/settings.model";
import { CharacterDialogData, CharacterDialogResult } from "../dialogs/character-dialog/character.model";
import { BossAttackDialogData, BossAttackDialogResult } from "../dialogs/bossAttackDialog/bossAttack.model";
import { BossSaveDialogData } from "../dialogs/bossSaveDialog/bossSave.model";
import { IChangeNote } from "./changeNotes.service";
import { TableTemplate } from "../pages/fightline/menu/menu.model";
import { IGoogleRegisterDialogData } from "../dialogs/googleRegisterDialog/googleRegisterDialog.component";
import { ModalOptions, NzModalRef, NzModalService, NzModalState } from "ng-zorro-antd/modal";
import { IBoss, IBossAbility, IFight, IJobStats } from "../core/Models";
import { PresenterManager } from "../core/PresentationManager";
import { Holders } from "../core/Holders";
import { Utils } from "../core/Utils";
import { TranslateService } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

/** What the boss attack dialog needs to know of the plan. */
export interface BossAttackDialogPlan {
  holders: Holders;
  presenter: PresenterManager;
  /** Whether the plan can be synced with FFLogs: shows the sync and phase tabs. */
  sync: boolean;
}

const bossAttackDialogData = (attack: IBossAbility, plan: BossAttackDialogPlan): BossAttackDialogData => {
  const attacks = plan.holders.bossAttacks.getAll();
  const names = attacks.map((a) => a.attack.name).filter(Boolean);
  return {
    attack,
    tags: [...plan.presenter.tags],
    attackNames: [...new Set(names)].sort((a, b) => a.localeCompare(b)),
    phases: plan.holders.bossDownTime.getAll().map((d) => {
      const [start, end] = d.start <= d.end ? [d.start, d.end] : [d.end, d.start];
      return { id: d.id, start: Utils.formatTime(start), end: Utils.formatTime(end), comment: d.comment, color: d.color };
    }),
    sameName: attack.name ? names.filter((n) => n === attack.name).length : 0,
    sync: plan.sync,
  };
};

@Injectable({
  providedIn: "root",
})
export class DialogService {
  constructor(
    private dialogs: NzModalService,
    private storage: LocalStorageService,
    private translate: TranslateService
  ) {}

  public get isAnyDialogOpened(): boolean {
    return this.dialogs.openModals.some(
      (m) => m.getState() === NzModalState.OPEN
    );
  }

  private createDialog<TContent = unknown, TData = unknown, TResult = unknown>(
    options: ModalOptions<TContent, TData, TResult>
  ): NzModalRef<TContent, TResult> {
    return this.dialogs.create<TContent, TData, TResult>({
      nzCentered: true,
      nzClosable: false,
      nzKeyboard: false,
      nzMaskClosable: false,
      ...options,
    });
  }

  private afterClose<TContent, TResult>(dialogRef: NzModalRef<TContent, TResult>): Promise<TResult> {
    return firstValueFrom(dialogRef.afterClose);
  }

  openLogin() {
    const dialogRef = this.createDialog<unknown, unknown, LoginDialogResult>({
      nzContent: D.LoginDialog,
      nzTitle: null,
      nzWidth: 380,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
    });
    dialogRef.afterClose.subscribe((result) => {
      if (result && result.signup) {
        setTimeout(() => {
          this.openRegister();
        });
        return;
      }
      if (result && result.googleCredential) {
        setTimeout(() => {
          this.openGoogleRegister(result.googleCredential);
        });
      }
    });
  }

  /** A Google account with no account here yet: the user chooses a name. */
  openGoogleRegister(credential: string): Promise<boolean | undefined> {
    const dialogRef = this.createDialog<unknown, IGoogleRegisterDialogData, boolean>({
      nzTitle: this.translate.instant(marker("dialog.googleRegister.title")),
      nzContent: D.GoogleRegisterDialog,
      nzData: { credential },
      nzWidth: 355,
      nzFooter: null,
    });
    return this.afterClose(dialogRef);
  }

  /** Links a Google account to the account signed in. */
  openGoogleLink(): Promise<boolean | undefined> {
    const dialogRef = this.createDialog<unknown, unknown, boolean>({
      nzTitle: this.translate.instant(marker("dialog.googleLink.title")),
      nzContent: D.GoogleLinkDialog,
      nzWidth: 355,
      nzFooter: null,
    });
    return this.afterClose(dialogRef);
  }

  /**
   * Makes an account and signs in with it. When the account was made but the sign-in failed,
   * the login dialog opens.
   */
  openRegister(): Promise<RegisterDialogResult | undefined> {
    const dialogRef = this.createDialog<unknown, unknown, RegisterDialogResult>({
      nzTitle: null,
      nzContent: D.RegisterDialog,
      nzWidth: 400,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
    });
    return this.afterClose(dialogRef).then((result) => {
      if (result && !result.signedIn) {
        setTimeout(() => this.openLogin());
      }
      return result;
    });
  }

  /** Adds or edits a boss attack; the callback gets nothing when it was cancelled or saved unchanged. */
  openBossAttackAddDialog(
    bossAbility: IBossAbility,
    plan: BossAttackDialogPlan,
    callBack: (result: BossAttackDialogResult | undefined) => void
  ): void {
    const dialogRef = this.createDialog<unknown, BossAttackDialogData, BossAttackDialogResult>({
      nzTitle: null,
      nzWidth: 640,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
      nzContent: D.BossAttackDialog,
      nzData: bossAttackDialogData(bossAbility, plan),
    });

    dialogRef.afterClose.subscribe((result) => {
      callBack(result);
    });
  }

  /** Resolves to what to save, or undefined when there is nothing or the dialog was cancelled. */
  openCharacterDialog(data: CharacterDialogData): Promise<CharacterDialogResult | undefined> {
    const dialogRef = this.createDialog<unknown, CharacterDialogData, CharacterDialogResult>({
      nzTitle: null,
      nzWidth: 420,
      nzContent: D.CharacterDialogComponent,
      nzData: data,
    });
    return this.afterClose(dialogRef);
  }

  openLoad(): void {
    this.createDialog({
      nzTitle: null,
      nzContent: D.FightLoadDialog,
      nzWidth: "min(600px, 94vw)",
      // the dialog puts the cursor in the search itself
      nzAutofocus: null,
    });
  }

  /**
   * Resolves to the chosen { reportId, fightId }, or undefined on Cancel.
   * The caller decides what to do with it: open it as a plan, or take only its boss attacks.
   */
  openImportFromFFLogs(code: string = null): Promise<FFLogsImportResult | undefined> {
    const dialogRef = this.createDialog<D.FFLogsImportDialog, FFLogsImportData, FFLogsImportResult>({
      nzTitle: this.translate.instant(marker("dialog.fflogsImport.title")),
      nzWidth: "min(720px, 94vw)",
      nzContent: D.FFLogsImportDialog,
      nzData: { code },
    });

    return this.afterClose(dialogRef);
  }

  /** Names and saves a new boss template: resolves to its name, or undefined when cancelled. */
  openSaveBoss(data: BossSaveDialogData): Promise<string | undefined> {
    const dialogRef = this.createDialog<unknown, BossSaveDialogData, string>({
      nzTitle: null,
      nzContent: D.BossSaveDialog,
      nzWidth: 460,
      // the dialog selects the name itself
      nzAutofocus: null,
      nzData: data,
    });
    return this.afterClose(dialogRef);
  }

  /**
   * @param dataFn the fight as it is when it is called. It is called for showing the dialog
   * and again for saving: others can change the fight while the dialog is open.
   * @param beforeSave what to wait for before the fight is taken for saving. False when it
   * did not happen: the fight is not saved then.
   * @param user the user signed in: a fight of another user is offered only as a copy
   */
  openSaveFight(dataFn: () => IFight, beforeSave?: () => Promise<boolean>, user?: string): Promise<IFight> {
    const data: IFightSaveDialogData = {
      fight: dataFn(),
      current: fightForSave(dataFn, beforeSave),
      user,
    };
    const dialogRef = this.createDialog<unknown, IFightSaveDialogData, IFight>({
      nzTitle: null,
      nzContent: D.FightSaveDialog,
      nzWidth: 480,
      // the dialog selects the name itself
      nzAutofocus: null,
      nzData: data,
    });
    return this.afterClose(dialogRef);
  }

  /** Opens the help, at the given section of HELP_SECTIONS if there is one. */
  openHelp(section?: string): Promise<void> {
    const promise = new Promise<void>((resolve) => {
      const dialogRef = this.createDialog<unknown, IHelpDialogData>({
        nzTitle: this.translate.instant(marker("help.title")),
        nzContent: D.HelpDialog,
        nzWidth: "min(1100px, 92vw)",
        nzClosable: true,
        nzKeyboard: true,
        nzData: { section },
      });
      dialogRef.afterClose.subscribe(() => {
        this.storage.setString("help_shown", "yes");
        resolve();
      });
    });

    return promise;
  }

  /** Opens the settings, at the given section if there is one. */
  openSettings(section?: SettingsSectionId): void {
    this.createDialog<unknown, SettingsDialogData>({
      nzTitle: this.translate.instant(marker("dialog.settings.header")),
      nzClassName: "settingsWindow",
      nzContent: D.SettingsDialog,
      nzWidth: "min(960px, 94vw)",
      nzData: { section },
    });
  }

  /** @param text the key of the text shown under the spinner */
  executeWithLoading(text: string, action: (ref: { close(): void }) => void) {
    let loadingDialogRef: any;
    setTimeout(() => {
      loadingDialogRef = this.createDialog({
        nzContent: D.LoadingDialog,
        nzTitle: null,
        nzWidth: 200,
        nzFooter: null,
        nzData: text,
      });

      loadingDialogRef.afterOpen.subscribe(() => {
        action({ close: () => loadingDialogRef.destroy() });
      });
    });
  }

  /** Shows the plan as a table; resolves to the table to open in a new tab, if that was asked. */
  openTable(): Promise<TableTemplate | undefined> {
    const dialogRef = this.createDialog<unknown, unknown, TableTemplate>({
      nzContent: D.TableViewDialog,
      nzTitle: null,
      nzWidth: "min(1600px, 98vw)",
      // it only shows the plan: nothing to lose
      nzClosable: true,
      nzKeyboard: true,
    });
    return this.afterClose(dialogRef);
  }

  /**
   * @param needSave opened from a plan: its boss attacks and phases can be saved as a template
   * @param boss the template the plan was loaded from or last saved to
   */
  openBossTemplates(needSave: boolean, boss?: IBoss) {
    this.createDialog<D.BossTemplatesDialog, BossTemplatesData>({
      nzContent: D.BossTemplatesDialog,
      nzTitle: this.translate.instant(marker("dialog.bossTemplates.title")),
      nzWidth: "min(1100px, 94vw)",
      nzData: {
        needSave,
        boss,
      },
    });
  }

  /** Shows the change notes, the latest first. */
  openWhatsNew(notes: IChangeNote[]): Promise<void> {
    const ref = this.createDialog<unknown, IChangeNote[], void>({
      nzContent: D.WhatsNewDialog,
      nzTitle: null,
      nzWidth: "min(760px, 94vw)",
      // nothing to lose: it closes like the help
      nzClosable: true,
      nzKeyboard: true,
      nzData: notes,
    });
    return this.afterClose(ref);
  }
}
