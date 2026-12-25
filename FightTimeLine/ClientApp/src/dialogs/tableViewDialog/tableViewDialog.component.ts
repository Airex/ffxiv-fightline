import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnInit, Optional } from "@angular/core";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { TableViewTemplate } from "../../core/BaseExportTemplate";
import { phaseOption } from "../../core/TablePhase";
import {
  IExportResultSet, IExportRow, ITableLegendEntry, ITableOptionSettings, ITableOptions, tableWidth,
} from "../../core/ExportModels";
import { BossAttackDefensiveTemplateV2 } from "../../core/ExportTemplates/BossAttackDefensiveTemplate";
import { BossAttackAndMitigationAbilities } from "../../core/ExportTemplates/BossAttackAndMitigationAbilities";
import { DamageTakenTemplate } from "../../core/ExportTemplates/DamageTakenTemplate";
import { CooldownUseTemplate } from "../../core/ExportTemplates/CooldownUseTemplate";
import { CheatSheetTemplate } from "../../core/ExportTemplates/CheatSheetTemplate";
import { DescriptiveTemplate } from "../../core/ExportTemplates/DescriptiveTemplate";
import { MitigationsTemplate } from "../../core/ExportTemplates/MitigationsTemplate";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { VisStorageService } from "../../services/VisStorageService";
import { TableTemplate } from "../../pages/fightline/menu/menu.model";
import {
  TABLE_VIEW_CHOICES, applyFilters, cellFlags, commonOptions, defaultsOf, loadTemplate, saveTemplate,
} from "./tableView.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzRadioGroupComponent, NzRadioComponent } from "ng-zorro-antd/radio";
import { FormsModule } from "@angular/forms";
import { TableViewOptionsComponent } from "../../components/tableviewoptions/tableviewoptions.component";
import { NgClass } from "@angular/common";
import { NzTableComponent, NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzCellAlignDirective, NzThAddOnComponent, NzCellFixedDirective, NzTbodyComponent } from "ng-zorro-antd/table";
import { CellComponent } from "../../pages/tableview/cell/cell.component";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";

/**
 * The plan as a table, over the timeline: read it, filter it, then close it or open the same
 * table in a tab of its own, where it can be edited. It closes with the table to open.
 */
@Component({
    selector: "tableViewDialog",
    templateUrl: "./tableViewDialog.component.html",
    styleUrls: ["./tableViewDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzRadioGroupComponent, FormsModule, NzRadioComponent, TableViewOptionsComponent, NgClass, NzTableComponent, NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzCellAlignDirective, NzThAddOnComponent, NzCellFixedDirective, NzTbodyComponent, CellComponent, NzModalFooterDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, TranslatePipe]
})
export class TableViewDialogComponent implements OnInit {
  readonly choices = TABLE_VIEW_CHOICES;
  readonly templates: Record<TableTemplate, () => TableViewTemplate<any>> = {
    defence: () => new BossAttackDefensiveTemplateV2(),
    descriptive: () => new DescriptiveTemplate(),
    mitigations: () => new MitigationsTemplate(),
    mitWithAbilities: () => new BossAttackAndMitigationAbilities(),
    damageTaken: () => new DamageTakenTemplate(),
    cooldownUse: () => new CooldownUseTemplate(),
    cheatSheet: () => new CheatSheetTemplate(),
  };

  selected: TableTemplate;
  loading = false;
  set: IExportResultSet = { rows: [], headers: [], columns: [], title: "", filterByFirstEntry: false };
  filtered: IExportRow[] = [];
  options: ITableOptionSettings = [];
  currentOptions: ITableOptions = {};
  flags = cellFlags(undefined);
  /** What the states of the cells mean, for a table that has some. */
  legend: ITableLegendEntry[] = [];
  /** Pinned columns need a table that scrolls sideways. */
  scrollX: string | null = null;
  /** The width of each column, for a table with grouped columns: ng-zorro takes one per header cell. */
  widthConfig: (string | null)[] = [];
  private filterData: Record<string, any> = {};

  constructor(
    public dialogRef: NzModalRef<TableViewDialogComponent, TableTemplate>,
    private visStorage: VisStorageService,
    @Inject(gameServiceToken) private gameService: IGameService,
    // the modal container is OnPush: a table built after a tick is not drawn by itself
    private cdr: ChangeDetectorRef,
    @Optional() private translate?: TranslateService
  ) {}

  ngOnInit(): void {
    this.select(loadTemplate());
  }

  select(template: TableTemplate): void {
    this.selected = template;
    saveTemplate(template);
    this.filterData = {};
    const tpl = this.templates[template]();
    this.legend = tpl.getLegend();
    const { holders, presenter } = this.visStorage;
    this.options = [
      ...(tpl.byPhase ? [phaseOption(holders, presenter)] : []),
      ...(tpl.loadOptions(holders) || []),
      ...commonOptions(),
    ];
    this.currentOptions = defaultsOf(this.options);
    this.build(tpl);
  }

  optionsChanged(values: ITableOptions): void {
    this.currentOptions = values;
    this.build(this.templates[this.selected]());
  }

  filterChange(event: any, column: string | null): void {
    if (column) {
      this.filterData[column] = event;
    }
    this.filtered = applyFilters(this.set.rows, this.set.columns, this.filterData);
  }

  /** Closes with the table, for the page to open it in a new tab. */
  openInTab(): void {
    this.dialogRef.close(this.selected);
  }

  close(): void {
    this.dialogRef.destroy();
  }

  /** Built after a tick, so the spinner is drawn first on a big plan. */
  private build(tpl: TableViewTemplate<any>): void {
    this.loading = true;
    const template = this.selected;
    setTimeout(() => {
      if (template !== this.selected) {
        return;
      }
      this.set = tpl.buildTable({
        presenter: this.visStorage.presenter,
        jobRegistry: this.gameService.jobRegistry,
        options: this.currentOptions,
        holders: this.visStorage.holders,
        translate: this.translate ? (key, params) => this.translate.instant(key, params) : undefined,
      });
      const pinned = this.set.columns.some(c => c.sticky);
      this.scrollX = pinned ? tableWidth(this.set.columns) : null;
      this.widthConfig = pinned ? this.set.columns.map(c => c.width || null) : [];
      this.flags = cellFlags(this.currentOptions);
      this.filterChange(null, null);
      this.loading = false;
      this.cdr.markForCheck();
    });
  }
}
