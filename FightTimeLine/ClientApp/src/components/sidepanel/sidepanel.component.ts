import {
  Component,
  EventEmitter,
  Injector,
  Input,
  NgZone,
  OnDestroy,
  Output,
  Type,
  ViewEncapsulation,
  ChangeDetectionStrategy
} from "@angular/core";
import { ComponentPortal, Portal, CdkPortalOutlet } from "@angular/cdk/portal";
import { NzResizeEvent, NzResizableDirective, NzResizeHandlesComponent } from "ng-zorro-antd/resizable";
import { Subject } from "rxjs";
import { SingleAbilityComponent } from "../singleAbility/singleAbility.component";
import { SingleAttackComponent } from "../singleAttack/singleAttack.component";
import { MultipleAbilityComponent } from "../multipleAbility/multipleAbility.component";
import { MultipleAttackComponent } from "../multipleAttack/multipleAttack.component";
import { MultipleDownTimeComponent } from "../multipleDowntime/multipleDowntime.component";
import { JobComponent } from "../job/job.component";
import { JobAbilityComponent } from "../jobAbility/jobAbility.component";
import { DownTimeComponent } from "../downtime/downtime.component";
import { WarningsComponent } from "../warnings/warnings.component";
import { AttackPaletteComponent } from "../attackPalette/attackPalette.component";
import { PlanNotesComponent } from "../planNotes/planNotes.component";
import { IForSidePanel } from "../../core/Holders/BaseHolder";
import { Holders } from "../../core/Holders";
import { VisStorageService } from "../../services/VisStorageService";
import { SidePanelMode, SidepanelParams, SIDEPANEL_DATA, UnsavedText } from "./ISidePanelComponent";
import { clampWidth, kindKey, loadWidth, PANEL_WIDTH, selectionKey, SidePanelContent, stillThere } from "./sidepanel.model";
import { NzDrawerComponent, NzDrawerContentDirective } from "ng-zorro-antd/drawer";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { TranslatePipe } from "@ngx-translate/core";

export type SidePanelInput =
  | { items: string[]; group?: string; what?: string }
  | string;

/** The view for one item and the one for several, by what the items are. */
const VIEWS: Record<SidePanelContent, [Type<unknown>, Type<unknown>?]> = {
  ability: [SingleAbilityComponent, MultipleAbilityComponent],
  bossAbility: [SingleAttackComponent, MultipleAttackComponent],
  job: [JobComponent],
  jobAbility: [JobAbilityComponent],
  downtime: [DownTimeComponent, MultipleDownTimeComponent],
  warnings: [WarningsComponent],
  palette: [AttackPaletteComponent],
  notes: [PlanNotesComponent],
};

/**
 * The panel on the right that shows what is selected. The views it shows are drawn in its
 * drawer, which sits in the overlay of the page: the styles they share are global, and named
 * `sp-`, so they reach them there.
 */
@Component({
    selector: "sidepanel",
    templateUrl: "./sidepanel.component.html",
    styleUrls: ["./sidepanel.component.css"],
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzDrawerComponent, NzDrawerContentDirective, NzResizableDirective, NzResizeHandlesComponent, NzTooltipDirective, ɵNzTransitionPatchDirective, NzIconDirective, CdkPortalOutlet, TranslatePipe]
})
export class SidepanelComponent implements OnDestroy {
  sideNavOpened = false;
  items: IForSidePanel[] = [];
  holders: Holders;
  selectedPortal: Portal<unknown> | undefined;
  /** What is shown: the kind of the items, or "warnings". */
  content: SidePanelContent | undefined;
  key: string | undefined;
  refresher = new Subject<void>();
  width: number;
  /** What is typed in the view shown, when it can have such text. */
  private typed: UnsavedText | undefined;
  private frame = -1;
  private release: ReturnType<typeof setTimeout> | undefined;

  @Input() set mode(value: SidePanelMode) {
    if (value === this.currentMode) {
      return;
    }
    this.currentMode = value;
    // a view keeps the mode it was made with: what is shown is made again
    if (this.sideNavOpened && this.content) {
      this.key = undefined;
      this.show(this.items.length ? this.items : this.content);
    }
  }
  get mode(): SidePanelMode {
    return this.currentMode;
  }
  private currentMode: SidePanelMode = "default";

  /**
   * What the panel shows while nothing is selected: the attack palette, when it is turned on.
   * With one, the panel goes back to it instead of closing; without one it closes, as before.
   */
  @Input() set home(value: SidePanelContent | null | undefined) {
    const next = value || undefined;
    const was = this.homeContent;
    if (next === was) {
      return;
    }
    this.homeContent = next;
    if (next && !this.sideNavOpened) {
      this.open(next);
    } else if (!next && was && this.content === was) {
      this.shut();
    }
  }
  private homeContent: SidePanelContent | undefined;

  /** The panel was closed by its close button or Escape: what is selected is let go too. */
  @Output() closed = new EventEmitter<void>();

  /** The close button was used on what the panel shows while nothing is selected: it is turned off. */
  @Output() homeClosed = new EventEmitter<void>();

  constructor(
    private visStorage: VisStorageService,
    private injector: Injector,
    private ngZone: NgZone
  ) {
    this.holders = this.visStorage.holders;
    this.width = loadWidth(this.storage, this.viewport);
  }

  get kind(): string | undefined {
    return kindKey(this.content, this.count);
  }

  get count(): number {
    return this.content === "warnings" ? this.holders.warnings?.length || 0 : this.items.length;
  }

  onResize({ width }: NzResizeEvent): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.width = clampWidth(width!, this.viewport);
    });
  }

  onResizeEnd(): void {
    this.storage?.setItem(PANEL_WIDTH.key, String(this.width));
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || event.defaultPrevented || isEditable(event.target)) {
      return;
    }
    // what is shown while nothing is selected stays through Escape: only its close button turns it off
    if (this.showsHome) {
      return;
    }
    event.preventDefault();
    this.dismiss();
  }

  /** Closed by whoever uses the page. */
  dismiss(): void {
    if (this.showsHome) {
      this.shut();
      this.homeClosed.emit();
      return;
    }
    this.afterTyped(() => {
      this.close();
      this.closed.emit();
    });
  }

  /** Does it at once, or, while something typed in the view is not saved, once the user lets it go. */
  private afterTyped(go: () => void): void {
    if (!this.typed?.unsaved) {
      go();
      return;
    }
    this.typed.leave().then((ok) => ok && this.ngZone.run(go));
  }

  private get showsHome(): boolean {
    return !!this.homeContent && this.content === this.homeContent;
  }

  /**
   * Shows the selection as the plan has it now. An item the plan no longer has (removed, or
   * taken back by an undo) is left out, and the panel closes when none is left: it went on
   * showing what was not there any more.
   */
  refresh(): void {
    if (!this.sideNavOpened) {
      return;
    }
    // a view of no items: it reads the plan itself
    if (this.content === "warnings" || this.content === "palette" || this.content === "notes") {
      this.refresher.next();
      return;
    }
    const left = stillThere(this.items, ids => this.getItems(ids));
    if (left.length === 0) {
      this.close();
    } else if (left.length !== this.items.length) {
      this.show(left);
    } else {
      // the views hold this array: they see the items as the plan has them now
      this.items.splice(0, this.items.length, ...left);
      this.refresher.next();
    }
  }

  public setSidePanel(eventData: SidePanelInput | null | undefined) {
    this.ngZone.run(() => {
      if (typeof eventData === "string") {
        if (eventData === this.content) {
          this.open(eventData);
        } else {
          this.afterTyped(() => this.open(eventData));
        }
        return;
      }
      const wanted = eventData?.items?.length
        ? eventData.items
        : eventData?.group && eventData.what === "group-label" ? [eventData.group] : [];
      this.afterTyped(() => {
        const items = this.getItems(wanted);
        if (items.length > 0) {
          this.open(items);
        } else {
          this.close();
        }
      });
    });
  }

  getItems(ids: (string | number)[]): IForSidePanel[] {
    if (!ids?.length) {
      return [];
    }
    const h = this.holders;
    return [
      ...h.bossAttacks.getByIds(ids),
      ...h.itemUsages.getByIds(ids),
      ...h.stances.getByIds(ids),
      ...h.jobs.getByIds(ids),
      ...h.abilities.getByIds(ids),
      ...h.bossDownTime.getByIds(ids),
    ] as IForSidePanel[];
  }

  /**
   * Shows the items, or what is named; false when there is no view for them, and when it is not
   * shown yet because the user is asked about something typed.
   */
  setItems(data: IForSidePanel[] | string, mode: SidePanelMode = this.mode): boolean {
    if (this.typed?.unsaved && data !== this.content) {
      this.afterTyped(() => this.show(data, mode));
      return false;
    }
    return this.show(data, mode);
  }

  private show(data: IForSidePanel[] | string, mode: SidePanelMode = this.mode): boolean {
    const named = typeof data === "string";
    const content = (named ? data : data.find(i => i?.sidePanelComponentName)?.sidePanelComponentName) as
      | SidePanelContent
      | undefined;
    const view = content && VIEWS[content];
    if (!view) {
      // a stance has no view: the panel showed what it showed before
      return false;
    }
    // one kind at a time: a view for attacks cannot show the abilities selected with them
    const items = named ? [] : data.filter(i => i.sidePanelComponentName === content);
    const newKey = named ? data : selectionKey(items);

    if (newKey === this.key && this.selectedPortal) {
      this.items.splice(0, this.items.length, ...items);
      this.refresher.next();
      return true;
    }

    this.key = newKey;
    this.content = content;
    this.items = items;
    this.typed = undefined;
    const [one, many] = view;
    this.selectedPortal = new ComponentPortal(
      items.length > 1 && many ? many : one,
      null,
      this.createInjector({ items: this.items, mode, refresh: this.refresher, keeps: (text) => (this.typed = text) })
    );
    return true;
  }

  createInjector(dataToPass: SidepanelParams): Injector {
    return Injector.create({
      providers: [{ provide: SIDEPANEL_DATA, useValue: dataToPass }],
      parent: this.injector,
      name: "Sidepanel injector",
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.release);
    this.refresher.complete();
  }

  private open(what: IForSidePanel[] | string) {
    if (this.show(what)) {
      this.sideNavOpened = true;
    } else {
      this.close();
    }
  }

  /** Nothing is selected any more: back to what the panel shows then, or closed without one. */
  private close() {
    if (!this.homeContent) {
      this.shut();
    } else if (!this.showsHome || !this.sideNavOpened) {
      this.open(this.homeContent);
    }
  }

  /**
   * Lets go of what was shown, and of the view once the drawer has slid away (it slides out
   * empty otherwise), so that the view stops listening.
   */
  private shut() {
    this.sideNavOpened = false;
    this.key = undefined;
    this.content = undefined;
    this.typed = undefined;
    // a new array: the view still reads the one it was given while the drawer slides out
    this.items = [];
    clearTimeout(this.release);
    this.release = setTimeout(() => {
      if (!this.sideNavOpened) {
        this.selectedPortal = undefined;
      }
    }, 300);
  }

  private get storage(): Storage | undefined {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  }

  private get viewport(): number {
    return window.innerWidth || PANEL_WIDTH.initial;
  }
}

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (!!el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}
