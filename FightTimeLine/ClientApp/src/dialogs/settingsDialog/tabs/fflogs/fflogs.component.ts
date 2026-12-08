import { CdkDragDrop } from "@angular/cdk/drag-drop";
import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { ScreenNotificationsService } from "src/services/ScreenNotificationsService";
import { FFLogsImportBossAttacksSource, IFFlogsImportSettings } from "src/services/SettingsService";
import {
  dataCenters,
  findServerOption,
  moveItem,
  normalizeRoleOrder,
  parseServerValue,
  ROLES
} from "../../settings.model";

// the FFLogs data kept in this browser, see FFLogs-data.service
const CACHES = ["events_cache", "zones_cache", "fights_cache"];

/** How reports are imported from FFLogs, and the character of "Your latest parses". */
@Component({
    selector: "settingsDialogFflogsTab",
    templateUrl: "./fflogs.component.html",
    styleUrls: ["../settings-section.css", "./fflogs.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SettingsDialogFflogsTabComponent {
  @Input({ required: true }) settings: IFFlogsImportSettings;

  readonly sources = [
    {
      value: FFLogsImportBossAttacksSource.Cast,
      labelKey: marker("attackSource.cast"),
      hintKey: marker("dialog.settings.tabs.fflogs.castHint")
    },
    {
      value: FFLogsImportBossAttacksSource.Damage,
      labelKey: marker("attackSource.damage"),
      hintKey: marker("dialog.settings.tabs.fflogs.damageHint")
    },
  ];
  readonly dataCenters = dataCenters();
  private readonly roleInfo = new Map(ROLES.map(r => [r.name, r]));

  constructor(
    private notifications: ScreenNotificationsService,
    private translate: TranslateService) {
  }

  get roles() {
    return normalizeRoleOrder(this.settings.sortOrderAfterImport).map(name => this.roleInfo.get(name)!);
  }

  moveRole(from: number, to: number): void {
    const order = normalizeRoleOrder(this.settings.sortOrderAfterImport);
    this.settings.sortOrderAfterImport = moveItem(order, from, to);
  }

  drop(event: CdkDragDrop<unknown>): void {
    this.moveRole(event.previousIndex, event.currentIndex);
  }

  get server(): string | null {
    return findServerOption(this.settings.characterServer, this.settings.characterRegion, this.dataCenters)?.value ?? null;
  }

  set server(value: string | null) {
    const { server, region } = parseServerValue(value || "");
    this.settings.characterServer = server;
    this.settings.characterRegion = region;
  }

  /** A name without a server, or the other way round, finds no parses. */
  get characterIncomplete(): boolean {
    return !!this.settings.characterName?.trim() !== !!this.server;
  }

  trimName(): void {
    this.settings.characterName = (this.settings.characterName || "").trim();
  }

  clearCaches(): void {
    CACHES.forEach(key => localStorage.removeItem(key));
    this.notifications.info(this.translate.instant(marker("dialog.settings.tabs.fflogs.cachesCleared")));
  }
}
