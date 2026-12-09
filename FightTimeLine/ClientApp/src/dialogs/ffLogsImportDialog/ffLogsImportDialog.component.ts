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
}

export interface FFLogsImportResult {
  reportId: string;
  fightId: string;
}

/** What the body of the dialog shows. */
export type ImportView = "parses" | "loading" | "report" | "noFights" | "processing" | "error";

export type ParsesState = "noCharacter" | "loading" | "loaded" | "empty" | "error";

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

  parsesState: ParsesState = "noCharacter";
  parses: ParseRow[] = [];
  character: { name: string; server: string } | null = null;

  readonly formatDuration = formatDuration;
  readonly formatPercent = formatPercent;
  readonly bossIconUrl = bossIconUrl;

  /** The report being shown or loaded. */
  private code: string | null = null;
  /** The text asks for the last boss pull of the report (fight=last), not for its list. */
  private openLast = false;
  /** Answers to an older request are dropped: the user may have pasted another link meanwhile. */
  private request = 0;
  private parsesSubscription?: Subscription;

  constructor(
    private dialogRef: NzModalRef<FFLogsImportDialogComponent, FFLogsImportResult>,
    @Inject(gameServiceToken) private service: IGameService,
    private settingsService: SettingsService,
    // The modal container of ng-zorro 22 is OnPush: an answer that arrives later is drawn only
    // once this view is marked, or the spinner stays until the next click in the dialog.
    private cdr: ChangeDetectorRef,
    @Optional() @Inject(NZ_MODAL_DATA) private data: FFLogsImportData | null,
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
    this.parsesSubscription?.unsubscribe();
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
    this.close({ reportId: this.code!, fightId: String(fight.id) });
  }

  selectParse(parse: ParseRow): void {
    this.close({ reportId: parse.reportID, fightId: String(parse.fightID) });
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

  private loadReport(code: string, openLast: boolean): void {
    const request = ++this.request;
    this.code = code;
    this.openLast = openLast;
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
        if (this.openLast) {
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
      })
      .catch((error) => {
        if (request !== this.request) {
          return;
        }
        console.error(error);
        this.view = "error";
        this.cdr.markForCheck();
      });
  }

  private loadParses(): void {
    const fflogs = this.settingsService.load().fflogsImport;
    if (!fflogs || !fflogs.characterName || !fflogs.characterServer || !fflogs.characterRegion) {
      this.parsesState = "noCharacter";
      return;
    }

    this.character = { name: fflogs.characterName, server: fflogs.characterServer };
    this.parsesState = "loading";
    this.parsesSubscription = this.service.dataService
      .getParses(fflogs.characterName, fflogs.characterServer, fflogs.characterRegion)
      .subscribe({
        next: (parses) => {
          this.parses = toParseRows(parses, this.service.jobRegistry.getJobs());
          this.parsesState = this.parses.length ? "loaded" : "empty";
          this.cdr.markForCheck();
        },
        error: (error) => {
          console.error(error);
          this.parsesState = "error";
          this.cdr.markForCheck();
        },
      });
  }

  private close(result: FFLogsImportResult): void {
    this.request++;
    this.dialogRef.close(result);
  }
}
