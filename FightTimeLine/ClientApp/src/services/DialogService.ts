import { Injectable, Type } from "@angular/core";
import { LocalStorageService } from "./LocalStorageService";
import { firstValueFrom } from "rxjs";
import { IFightSaveDialogData, fightForSave } from "../dialogs/fightSaveDialog/fightSave.model";
import type { FightLoadDialogData, PlanListTab } from "../dialogs/fightLoadDialog/fightLoad.model";
import type { IHelpDialogData } from "../dialogs/helpDialog/helpDialog.component";
import type { LoginDialogResult } from "../dialogs/loginDialog/loginDialog.component";
import type { RegisterDialogResult } from "../dialogs/registerDialog/register.model";
import type { FFLogsImportData, FFLogsImportResult, FFLogsPullsResult } from "../dialogs/ffLogsImportDialog/ffLogsImportDialog.component";
import type { RotationImportResult } from "../dialogs/rotationImportDialog/rotationImportDialog.component";
import type { RotationImageData } from "../dialogs/rotationImageDialog/rotationImageDialog.component";
import type { RotationNotesData } from "../dialogs/rotationNotesDialog/rotationNotesDialog.component";
import type { BossTemplatesData } from "../dialogs/bossTemplatesDialog/bossTemplatesDialog.component";
import type { SettingsDialogData, SettingsSectionId } from "../dialogs/settingsDialog/settings.model";
import type { CharacterDialogData, CharacterDialogResult } from "../dialogs/character-dialog/character.model";
import type { BossAttackDialogData, BossAttackDialogResult, HitPlayerOption } from "../dialogs/bossAttackDialog/bossAttack.model";
import type { QuickAttackData, QuickAttackResult } from "../dialogs/quickAttackDialog/quickAttack.model";
import { BOX_WIDTH, BoxPoint, boxPosition } from "../dialogs/quickAttackDialog/quickAttack.position";
import type { BossSaveDialogData } from "../dialogs/bossSaveDialog/bossSave.model";
import type { AutoPlanDialogData } from "../dialogs/autoPlanDialog/autoPlan.model";
import type { AttackCatalogsData } from "../dialogs/attackCatalogsDialog/attackCatalogs.model";
import type { RepeatAttacksData, RepeatAttacksResult } from "../dialogs/repeatAttacksDialog/repeatAttacks.model";
import type { AttackSequenceData, AttackSequenceResult, SequenceDefinition } from "../dialogs/attackSequenceDialog/attackSequence.model";
import type { VersionsDialogData, VersionsDialogResult } from "../dialogs/versionsDialog/versions.model";
import type { ChangeJobDialogData, ChangeJobResult } from "../dialogs/changeJobDialog/changeJob.model";
import type { ShareDialogData, ShareDialogResult } from "../dialogs/shareDialog/share.model";
import type { PublishDialogData } from "../dialogs/publishDialog/publish.model";
import type { PublishRotationData } from "../dialogs/publishRotationDialog/publishRotation.model";
import type { ReasonDialogData } from "../dialogs/reasonDialog/reasonDialog.component";
import type { IChangeNote } from "./changeNotes.service";
import type { TableTemplate } from "../pages/fightline/menu/menu.model";
import type { IGoogleRegisterDialogData } from "../dialogs/googleRegisterDialog/googleRegisterDialog.component";
import { ModalOptions, NzModalRef, NzModalService, NzModalState } from "ng-zorro-antd/modal";
import { IBoss, IBossAbility, IFight, IJobStats, TimeOffset } from "../core/Models";
import { PresenterManager } from "../core/PresentationManager";
import { Holders } from "../core/Holders";
import { Utils } from "../core/Utils";
import { planClock } from "../core/Checkpoints";
import { TranslateService } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { loadPageStyles } from "../helpers/pageStyles";
import { isHitTag } from "../core/HitPattern";
import { AttackCatalogService } from "./AttackCatalogService";
import { catalogAttackOf, ICatalogAttack } from "../core/AttackCatalogs";
import { definitionOf } from "../core/AttackLibrary";
import { AttackSequence, SEQUENCE_LIMITS } from "../core/AttackSequences";
import type { PlacedSequence } from "../core/Plan/PlanContext";

// Each dialog is loaded when it is first opened, with the styles of the ng-zorro components of
// pages and dialogs: none of them is needed to show the home page.
const dialogs = {
  attackCatalogs: () => import("../dialogs/attackCatalogsDialog/attackCatalogsDialog.component").then((m) => m.AttackCatalogsDialogComponent),
  attackSequence: () => import("../dialogs/attackSequenceDialog/attackSequenceDialog.component").then((m) => m.AttackSequenceDialogComponent),
  autoPlan: () => import("../dialogs/autoPlanDialog/autoPlanDialog.component").then((m) => m.AutoPlanDialogComponent),
  bossAttack: () => import("../dialogs/bossAttackDialog/bossAttackDialog.component").then((m) => m.BossAttackDialogComponent),
  bossSave: () => import("../dialogs/bossSaveDialog/bossSaveDialog.component").then((m) => m.BossSaveDialogComponent),
  bossTemplates: () => import("../dialogs/bossTemplatesDialog/bossTemplatesDialog.component").then((m) => m.BossTemplatesDialogComponent),
  changeJob: () => import("../dialogs/changeJobDialog/changeJobDialog.component").then((m) => m.ChangeJobDialogComponent),
  character: () => import("../dialogs/character-dialog/character-dialog.component").then((m) => m.CharacterDialogComponent),
  ffLogsImport: () => import("../dialogs/ffLogsImportDialog/ffLogsImportDialog.component").then((m) => m.FFLogsImportDialogComponent),
  fightLoad: () => import("../dialogs/fightLoadDialog/fightLoadDialog.component").then((m) => m.FightLoadDialogComponent),
  fightSave: () => import("../dialogs/fightSaveDialog/fightSaveDialog.component").then((m) => m.FightSaveDialogComponent),
  deleteAccount: () => import("../dialogs/deleteAccountDialog/deleteAccountDialog.component").then((m) => m.DeleteAccountDialogComponent),
  feedback: () => import("../dialogs/feedbackDialog/feedbackDialog.component").then((m) => m.FeedbackDialogComponent),
  googleLink: () => import("../dialogs/googleLinkDialog/googleLinkDialog.component").then((m) => m.GoogleLinkDialogComponent),
  googleRegister: () => import("../dialogs/googleRegisterDialog/googleRegisterDialog.component").then((m) => m.GoogleRegisterDialogComponent),
  help: () => import("../dialogs/helpDialog/helpDialog.component").then((m) => m.HelpDialogComponent),
  loading: () => import("../dialogs/loadingDialog/loadingDialog.component").then((m) => m.LoadingDialogComponent),
  login: () => import("../dialogs/loginDialog/loginDialog.component").then((m) => m.LoginDialogComponent),
  publish: () => import("../dialogs/publishDialog/publishDialog.component").then((m) => m.PublishDialogComponent),
  publishRotation: () => import("../dialogs/publishRotationDialog/publishRotationDialog.component").then((m) => m.PublishRotationDialogComponent),
  quickAttack: () => import("../dialogs/quickAttackDialog/quickAttackDialog.component").then((m) => m.QuickAttackDialogComponent),
  reason: () => import("../dialogs/reasonDialog/reasonDialog.component").then((m) => m.ReasonDialogComponent),
  register: () => import("../dialogs/registerDialog/registerDialog.component").then((m) => m.RegisterDialogComponent),
  repeatAttacks: () => import("../dialogs/repeatAttacksDialog/repeatAttacksDialog.component").then((m) => m.RepeatAttacksDialogComponent),
  rotationImage: () => import("../dialogs/rotationImageDialog/rotationImageDialog.component").then((m) => m.RotationImageDialogComponent),
  rotationImport: () => import("../dialogs/rotationImportDialog/rotationImportDialog.component").then((m) => m.RotationImportDialogComponent),
  rotationNotes: () => import("../dialogs/rotationNotesDialog/rotationNotesDialog.component").then((m) => m.RotationNotesDialogComponent),
  settings: () => import("../dialogs/settingsDialog/settingsDialog.component").then((m) => m.SettingsDialogComponent),
  share: () => import("../dialogs/shareDialog/shareDialog.component").then((m) => m.ShareDialogComponent),
  tableView: () => import("../dialogs/tableViewDialog/tableViewDialog.component").then((m) => m.TableViewDialogComponent),
  versions: () => import("../dialogs/versionsDialog/versionsDialog.component").then((m) => m.VersionsDialogComponent),
  whatsNew: () => import("../dialogs/whatsNewDialog/whatsNewDialog.component").then((m) => m.WhatsNewDialogComponent),
};

type DialogOptions<TData, TResult> = Omit<ModalOptions<unknown, TData, TResult>, "nzContent">;

/** What the boss attack dialog needs to know of the plan. */
export interface BossAttackDialogPlan {
  holders: Holders;
  presenter: PresenterManager;
  /** Whether the plan can be synced with FFLogs: shows the sync and phase tabs. */
  sync: boolean;
  /** The plan's boss, the id of its encounter: the catalogs picked for it are offered. None for a plan without a boss. */
  bossRef?: number;
}

/** The plan's players, as the attack dialogs offer them to be hit. */
const playersOf = (plan: BossAttackDialogPlan): HitPlayerOption[] =>
  plan.holders.jobs.getAll().map((j) => ({
    id: j.id,
    name: j.actorName || j.translated || j.job.name,
    icon: j.job.icon,
    role: j.job.role,
  }));

/** How the attack dialog is opened on an attack of a plan. */
export interface BossAttackDialogOptions {
  /** The attack is not in the plan yet, though it has a name: it is added, not edited. */
  draft?: boolean;
  /** The attack stands for this many copies of it, which are all changed: no time is shown. */
  copies?: number;
}

const bossAttackDialogData = (
  attack: IBossAbility,
  plan: BossAttackDialogPlan,
  options: BossAttackDialogOptions,
  catalogs: AttackCatalogService
): BossAttackDialogData => {
  const attacks = plan.holders.bossAttacks.getAll();
  const names = attacks.map((a) => a.attack.name).filter(Boolean);
  const isNew = !!options.draft || !attack.name;
  const copies = options.copies || 0;
  return {
    attack,
    isNew,
    ...(copies ? { copies, noTime: true } : {}),
    tags: plan.presenter.tags.filter((t) => !isHitTag(t)),
    players: playersOf(plan),
    // a new attack can be filled in from one the plan has
    planAttacks: isNew ? attacks.map((a) => a.attack) : [],
    // what is read already: the dialog does not wait for the server to open
    catalogs: isNew && plan.bossRef ? catalogs.ready(plan.bossRef) : [],
    attackNames: [...new Set(names)].sort((a, b) => a.localeCompare(b)),
    phases: plan.holders.bossDownTime.getAll().map((d) => {
      const [start, end] = d.start <= d.end ? [d.start, d.end] : [d.end, d.start];
      return { id: d.id, start: Utils.formatTime(start), end: Utils.formatTime(end), comment: d.comment, color: d.color };
    }),
    // "Save to all" is for one attack of several with its name: not for one that is all its copies
    sameName: attack.name && !isNew && !copies ? names.filter((n) => n === attack.name).length : 0,
    // a sync rule and phases are one attack's own
    sync: plan.sync && !copies,
    sinceCheckpoint: (offset) => planClock(plan.presenter).since(offset),
  };
};

@Injectable({
  providedIn: "root",
})
export class DialogService {
  constructor(
    private dialogs: NzModalService,
    private storage: LocalStorageService,
    private translate: TranslateService,
    private catalogs: AttackCatalogService
  ) {}

  /** Dialogs asked for whose code is still loading: they count as open. */
  private loading = 0;

  public get isAnyDialogOpened(): boolean {
    return this.loading > 0 || this.dialogs.openModals.some(
      (m) => m.getState() === NzModalState.OPEN
    );
  }

  /** Loads the dialog's code and styles, then opens it. */
  private async createDialog<TData = unknown, TResult = unknown>(
    content: () => Promise<Type<unknown>>,
    options: DialogOptions<TData, TResult>
  ): Promise<NzModalRef<unknown, TResult>> {
    this.loading++;
    let component: Type<unknown>;
    try {
      [component] = await Promise.all([content(), loadPageStyles()]);
    } finally {
      this.loading--;
    }
    return this.dialogs.create<unknown, TData, TResult>({
      nzCentered: true,
      nzClosable: false,
      nzKeyboard: false,
      nzMaskClosable: false,
      ...options,
      nzContent: component,
    });
  }

  /** Opens the dialog and resolves to what it closed with. */
  private async result<TData = unknown, TResult = unknown>(
    content: () => Promise<Type<unknown>>,
    options: DialogOptions<TData, TResult>
  ): Promise<TResult> {
    const dialogRef = await this.createDialog(content, options);
    return firstValueFrom(dialogRef.afterClose);
  }

  async openLogin(): Promise<void> {
    const result = await this.result<unknown, LoginDialogResult>(dialogs.login, {
      nzTitle: null,
      nzWidth: 380,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
    });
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
  }

  /** A Google account with no account here yet: the user chooses a name. */
  openGoogleRegister(credential: string): Promise<boolean | undefined> {
    return this.result<IGoogleRegisterDialogData, boolean>(dialogs.googleRegister, {
      nzTitle: this.translate.instant(marker("dialog.googleRegister.title")),
      nzData: { credential },
      nzWidth: 355,
      nzFooter: null,
    });
  }

  /** Links a Google account to the account signed in. */
  openGoogleLink(): Promise<boolean | undefined> {
    return this.result<unknown, boolean>(dialogs.googleLink, {
      nzTitle: this.translate.instant(marker("dialog.googleLink.title")),
      nzWidth: 355,
      nzFooter: null,
    });
  }

  /** Deletes the account signed in, after the user types its name again. True when it was deleted. */
  openDeleteAccount(): Promise<boolean | undefined> {
    return this.result<unknown, boolean>(dialogs.deleteAccount, {
      nzTitle: this.translate.instant(marker("dialog.deleteAccount.title")),
      nzWidth: 420,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
    });
  }

  /** Send feedback: a message to the site's Discord channel. True when it was sent. */
  openFeedback(): Promise<boolean | undefined> {
    return this.result<unknown, boolean>(dialogs.feedback, {
      nzTitle: this.translate.instant(marker("dialog.feedback.title")),
      nzWidth: 480,
      // the dialog puts the cursor in the message itself
      nzAutofocus: null,
    });
  }

  /**
   * Makes an account and signs in with it. When the account was made but the sign-in failed,
   * the login dialog opens.
   */
  async openRegister(): Promise<RegisterDialogResult | undefined> {
    const result = await this.result<unknown, RegisterDialogResult>(dialogs.register, {
      nzTitle: null,
      nzWidth: 400,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
    });
    if (result && !result.signedIn) {
      setTimeout(() => this.openLogin());
    }
    return result;
  }

  /** Adds or edits a boss attack; the callback gets nothing when it was cancelled or saved unchanged. */
  openBossAttackAddDialog(
    bossAbility: IBossAbility,
    plan: BossAttackDialogPlan,
    callBack: (result: BossAttackDialogResult | undefined) => void,
    options: BossAttackDialogOptions = {}
  ): void {
    this.result<BossAttackDialogData, BossAttackDialogResult>(dialogs.bossAttack, {
      nzTitle: null,
      nzWidth: 640,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
      nzData: bossAttackDialogData(bossAbility, plan, options, this.catalogs),
    }).then(callBack);
  }

  /**
   * The quick add box for a boss attack at the time, opened at the point of the page (the
   * pointer), or at the top of the page without one. Resolves to the attack to add, or to the
   * sequence chosen in the box with the time of its first attack, or to nothing when the box
   * or the attack dialog it led to ("More") was dismissed.
   */
  async newBossAttack(
    offset: TimeOffset,
    plan: BossAttackDialogPlan,
    point?: BoxPoint
  ): Promise<{ attack?: IBossAbility; sequence?: PlacedSequence } | undefined> {
    const place = point && boxPosition(point, { width: window.innerWidth, height: window.innerHeight });
    const quick = await this.result<QuickAttackData, QuickAttackResult>(dialogs.quickAttack, {
      nzTitle: null,
      nzFooter: null,
      nzWidth: BOX_WIDTH,
      nzCentered: false,
      nzBodyStyle: { padding: "10px" },
      // at the pointer; a click beside the box or Esc dismisses it
      nzStyle: place ? { position: "absolute", left: place.left + "px", top: place.top + "px", margin: "0", paddingBottom: "0" } : undefined,
      nzMaskStyle: { background: "transparent" },
      nzMaskClosable: true,
      nzKeyboard: true,
      // the box puts the cursor in the name itself
      nzAutofocus: null,
      nzData: {
        time: offset,
        attacks: plan.holders.bossAttacks.getAll().map((a) => a.attack),
        players: playersOf(plan),
        // the box opens at once and lists them when they are read
        catalogs: plan.bossRef ? this.catalogs.sources(plan.bossRef) : undefined,
        sequences: plan.holders.sequences,
        sinceCheckpoint: (offset) => planClock(plan.presenter).since(offset),
      },
    });
    if (!quick) {
      return undefined;
    }
    if ("sequence" in quick) {
      return { sequence: { attacks: quick.sequence.attacks, offset: quick.offset } };
    }
    if (!quick.more) {
      return { attack: quick.attack };
    }
    return new Promise((resolve) =>
      this.openBossAttackAddDialog(quick.attack, plan, (result) => resolve(result ? { attack: result.data } : undefined), { draft: true })
    );
  }

  /** Resolves to what to save, or undefined when there is nothing or the dialog was cancelled. */
  openCharacterDialog(data: CharacterDialogData): Promise<CharacterDialogResult | undefined> {
    return this.result<CharacterDialogData, CharacterDialogResult>(dialogs.character, {
      nzTitle: null,
      nzWidth: 420,
      nzData: data,
    });
  }

  /** Another job for a player, with the counterparts of its abilities; resolves to nothing when it was cancelled. */
  openChangeJob(data: ChangeJobDialogData): Promise<ChangeJobResult | undefined> {
    return this.result<ChangeJobDialogData, ChangeJobResult>(dialogs.changeJob, {
      nzTitle: null,
      nzWidth: "min(640px, 94vw)",
      nzData: data,
    });
  }

  /** Open a plan: the plans of this device and those saved to the account, on the tab asked for. Resolves when it is closed. */
  openLoad(tab: PlanListTab = "account"): Promise<void> {
    return this.result<FightLoadDialogData, void>(dialogs.fightLoad, {
      nzTitle: null,
      nzWidth: "min(680px, 94vw)",
      // the dialog puts the cursor in the search itself
      nzAutofocus: null,
      nzData: { tab },
    });
  }

  /**
   * Resolves to the chosen { reportId, fightId }, or undefined on Cancel.
   * The caller decides what to do with it: open it as a plan, or take only its boss attacks.
   */
  openImportFromFFLogs(code: string = null): Promise<FFLogsImportResult | undefined> {
    return this.result<FFLogsImportData, FFLogsImportResult>(dialogs.ffLogsImport, {
      nzTitle: this.translate.instant(marker("dialog.fflogsImport.title")),
      nzWidth: "min(720px, 94vw)",
      nzData: { code },
    });
  }

  /**
   * Several pulls of one boss of a report, for the report statistics: the import dialog, where a
   * pull picked checks every pull of its boss. Resolves to the pulls checked, or undefined.
   */
  openReportStatsPulls(code: string = null): Promise<FFLogsPullsResult | undefined> {
    return this.result<FFLogsImportData, FFLogsPullsResult>(dialogs.ffLogsImport, {
      nzTitle: this.translate.instant(marker("dialog.fflogsImport.statsTitle")),
      nzWidth: "min(720px, 94vw)",
      nzData: { code, multiple: true },
    });
  }

  /**
   * Imports a rotation from a player's casts in an FFLogs pull. Resolves to the rotation made of
   * them, or undefined when the dialog was closed.
   */
  openRotationImport(): Promise<RotationImportResult | undefined> {
    return this.result<unknown, RotationImportResult>(dialogs.rotationImport, {
      nzTitle: this.translate.instant(marker("dialog.rotationImport.title")),
      nzWidth: "min(720px, 94vw)",
    });
  }

  /** The opener image of a rotation, to save as a PNG or copy. Resolves when it is closed. */
  openRotationImage(data: RotationImageData): Promise<void> {
    return this.result<RotationImageData, void>(dialogs.rotationImage, {
      nzTitle: this.translate.instant(marker("rotation.image._")),
      nzWidth: "min(1200px, 96vw)",
      // it only makes a picture: nothing to lose
      nzClosable: true,
      nzKeyboard: true,
      nzData: data,
    });
  }

  /** The notes of a rotation, to write. Resolves to the text once it is saved, or to nothing when the dialog was closed. */
  openRotationNotes(data: RotationNotesData): Promise<string | undefined> {
    return this.result<RotationNotesData, string | undefined>(dialogs.rotationNotes, {
      nzTitle: this.translate.instant(marker("notes._")),
      nzWidth: "min(900px, 96vw)",
      // the dialog asks before it closes with a text that is not saved
      nzClosable: true,
      nzKeyboard: true,
      nzMaskClosable: true,
      // the dialog puts the cursor in the text itself
      nzAutofocus: null,
      nzData: data,
    });
  }

  /**
   * The catalogs of boss attacks of the plan's boss: which of them feed the quick add box,
   * and the user's own to make and change. Resolves when it is closed.
   */
  openAttackCatalogs(data: AttackCatalogsData): Promise<void> {
    return this.result<AttackCatalogsData, void>(dialogs.attackCatalogs, {
      nzTitle: null,
      nzWidth: "min(860px, 94vw)",
      // the dialog puts the cursor in its search itself
      nzAutofocus: null,
      nzData: data,
    });
  }

  /**
   * The attack dialog on an attack of a catalog, or on a new one without `attack`: without a
   * time, a sync rule and phases, and with groups only to hit, as a catalog has no players.
   * The name of a new one offers the plan's attacks to fill it in from. Resolves to the attack
   * as a catalog keeps it, or to nothing when it was cancelled or saved unchanged.
   * @param tags the tags to offer
   */
  async openCatalogAttack(
    attack: ICatalogAttack | null,
    plan: { tags: string[]; planAttacks: readonly IBossAbility[] }
  ): Promise<ICatalogAttack | undefined> {
    const result = await this.result<BossAttackDialogData, BossAttackDialogResult>(dialogs.bossAttack, {
      nzTitle: null,
      nzWidth: 640,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
      nzData: {
        // the dialog works on an attack with a time: one it does not show, and that is dropped after
        attack: { ...(attack || {}), offset: "00:00" },
        isNew: !attack,
        noTime: true,
        tags: plan.tags.filter((t) => !isHitTag(t)),
        players: [],
        planAttacks: attack ? [] : plan.planAttacks,
        attackNames: [],
        phases: [],
        sameName: 0,
        sync: false,
      },
    });
    return result ? catalogAttackOf(result.data) : undefined;
  }

  /**
   * Asks how the boss attacks are repeated later in the fight. Resolves to the rule, or to
   * nothing when the dialog was dismissed.
   */
  openRepeatAttacks(data: RepeatAttacksData): Promise<RepeatAttacksResult | undefined> {
    return this.result<RepeatAttacksData, RepeatAttacksResult>(dialogs.repeatAttacks, {
      nzTitle: null,
      nzWidth: 460,
      // the dialog puts the cursor in the time between runs itself
      nzAutofocus: null,
      nzData: data,
    });
  }

  /**
   * The dialog of a sequence of boss attacks: its name and its attacks. Resolves to the
   * sequence as it is to be kept, or to nothing when the dialog was dismissed.
   */
  openAttackSequence(data: AttackSequenceData): Promise<AttackSequenceResult | undefined> {
    return this.result<AttackSequenceData, AttackSequenceResult>(dialogs.attackSequence, {
      nzTitle: null,
      nzWidth: 560,
      // the dialog selects the name itself
      nzAutofocus: null,
      nzData: data,
    });
  }

  /**
   * The dialog of a sequence of the plan: its attacks can hit the plan's players and are
   * changed in the attack dialog.
   * @param others the plan's other sequences
   */
  openPlanSequence(
    sequence: AttackSequence,
    options: { isNew: boolean; others: readonly AttackSequence[] },
    plan: BossAttackDialogPlan
  ): Promise<AttackSequenceResult | undefined> {
    return this.openAttackSequence({
      sequence,
      isNew: options.isNew,
      others: options.others,
      room: options.others.length < SEQUENCE_LIMITS.sequences,
      players: playersOf(plan),
      editAttack: (attack) => this.openSequenceAttack(attack, plan),
    });
  }

  /**
   * The attack dialog on an attack of a plan's sequence, or on a new one without `attack`:
   * without a time, a sync rule and phases, as the sequence gives the time. The name of a new
   * one offers the plan's attacks to fill it in from. Resolves to the attack as a sequence
   * keeps it, or to nothing when it was cancelled or saved unchanged.
   */
  async openSequenceAttack(attack: SequenceDefinition | null, plan: BossAttackDialogPlan): Promise<SequenceDefinition | undefined> {
    const result = await this.result<BossAttackDialogData, BossAttackDialogResult>(dialogs.bossAttack, {
      nzTitle: null,
      nzWidth: 640,
      // the dialog puts the cursor in the name itself
      nzAutofocus: null,
      nzData: {
        // the dialog works on an attack with a time: one it does not show, and that is dropped after
        attack: { ...(attack || {}), offset: "00:00" } as IBossAbility,
        isNew: !attack,
        noTime: true,
        tags: plan.presenter.tags.filter((t) => !isHitTag(t)),
        players: playersOf(plan),
        planAttacks: attack ? [] : plan.holders.bossAttacks.getAll().map((a) => a.attack),
        catalogs: !attack && plan.bossRef ? this.catalogs.ready(plan.bossRef) : [],
        attackNames: [],
        phases: [],
        sameName: 0,
        sync: false,
      },
    });
    return result ? definitionOf(result.data) : undefined;
  }

  /** Auto-plan: settings, a Plan button that applies at once, and what it did. */
  openAutoPlan(data: AutoPlanDialogData): Promise<void> {
    return this.result<AutoPlanDialogData, void>(dialogs.autoPlan, {
      nzTitle: null,
      nzWidth: 680,
      // the footer with Plan stays on screen: only the settings scroll
      nzBodyStyle: { maxHeight: "calc(100vh - 150px)", overflowY: "auto" },
      nzData: data,
    });
  }

  openSaveBoss(data: BossSaveDialogData): Promise<string | undefined> {
    return this.result<BossSaveDialogData, string>(dialogs.bossSave, {
      nzTitle: null,
      nzWidth: 460,
      // the dialog selects the name itself
      nzAutofocus: null,
      nzData: data,
    });
  }

  /**
   * @param dataFn the fight as it is when it is called. It is called for showing the dialog
   * and again for saving: others can change the fight while the dialog is open.
   * @param beforeSave what to wait for before the fight is taken for saving. False when it
   * did not happen: the fight is not saved then.
   * @param user the user signed in: a fight of another user is offered only as a copy
   * @param published the fight is a published copy: it is offered only as a copy, to its owner too
   */
  openSaveFight(dataFn: () => IFight, beforeSave?: () => Promise<boolean>, user?: string, published = false): Promise<IFight> {
    const data: IFightSaveDialogData = {
      fight: dataFn(),
      current: fightForSave(dataFn, beforeSave),
      user,
      ...(published ? { published } : {}),
    };
    return this.result<IFightSaveDialogData, IFight>(dialogs.fightSave, {
      nzTitle: null,
      nzWidth: 480,
      // the dialog selects the name itself
      nzAutofocus: null,
      nzData: data,
    });
  }

  /** The named versions of the plan; resolves to what the page is to do with one, or nothing. */
  openVersions(data: VersionsDialogData): Promise<VersionsDialogResult | undefined> {
    return this.result<VersionsDialogData, VersionsDialogResult>(dialogs.versions, {
      nzTitle: null,
      nzWidth: 640,
      // the dialog focuses the name itself, for the owner only
      nzAutofocus: null,
      nzData: data,
    });
  }

  /** Who can change the plan; resolves to "left" when the user, an editor, left it. */
  openShare(data: ShareDialogData): Promise<ShareDialogResult | undefined> {
    return this.result<ShareDialogData, ShareDialogResult>(dialogs.share, {
      nzTitle: null,
      nzWidth: "min(560px, 94vw)",
      // no field takes the cursor: the dialog is opened to look as often as to change
      nzAutofocus: null,
      nzData: data,
    });
  }

  /** Publishes the plan, updates its published copy or unpublishes it. */
  openPublish(data: PublishDialogData): Promise<void> {
    return this.result<PublishDialogData, void>(dialogs.publish, {
      nzTitle: null,
      nzWidth: "min(560px, 94vw)",
      // no field takes the cursor: the dialog is opened to look as often as to change
      nzAutofocus: null,
      nzData: data,
    });
  }

  /** Publishes a rotation as a copy everyone can open, updates it, or unpublishes it. Resolves when it is closed. */
  openPublishRotation(data: PublishRotationData): Promise<void> {
    return this.result<PublishRotationData, void>(dialogs.publishRotation, {
      nzTitle: null,
      nzWidth: "min(640px, 94vw)",
      // no field takes the cursor: the dialog is opened to look as often as to change
      nzAutofocus: null,
      nzData: data,
    });
  }

  /** Asks for a reason and sends it; resolves to the reason, or to nothing when it was dismissed. */
  openReason(data: ReasonDialogData): Promise<string | undefined> {
    return this.result<ReasonDialogData, string>(dialogs.reason, {
      nzTitle: null,
      nzWidth: "min(480px, 94vw)",
      // the dialog puts the cursor in the reason itself
      nzAutofocus: null,
      nzData: data,
    });
  }

  /** Opens the help, at the given section of HELP_SECTIONS if there is one. */
  async openHelp(section?: string): Promise<void> {
    await this.result<IHelpDialogData>(dialogs.help, {
      nzTitle: this.translate.instant(marker("help.title")),
      nzWidth: "min(1100px, 92vw)",
      nzClosable: true,
      nzKeyboard: true,
      nzData: { section },
    });
    this.storage.setString("help_shown", "yes");
  }

  /** Opens the settings, at the given section if there is one. */
  openSettings(section?: SettingsSectionId): void {
    this.createDialog<SettingsDialogData>(dialogs.settings, {
      nzTitle: this.translate.instant(marker("dialog.settings.header")),
      nzClassName: "settingsWindow",
      nzWidth: "min(960px, 94vw)",
      nzData: { section },
    });
  }

  /**
   * Asks before a change of the whole plan, as clearing its ability uses. Resolves to true when
   * the user goes on; closing the question is a no.
   * @param params the values of the texts' placeholders
   */
  confirm(titleKey: string, contentKey: string, okKey: string, params?: Record<string, unknown>): Promise<boolean> {
    return new Promise((resolve) => {
      const ref = this.dialogs.confirm({
        nzTitle: this.translate.instant(titleKey, params),
        nzContent: this.translate.instant(contentKey, params),
        nzOkText: this.translate.instant(okKey, params),
        nzOkDanger: true,
        nzCancelText: this.translate.instant(marker("dialog.cancel")),
        nzOnOk: () => resolve(true),
      });
      // the first answer counts: after OK this changes nothing
      ref.afterClose.subscribe(() => resolve(false));
    });
  }

  /** @param text the key of the text shown under the spinner */
  executeWithLoading(text: string, action: (ref: { close(): void }) => void) {
    setTimeout(async () => {
      const loadingDialogRef = await this.createDialog(dialogs.loading, {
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
    return this.result<unknown, TableTemplate>(dialogs.tableView, {
      nzTitle: null,
      nzWidth: "min(1600px, 98vw)",
      // it only shows the plan: nothing to lose
      nzClosable: true,
      nzKeyboard: true,
    });
  }

  /**
   * @param needSave opened from a plan: its boss attacks and phases can be saved as a template
   * @param boss the template the plan was loaded from or last saved to
   */
  openBossTemplates(needSave: boolean, boss?: IBoss) {
    this.createDialog<BossTemplatesData>(dialogs.bossTemplates, {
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
    return this.result<IChangeNote[], void>(dialogs.whatsNew, {
      nzTitle: null,
      nzWidth: "min(760px, 94vw)",
      // nothing to lose: it closes like the help
      nzClosable: true,
      nzKeyboard: true,
      nzData: notes,
    });
  }
}
