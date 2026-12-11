import { CdkDragDrop, CdkDropList, CdkDrag, CdkDragPlaceholder, CdkDragHandle } from "@angular/cdk/drag-drop";
import { ChangeDetectorRef, Component, Input, ChangeDetectionStrategy, Inject, OnDestroy, OnInit } from "@angular/core";
import { Subscription } from "rxjs";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { ScreenNotificationsService } from "src/services/ScreenNotificationsService";
import { FFLogsImportBossAttacksSource, IFFlogsImportSettings } from "src/services/SettingsService";
import { FFLogsAuthService, FFLOGS_CACHES } from "src/services/FFLogsAuthService";
import { FFLogsCharacter } from "src/services/data.service-interface";
import { gameServiceToken } from "src/services/game.service-provider";
import { IGameService } from "src/services/game.service-interface";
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

/** How reports are imported from FFLogs, and the character of "Your latest parses". */
@Component({
    selector: "settingsDialogFflogsTab",
    templateUrl: "./fflogs.component.html",
    styleUrls: ["../settings-section.css", "./fflogs.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzRadioGroupComponent, FormsModule, NzRadioComponent, CdkDropList, CdkDrag, CdkDragPlaceholder, ɵNzTransitionPatchDirective, NzIconDirective, CdkDragHandle, NzSpaceCompactItemDirective, NzButtonComponent, NzTooltipDirective, NzInputDirective, NzSelectComponent, NzOptionGroupComponent, NzOptionComponent, NzCheckboxComponent, NzWaveDirective, NzPopconfirmDirective, TranslatePipe]
})
export class SettingsDialogFflogsTabComponent implements OnInit, OnDestroy {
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

  /** The characters of the connected FFLogs account; null until they are loaded. */
  characters: FFLogsCharacter[] | null = null;
  charactersFailed = false;
  connecting = false;
  private charactersSubscription?: Subscription;
  private destroyed = false;

  constructor(
    private notifications: ScreenNotificationsService,
    private translate: TranslateService,
    readonly fflogsAuth: FFLogsAuthService,
    @Inject(gameServiceToken) private gameService: IGameService,
    private cdr: ChangeDetectorRef) {
  }

  ngOnInit(): void {
    this.fflogsAuth.load().then(status => {
      if (status.connected && !this.destroyed) {
        this.loadCharacters();
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.charactersSubscription?.unsubscribe();
  }

  connect(): void {
    this.connecting = true;
    this.fflogsAuth.connect().then(status => {
      this.connecting = false;
      if (status.connected && !this.destroyed) {
        this.loadCharacters();
      }
      this.cdr.markForCheck();
    });
  }

  disconnect(): void {
    this.fflogsAuth.disconnect().then(disconnected => {
      if (disconnected) {
        this.charactersSubscription?.unsubscribe();
        this.characters = null;
        this.settings.characterId = null;
      }
      this.cdr.markForCheck();
    });
  }

  /** The character picked from the account; null when the name and server are typed in. */
  get characterId(): number | null {
    return this.settings.characterId ?? null;
  }

  set characterId(id: number | null) {
    const character = this.characters?.find(c => c.id === id) ?? null;
    this.settings.characterId = character?.id ?? null;
    if (character) {
      this.settings.characterName = character.name;
      this.settings.characterServer = character.server;
      this.settings.characterRegion = character.region;
    }
  }

  /** Typing a name or picking a server by hand stops using the account character. */
  manualChange(): void {
    this.settings.characterId = null;
  }

  private loadCharacters(): void {
    this.charactersFailed = false;
    this.charactersSubscription?.unsubscribe();
    this.charactersSubscription = this.gameService.dataService.getCharacters().subscribe({
      next: characters => {
        this.characters = characters.filter(c => !c.hidden || c.id === this.settings.characterId);
        this.cdr.markForCheck();
      },
      error: () => {
        this.characters = [];
        this.charactersFailed = true;
        this.cdr.markForCheck();
      }
    });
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
    this.manualChange();
  }

  /** A name without a server, or the other way round, finds no parses. */
  get characterIncomplete(): boolean {
    return !!this.settings.characterName?.trim() !== !!this.server;
  }

  trimName(): void {
    const name = (this.settings.characterName || "").trim();
    if (name !== this.settings.characterName) {
      this.settings.characterName = name;
    }
  }

  clearCaches(): void {
    FFLOGS_CACHES.forEach(key => localStorage.removeItem(key));
    this.notifications.info(this.translate.instant(marker("dialog.settings.tabs.fflogs.cachesCleared")));
  }
}
