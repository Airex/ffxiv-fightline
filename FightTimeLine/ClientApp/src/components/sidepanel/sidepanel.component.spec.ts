import { Injector, NgZone } from "@angular/core";
import { ComponentPortal } from "@angular/cdk/portal";
import { SidepanelComponent } from "./sidepanel.component";
import { SingleAttackComponent } from "../singleAttack/singleAttack.component";
import { MultipleAttackComponent } from "../multipleAttack/multipleAttack.component";
import { WarningsComponent } from "../warnings/warnings.component";
import { SIDEPANEL_DATA, SidepanelParams } from "./ISidePanelComponent";

type Item = { id: string; sidePanelComponentName?: string; version?: number };

describe("SidepanelComponent", () => {
  let plan: Record<string, Item>;
  let component: SidepanelComponent;

  const holder = (kind: string) => ({
    getByIds: (ids: string[]) => ids.map(id => plan[id]).filter(i => i && (i.sidePanelComponentName ?? "stance") === kind),
  });

  const attack = (id: string, version = 1): Item => ({ id, sidePanelComponentName: "bossAbility", version });

  const create = () => {
    const visStorage = {
      holders: {
        bossAttacks: holder("bossAbility"),
        itemUsages: holder("ability"),
        stances: holder("stance"),
        jobs: holder("job"),
        abilities: holder("jobAbility"),
        bossDownTime: holder("downtime"),
        warnings: [{ id: "w" }],
      },
    };
    const zone = { run: (fn: () => void) => fn() } as unknown as NgZone;
    return new SidepanelComponent(visStorage as never, Injector.create({ providers: [] }), zone);
  };

  const shown = () => (component.selectedPortal as ComponentPortal<unknown>)?.component;
  const params = () =>
    (component.selectedPortal as ComponentPortal<unknown>).injector!.get(SIDEPANEL_DATA) as SidepanelParams;

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    plan = { a: attack("a"), b: attack("b"), u: { id: "u", sidePanelComponentName: "ability" }, s: { id: "s" } };
    component = create();
  });

  afterEach(() => {
    component.ngOnDestroy();
    jest.useRealTimers();
  });

  describe("what it shows", () => {
    it("opens with the view for one attack or for several", () => {
      component.setSidePanel({ items: ["a"] });
      expect(component.sideNavOpened).toBe(true);
      expect(shown()).toBe(SingleAttackComponent);
      expect(component.kind).toBe("component.sidepanel.kind.attack");

      component.setSidePanel({ items: ["a", "b"] });
      expect(shown()).toBe(MultipleAttackComponent);
      expect(component.count).toBe(2);
    });

    it("keeps the view when the same items come in another order", () => {
      component.setSidePanel({ items: ["a", "b"] });
      const portal = component.selectedPortal;
      component.setSidePanel({ items: ["b", "a"] });
      expect(component.selectedPortal).toBe(portal);
    });

    it("leaves out what the view cannot show with the others", () => {
      component.setSidePanel({ items: ["a", "u"] });
      expect(shown()).toBe(SingleAttackComponent);
      expect(component.items.map(i => (i as Item).id)).toEqual(["a"]);
    });

    it("closes for a stance, which has no view, instead of showing what it showed before", () => {
      component.setSidePanel({ items: ["a"] });
      component.setSidePanel({ items: ["s"] });
      expect(component.sideNavOpened).toBe(false);
    });

    it("shows the warnings by name, and counts them", () => {
      component.setSidePanel("warnings");
      expect(shown()).toBe(WarningsComponent);
      expect(component.count).toBe(1);
    });

    it("closes when nothing is selected", () => {
      component.setSidePanel({ items: ["a"] });
      component.setSidePanel(null);
      expect(component.sideNavOpened).toBe(false);
      jest.advanceTimersByTime(300);
      expect(component.selectedPortal).toBeUndefined();
    });
  });

  describe("refresh", () => {
    it("closes when the plan no longer has what is shown", () => {
      component.setSidePanel({ items: ["a"] });
      delete plan.a;
      component.refresh();
      expect(component.sideNavOpened).toBe(false);
    });

    it("drops what the plan no longer has and keeps the rest", () => {
      component.setSidePanel({ items: ["a", "b"] });
      delete plan.b;
      component.refresh();
      expect(component.sideNavOpened).toBe(true);
      expect(shown()).toBe(SingleAttackComponent);
    });

    it("gives the view the items as the plan has them after an undo", () => {
      component.setSidePanel({ items: ["a"] });
      const data = params();
      const next = jest.fn();
      data.refresh.subscribe(next);
      plan.a = attack("a", 2);
      component.refresh();
      expect(data.items[0]).toBe(plan.a);
      expect(next).toHaveBeenCalled();
    });

    it("does nothing while closed", () => {
      const next = jest.fn();
      component.refresher.subscribe(next);
      component.refresh();
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe("closing", () => {
    it("lets the page know when it is closed by hand", () => {
      const closed = jest.fn();
      component.closed.subscribe(closed);
      component.setSidePanel({ items: ["a"] });
      component.dismiss();
      expect(component.sideNavOpened).toBe(false);
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it("closes on Escape, but not while typing", () => {
      component.setSidePanel({ items: ["a"] });
      const input = document.createElement("input");
      const typing = { key: "Escape", target: input, defaultPrevented: false, preventDefault: jest.fn() };
      component.onKeydown(typing as never);
      expect(component.sideNavOpened).toBe(true);

      const escape = { key: "Escape", target: document.body, defaultPrevented: false, preventDefault: jest.fn() };
      component.onKeydown(escape as never);
      expect(component.sideNavOpened).toBe(false);
      expect(escape.preventDefault).toHaveBeenCalled();
    });
  });

  describe("width", () => {
    it("is kept for the next visit", () => {
      component.width = 480;
      component.onResizeEnd();
      expect(create().width).toBe(480);
    });
  });
});
