import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, OnInit, Optional, ViewChild,
} from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import moment from "moment";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { DataItem, TimelineOptions, VisTimelineService } from "ngx-vis";
import { Subscription } from "rxjs";
import { first } from "rxjs/operators";
import { DataSet } from "vis-data";
import { DataSetDataItem } from "vis-timeline";
import { Encounter } from "../../core/FFLogs";
import { IBoss } from "../../core/Models";
import { addMinutes, addSeconds, startOffsetConst, Utils } from "../../core/Utils";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { bossIconUrl } from "../ffLogsImportDialog/ffLogsImport.model";
import {
  filterTemplates, filterZones, findEncounter, raidZones, TemplatePreview, TemplateRow, toPreview, toTemplateRows,
  ZoneGroup,
} from "./bossTemplates.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzInputWrapperComponent, NzInputPrefixDirective, NzInputDirective, NzInputSuffixDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { DatePipe } from "@angular/common";

export interface BossTemplatesData {
  /** Opened from a plan: its boss attacks and phases can be saved as a template. */
  needSave: boolean;
  /** The template the plan was loaded from or last saved to, if it has one. */
  boss?: IBoss;
}

export type ZonesState = "loading" | "loaded" | "error";
export type ListState = "none" | "loading" | "loaded" | "error";
export type PreviewState = "none" | "loading" | "loaded" | "empty" | "error";

/** What the dialog says about the plan it was opened from. */
export type PlanInfo = "signIn" | "yours" | "other" | "otherUnknown" | "none";

const TIMELINE = "bossTemplatesPreview";

/**
 * Lists the boss templates of an encounter and previews the selected one. Load hands the
 * template to whoever opened the dialog: the home page starts a plan from it, a plan takes its
 * boss attacks and phases. From a plan, the plan's own boss attacks and phases can be saved as
 * a template too.
 */
@Component({
    selector: "bossTemplatesDialog",
    templateUrl: "./bossTemplatesDialog.component.html",
    styleUrls: ["./bossTemplatesDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    // one registry of timelines per page: no other code reaches them
    providers: [VisTimelineService],
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, NzInputWrapperComponent, NzInputPrefixDirective, NzInputDirective, FormsModule, NzInputSuffixDirective, CustomScrollDirective, NzSpinComponent, NzPopconfirmDirective, NzModalFooterDirective, DatePipe, TranslatePipe]
})
export class BossTemplatesDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild("timeline", { static: true }) timeline!: ElementRef<HTMLElement>;
  @ViewChild("bossSearch") bossSearch?: ElementRef<HTMLInputElement>;

  readonly bossIconUrl = bossIconUrl;

  /** Opened from a plan. */
  readonly inPlan: boolean;
  /** The plan's template as the server lists it: known once the templates of its encounter are loaded. */
  planTemplate: TemplateRow | null = null;

  zonesState: ZonesState = "loading";
  /** The zones the search leaves. */
  zones: ZoneGroup[] = [];
  bossQuery = "";
  zone: ZoneGroup | null = null;
  encounter: Encounter | null = null;

  listState: ListState = "none";
  /** The templates the search leaves. */
  templates: TemplateRow[] = [];
  templateCount = 0;
  templateQuery = "";
  selected: TemplateRow | null = null;
  /** The id of the template that is being deleted. */
  removing: string | null = null;

  previewState: PreviewState = "none";
  preview: TemplatePreview | null = null;
  /** Load was clicked and the template is being loaded. */
  loading = false;

  private readonly planTemplateId: string;
  private readonly planEncounterId: number;
  /** The name of the plan's template: it names the encounter while the zones are not there. */
  private readonly planTemplateName: string;
  private allZones: ZoneGroup[] = [];
  private allTemplates: TemplateRow[] = [];
  /** The zones the user opened. */
  private opened = new Set<number>();
  /** The template the preview shows. */
  private boss: IBoss | null = null;

  private zonesSubscription?: Subscription;
  private listSubscription?: Subscription;
  private previewSubscription?: Subscription;

  private items: DataSetDataItem = new DataSet<DataItem>([], {});
  private options: TimelineOptions = {
    width: "100%",
    height: "100%",
    minHeight: "50px",
    autoResize: true,
    start: new Date(startOffsetConst),
    end: addMinutes(startOffsetConst, 30),
    // as in a plan
    min: addSeconds(startOffsetConst, -30),
    max: addMinutes(startOffsetConst, 30),
    zoomable: true,
    zoomMin: 3 * 60 * 1000,
    zoomMax: 30 * 60 * 1000,
    zoomKey: "ctrlKey",
    moveable: true,
    format: Utils.format(),
    type: "box",
    selectable: false,
    showCurrentTime: false,
    // minutes are all the preview needs
    showMajorLabels: false,
    stack: true,
    orientation: "bottom",
    editable: false,
    horizontalScroll: true,
    margin: { item: { horizontal: 0, vertical: 5 } },
    moment: (date: Date) => moment(date).utc(),
    // vis would strip the classes the chips are styled by (the damage type dot, the name).
    // toPreview escapes everything a template brings, as the plan does for its own timelines,
    // and vis keeps one setting for every timeline on the page: the plan turns it off too.
    xss: { disabled: true },
  };

  constructor(
    private dialogRef: NzModalRef,
    @Inject(gameServiceToken) private gameService: IGameService,
    @Inject(fightServiceToken) private fightService: IFightService,
    private visTimelineService: VisTimelineService,
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(authenticationServiceToken) private authService: IAuthenticationService,
    private notification: ScreenNotificationsService,
    private translate: TranslateService,
    // The modal container of ng-zorro 22 is OnPush: an answer that arrives later is drawn only
    // once this view is marked, or the dialog keeps showing what it showed before.
    private cdr: ChangeDetectorRef,
    @Optional() @Inject(NZ_MODAL_DATA) data: BossTemplatesData | null,
  ) {
    this.inPlan = !!data?.needSave;
    // a plan that never had a template still carries a boss, with an empty id
    this.planTemplateId = data?.boss?.id || "";
    this.planEncounterId = Number(data?.boss?.ref) || 0;
    this.planTemplateName = data?.boss?.name || "";
  }

  ngOnInit(): void {
    this.visTimelineService.createWithItems(TIMELINE, this.timeline.nativeElement, this.items, this.options);
    if (this.planEncounterId) {
      // the templates need only the id of the encounter: they do not wait for the zones
      this.encounter = { id: this.planEncounterId, name: "" };
      this.loadTemplates();
    }
    this.loadZones();
  }

  ngAfterViewInit(): void {
    // after the modal's own focus handling
    setTimeout(() => this.bossSearch?.nativeElement.focus());
  }

  ngOnDestroy(): void {
    this.zonesSubscription?.unsubscribe();
    this.listSubscription?.unsubscribe();
    this.previewSubscription?.unsubscribe();
    this.visTimelineService.destroy(TIMELINE);
  }

  // ---- the plan the dialog was opened from --------------------------------

  get signedIn(): boolean {
    return !!this.authService.authenticated;
  }

  get planInfo(): PlanInfo {
    if (!this.signedIn) {
      return "signIn";
    }
    if (!this.planTemplate) {
      return "none";
    }
    if (this.planTemplate.mine) {
      return "yours";
    }
    return this.planTemplate.owner ? "other" : "otherUnknown";
  }

  /** Save writes over the plan's template, which only its author may do. */
  get canSave(): boolean {
    return this.inPlan && this.signedIn && !!this.planTemplate && this.planTemplate.mine;
  }

  /** A new template is filed under the encounter that is open. */
  get canSaveAsNew(): boolean {
    return this.inPlan && this.signedIn && !!this.encounter;
  }

  save(): void {
    if (!this.canSave) {
      return;
    }
    this.dispatcher.dispatch("bossTemplateSave", {
      name: this.planTemplate!.name,
      reference: this.planEncounterId,
      isPrivate: false,
      close: () => this.dialogRef.destroy(),
    });
  }

  saveAsNew(): void {
    if (!this.canSaveAsNew) {
      return;
    }
    this.dispatcher.dispatch("bossTemplateSaveAsNew", {
      name: this.encounterName,
      reference: this.encounter!.id,
      isPrivate: false,
      zone: this.zone?.name,
      existing: this.allTemplates.filter((t) => t.mine).map((t) => t.name),
      close: () => this.dialogRef.destroy(),
    });
  }

  // ---- zones and encounters -----------------------------------------------

  loadZones(): void {
    this.zonesSubscription?.unsubscribe();
    this.zonesState = "loading";
    this.zonesSubscription = this.gameService.dataService.getZones().pipe(first()).subscribe({
      next: (zones) => {
        this.allZones = raidZones(zones);
        this.zonesState = "loaded";

        const found = this.encounter && findEncounter(this.allZones, this.encounter.id);
        if (found) {
          // the plan's encounter was opened by its id alone: now it has a name
          this.zone = found.zone;
          this.encounter = found.encounter;
          this.opened.add(found.zone.id);
        } else if (!this.encounter && this.allZones.length) {
          // the newest zone starts opened: it shows that a zone holds bosses
          this.opened.add(this.allZones[0].id);
        }
        this.applyBossQuery();
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.zonesState = "error";
        this.cdr.markForCheck();
      },
    });
  }

  get searchingBoss(): boolean {
    return !!this.bossQuery.trim();
  }

  onBossQuery(query: string): void {
    this.bossQuery = query;
    this.applyBossQuery();
  }

  clearBossQuery(): void {
    this.onBossQuery("");
    this.bossSearch?.nativeElement.focus();
  }

  /** A search shows every zone it finds opened. */
  isOpen(zone: ZoneGroup): boolean {
    return this.searchingBoss || this.opened.has(zone.id);
  }

  toggleZone(zone: ZoneGroup): void {
    if (this.searchingBoss) {
      return;
    }
    if (!this.opened.delete(zone.id)) {
      this.opened.add(zone.id);
    }
  }

  selectEncounter(zone: ZoneGroup, encounter: Encounter): void {
    if (this.encounter && this.encounter.id === encounter.id && this.listState !== "error") {
      return;
    }
    // "zone" may be a search result with some of its encounters only
    this.zone = this.allZones.find(z => z.id === zone.id) || zone;
    this.encounter = encounter;
    this.opened.add(zone.id);
    this.loadTemplates();
  }

  /** The name of the open encounter. Without the zones only the plan's template names it. */
  get encounterName(): string {
    return (this.encounter && this.encounter.name) || this.planTemplateName;
  }

  // ---- templates ----------------------------------------------------------

  /** Loads the templates of the open encounter. Also what Try again does. */
  loadTemplates(): void {
    const encounter = this.encounter;
    if (!encounter) {
      return;
    }
    // the answer to an older request is dropped: the user may have opened another encounter meanwhile
    this.listSubscription?.unsubscribe();
    this.clearSelection();
    this.allTemplates = [];
    this.templateQuery = "";
    this.applyTemplateQuery();
    this.listState = "loading";

    this.listSubscription = this.fightService.getBosses(encounter.id, "", false).subscribe({
      next: (entries) => {
        this.allTemplates = toTemplateRows(entries, this.authService.username, this.planTemplateId);
        this.listState = "loaded";
        if (encounter.id === this.planEncounterId) {
          this.planTemplate = this.allTemplates.find(t => t.inPlan) || null;
        }
        this.applyTemplateQuery();
        // the plan's template comes first, so a plan opens with its own template shown
        if (this.allTemplates.length) {
          this.select(this.allTemplates[0]);
        }
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.listState = "error";
        this.cdr.markForCheck();
      },
    });
  }

  onTemplateQuery(query: string): void {
    this.templateQuery = query;
    this.applyTemplateQuery();
  }

  select(template: TemplateRow): void {
    if (this.selected && this.selected.id === template.id && this.previewState !== "error") {
      return;
    }
    this.selected = template;
    this.loadPreview();
  }

  /** Loads the selected template and shows it. Also what Try again does. */
  loadPreview(): void {
    const template = this.selected;
    if (!template) {
      return;
    }
    this.previewSubscription?.unsubscribe();
    this.boss = null;
    this.preview = null;
    this.items.clear();
    this.previewState = "loading";

    this.previewSubscription = this.fightService.getBoss(template.id).subscribe({
      next: (boss) => {
        try {
          const preview = toPreview(boss.data);
          this.items.add(preview.items as DataItem[]);
          this.boss = boss;
          this.preview = preview;
          this.previewState = preview.items.length ? "loaded" : "empty";
          this.visTimelineService.fit(TIMELINE);
        } catch (error) {
          // a template whose data cannot be read
          console.error(error);
          this.items.clear();
          this.previewState = "error";
        }
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.previewState = "error";
        this.cdr.markForCheck();
      },
    });
  }

  remove(template: TemplateRow): void {
    if (this.removing) {
      return;
    }
    this.removing = template.id;
    this.fightService.removeBosses([template.id]).subscribe({
      next: () => {
        this.removing = null;
        this.allTemplates = this.allTemplates.filter(t => t.id !== template.id);
        this.applyTemplateQuery();
        if (this.selected && this.selected.id === template.id) {
          this.clearSelection();
        }
        if (this.planTemplate && this.planTemplate.id === template.id) {
          // the plan's template is gone: there is nothing to save over any more
          this.planTemplate = null;
        }
        this.notification.success(this.translate.instant(marker("dialog.bossTemplates.deleted")));
        this.cdr.markForCheck();
      },
      error: (error) => {
        console.error(error);
        this.removing = null;
        this.cdr.markForCheck();
        this.notification.error(this.translate.instant(marker("dialog.bossTemplates.deleteError")));
      },
    });
  }

  // ---- loading the selected template --------------------------------------

  /** Only a template that the preview could show is loaded. */
  get canLoad(): boolean {
    return this.previewState === "loaded" && !!this.boss && !this.loading;
  }

  load(): void {
    if (!this.canLoad) {
      return;
    }
    this.loading = true;
    this.dispatcher.dispatch("bossTemplatesLoad", {
      // a copy: whoever loads the template may change it, and the preview keeps its own
      boss: { ...this.boss! },
      encounter: this.encounter ? this.encounter.id : 0,
      close: () => this.dialogRef.destroy(),
      failed: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  // ---- helpers of the template --------------------------------------------

  trackById(_: number, item: { id: number | string }): number | string {
    return item.id;
  }

  /** Boss icons come from FFLogs and some are missing: hide a broken one. */
  hideImage(event: Event): void {
    (event.target as HTMLElement).style.visibility = "hidden";
  }

  /** Escape empties a search field. */
  onBossEscape(event: Event): void {
    if (this.bossQuery) {
      event.stopPropagation();
      this.onBossQuery("");
    }
  }

  onTemplateEscape(event: Event): void {
    if (this.templateQuery) {
      event.stopPropagation();
      this.onTemplateQuery("");
    }
  }

  /** Arrow keys move between the items of a list; Down from its search field enters it. */
  onListKey(event: KeyboardEvent): void {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) {
      return;
    }
    const items = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[data-nav]"));
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = current < 0 ? undefined : items[current + step];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  }

  private applyBossQuery(): void {
    this.zones = filterZones(this.allZones, this.bossQuery);
  }

  private applyTemplateQuery(): void {
    this.templateCount = this.allTemplates.length;
    this.templates = filterTemplates(this.allTemplates, this.templateQuery);
  }

  private clearSelection(): void {
    this.previewSubscription?.unsubscribe();
    this.selected = null;
    this.boss = null;
    this.preview = null;
    this.items.clear();
    this.previewState = "none";
  }
}
