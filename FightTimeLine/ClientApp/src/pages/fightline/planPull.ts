import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import { Holders } from "../../core/Holders";
import { PresenterManager } from "../../core/PresentationManager";
import { DEFAULT_ON_TIME_SECONDS, onTimeWindowMs, PullData, pullParam, readPull } from "../../core/PullComparison";
import { IGameService } from "../../services/game.service-interface";
import { DialogService, ScreenNotificationsService, SettingsService } from "../../services";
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
}

/**
 * The plan compared with a pull of FFLogs (the bar under the timeline): the pull is read as the
 * import reads it, but kept apart from the plan. Not saved and not shared; another comparison,
 * Close or a reload drops it.
 */
export class PullPanel {
  /** The on-time window of the comparison, in seconds: the user's, kept in the settings. */
  seconds = DEFAULT_ON_TIME_SECONDS;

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
    this.seconds = onTimeWindowMs(this.host.settingsService.load().main?.pullOnTimeSeconds) / 1000;
    this.host.presenter.setViewForTab("pullComparison", true);
    this.compare(pull);
  }

  /** The bar's window changed: kept for next time, and the comparison worked out again. */
  setWindow(seconds: number): void {
    const settings = this.host.settingsService.load();
    settings.main = { ...settings.main, pullOnTimeSeconds: seconds };
    this.host.settingsService.save(settings);
    this.seconds = seconds;
    this.compare(this.host.controller().overlays.comparedPull);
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

  /** The names of the plan's jobs the pull has no player for. */
  get unmatchedJobs(): string[] {
    return (this.host.controller()?.overlays.pullResult?.unmatchedJobs ?? []).map((id) => {
      const job = this.host.holders.jobs.get(id);
      return job ? job.actorName || job.translated : id;
    });
  }

  private compare(pull: PullData | undefined): void {
    this.host.controller().overlays.setPullComparison(
      pull && {
        pull,
        onTimeMs: this.seconds * 1000,
        translate: (key, params) => this.host.translate.instant(key, params),
      }
    );
  }
}
