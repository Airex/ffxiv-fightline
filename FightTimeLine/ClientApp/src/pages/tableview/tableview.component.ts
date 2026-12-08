import {
  Component,
  OnInit,
  OnDestroy,
  Inject,
  ViewChild,
  HostListener,
  QueryList,
  ViewChildren,
} from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { SettingsService } from "../../services/SettingsService";
import * as S from "../../services/index";
import * as M from "../../core/Models";
import { NgProgressbar } from "ngx-progressbar";

import { BossAttackDefensiveTemplateV2 } from "../../core/ExportTemplates/BossAttackDefensiveTemplate";
import {
  TableViewTemplate,
  ExportTemplateContext,
} from "../../core/BaseExportTemplate";
import { gameServiceToken } from "../../services/game.service-provider";
import { IGameService } from "../../services/game.service-interface";

import * as FightTimeLineController from "../../core/FightTimeLineController";
import * as Generators from "../../core/Generators";
import { ILocalOp } from "../../core/UndoRedo";
import { SyncFailure } from "../../core/Collab/FightSyncSession";
import { DescriptiveTemplate } from "../../core/ExportTemplates/DescriptiveTemplate";
import * as ExportModels from "../../core/ExportModels";
import { VisStorageService } from "../../services/VisStorageService";
import { IFightSerializeData } from "../../core/SerializeController";
import { MitigationsTemplate } from "../../core/ExportTemplates/MitigationsTemplate";
import { PingComponent } from "../../components/ping/ping.component";
import { DispatcherPayloads } from "../../services/dispatcher.service";
import { Utils } from "../../core/Utils";
import { Location } from "@angular/common";
import { SidepanelComponent } from "../../components/sidepanel/sidepanel.component";
import {
  calculateAvailDefsForAttack,
  getAvailableRangesForAbility,
  getTimeGoodAbilityToUse,
} from "../../core/Defensives/functions";
import { CdkDrag, CdkDragDrop, CdkDropList } from "@angular/cdk/drag-drop";
import { MoveCommand } from "../../core/commands/MoveCommand";
import { BossAttackAndMitigationAbilities } from "src/core/ExportTemplates/BossAttackAndMitigationAbilities";
import { Subscription } from "rxjs";
import { TranslateService } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";

type DropData = {
  row: ExportModels.IExportRow;
  col: ExportModels.IExportColumn;
};

@Component({
  selector: "tableview",
  templateUrl: "./tableview.component.html",
  styleUrls: ["./tableview.component.css"],
})
export class TableViewComponent implements OnInit, OnDestroy {
  fightId: string;
  template: string;
  tableHeight: string = window.innerHeight - 100 + "px";
  fightLineController: FightTimeLineController.FightTimeLineController;
  options: ExportModels.ITableOptionSettings;
  currentOptions: ExportModels.ITableOptions;
  filterData: { [name: string]: string[] } = {};

  @ViewChild("sidepanel", { static: true }) sidepanel: SidepanelComponent;
  @ViewChild("progressBar", { static: true }) progressBar: NgProgressbar;
  @ViewChildren(PingComponent) pings: QueryList<PingComponent>;

  set: ExportModels.IExportResultSet = {
    columns: [],
    headers: [],
    rows: [],
    title: "",
    filterByFirstEntry: false,
  };

  filtered: ExportModels.IExportRow[] = [];
  pagesize = Number.MAX_VALUE;
  private lvl: number;
  private ff: boolean;
  tpl: TableViewTemplate;

  templates = {
    defence: BossAttackDefensiveTemplateV2,
    descriptive: DescriptiveTemplate,
    mitigations: MitigationsTemplate,
    mitwithabilities: BossAttackAndMitigationAbilities,
  } as const;

  get showIcon(): boolean {
    return this.currentOptions.co.indexOf("icon") >= 0;
  }
  get showOffset(): boolean {
    return this.currentOptions.co.indexOf("offset") >= 0;
  }

  get showText(): boolean {
    return this.currentOptions.co.indexOf("text") >= 0;
  }

  get showTarget(): boolean {
    return this.currentOptions.co.indexOf("target") >= 0;
  }

  get iconSize(): number {
    return this.currentOptions.is;
  }

  private idgen = new Generators.IdGenerator();

  public constructor(
    @Inject(S.fightServiceToken) private fightService: S.IFightService,
    @Inject(S.authenticationServiceToken)
    public authenticationService: S.IAuthenticationService,
    @Inject(gameServiceToken) private gameService: IGameService,
    private visStorage: VisStorageService,
    private notification: S.ScreenNotificationsService,
    private route: ActivatedRoute,
    private dialogService: S.DialogService,
    private location: Location,
    private router: Router,
    @Inject("DispatcherPayloads")
    private dispatcher: S.DispatcherService<DispatcherPayloads>,
    public fightHubService: S.FightHubService,
    public sync: S.FightSyncService,
    private settingsService: SettingsService,
    private translate: TranslateService
  ) {}

  private reloading = false;

  home() {
    this.router.navigateByUrl("/");
  }

  filterChange(event: any, column: string) {
    if (column) {
      this.filterData[column] = event;
    }
    const cellFilter = this.createCellFilter();
    this.filtered = this.set.rows.filter((row) => {
      const flattenedColumns = this.set.columns;
      const visible = flattenedColumns.every((c) => {
        const v =
          !c.filterFn ||
          !this.filterData[c.name] ||
          c.filterFn(this.filterData[c.name], row, c);
        return v;
      });

      if (visible) {
        row.cells.forEach((cell, index) =>
          cellFilter(cell, this.filterData[flattenedColumns[index].name])
        );
      }

      return visible;
    });
  }

  createCellFilter() {
    const unique = new Set();
    const fn = (cell: ExportModels.IExportCell, data: string[]) => {
      cell.items.forEach((it) => {
        it.visible = true;
        if (it.filterFn && data && !it.filterFn(data)) {
          it.visible = false;
          return;
        } else {
          if (cell.disableUnique) {
            return;
          }
          if (it.refId && unique.has(it.refId)) {
            it.visible = false;
          } else {
            it.visible = true;
            unique.add(it.refId);
          }
        }
      });
    };
    return fn;
  }

  ping(id: string, owner: boolean): void {
    const pingComponent = this.pings.find(
      (it) => it.id === id || (owner && it.owner === owner)
    );
    if (pingComponent) {
      pingComponent.ping();
    }
  }

  ngOnInit(): void {
    this.visStorage.clear();
    this.gameService.jobRegistry.setLevel(100);
    this.fightLineController =
      new FightTimeLineController.FightTimeLineController(
        this.idgen,
        this.visStorage.holders,
        {
          openBossAttackAddDialog: () => {},
        },
        this.gameService,
        this.settingsService,
        this.visStorage.presenter
      );
    this.fightLineController.commandExecuted.subscribe((op: ILocalOp) => {
      // it is stored and the others who follow the fight get it
      this.sync.submit(op);
      this.loadTable();
      this.sidepanel.refresh();
    });

    this.fightLineController.applyFilter(null, "level");

    this.subscribeToDispatcher(this.dispatcher);

    this.route.params.subscribe((r) => {
      const id = r.fightId as string;
      const template = r.template as string;
      if (id && template) {
        this.template = template;
        this.fightId = id;
        this.load(id);
      }
    });
  }

  private subscribeToDispatcher(
    dispatcher: S.DispatcherService<DispatcherPayloads>
  ) {
    dispatcher.on("similarClick").subscribe((value) => {
      this.sidepanel.setItems(this.fightLineController.getItems([value]));
    });

    dispatcher.on("similarAllClick").subscribe((value) => {
      this.sidepanel.setItems(this.fightLineController.getItems(value));
    });

    dispatcher.on("abilityClick").subscribe((value) => {
      this.sidepanel.setItems(this.fightLineController.getItems([value]));
    });

    dispatcher.on("availAbilityClick").subscribe(({ abilityMap, attackId }) => {
      const attack = this.visStorage.holders.bossAttacks.get(attackId);
      const at = getTimeGoodAbilityToUse(
        this.visStorage.holders,
        abilityMap,
        attack
      );

      this.fightLineController.addClassAbility(null, abilityMap, at, false);
    });
  }

  private tplExecutedSub: Subscription;

  load(id: string) {
    this.dialogService.executeWithLoading("Loading...", (ref) => {
      this.fightService.getFight(id).subscribe(
        (fight: M.IFight) => {
          if (fight) {
            const loadedData =
              fight.data && (JSON.parse(fight.data) as IFightSerializeData);

            // Follow the fight before its commands are read: what others do from here on
            // is pushed and kept until the fight is loaded, nothing falls in between.
            const session = this.follow();

            // The saved data tells the last command that is in it. Fights saved by
            // older versions do not: for them it is the commands stored after the save.
            const seq: number =
              loadedData && typeof loadedData.seq === "number"
                ? loadedData.seq
                : undefined;
            const stored =
              seq !== undefined
                ? this.fightService.getCommandsAfter(id, seq)
                : this.fightService.getCommandsSince(
                    id,
                    new Date(fight.dateModified).valueOf()
                  );

            stored.subscribe({
              next: (page) => {
                this.fightLineController.loadFight(
                  fight,
                  loadedData,
                  session.prepareReplay(
                    (page && page.items) || [],
                    (loadedData && loadedData.own) || undefined,
                    (loadedData && loadedData.sessions) || undefined
                  )
                );
                session.start(Math.max((page && page.lastId) || 0, seq || 0));

                this.gameService.jobRegistry.setLevel(100);
                this.tpl = new this.templates[this.template.toLowerCase()]();
                this.tplExecutedSub = this.tpl.onExecuted.subscribe((data) => {
                  this.fightLineController.combineAndExecute([data]);
                });
                this.loadTable();
                ref.close();
              },
              error: (error) => {
                console.error(error);
                this.sync.close();
                ref.close();
                this.notification.error("Unable to load data");
              },
            });
          } else {
            ref.close();
            this.notification.showUnableToLoadFight(() => {});
          }
        },
        (error) => {
          console.error(error);
          this.notification.showUnableToLoadFight(() => {});
          ref.close();
        }
      );
    });
  }

  private loadTable() {
    if (!this.tpl) {
      this.notification.error("Table template not found");
      return;
    }

    if (!this.options) {
      const cellOptions: ExportModels.TagsOptionsSetting = {
        name: "co",
        defaultValue: ["icon", "text", "target"],
        displayName: "Cell Options",
        kind: ExportModels.TableOptionSettingType.Tags,
        description: "",
        visible: true,
        options: {
          items: [
            { id: "icon", checked: true, text: "Icon" },
            { id: "text", checked: true, text: "Text" },
            { id: "offset", checked: false, text: "Offset" },
            { id: "target", checked: true, text: "Target" },
          ],
        },
      };

      const iconSize: ExportModels.NumberRangeOptionsSetting = {
        name: "is",
        defaultValue: 16,
        displayName: "Icon Size",
        visible: true,
        kind: ExportModels.TableOptionSettingType.NumberRange,
        description: "Changes size of icons",
        options: {
          min: 16,
          max: 48,
          step: 1,
        },
      };

      const level: ExportModels.NumberRangeOptionsSetting = {
        name: "l",
        defaultValue: 100,
        displayName: "Fight Level",
        visible: true,
        kind: ExportModels.TableOptionSettingType.NumberRange,
        description: "Set level of fight",
        options: {
          min: 50,
          max: 100,
          step: 10,
        },
      };

      const fflogs: ExportModels.BooleanOptionsSetting = {
        name: "ff",
        defaultValue: false,
        displayName: "FFLogs Attack Source",
        visible: this.visStorage.presenter.fflogsSource,
        kind: ExportModels.TableOptionSettingType.Boolean,
        description: "FFLogs Attack Source",
        options: {
          true: "Cast",
          false: "Damage",
        },
      };

      this.options = [
        level,
        fflogs,
        ...(this.tpl.loadOptions(this.visStorage.holders) || []),
        cellOptions,
        iconSize,
      ].filter(Boolean);

      const [_, search] = this.location.path().split("?");
      const params = new URLSearchParams(search);
      this.options.forEach((opts) => {
        const p = params.get(opts.name);
        if (p != null) {
          opts.initialValue = parseOptions(opts.kind, p);
          if (opts.kind === ExportModels.TableOptionSettingType.Tags) {
            opts.options.items.forEach((opt) => {
              opt.checked = opts.initialValue.indexOf(opt.id) >= 0;
            });
          }
        }
      });

      this.currentOptions = this.options.reduce((acc, c) => {
        // "??": an initial value of false or 0 from the URL is a value, not a missing one
        acc[c.name] = c.initialValue ?? c.defaultValue;
        return acc;
      }, {});
    }

    const ff = this.currentOptions.ff as boolean;
    if (ff !== this.ff) {
      this.visStorage.presenter.fflogsSource = ff;
      this.ff = ff;
    }

    const lvl = this.currentOptions.l;
    if (lvl !== this.lvl) {
      this.visStorage.presenter.fightLevel = lvl;
      this.gameService.jobRegistry.setLevel(lvl);
      this.fightLineController.applyFilter(null, "level");
      this.lvl = lvl;
    }

    const context = {
      presenter: this.visStorage.presenter,
      jobRegistry: this.gameService.jobRegistry,
      options: this.currentOptions,
      holders: this.visStorage.holders,
    } as ExportTemplateContext;
    this.set = this.tpl.buildTable(context);

    this.filterChange(null, null);
  }

  select(id: string, $event?: MouseEvent) {
    if ($event) {
      $event.stopPropagation();
      $event.preventDefault();
    }

    this.sidepanel.setSidePanel({ items: [id] });

    this.setDragContext(id);
  }

  private setDragContext(id: string) {
    if (!id) {
      this.draggingContext = undefined;
      return;
    }

    const u = this.visStorage.holders.itemUsages.get(id);
    if (!u) return;

    const p = getAvailableRangesForAbility(
      this.visStorage.holders,
      id
    )(u.ability);
    
    const ids = this.set.rows
      .map((r) => ({
        r,
        m: this.visStorage.holders.bossAttacks.get(r.filterData.id),
      }))
      .filter((r) => {
        if (!p) return true;
        const start = r.m.start;
        return p.some((d) => d.data.start <= start && d.data.end >= start);
      })
      .map((r) => r.m.id);
    this.draggingContext = { a: new Set(ids), jid: u.ability.job.id };
  }

  dragStarted(id: string) {
    this.setDragContext(id);
  }
  private draggingContext: { a: Set<string>; jid: string } = undefined;

  isAvailableToDrop(d: DropData) {
    if (!this.draggingContext) return false;

    const colId = d.col.refId;
    if (this.draggingContext.jid !== colId) return false;

    const rowId = d.row.filterData.id;
    if (this.idgen.isBossAttack(rowId)) {
      if (!this.draggingContext.a) return true;
      return this.draggingContext.a.has(rowId);
    }
    return false;
  }

  // an arrow function: the drop list calls the predicate with itself as "this"
  canDrop = (drag: CdkDrag, drop: CdkDropList) => {
    const itemId = drag.data.refId;
    const colId = drop.data.col.refId;
    const rowId = drop.data.row.filterData.id;
    if (this.idgen.isAbilityUsage(itemId)) {
      const u = this.visStorage.holders.itemUsages.get(itemId);
      const jid = u.ability.job.id;
      if (jid === colId) {
        if (this.idgen.isBossAttack(rowId)) {
          const avail = calculateAvailDefsForAttack(
            this.visStorage.holders,
            rowId,
            itemId
          );
          return (
            avail.defs
              ?.filter((a) => a.jobId === jid)?.[0]
              ?.abilities.some(
                (ab) => ab.ability.name === u.ability.ability.name
              ) || false
          );
        }
      }
    }
    return false;
  };

  onDrop(ev: CdkDragDrop<DropData>) {
    this.draggingContext = undefined;

    const { item, container } = ev;
    const itemId = item.data.refId;
    const colId = container.data.col.refId;
    const rowId = container.data.row.filterData.id;
    if (this.idgen.isAbilityUsage(itemId)) {
      const u = this.visStorage.holders.itemUsages.get(itemId);
      const jid = u.ability.job.id;
      if (jid === colId) {
        if (this.idgen.isBossAttack(rowId)) {
          const att = this.visStorage.holders.bossAttacks.get(rowId);
          console.log(
            `dropping ${u.ability.ability.name} on ${att.attack.name} at ${att.attack.offset}`
          );

          const at = getTimeGoodAbilityToUse(
            this.visStorage.holders,
            u.ability,
            att,
            itemId
          );

          this.fightLineController.combineAndExecute([
            new MoveCommand(itemId, at),
          ]);
        }
      } else {
        console.log("not same job");
      }
    }
    console.log(ev);
  }

  /**
   * Starts following the fight of this page: its changes are stored and go to the others,
   * theirs come here. `start` of the session it gives tells that the fight is loaded.
   */
  private follow() {
    const settings = this.settingsService.load();
    const name =
      settings.teamwork.displayName ||
      this.authenticationService.username ||
      "Anonymous";

    return this.sync.open(this.fightId, name, {
      applyRemote: (data) => this.fightLineController.applyRemote(data),
      changed: () => {
        if (this.tpl) {
          this.loadTable();
        }
      },
      active: (user) => this.ping(user, false),
      reload: (reason) => this.reloadFight(reason),
      userConnected: (user) => this.notification.showUserConnected(user),
      userDisconnected: (user) => this.notification.showUserDisconnected(user),
    });
  }

  stopSession() {
    this.sync.close();
  }

  /**
   * The fight on this page cannot be kept the same as it is for the others. The server
   * has every change in the order they count in: load the fight from there.
   */
  private reloadFight(reason: SyncFailure): void {
    if (this.reloading) {
      return;
    }
    this.reloading = true;
    console.warn("The fight is loaded again: " + reason);

    if (!this.sync.mayReload()) {
      this.notification.error(
        "This page cannot keep up with the changes to the fight. Reload it to go on."
      );
      return;
    }

    this.notification.warn(
      reason === "rejected"
        ? "The server does not take changes to this fight. Loading it again."
        : "This page is out of step with the fight. Loading it again."
    );
    // nothing done on the page from now on is kept: it is not to be changed any more
    this.dialogService.executeWithLoading("Loading...", () => {});
    // what was done here goes to the server first
    this.sync.reloadWhenStored(
      reason,
      () => window.location.reload(),
      (pending) =>
        this.notification.warn(
          this.translate.instant(marker("sync.reloadWaits"), { count: pending }),
          0
        )
    );
  }

  @HostListener("window:unload", ["$event"])
  unloadHandler(event: any) {
    this.stopSession();
  }

  @HostListener("window:resize", ["$event"])
  resizeHandler(event: any) {
    this.tableHeight = event.target.innerHeight - 100 + "px";
  }

  trackByName(_: number, item: ExportModels.IExportColumn): string {
    return item.refId;
  }

  optionsChanged(values: ExportModels.ITableOptions) {
    this.currentOptions = values;
    const serialized = Utils.serializeOptions(values, this.options);
    const [path] = this.location.path().split("?");
    this.location.replaceState(path + "?" + serialized);
    this.loadTable();
  }

  ngOnDestroy(): void {
    if (this.tplExecutedSub) {
      this.tplExecutedSub.unsubscribe();
    }
    // leave the fight session, as the timeline page does: otherwise its
    // handlers keep applying remote commands after this page is gone
    this.stopSession();
    this.dispatcher.destroy();
  }

  langChanged() {
    this.loadTable();
  }
}

function parseOptions(
  type: ExportModels.TableOptionSettingType,
  p: string
): any {
  switch (type) {
    case ExportModels.TableOptionSettingType.Boolean:
      return p === "true";
    case ExportModels.TableOptionSettingType.NumberRange:
      return +p;
    case ExportModels.TableOptionSettingType.Tags:
      return p.split(",");
    case ExportModels.TableOptionSettingType.LimitedNumberRange:
      return p.split(",").map((x) => +x);
  }
}
