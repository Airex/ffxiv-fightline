import {
  Component,
  OnInit,
  OnDestroy,
  NgZone,
  EventEmitter,
  Input,
  Output,
  ChangeDetectionStrategy,
  ElementRef,
  ViewChild
} from "@angular/core";
import { VisTimelineService, TimelineOptions, DataItem, VisTimelineDirective } from "ngx-vis";
import { ITimelineContainer } from "../../../core/Holders/BaseHolder";
import { VisStorageService } from "../../../services/VisStorageService";
import { ClassNameBuilder } from "../../../core/ClassNameBuilder";
import {
  Utils,
  addMinutes,
  addSeconds,
  startOffsetConst,
} from "../../../core/Utils";
import { clockCheckpoints, partStart } from "../../../core/Checkpoints";
import {} from "xss";
import moment from "moment";
import {
  BOSS_AREA_SIZE,
  compactOptions,
  editOptions,
  initialWindowMinutes,
  isCompactScreen,
  partyOrientation,
  pullMarkUse,
  viewOnlyOptions,
} from "./planArea.model";
import { UseEndDragger } from "./useEndDragger";
import { KeyCommand, KeyHandlerDirective } from "../../../helpers/keyHandler.directive";
import { NzSplitterComponent, NzSplitterPanelComponent } from "ng-zorro-antd/splitter";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { CURVE_GROUP } from "../../../core/Survival/MitigationCurve";

export type ActionName =
  | "delete"
  | "canMove"
  | "move"
  | "selected"
  | "clickGroup"
  | "clickEmpty"
  | "doubleClickGroup"
  | "doubleClickEmpty"
  | "doubleClickItem"
  | "timeChanged"
  | "visibleFrameTemplate"
  | "itemTooltip"
  | "keyMove"
  | "undo"
  | "redo"
  | "groupOrderSwap"
  | "hpBarClick"
  | "pullMarkClick"
  | "useEnd";
/** An HP bar of View → HP Bars (see core/Survival/HpBars). */
export const isHpBarId = (id: unknown): boolean => typeof id === "string" && id.startsWith("hpbar_");

export type EventSource = "player" | "boss" | "user";
export type Action = { name: ActionName; source?: EventSource; payload?: any };

export interface ICustomTimeActions {
  addBossCustomTime(id: string, date: Date);
  addPlayerCustomTime(id: string, date: Date);
  removeBossCustomTime(id: string);
  removePlayerCustomTime(id: string);
}

/** The height of the mitigation curve's row (styles.css, .mc-label). */
const CURVE_ROW_PX = 46;

@Component({
    selector: "planArea",
    templateUrl: "./planArea.component.html",
    styleUrls: ["./planArea.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    // one registry of timelines per page: no other code reaches them
    providers: [VisTimelineService],
    imports: [KeyHandlerDirective, NzSplitterComponent, NzSplitterPanelComponent, VisTimelineDirective, TranslatePipe]
})
export class PlanAreaComponent
  implements OnInit, OnDestroy, ICustomTimeActions
{
  constructor(
    private visTimelineService: VisTimelineService,
    private visStorage: VisStorageService,
    private ngZone: NgZone,
    private trans: TranslateService
  ) {
    this.playerContainer = this.visStorage.playerContainer;
    this.bossContainer = this.visStorage.bossContainer;
    if (this.compact) {
      this.options = compactOptions(this.options);
      this.optionsBoss = compactOptions(this.optionsBoss);
    }
  }

  /** On a phone the plan is read: items are not dragged or removed by touch. */
  readonly compact = isCompactScreen(
    typeof window === "undefined" ? undefined : window
  );
  readonly bossAreaSize = this.compact
    ? BOSS_AREA_SIZE.compact
    : BOSS_AREA_SIZE.regular;
  /** The boss area's height once it has been changed, by a drag or by a row coming or going. */
  bossSize?: number;
  @ViewChild("bossArea") private bossArea?: ElementRef<HTMLElement>;

  /** Above both timelines: what is pressed here is heard before they hear it. */
  @ViewChild("main", { static: true }) private main?: ElementRef<HTMLElement>;
  /** Drags the end of a use's effect; nothing on a phone and on a view-only plan. */
  private useEnds?: UseEndDragger;

  /** The splitter was dragged: the boss area keeps that height. */
  onSplitResize(sizes: number[]): void {
    this.bossSize = sizes[0];
  }

  /**
   * View → Mitigation Curve adds a row under the boss attacks: the boss area grows by it, so
   * the attacks keep their room, and gives it back when the row goes.
   */
  private readonly onBossGroups = (event: string, props: { items: (string | number)[] }) => {
    if (!props?.items?.includes(CURVE_GROUP)) {
      return;
    }
    const height = this.bossArea?.nativeElement.offsetHeight;
    if (!height) {
      return;
    }
    const delta = event === "add" ? CURVE_ROW_PX : -CURVE_ROW_PX;
    this.ngZone.run(() => (this.bossSize = Math.max(0, height + delta)));
  };
  subs: any[] = [];

  /** A plan with no boss attacks says in the boss row how to add one (not on a phone or on a view-only plan, where it is read). */
  get showEmptyBossHint(): boolean {
    return !this.compact && !this.reading && !!this.visStorage.holders?.bossAttacks.isEmpty;
  }

  visTimeline = "timeLineMain";
  visTimelineBoss = "timeLineBoss";
  playerContainer: ITimelineContainer;
  bossContainer: ITimelineContainer;
  forAction = [];
  selectedGroup: string;

  @Output()
  action = new EventEmitter<Action>();

  /** The party timeline exists: an option changed from now on is given to it straight away. */
  private timelineReady = false;
  private atTop = false;

  /**
   * View → Party at the top: the party's rows start right under the boss row. Only the party
   * timeline changes; the boss timeline keeps its place.
   */
  @Input()
  set partyAtTop(value: boolean) {
    if (!!value === this.atTop) {
      return;
    }
    this.atTop = !!value;
    const orientation = partyOrientation(this.atTop);
    // a timeline created later starts with it
    this.options.orientation = orientation;
    if (this.timelineReady) {
      this.visTimelineService.setOptions(this.visTimeline, { orientation });
    }
  }
  get partyAtTop(): boolean {
    return this.atTop;
  }

  private bossTimelineReady = false;
  private reading = false;

  /**
   * The plan is view-only for the user: nothing on the timelines is dragged or removed. Its rows
   * can still be arranged. A phone is read already, whatever the plan is.
   */
  @Input()
  set viewOnly(value: boolean) {
    if (this.compact || !!value === this.reading) {
      return;
    }
    this.reading = !!value;
    const change = this.reading ? viewOnlyOptions() : editOptions();
    // timelines created later start with it
    Object.assign(this.options, change);
    Object.assign(this.optionsBoss, change);
    if (this.timelineReady) {
      this.setItemOptions(this.visTimeline, this.playerContainer, change);
    }
    if (this.bossTimelineReady) {
      this.setItemOptions(this.visTimelineBoss, this.bossContainer, change);
    }
  }
  get viewOnly(): boolean {
    return this.reading;
  }

  /**
   * An item of vis-timeline keeps the `editable` its timeline had when the item was given to it:
   * the items are given again, or those there already would stay as they were.
   */
  private setItemOptions(timeline: string, container: ITimelineContainer, options: Pick<TimelineOptions, "editable">): void {
    this.visTimelineService.setOptions(timeline, options);
    const items = container.items.get();
    if (items.length) {
      container.items.update(items);
    }
  }

  options: TimelineOptions = {
    width: "100%",
    height: "100%",
    minHeight: "300px",
    autoResize: true,
    start: startOffsetConst,
    end: addMinutes(startOffsetConst, 30),
    max: addMinutes(startOffsetConst, 30),
    min: addSeconds(startOffsetConst, -30),
    moment: (date: Date) => {
      return moment(date).utc();
    },
    zoomable: true,
    zoomMin: 3 * 60 * 1000,
    zoomMax: 30 * 60 * 1000,
    zoomKey: "ctrlKey",
    moveable: true,
    type: "range",
    multiselect: true,
    multiselectPerGroup: true,
    // the labels start again at a checkpoint, unless View → Clock restarts at a checkpoint is off
    format: Utils.format((at) => partStart(clockCheckpoints(this.visStorage.presenter), at)),
    // whole minutes are written on the axis itself ("1:00"): no second row of labels
    showMajorLabels: false,
    stack: true,
    showCurrentTime: false,
    stackSubgroups: true,
    groupOrder: (a: any, b: any) => {
      return (a.value || a.sValue) - (b.value || b.sValue);
    },
    ...editOptions(),
    horizontalScroll: true,
    // axis: vis-timeline gives the row next to the time axis (the bottom one) 20px above the axis by
    // default, so that row grew taller once it had a use. Every other row gets vertical / 2.
    margin: { item: { horizontal: 0, vertical: 5 }, axis: 2.5 },
    onRemove: (item: any, callback: any) => {
      callback(null);
      this.emitAction(
        "delete",
        "player",
        this.visTimelineService.getSelection(this.visTimeline)
      );
    },
    xss: {
      disabled: true,
    },
    onMoving: (item: any, callback: any) => {
      let result;
      this.emitAction("canMove", "player", {
        item,
        selection: this.visTimelineService.getSelection(this.visTimeline),
        handler: (t) => {
          result = t;
        },
      });
      // console.log(result);
      if (result) {
        callback(item);
      } else {
        callback(null);
      }
    },
    onMove: (item: any, callback: any) => {
      callback(item);
      this.forAction.push(item);
      const selection = this.visTimelineService.getSelection(this.visTimeline);
      if (this.forAction.length >= selection.length) {
        this.emitAction("move", "player", this.forAction);
        this.forAction = [];
      }
    },
    onAdd: (item: any, callback: any) => {
      callback(null);
    },
    onUpdate: (item: any, callback: any) => {
      callback(null);
    },
    visibleFrameTemplate: (item: any) => {
      let result;
      this.emitAction("visibleFrameTemplate", "player", {
        item,
        handler: (t) => {
          result = t;
        },
      });

      return result;
    },
    tooltipOnItemUpdateTime: {
      template: (item: any) => {
        let result;
        this.emitAction("itemTooltip", "player", {
          item,
          handler: (t) => {
            result = t;
          },
        });
        return result;
      },
    },
    snap: (date: Date) => date,
    groupEditable: { order: true },
    groupOrderSwap: (a, b) => {
      this.emitAction("groupOrderSwap", "player", {
        from: a,
        to: b,
        handler: (allowSwap) => {
          if (allowSwap) {
            const v = a.value;
            a.value = b.value;
            b.value = v;
          }
        },
      });
    },
  };

  optionsBoss: TimelineOptions = {
    width: "100%",
    height: "100%",
    minHeight: "50px",
    autoResize: true,
    start: startOffsetConst,
    end: addMinutes(startOffsetConst, 30),
    max: addMinutes(startOffsetConst, 30),
    min: addSeconds(startOffsetConst, -30),
    moment: (date: Date) => {
      return moment(date).utc();
    },
    zoomable: true,
    zoomMin: 3 * 60 * 1000,
    zoomMax: 30 * 60 * 1000,
    zoomKey: "ctrlKey",
    moveable: true,
    tooltip: {
      followMouse: false,
      overflowMethod: "flip",
    },
    xss: {
      disabled: true,
    },
    type: "box",
    multiselect: true,
    showCurrentTime: false,
    stack: true,
    orientation: "none",
    stackSubgroups: true,
    groupOrder: "id",
    ...editOptions(),
    horizontalScroll: true,
    margin: { item: { horizontal: 0, vertical: 5 } },
    onRemove: (item: any, callback: any) => {
      callback(null);
      const selection = this.visTimelineService.getSelection(
        this.visTimelineBoss
      );
      this.emitAction("delete", "boss", selection);
    },
    onMoving: (item: any, callback: any) => {
      let result;
      this.emitAction("canMove", "boss", {
        item,
        selection: this.visTimelineService.getSelection(this.visTimelineBoss),
        handler: (t) => {
          result = t;
        },
      });

      // console.log(result);
      if (result) {
        callback(item);
      } else {
        callback(null);
      }
    },
    onMove: (item: any, callback: any) => {
      callback(item);
      this.forAction.push(item);
      const selection = this.visTimelineService.getSelection(
        this.visTimelineBoss
      );
      if (this.forAction.length >= selection.length) {
        this.emitAction("move", "boss", this.forAction);
        this.forAction = [];
      }
    },
    onAdd: (item: any, callback: any) => {
      callback(null);
    },
    tooltipOnItemUpdateTime: {
      template: (item: any) => {
        let result;
        this.emitAction("itemTooltip", "player", {
          item,
          handler: (t) => {
            result = t;
          },
        });
        return result;
      },
    },
    onUpdate: (item: any, callback: any) => {
      callback(null);
    },
    snap: (date: Date) => date,
  };

  /** The ids selected on the boss timeline (attacks, and phases or other items there). */
  selectedOnBoss(): string[] {
    return (this.visTimelineService.getSelection(this.visTimelineBoss) as string[]) || [];
  }

  selectBossAttacks(value: any[]) {
    this.visTimelineService.setSelectionToIds(this.visTimelineBoss, value);
    this.setSelectionOfBossAttacks(value);

    this.visTimelineService.focusOnIds(this.visTimelineBoss, value, {
      animation: false,
    });
    const w = this.visTimelineService.getWindow(this.visTimelineBoss);
    this.visTimelineService.setWindow(this.visTimeline, w.start, w.end, {
      animation: false,
    });
  }

  selectAbilities(value: any[]) {
    this.visTimelineService.setSelectionToIds(this.visTimeline, value);
    this.visTimelineService.setSelectionToIds(this.visTimelineBoss, value);
    this.setSelectionOfBossAttacks([]);

    this.visTimelineService.focusOnIds(this.visTimeline, value, {
      animation: false,
    });
    const w = this.visTimelineService.getWindow(this.visTimeline);
    this.visTimelineService.setWindow(this.visTimelineBoss, w.start, w.end, {
      animation: false,
    });
  }

  private emitAction(name: ActionName, source: EventSource, payload?: any) {
    // console.log(`Action: ${name}, Source: ${source}`)
    this.action.emit({
      name,
      source,
      payload,
    });
  }

  addBossCustomTime(id: string, date: Date) {
    this.visTimelineService.addCustomTime(this.visTimelineBoss, date, id);
  }

  addPlayerCustomTime(id: string, date: Date) {
    this.visTimelineService.addCustomTime(this.visTimeline, date, id);
  }

  removeBossCustomTime(id: string) {
    return this.visTimelineService.removeCustomTime(this.visTimelineBoss, id);
  }

  removePlayerCustomTime(id: string) {
    return this.visTimelineService.removeCustomTime(this.visTimeline, id);
  }

  clearSelection() {
    this.visTimelineService.setSelectionToIds(this.visTimeline, []);
    this.visTimelineService.setSelectionToIds(this.visTimelineBoss, []);
  }

  private getSource(eventData): EventSource {
    return eventData[0] === this.visTimeline ? "player" : "boss";
  }

  timelineInitialized(): void {
    // console.log("timeline initialized");
    this.timelineReady = true;
    this.visTimelineService.on(this.visTimeline, "click");
    this.visTimelineService.on(this.visTimeline, "doubleClick");
    this.visTimelineService.on(this.visTimeline, "select");
    this.visTimelineService.on(this.visTimeline, "timechanged");
    this.visTimelineService.on(this.visTimeline, "timechange");
    this.visTimelineService.on(this.visTimeline, "rangechange");
  }

  timelineBossInitialized(): void {
    this.bossTimelineReady = true;
    this.visTimelineService.on(this.visTimelineBoss, "click");
    this.visTimelineService.on(this.visTimelineBoss, "doubleClick");
    this.visTimelineService.on(this.visTimelineBoss, "select");
    this.visTimelineService.on(this.visTimelineBoss, "timechanged");
    this.visTimelineService.on(this.visTimelineBoss, "rangechange");
  }

  updateSelection(source: EventSource, eventData: any): void {
    if (source === "player") {
      this.visTimelineService.setSelectionToId(this.visTimelineBoss, "");
      this.setSelectionOfBossAttacks([]);
      this.emitAction("selected", source, {
        target: "friend",
        data: eventData,
      });
    }
    if (source === "boss") {
      this.visTimelineService.setSelectionToId(this.visTimeline, "");
      this.setSelectionOfBossAttacks(
        this.visTimelineService.getSelection(this.visTimelineBoss) as string[]
      );
      this.emitAction("selected", source, {
        target: "boss",
        data: eventData,
      });
    }
  }

  /**
   * Marks these boss attacks on the boss row, and unmarks every other one: the copies of the
   * attack pointed at in the attack palette.
   */
  markBossAttacks(ids: string[]): void {
    const wanted = new Set(ids);
    const toUpdate: DataItem[] = [];
    this.bossContainer.items.get().forEach((it: DataItem) => {
      const b = new ClassNameBuilder(it.className);
      b.set({ "palette-copy": wanted.has(String(it.id)) });
      if (b.isChanged()) {
        it.className = b.build();
        toUpdate.push(it);
      }
    });
    if (toUpdate.length) {
      this.bossContainer.items.update(toUpdate);
    }
  }

  private setSelectionOfBossAttacks(ids: string[]): void {
    const toUpdate: any[] = [];

    const items = this.playerContainer.items.get();
    items.forEach((it: DataItem) => {
      const b = new ClassNameBuilder(it.className);
      const have = ids && ids.some((e) => "bossAttack_" + e === it.id);
      b.set({ selected: have });
      if (b.isChanged()) {
        it.className = b.build();
        toUpdate.push(it);
      }
    });
    this.playerContainer.items.update(toUpdate);
  }

  refresh(): void {
    this.visTimelineService.redraw(this.visTimeline);
    this.visTimelineService.redraw(this.visTimelineBoss);
  }

  setInitialWindow(date: Date, mins: number): void {
    const eDate = (date || new Date(startOffsetConst)).getMinutes() + mins;

    setTimeout(() => {
      const endDate = addMinutes(
        startOffsetConst,
        initialWindowMinutes(eDate, this.compact)
      );
      this.visTimelineService.setWindow(
        this.visTimeline,
        startOffsetConst,
        endDate,
        { animation: false }
      );
      this.visTimelineService.setWindow(
        this.visTimelineBoss,
        startOffsetConst,
        endDate,
        { animation: false }
      );
    });
  }

  onCommand(command: KeyCommand) {
    const selected = [
      ...this.visTimelineService.getSelection(this.visTimeline),
      ...this.visTimelineService.getSelection(this.visTimelineBoss),
    ];
    switch (command.name) {
      case "delete":
        this.emitAction("delete", "user", selected);
        break;
      case "keyMove":
        this.emitAction("keyMove", "user", {
          delta: command.data.delta,
          selection: selected,
        });
        break;
      case "undo":
      case "redo":
        this.emitAction(command.name, "user");
        break;
      default: {
        // a command of the key handler without a case above does not compile
        const unhandled: never = command;
        return unhandled;
      }
    }
  }

  ngOnInit() {
    // every move of the pointer while an end is dragged: the page has nothing to check then
    this.ngZone.runOutsideAngular(() => {
      this.useEnds = new UseEndDragger(this.main.nativeElement, {
        use: (id) => (this.compact || this.reading ? undefined : this.visStorage.holders.itemUsages.get(id)),
        label: (seconds) => this.trans.instant("component.singleAbility.seconds", { value: seconds }),
        ended: (usageId, seconds) => this.ngZone.run(() => this.emitAction("useEnd", "player", { usageId, seconds })),
      });
    });
    this.bossContainer.groups.on("add", this.onBossGroups);
    this.bossContainer.groups.on("remove", this.onBossGroups);
    this.subs.push(
      this.visTimelineService.rangechange.subscribe((eventData: any[]) => {
        const event: any = eventData[1];
        if (event.byUser) {
          this.visTimelineService.setWindow(
            eventData[0] === this.visTimeline
              ? this.visTimelineBoss
              : this.visTimeline,
            event.start,
            event.end,
            { animation: false }
          );
        }
      })
    );

    this.subs.push(
      this.visTimelineService.select.subscribe((eventData: any[]) => {
        // the timeline takes a click on a pull mark for one on empty space, which would
        // clear the selection the mark's click makes (see pullMarkClick)
        if (pullMarkUse(eventData[1]?.event)) {
          return;
        }
        this.updateSelection(this.getSource(eventData), eventData[1]);
      })
    );

    this.subs.push(
      this.visTimelineService.timechanged.subscribe((eventData: any[]) => {
        this.emitAction("timeChanged", this.getSource(eventData), {
          id: eventData[1].id,
          date: eventData[1].time,
        });
      })
    );

    this.subs.push(
      this.visTimelineService.click.subscribe((eventData: any[]) => {
        const source = this.getSource(eventData);
        this.unselectGroup(this.selectedGroup);
        const pullUse = pullMarkUse(eventData[1].event);
        if (pullUse) {
          this.ngZone.run(() => this.emitAction("pullMarkClick", source, { usageId: pullUse }));
          return;
        }
        if (eventData[1].what === "group-label") {
          if (source === "player") {
            this.selectedGroup = eventData[1].group;
            this.selectGroup(this.selectedGroup);
            this.emitAction("selected", source, {
              target: "group",
              data: eventData[1],
            });
            return;
          }
          this.emitAction("clickGroup", source, eventData[1]);
        } else if (
          eventData[1].what === "background" ||
          eventData[1].what === null
        ) {
          this.emitAction("clickEmpty", source, eventData[1]);
        } else if (eventData[1].what === "item" && isHpBarId(eventData[1].item)) {
          const e = eventData[1].event;
          const src = e?.srcEvent || e;
          const multi = !!(src?.ctrlKey || src?.metaKey);
          this.ngZone.run(() => this.emitAction("hpBarClick", source, { id: eventData[1].item, multi }));
        }
      })
    );

    this.subs.push(
      this.visTimelineService.doubleClick.subscribe((eventData: any[]) => {
        if (eventData[1].event.type !== "dblclick") {
          return;
        }
        // a mark is not empty space: a double click there would add a use under it
        if (pullMarkUse(eventData[1].event)) {
          return;
        }
        this.ngZone.run(() => {
          if (eventData[1].what === "background" || eventData[1].what == null) {
            this.emitAction(
              "doubleClickEmpty",
              this.getSource(eventData),
              eventData[1]
            );
          } else if (eventData[1].what === "item") {
            this.emitAction(
              "doubleClickItem",
              this.getSource(eventData),
              eventData[1]
            );
          } else if (eventData[1].what === "group-label") {
            this.emitAction(
              "doubleClickGroup",
              this.getSource(eventData),
              eventData[1]
            );
            this.selectGroup(eventData[1].group);
          }
        });
      })
    );

    this.subs.push(
      this.visTimelineService.itemover.subscribe((eventData: any[]) => {})
    );
  }

  selectGroup(id: string) {
    const grp = this.playerContainer.groups.get(id);
    if (grp) {
      const cnb = new ClassNameBuilder(grp.className);
      cnb.set({ selected: true });
      grp.className = cnb.build();
      this.playerContainer.groups.update(grp);
    }
  }

  unselectGroup(id: string) {
    const grp: any = this.playerContainer.groups.get(id);
    if (grp) {
      const cnb = new ClassNameBuilder(grp.className);
      cnb.set({ selected: false });
      grp.className = cnb.build();
      this.playerContainer.groups.update(grp);
    }
  }

  ngOnDestroy(): void {
    this.useEnds?.destroy();
    this.subs.forEach((s) => s.unsubscribe());
    this.bossContainer.groups.off("add", this.onBossGroups);
    this.bossContainer.groups.off("remove", this.onBossGroups);
    this.visTimelineService.off(this.visTimeline, "click");
    this.visTimelineService.off(this.visTimeline, "doubleClick");
    this.visTimelineService.off(this.visTimelineBoss, "click");
    this.visTimelineService.off(this.visTimelineBoss, "doubleClick");
    this.visTimelineService.off(this.visTimeline, "select");
    this.visTimelineService.off(this.visTimelineBoss, "select");
    this.visTimelineService.off(this.visTimeline, "timechanged");
    this.visTimelineService.off(this.visTimeline, "timechange");
    this.visTimelineService.off(this.visTimeline, "rangechange");
    this.visTimelineService.off(this.visTimelineBoss, "rangechange");

    this.timelineReady = false;
    this.bossTimelineReady = false;
    this.visTimelineService.destroy(this.visTimeline);
    this.visTimelineService.destroy(this.visTimelineBoss);
  }
}
