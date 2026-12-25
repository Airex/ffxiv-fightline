import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import { Holders } from "../../core/Holders";
import { PresenterManager } from "../../core/PresentationManager";
import { DEFAULT_ON_TIME_SECONDS, onTimeWindowMs, PullData, pullParam, readPull } from "../../core/PullComparison";
import { PullSummary, reportStatsParams } from "../../core/ReportStats";
import { IGameService } from "../../services/game.service-interface";
import { DialogService, ScreenNotificationsService, SettingsService } from "../../services";
import type { IMainSettings } from "../../services/SettingsService";
import { PageProgress } from "./planCommands";

/** What comparing the plan with a pull needs of the timeline page. */
export interface PullPanelHost {
  controller(): FightTimeLineController | undefined;
  holders: Holders;
  presenter: PresenterManager;
  settingsService: SettingsService;
  gameService: IGameService;
  dialogService: DialogService;
  notification: ScreenNotificationsService;
  translate: TranslateService;
  progress: PageProgress;
  /** The FFLogs report the page was opened with, offered in the import dialog. */
  fflogsCode(): string | null;
  fightId(): string;
  /** Opens the plan's pull comparison table in a tab of its own, with the pull as `pull` in its link. */
  openTable(fightId: string, pull: string): void;
  /** Opens the plan's report statistics table in a tab of its own, with the report and pulls in its link. */
  openStatsTable(fightId: string, params: { report: string; pulls: string }): void;
  /** Ends a comparison with a version of the plan: its bar is where these are. */
  closeVersionComparison?(): void;
}

/**
 * The plan compared with a pull of FFLogs, or with every pull of a boss in a report (the report
 * statistics), in a bar under the timeline: the pulls are read as the import reads them, but kept
 * apart from the plan. Not saved and not shared; another comparison, Close or a reload drops
 * them. One at a time: opening the comparison closes the statistics, and the other way round;
 * either closes a comparison with a version of the plan.
 */
export class PullPanel {
  /** The on-time window of the comparison, in seconds: the user's, kept in the settings. */
  seconds = DEFAULT_ON_TIME_SECONDS;
  /** Whether the pulls follow the boss's timeline of the plan: the user's, kept in the settings. */
  align = true;

  constructor(private readonly host: PullPanelHost) {}

  /** Asks for a pull of a report and compares the plan with it. */
  compareFromFFLogs(code: string = null): void {
    const { host } = this;
    host.dialogService.openImportFromFFLogs(code || host.fflogsCode()).then((result) => {
      if (!result) {
        return;
      }
      const fight = parseInt(result.fightId);
      host.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
        const stop = () => {
          host.progress.complete();
          ref.close();
        };
        host.progress.start();
        host.gameService.dataService
          .getEvents(result.reportId, fight, {}, (percentage) => host.progress.set(percentage * 100))
          .then((parser) => {
            const pull = readPull(parser, host.gameService.jobRegistry, host.settingsService.load(), result.reportId, fight);
            this.open(pull);
            stop();
          })
          .catch((error) => {
            console.error(error);
            host.notification.showUnableToImport();
            stop();
          });
      });
    });
  }

  /** Compares the plan with the pull; its marks show at once, the view the plan keeps is not changed. */
  open(pull: PullData): void {
    if (this.host.controller().overlays.statsReport) {
      this.closeStats();
    }
    this.host.closeVersionComparison?.();
    this.readSettings();
    this.host.presenter.setViewForTab("pullComparison", true);
    this.compare(pull);
  }

  /** The bar's window changed: kept for next time, and the comparison worked out again. */
  setWindow(seconds: number): void {
    this.keep({ pullOnTimeSeconds: seconds });
    this.seconds = seconds;
    this.again();
  }

  /** Follow the boss's timeline was switched: kept for next time, and worked out again. */
  setAlign(on: boolean): void {
    this.keep({ pullAlign: on });
    this.align = on;
    this.again();
  }

  close(): void {
    this.compare(undefined);
    this.host.presenter.endViewForTab("pullComparison");
  }

  /** Opens the comparison as a table in a tab of its own, which reads the pull again from its link. */
  openTable(): void {
    const pull = this.host.controller().overlays.comparedPull;
    const fightId = this.host.fightId();
    if (pull && fightId) {
      this.host.openTable(fightId, pullParam(pull));
    }
  }

  /** Asks for pulls of a boss in a report and sums them up against the plan. */
  reportStatsFromFFLogs(code: string = null): void {
    const { host } = this;
    host.dialogService.openReportStatsPulls(code || host.fflogsCode()).then((result) => {
      if (!result?.fightIds?.length) {
        return;
      }
      host.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
        const stop = () => {
          host.progress.complete();
          ref.close();
        };
        host.progress.start();
        host.gameService.dataService
          .getPullsForStats(result.reportId, result.fightIds, (percentage) => host.progress.set(percentage * 100))
          .then((pulls) => {
            if (pulls.length) {
              this.openStats(result.reportId, pulls);
            } else {
              host.notification.showUnableToImport();
            }
            stop();
          })
          .catch((error) => {
            console.error(error);
            host.notification.showUnableToImport();
            stop();
          });
      });
    });
  }

  /** Sums the pulls up against the plan; their marks show at once, the view the plan keeps is not changed. */
  openStats(code: string, pulls: PullSummary[]): void {
    if (this.host.controller().overlays.comparedPull) {
      this.close();
    }
    this.host.closeVersionComparison?.();
    this.readSettings();
    this.host.presenter.setViewForTab("reportStats", true);
    this.sumUp(code, pulls);
  }

  closeStats(): void {
    this.host.controller().overlays.setReportStats(undefined);
    this.host.presenter.endViewForTab("reportStats");
  }

  /** Opens the statistics as a table in a tab of its own, which reads the pulls again from its link (cached). */
  openStatsTable(): void {
    const stats = this.host.controller().overlays.statsReport;
    const fightId = this.host.fightId();
    if (stats && fightId) {
      this.host.openStatsTable(fightId, reportStatsParams({ code: stats.code, fights: stats.pulls.map((p) => p.fight) }));
    }
  }

  /** The names of the plan's jobs the pull has no player for. */
  get unmatchedJobs(): string[] {
    return (this.host.controller()?.overlays.pullResult?.unmatchedJobs ?? []).map((id) => {
      const job = this.host.holders.jobs.get(id);
      return job ? job.actorName || job.translated : id;
    });
  }

  /** The names of the plan's role slots, which neither the comparison nor the statistics compare. */
  get slotNames(): string[] {
    const overlays = this.host.controller()?.overlays;
    const ids = overlays?.pullResult?.slots ?? overlays?.reportStatsResult?.slots ?? [];
    return [...new Set(ids.map((id) => this.host.holders.jobs.get(id)?.translated).filter((name) => !!name))];
  }

  /** What the bar sets, as the user left it. */
  private readSettings(): void {
    const main = this.host.settingsService.load().main;
    this.seconds = onTimeWindowMs(main?.pullOnTimeSeconds) / 1000;
    this.align = main?.pullAlign !== false;
  }

  private keep(changed: Pick<IMainSettings, "pullOnTimeSeconds" | "pullAlign">): void {
    const settings = this.host.settingsService.load();
    settings.main = { ...settings.main, ...changed };
    this.host.settingsService.save(settings);
  }

  /** Works out again what is open, with what the bar sets now. */
  private again(): void {
    const overlays = this.host.controller().overlays;
    if (overlays.comparedPull) {
      this.compare(overlays.comparedPull);
    }
    if (overlays.statsReport) {
      this.sumUp(overlays.statsReport.code, overlays.statsReport.pulls);
    }
  }

  private sumUp(code: string, pulls: PullSummary[]): void {
    this.host.controller().overlays.setReportStats({
      code,
      pulls,
      onTimeMs: this.seconds * 1000,
      align: this.align,
      translate: (key, params) => this.host.translate.instant(key, params),
    });
  }

  private compare(pull: PullData | undefined): void {
    this.host.controller().overlays.setPullComparison(
      pull && {
        pull,
        onTimeMs: this.seconds * 1000,
        align: this.align,
        translate: (key, params) => this.host.translate.instant(key, params),
      }
    );
  }
}
