import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, OnInit, Optional, ViewChild,
} from "@angular/core";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { Subscription } from "rxjs";
import { ReportFightsResponse } from "../../core/FFLogs";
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
} from "./ffLogsImport.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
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
import { TranslatePipe } from "@ngx-translate/core";

export interface FFLogsImportData {
  /** The report to list, such as the one the current plan was imported from. */
  code?: string;
  /**
   * Several pulls of one boss, for the report statistics: a pull picked checks every pull of its
   * boss, the user unchecks some, and OK closes with them (FFLogsPullsResult).
   */
  multiple?: boolean;
}

export interface FFLogsImportResult {
  reportId: string;
  fightId: string;
}

/** The pulls chosen in the dialog's several-pulls mode: at least one, in the order they were fought. */
export interface FFLogsPullsResult {
  reportId: string;
  fightIds: number[];
}

/** What the body of the dialog shows. "pulls": the pulls of the boss picked, to check (several-pulls mode). */
export type ImportView = "parses" | "loading" | "report" | "pulls" | "noFights" | "processing" | "notConnected" | "error";

/** notConnected: FFLogs is not connected; unavailable: the server has no FFLogs. */
export type ParsesState = "notConnected" | "unavailable" | "noCharacter" | "loading" | "loaded" | "empty" | "error";

interface ReportInfo {
  code: string;
  title: string;
  owner: string;
  start: number;
  url: string;
}

@Component({
    selector: "ffLogsImportDialog",
    templateUrl: "./ffLogsImportDialog.component.html",
    styleUrls: ["./ffLogsImportDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzInputWrapperComponent, NzInputPrefixDirective, ɵNzTransitionPatchDirective, NzIconDirective, NzInputDirective, FormsModule, NzInputSuffixDirective, CustomScrollDirective, NzSpinComponent, NzRadioGroupComponent, NzRadioComponent, NzButtonComponent, NzWaveDirective, NzModalFooterDirective, DatePipe, TranslatePipe]
})
export class FFLogsImportDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild("input") input?: ElementRef<HTMLInputElement>;
  @ViewChild("body") body?: ElementRef<HTMLElement>;

  text = "";
  /** Shown once the user is done typing (Enter or leaving the field) and the text is not a report. */
  invalid = false;
  view: ImportView = "parses";

  report: ReportInfo | null = null;
  fights: FightRow[] = [];
  groups: FightGroup[] = [];
  killsOnly = true;
  killCount = 0;

  /** Several-pulls mode: the pulls of the boss picked, and those checked. */
  bossPulls: FightRow[] = [];
  checked = new Set<number>();

  parsesState: ParsesState = "loading";
  parses: ParseRow[] = [];
  character: { name: string; server: string } | null = null;

  readonly formatDuration = formatDuration;
  readonly formatPercent = formatPercent;
  readonly bossIconUrl = bossIconUrl;

  /** The report being shown or loaded. */
  private code: string | null = null;
  /** The text asks for the last boss pull of the report (fight=last), not for its list. */
  private openLast = false;
  /** Several-pulls mode: the pull the text or a parse named, whose boss is picked once the report is in. */
  private startFrom: number | null = null;
  /** Answers to an older request are dropped: the user may have pasted another link meanwhile. */
  private request = 0;
  private parsesSubscription?: Subscription;
  private closed = false;
  /** The FFLogs popup is open. */
  connecting = false;

  constructor(
    private dialogRef: NzModalRef<FFLogsImportDialogComponent, FFLogsImportResult | FFLogsPullsResult>,
    @Inject(gameServiceToken) private service: IGameService,
    private settingsService: SettingsService,
    // The modal container of ng-zorro 22 is OnPush: an answer that arrives later is drawn only
    // once this view is marked, or the spinner stays until the next click in the dialog.
    private cdr: ChangeDetectorRef,
    @Optional() @Inject(NZ_MODAL_DATA) private data: FFLogsImportData | null,
    private fflogsAuth: FFLogsAuthService,
  ) {}

  ngOnInit(): void {
    this.loadParses();
    if (this.data?.code) {
      this.text = reportUrl(this.data.code);
      this.onTextChange(this.text);
    }
  }

  ngAfterViewInit(): void {
    // after the modal's own focus handling
    setTimeout(() => this.input?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.request++;
    this.closed = true;
    this.parsesSubscription?.unsubscribe();
  }

  /** The dialog chooses several pulls of a boss, for the report statistics. */
  get multiple(): boolean {
    return !!this.data?.multiple;
  }

  /** The FFLogs user name, once connected. */
  get connectedAs(): string | null {
    return this.fflogsAuth.status()?.connected ? this.fflogsAuth.status()!.name : null;
  }

  /** Opens FFLogs to connect; then lists the parses, and the report asked for if any. */
  connect(): void {
    this.connecting = true;
    this.fflogsAuth.connect().then(status => {
      this.connecting = false;
      if (this.closed) {
        return;
      }
      this.cdr.markForCheck();
      if (status.connected) {
        this.loadParses();
        if (this.view === "notConnected" && this.code) {
          this.loadReport(this.code, this.openLast);
        }
      }
    });
  }

  get killsOnlyAvailable(): boolean {
    return this.killCount > 0;
  }

  onTextChange(text: string): void {
    this.invalid = false;
    const reference = parseFFLogsInput(text);
    if (!reference) {
      // empty or not a report (yet): show the parses again
      this.request++;
      this.code = null;
      this.openLast = false;
      this.report = null;
      this.view = "parses";
      return;
    }

    if (reference.fight && reference.fight !== "last") {
      if (this.multiple) {
        // the pull of the link starts the choice: every pull of its boss
        this.loadReport(reference.code, false, Number(reference.fight));
        return;
      }
      this.close({ reportId: reference.code, fightId: reference.fight });
      return;
    }

    if (reference.code === this.code && !reference.fight && this.view !== "error" && this.view !== "processing") {
      // the same report: if its last pull was asked for and is still loading, the list is shown instead
      this.openLast = false;
      return;
    }
    this.loadReport(reference.code, reference.fight === "last");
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
    if (this.code) {
      this.loadReport(this.code, this.openLast);
    }
  }

  setKillsOnly(killsOnly: boolean): void {
    this.killsOnly = killsOnly && this.killsOnlyAvailable;
    this.groups = groupByZone(this.fights, this.killsOnly);
  }

  selectFight(fight: FightRow): void {
    if (this.multiple) {
      this.pickBoss(fight);
      return;
    }
    this.close({ reportId: this.code!, fightId: String(fight.id) });
  }

  selectParse(parse: ParseRow): void {
    if (this.multiple) {
      // the parse's report, with every pull of its boss checked
      this.text = reportUrl(parse.reportID);
      this.loadReport(parse.reportID, false, parse.fightID);
      return;
    }
    this.close({ reportId: parse.reportID, fightId: String(parse.fightID) });
  }

  /** Several-pulls mode: lists every pull of the boss of this one, kills and wipes, all checked. */
  pickBoss(fight: FightRow): void {
    this.bossPulls = this.fights.filter((f) => f.boss === fight.boss);
    this.checked = new Set(this.bossPulls.map((f) => f.id));
    this.view = "pulls";
  }

  togglePull(id: number, on: boolean): void {
    const checked = new Set(this.checked);
    if (on) {
      checked.add(id);
    } else {
      checked.delete(id);
    }
    this.checked = checked;
  }

  /** Checks every pull of the boss, or none. */
  checkAll(on: boolean): void {
    this.checked = new Set(on ? this.bossPulls.map((f) => f.id) : []);
  }

  /** Back from the pulls of a boss to the report's list. */
  backToReport(): void {
    this.view = "report";
    this.bossPulls = [];
    this.checked = new Set();
  }

  /** Several-pulls mode: closes with the pulls checked, at least one. */
  confirmPulls(): void {
    const fightIds = this.bossPulls.filter((f) => this.checked.has(f.id)).map((f) => f.id);
    if (this.view !== "pulls" || !fightIds.length) {
      return;
    }
    this.close({ reportId: this.code!, fightIds });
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
    const rows = Array.from(this.body?.nativeElement.querySelectorAll<HTMLElement>(".row") || []);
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

  private loadReport(code: string, openLast: boolean, startFrom: number | null = null): void {
    const request = ++this.request;
    this.code = code;
    this.openLast = openLast;
    this.startFrom = startFrom;
    this.report = null;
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

        this.fights = toFightRows(response.fights, response.phases);
        // what the text asks for now: it can have changed to the same report without fight=last
        if (this.openLast && !this.multiple) {
          const last = lastBossFight(this.fights);
          if (last !== null) {
            this.close({ reportId: code, fightId: String(last) });
            return;
          }
        }

        this.report = {
          code,
          title: response.title,
          owner: response.owner,
          start: response.start,
          url: reportUrl(code),
        };
        this.killCount = this.fights.filter(f => f.kill).length;
        // a progression report may have no kill yet: list its wipes then
        this.setKillsOnly(true);
        this.view = this.fights.length ? "report" : "noFights";
        if (this.multiple) {
          // the pull the link or the parse named, or the last for fight=last: its boss is picked
          const start = this.openLast ? lastBossFight(this.fights) : this.startFrom;
          const row = this.fights.find((f) => f.id === start);
          if (row) {
            this.pickBoss(row);
          }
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

  private loadParses(): void {
    this.parsesSubscription?.unsubscribe();
    this.parsesState = "loading";
    this.fflogsAuth.load().then(status => {
      if (this.closed) {
        return;
      }
      if (!status.configured) {
        this.parsesState = "unavailable";
      } else if (!status.connected) {
        this.parsesState = "notConnected";
      } else {
        this.loadParsesOf(this.chosenCharacter());
        return;
      }
      this.cdr.markForCheck();
    });
  }

  /** The character picked from the account under Settings → FFLogs; null for the account's first one. */
  private chosenCharacter(): { character: ParsesCharacter; name: string; server: string } | null {
    const fflogs = this.settingsService.load().fflogsImport;
    if (fflogs?.characterId) {
      return { character: { id: fflogs.characterId }, name: fflogs.characterName || "", server: fflogs.characterServer || "" };
    }
    return null;
  }

  /** Lists the parses of the character; without one, of the first character of the FFLogs account. */
  private loadParsesOf(chosen: { character: ParsesCharacter; name: string; server: string } | null): void {
    const data = this.service.dataService;
    if (!chosen) {
      this.parsesSubscription = data.getCharacters().subscribe({
        next: (characters) => {
          const first = characters.find(c => !c.hidden);
          if (first) {
            this.loadParsesOf({ character: { id: first.id }, name: first.name, server: first.server });
          } else {
            this.parsesState = "noCharacter";
            this.cdr.markForCheck();
          }
        },
        error: (error) => this.parsesFailed(error),
      });
      return;
    }

    this.character = { name: chosen.name, server: chosen.server };
    this.parsesSubscription = data.getParses(chosen.character).subscribe({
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

  private close(result: FFLogsImportResult | FFLogsPullsResult): void {
    this.request++;
    this.dialogRef.close(result);
  }
}
