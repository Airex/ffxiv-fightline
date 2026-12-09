import { CdkDragDrop, CdkDropList, CdkDrag, CdkDragPlaceholder, CdkDragHandle } from "@angular/cdk/drag-drop";
import { Component, Input, ChangeDetectionStrategy } from "@angular/core";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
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
import { NzRadioGroupComponent, NzRadioComponent } from "ng-zorro-antd/radio";
import { FormsModule } from "@angular/forms";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzSelectComponent, NzOptionGroupComponent, NzOptionComponent } from "ng-zorro-antd/select";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";

// the FFLogs data kept in this browser, see FFLogs-data.service
const CACHES = ["events_cache", "zones_cache", "fights_cache"];

/** How reports are imported from FFLogs, and the character of "Your latest parses". */
@Component({
    selector: "settingsDialogFflogsTab",
    templateUrl: "./fflogs.component.html",
    styleUrls: ["../settings-section.css", "./fflogs.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzRadioGroupComponent, FormsModule, NzRadioComponent, CdkDropList, CdkDrag, CdkDragPlaceholder, ɵNzTransitionPatchDirective, NzIconDirective, CdkDragHandle, NzSpaceCompactItemDirective, NzButtonComponent, NzTooltipDirective, NzInputDirective, NzSelectComponent, NzOptionGroupComponent, NzOptionComponent, NzCheckboxComponent, NzWaveDirective, NzPopconfirmDirective, TranslatePipe]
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
