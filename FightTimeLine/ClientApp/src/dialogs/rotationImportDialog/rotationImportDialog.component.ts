import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, OnInit, ViewChild,
} from "@angular/core";
import { NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { Subscription } from "rxjs";
import { ProcessedReportFightsResponse, ReportFightsResponse } from "../../core/FFLogs";
import { importRotation, RotationImport } from "../../core/Rotation/fflogsImport";
import { loadRotationJob, ROTATION_JOBS } from "../../core/Rotation/jobs";
import { parseFFLogsInput } from "../../pages/home/home.utils";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { SettingsService } from "../../services/SettingsService";
import { FFLogsAuthService } from "../../services/FFLogsAuthService";
import { FFLogsNotConnectedError } from "../../services/FFLogs-data.service";
import { ParsesCharacter } from "../../services/data.service-interface";
import {
  bossIconUrl, FightGroup, FightRow, formatDuration, formatPercent, groupByZone, lastBossFight,
  ParseRow, reportUrl, toFightRows, toParseRows,
} from "../ffLogsImportDialog/ffLogsImport.model";
import { firstPick, OwnCharacter, PlayerRow, playerRows } from "./rotationImport.model";
import { NzInputWrapperComponent, NzInputPrefixDirective, NzInputDirective, NzInputSuffixDirective } from "ng-zorro-antd/input";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { FormsModule } from "@angular/forms";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzRadioGroupComponent, NzRadioComponent } from "ng-zorro-antd/radio";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { DatePipe } from "@angular/common";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";

/** What the dialog gives back: the rotation made from the player's casts. */
export interface RotationImportResult {
  result: RotationImport;
}

/**
 * What the body of the dialog shows: the field with the latest parses, a report's pulls, the
 * players of a pull, or a state on the way.
 */
export type RotationImportView =
  "parses" | "loading" | "fights" | "players" | "importing" | "noFights" | "processing" | "notConnected" | "error" | "importError";

/** notConnected: FFLogs is not connected; unavailable: the server has no FFLogs. */
export type RotationParsesState = "notConnected" | "unavailable" | "noCharacter" | "loading" | "loaded" | "empty" | "error";

interface ReportInfo {
  code: string;
  title: string;
  owner: string;
  start: number;
  url: string;
}

/**
 * Imports a rotation from an FFLogs report: a report link or one of the user's latest parses,
 * then the pull, then the player whose casts become the rotation. The players' names are shown
 * here only; the rotation keeps none.
 */
@Component({
  selector: "rotationImportDialog",
  templateUrl: "./rotationImportDialog.component.html",
  styleUrls: ["../ffLogsImportDialog/ffLogsImportDialog.component.css", "./rotationImportDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    NzInputWrapperComponent, NzInputPrefixDirective, ɵNzTransitionPatchDirective, NzIconDirective, NzInputDirective, FormsModule,
    NzInputSuffixDirective, CustomScrollDirective, NzSpinComponent, NzRadioGroupComponent, NzRadioComponent, NzButtonComponent,
    NzWaveDirective, NzModalFooterDirective, DatePipe, TranslatePipe,
  ],
})
export class RotationImportDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild("input") input?: ElementRef<HTMLInputElement>;
  @ViewChild("body") body?: ElementRef<HTMLElement>;

  text = "";
  /** Shown once the user is done typing (Enter or leaving the field) and the text is not a report. */
  invalid = false;
  view: RotationImportView = "parses";

  report: ReportInfo | null = null;
  fights: FightRow[] = [];
  groups: FightGroup[] = [];
  killsOnly = true;
  killCount = 0;

  /** The pull whose players are listed, and them. */
  fight: FightRow | null = null;
  players: PlayerRow[] = [];
  picked: number | null = null;
  /** The pull was picked in the list of the report: Back goes there. */
  fromList = false;
  /** How much of the casts has come, 0 to 100. */
  progress = 0;

  parsesState: RotationParsesState = "loading";
  parses: ParseRow[] = [];
  character: { name: string; server: string } | null = null;

  readonly formatDuration = formatDuration;
  readonly formatPercent = formatPercent;
  readonly bossIconUrl = bossIconUrl;

  /** The report being shown or loaded. */
  private code: string | null = null;
  private loaded: (ProcessedReportFightsResponse & { private?: boolean }) | null = null;
  /** The pull the text or the parse asks for, once the report is in; "last" for its last boss pull. */
  private wanted: string | null = null;
  /** The user's characters on FFLogs, to pick their own player first. */
  private own: OwnCharacter[] = [];
  /** Answers to an older request are dropped: the user may have pasted another link meanwhile. */
  private request = 0;
  private parsesSubscription?: Subscription;
  private charactersSubscription?: Subscription;
  private closed = false;
  /** The FFLogs popup is open. */
  connecting = false;

  constructor(
    private dialogRef: NzModalRef<RotationImportDialogComponent, RotationImportResult>,
    @Inject(gameServiceToken) private service: IGameService,
    private settingsService: SettingsService,
    // The modal container of ng-zorro 22 is OnPush: an answer that arrives later is drawn only
    // once this view is marked, or the spinner stays until the next click in the dialog.
    private cdr: ChangeDetectorRef,
    private fflogsAuth: FFLogsAuthService,
    private translate: TranslateService,
  ) {}

  ngOnInit(): void {
    this.loadParses();
  }

  ngAfterViewInit(): void {
    // after the modal's own focus handling
    setTimeout(() => this.input?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.request++;
    this.closed = true;
    this.parsesSubscription?.unsubscribe();
    this.charactersSubscription?.unsubscribe();
  }

  /** The FFLogs user name, once connected. */
  get connectedAs(): string | null {
    return this.fflogsAuth.status()?.connected ? this.fflogsAuth.status()!.name : null;
  }

  get killsOnlyAvailable(): boolean {
    return this.killCount > 0;
  }

  /** The picked player can be imported. */
  get canImport(): boolean {
    return this.view === "players" && this.players.some((p) => p.id === this.picked && p.inPlanner);
  }

  /** Opens FFLogs to connect; then lists the parses, and the report asked for if any. */
  connect(): void {
    this.connecting = true;
    this.fflogsAuth.connect().then((status) => {
      this.connecting = false;
      if (this.closed) {
        return;
      }
      this.cdr.markForCheck();
      if (status.connected) {
        this.loadParses();
        if (this.view === "notConnected" && this.code) {
          this.retry();
        }
      }
    });
  }

  onTextChange(text: string): void {
    this.invalid = false;
    const reference = parseFFLogsInput(text);
    if (!reference) {
      // empty or not a report (yet): show the parses again
      this.request++;
      this.code = null;
      this.loaded = null;
      this.report = null;
      this.view = "parses";
      return;
    }
    if (reference.code === this.code && reference.fight === this.wanted && this.view !== "error" && this.view !== "processing") {
      return;
    }
    this.loadReport(reference.code, reference.fight);
  }

  /** Enter or leaving the field: say so if the text is not a report. */
  checkText(): void {
    this.invalid = !!this.text.trim() && !parseFFLogsInput(this.text);
  }

  clearText(): void {
    this.text = "";
    this.onTextChange("");
    this.input?.nativeElement.focus();
  }

  retry(): void {
    if (this.view === "importError" || (this.view === "notConnected" && this.fight && this.loaded)) {
      this.import();
    } else if (this.code) {
      this.loadReport(this.code, this.wanted);
    }
  }

  setKillsOnly(killsOnly: boolean): void {
    this.killsOnly = killsOnly && this.killsOnlyAvailable;
    this.groups = groupByZone(this.fights, this.killsOnly);
  }

  selectFight(fight: FightRow): void {
    this.fromList = true;
    this.showPlayers(fight);
  }

  selectParse(parse: ParseRow): void {
    this.text = reportUrl(parse.reportID) + "#fight=" + parse.fightID;
    this.loadReport(parse.reportID, String(parse.fightID));
  }

  /** Back from the players to the pulls of the report. */
  back(): void {
    this.fight = null;
    this.players = [];
    this.picked = null;
    this.view = "fights";
  }

  pick(player: PlayerRow): void {
    if (player.inPlanner) {
      this.picked = player.id;
    }
  }

  /** Loads the picked player's casts and makes the rotation of them. */
  import(): void {
    const player = this.players.find((p) => p.id === this.picked && p.inPlanner);
    const report = this.loaded;
    const fight = this.fight;
    const code = this.code;
    if (!player || !report || !fight || !code) {
      return;
    }
    const request = ++this.request;
    this.view = "importing";
    this.progress = 0;
    const words = {
      kill: this.translate.instant("dialog.fflogsImport.kill"),
      wipe: this.translate.instant("dialog.fflogsImport.wipe"),
    };
    Promise.all([
      this.service.dataService.getPlayerEvents(code, fight.id, player.id, (percentage) => {
        if (request === this.request) {
          this.progress = Math.round(percentage * 100);
          this.cdr.markForCheck();
        }
      }),
      loadRotationJob(player.job),
    ])
      .then(([events, job]) => {
        if (request !== this.request) {
          return;
        }
        const result = importRotation({ report, fight: fight.id, player: player.id, events, job, words });
        this.request++;
        this.dialogRef.close({ result });
      })
      .catch((error) => {
        if (request !== this.request) {
          return;
        }
        if (error instanceof FFLogsNotConnectedError) {
          this.view = "notConnected";
        } else {
          console.error(error);
          this.view = "importError";
        }
        this.cdr.markForCheck();
      });
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  /** Boss icons come from FFLogs and some are missing: hide a broken one. */
  hideImage(event: Event): void {
    (event.target as HTMLElement).style.visibility = "hidden";
  }

  /**
   * Arrow keys move between the rows of the list; Down from the field enters it. Down anywhere
   * else (the Kills / All pulls choice) is for that control.
   */
  onListKey(event: KeyboardEvent): void {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    const rows = Array.from(this.body?.nativeElement.querySelectorAll<HTMLElement>(".row:not([disabled])") || []);
    if (!rows.length) {
      return;
    }
    const current = rows.indexOf(document.activeElement as HTMLElement);
    let next: number;
    if (current < 0) {
      if (event.key === "ArrowUp" || !this.input || document.activeElement !== this.input.nativeElement) {
        return;
      }
      next = 0;
    } else {
      next = current + (event.key === "ArrowDown" ? 1 : -1);
    }
    event.preventDefault();
    if (next < 0) {
      this.input?.nativeElement.focus();
    } else if (next < rows.length) {
      rows[next].focus();
    }
  }

  private loadReport(code: string, wanted: string | null): void {
    const request = ++this.request;
    this.code = code;
    this.wanted = wanted;
    this.loaded = null;
    this.report = null;
    this.fight = null;
    this.players = [];
    this.picked = null;
    this.fromList = false;
    this.view = "loading";

    this.service.dataService.getFight(code)
      .then((response: ReportFightsResponse) => {
        if (request !== this.request) {
          return;
        }
        this.cdr.markForCheck();
        if (!response || response.processing || !response.fights) {
          this.view = "processing";
          return;
        }
        this.loaded = response as ProcessedReportFightsResponse & { private?: boolean };
        this.fights = toFightRows(response.fights, response.phases);
        this.report = {
          code,
          title: response.title,
          owner: response.owner,
          start: response.start,
          url: reportUrl(code),
        };
        this.killCount = this.fights.filter((f) => f.kill).length;
        // a progression report may have no kill yet: list its wipes then
        this.setKillsOnly(true);
        if (!this.fights.length) {
          this.view = "noFights";
          return;
        }
        const id = this.wanted === "last" ? lastBossFight(this.fights) : Number(this.wanted);
        const fight = this.fights.find((f) => f.id === id);
        if (fight) {
          this.showPlayers(fight);
        } else {
          this.view = "fights";
        }
      })
      .catch((error) => {
        if (request !== this.request) {
          return;
        }
        if (error instanceof FFLogsNotConnectedError) {
          // the user did not connect when asked: offer it here
          this.view = "notConnected";
        } else {
          console.error(error);
          this.view = "error";
        }
        this.cdr.markForCheck();
      });
  }

  private showPlayers(fight: FightRow): void {
    this.fight = fight;
    this.players = playerRows(this.loaded!, fight.id, this.service.jobRegistry.getJobs(), ROTATION_JOBS, this.own);
    this.picked = firstPick(this.players);
    this.view = "players";
  }

  /** The own characters came after the players were listed: pick the user's own now, if nothing is picked yet. */
  private repick(): void {
    if (this.view !== "players" || !this.fight || !this.loaded) {
      return;
    }
    const picked = this.picked;
    this.players = playerRows(this.loaded, this.fight.id, this.service.jobRegistry.getJobs(), ROTATION_JOBS, this.own);
    this.picked = picked ?? firstPick(this.players);
    this.cdr.markForCheck();
  }

  private loadParses(): void {
    this.parsesSubscription?.unsubscribe();
    this.charactersSubscription?.unsubscribe();
    this.parsesState = "loading";
    this.fflogsAuth.load().then((status) => {
      if (this.closed) {
        return;
      }
      if (!status.configured) {
        this.parsesState = "unavailable";
      } else if (!status.connected) {
        this.parsesState = "notConnected";
      } else {
        this.loadCharacters();
        return;
      }
      this.cdr.markForCheck();
    });
  }

  /** The character picked under Settings → FFLogs; null for the account's first one. */
  private chosenCharacter(): { character: ParsesCharacter; name: string; server: string } | null {
    const fflogs = this.settingsService.load().fflogsImport;
    if (fflogs?.characterId) {
      return { character: { id: fflogs.characterId }, name: fflogs.characterName || "", server: fflogs.characterServer || "" };
    }
    return null;
  }

  /**
   * The account's characters: the user's own player of a pull is one of them. Then the parses of
   * the character picked under Settings, or of the account's first one.
   */
  private loadCharacters(): void {
    const chosen = this.chosenCharacter();
    if (chosen) {
      this.own = [{ name: chosen.name, server: chosen.server }];
      this.loadParsesOf(chosen);
    }
    this.charactersSubscription = this.service.dataService.getCharacters().subscribe({
      next: (characters) => {
        this.own = [...this.own, ...characters.map((c) => ({ name: c.name, server: c.server }))];
        this.repick();
        if (chosen) {
          return;
        }
        const first = characters.find((c) => !c.hidden);
        if (first) {
          this.loadParsesOf({ character: { id: first.id }, name: first.name, server: first.server });
        } else {
          this.parsesState = "noCharacter";
          this.cdr.markForCheck();
        }
      },
      error: (error) => {
        // the parses of the chosen character can still come
        if (!chosen) {
          this.parsesFailed(error);
        }
      },
    });
  }

  /** Lists the parses of the character. */
  private loadParsesOf(chosen: { character: ParsesCharacter; name: string; server: string }): void {
    this.character = { name: chosen.name, server: chosen.server };
    this.parsesSubscription = this.service.dataService.getParses(chosen.character).subscribe({
      next: (parses) => {
        this.parses = toParseRows(parses, this.service.jobRegistry.getJobs());
        this.parsesState = this.parses.length ? "loaded" : "empty";
        this.cdr.markForCheck();
      },
      error: (error) => this.parsesFailed(error),
    });
  }

  private parsesFailed(error: unknown): void {
    if (error instanceof FFLogsNotConnectedError) {
      this.parsesState = "notConnected";
    } else {
      console.error(error);
      this.parsesState = "error";
    }
    this.cdr.markForCheck();
  }
}
