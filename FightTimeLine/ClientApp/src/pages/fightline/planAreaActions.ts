import { FightTimeLineController } from "../../core/FightTimeLineController";
import { visibleFrameTemplate } from "../../core/Frame";
import { IdGenerator } from "../../core/Generators";
import { Holders } from "../../core/Holders";
import { PagePoint } from "../../core/Plan/PlanContext";
import { PresenterManager } from "../../core/PresentationManager";
import { IColorsSettings } from "../../services/SettingsService";
import type { Action, ActionName, EventSource, PlanAreaComponent } from "./planArea/planArea.component";

/** What the timeline's actions need of the page. */
export interface PlanAreaActionsHost {
  controller(): FightTimeLineController;
  holders: Holders;
  presenter: PresenterManager;
  idgen: IdGenerator;
  planArea: Pick<PlanAreaComponent, "clearSelection" | "updateSelection" | "refresh">;
  colors(): IColorsSettings;
  /** Whether uses can be moved here: not on a phone, nor on a view-only plan. */
  canChange(): boolean;
  /** Shows this in the side panel; null closes what it shows. */
  setSidePanel(data: unknown): void;
  refreshSidePanel(): void;
  /** Keeps how the plan looks on this device, under the page's fight. */
  savePresenter(): void;
  /** Selects the planned use with this id, as a click on it does. */
  selectUse(id: string): void;
  /** Takes back the last change made on this page, as the Undo button does. */
  undo(): void;
  /** Makes it again, as the Redo button does. */
  redo(): void;
}

type Handler = (source: EventSource, event: any) => void;

/**
 * Where the quick add box opens for a double click on the timeline: under the pointer, a
 * little to its left, so the place clicked stays in sight and the box's time is under it.
 * Nothing for an event without a pointer.
 */
export function boxPoint(event: { event?: { clientX?: number; clientY?: number } }): PagePoint | undefined {
  const pointer = event?.event;
  return typeof pointer?.clientX === "number" && typeof pointer?.clientY === "number"
    ? { x: pointer.clientX - 34, y: pointer.clientY + 14 }
    : undefined;
}

/** What changes the plan. The rest shows something, or arranges rows, which is each viewer's own. */
const CHANGING_ACTIONS: ReadonlySet<ActionName> = new Set<ActionName>([
  "doubleClickEmpty", "doubleClickItem", "timeChanged", "delete", "move", "keyMove", "hpBarClick",
  "undo", "redo", "useEnd",
]);

/**
 * On a view-only plan: takes the actions that would change it, so that neither a tool nor the
 * page gets them. False for the others, which go on as on any plan.
 */
export function takenOnViewOnly(action: Action): boolean {
  if (action.name === "canMove") {
    action.payload.handler(false);
    return true;
  }
  return CHANGING_ACTIONS.has(action.name);
}

/**
 * What the timeline page does with what the user does on the timeline: one handler per action,
 * mostly passed on to the plan's controller.
 */
export class PlanAreaActions {
  private readonly handlers: Record<ActionName, Handler>;

  constructor(private readonly host: PlanAreaActionsHost) {
    const plan = () => host.controller();
    this.handlers = {
      selected: (_, event) => host.setSidePanel(event.data),
      // a click on an HP bar: not healed before its hit; with Ctrl, for everyone the hit reaches
      hpBarClick: (_, event: { id: string; multi: boolean }) => plan().overlays.clickHpBar(event.id, event.multi),
      clickGroup: (source, event) => {
        if (source === "player") {
          host.planArea.clearSelection();
          host.setSidePanel(event);
        }
      },
      clickEmpty: (source, event) => this.clickEmpty(source, event),
      doubleClickEmpty: (_, event) =>
        plan().items.notifyDoubleClick(event.item, event.group, new Date(event.time), boxPoint(event)),
      doubleClickItem: (_, event) => plan().items.notifyDoubleClick(event.item, event.group, new Date(event.time)),
      doubleClickGroup: (source, event) => {
        if (source !== "player") {
          return;
        }
        if (plan().items.isJobGroup(event.group)) {
          plan().view.toggleJobCollapsed(event.group);
        } else {
          plan().view.toggleCompactViewAbility(event.group);
        }
        host.savePresenter();
        setTimeout(() => host.planArea.refresh());
      },
      groupOrderSwap: (source, event) => {
        if (source === "player") {
          this.swapRows(event);
        }
      },
      timeChanged: (_, event) => {
        plan().downtimes.notifyTimeChanged(event.id, event.date);
        host.refreshSidePanel();
      },
      delete: (_, event) => plan().items.handleDelete(event),
      move: (_, event) => plan().items.notifyMove(event),
      keyMove: (_, event) => plan().items.moveSelection(event.delta, event.selection),
      undo: () => host.undo(),
      redo: () => host.redo(),
      visibleFrameTemplate: (source, event) => {
        if (source === "player") {
          const view = host.presenter.view;
          event.handler(
            visibleFrameTemplate(
              host.idgen,
              host.holders,
              host.colors(),
              {
                statusesAsRows: view.statusesAsRows,
                colorfulDurations: view.colorfulDurations,
                // a view kept by an older version has no value for the option: it is on then, as by default
                endMark: view.endedByHandMark !== false,
                endHandle: host.canChange(),
              },
              event.item
            )
          );
        }
      },
      // the end of a use's effect was dragged: it is ended by hand there, or runs its full time again
      useEnd: (_, event: { usageId: string; seconds: number | undefined }) => {
        plan().uses.setEndsAfter(event.usageId, event.seconds);
        host.refreshSidePanel();
      },
      canMove: (source, event) => {
        const canMove = plan().items.canMove(event.item, event.selection);
        if (canMove && source === "boss") {
          plan().items.moveBossAttack(event.item);
        }
        event.handler(canMove);
      },
      itemTooltip: (_, event) => event.handler(plan().items.tooltipOnItemUpdateTime(event.item)),
      // a click on a mark of the pull comparison selects the planned use it is for
      pullMarkClick: (_, event: { usageId: string }) => {
        if (host.holders.itemUsages.get(event.usageId)) {
          host.selectUse(event.usageId);
        }
      },
    };
  }

  handle(action: Action): void {
    this.handlers[action.name](action.source, action.payload);
  }

  /** On the phases' rows, a click shows the phases there; elsewhere it selects as usual. */
  private clickEmpty(source: EventSource, event: any): void {
    const downtimes = this.host.controller().downtimes.getDowntimesAtTime(event.time);
    const onPhases = source === "boss" || (source === "player" && this.host.presenter.view.showDowntimesInPartyArea);
    if (downtimes.length > 0 && onPhases) {
      event.items = downtimes.map((d) => d.id);
      this.host.planArea.clearSelection();
      this.host.setSidePanel(event);
    } else {
      this.host.planArea.updateSelection(source, event);
    }
  }

  /** A job's rows dragged onto another job's swap places; an ability row moves within its job. */
  private swapRows(event: any): void {
    const { holders, presenter } = this.host;
    const { from, to } = event;
    const fromJob = holders.jobs.get(from.id);
    if (fromJob) {
      const toJob = holders.jobs.get(to.id);
      if (!toJob) {
        return;
      }
      const ind = fromJob.index;
      fromJob.index = toJob.index;
      toJob.index = ind;

      event.handler(true);
      const rows = [...holders.abilities.getByParentId(fromJob.id), ...holders.abilities.getByParentId(toJob.id)];
      rows.forEach((ab) => ab.applyData({}));
      holders.abilities.update(rows);
      return;
    }

    const abFrom = holders.abilities.get(from.id);
    const abTo = holders.abilities.get(to.id);
    if (abTo && abFrom && abTo.job.id === abFrom.job.id) {
      const ind = abFrom.index;
      abFrom.index = abTo.index;
      abTo.index = ind;
      const jf = presenter.jobFilter(abTo.job.id);
      jf.abilityOrder ||= {};
      jf.abilityOrder[abTo.ability.name] = abTo.index - Math.trunc(abTo.index);
      jf.abilityOrder[abFrom.ability.name] = abFrom.index - Math.trunc(abFrom.index);
      this.host.savePresenter();
      event.handler(true);
    }
  }
}
