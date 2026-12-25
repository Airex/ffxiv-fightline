import { Injector, NgZone } from "@angular/core";
import { ComponentPortal } from "@angular/cdk/portal";
import { SidepanelComponent } from "./sidepanel.component";
import { SingleAttackComponent } from "../singleAttack/singleAttack.component";
import { MultipleAttackComponent } from "../multipleAttack/multipleAttack.component";
import { WarningsComponent } from "../warnings/warnings.component";
import { AttackPaletteComponent } from "../attackPalette/attackPalette.component";
import { PlanNotesComponent } from "../planNotes/planNotes.component";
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

  describe("the plan's notes", () => {
    /** The view of the notes, with something typed: `answer` is what the user says when asked. */
    const typed = (answer: boolean) => {
      component.setSidePanel("notes");
      const text = { unsaved: true, leave: jest.fn(async () => answer) };
      params().keeps(text);
      return text;
    };
    const answered = async () => {
      await Promise.resolve();
      await Promise.resolve();
    };

    it("are shown by name, and closed as the others", () => {
      component.setSidePanel("notes");
      expect([shown(), component.kind, component.sideNavOpened]).toEqual([PlanNotesComponent, "component.sidepanel.kind.notes", true]);
      const next = jest.fn();
      params().refresh.subscribe(next);
      component.refresh();
      expect(next).toHaveBeenCalledTimes(1);
      expect(component.sideNavOpened).toBe(true);

      component.dismiss();
      expect(component.sideNavOpened).toBe(false);
    });

    it("stay when something typed is not saved and the user does not let it go", async () => {
      const text = typed(false);
      const closed = jest.fn();
      component.closed.subscribe(closed);
      component.dismiss();
      component.setSidePanel({ items: ["a"] });
      component.setSidePanel(null);
      component.setSidePanel("warnings");
      expect(component.setItems([plan.a] as never)).toBe(false);
      await answered();

      expect(text.leave).toHaveBeenCalledTimes(5);
      expect([shown(), component.sideNavOpened]).toEqual([PlanNotesComponent, true]);
      expect(closed).not.toHaveBeenCalled();
    });

    it("go once the user lets the text go", async () => {
      typed(true);
      component.setSidePanel({ items: ["a"] });
      expect(shown()).toBe(PlanNotesComponent);
      await answered();
      expect(shown()).toBe(SingleAttackComponent);

      const closed = jest.fn();
      component.closed.subscribe(closed);
      typed(true);
      component.dismiss();
      await answered();
      expect(component.sideNavOpened).toBe(false);
      expect(closed).toHaveBeenCalledTimes(1);
    });

    it("are not asked about by their own button, nor after they are gone", async () => {
      const text = typed(false);
      const portal = component.selectedPortal;
      component.setSidePanel("notes");
      expect(component.selectedPortal).toBe(portal);
      expect(text.leave).not.toHaveBeenCalled();

      text.unsaved = false;
      component.setSidePanel({ items: ["a"] });
      expect(shown()).toBe(SingleAttackComponent);
      text.unsaved = true;
      component.setSidePanel(null);
      expect(component.sideNavOpened).toBe(false);
      expect(text.leave).not.toHaveBeenCalled();
    });
  });

  // who can change the plan can change while the panel is open
  describe("when the plan becomes view-only, or can be changed again", () => {
    it("shows the same items again, for what may be done with them now", () => {
      component.setSidePanel({ items: ["a"] });
      expect(params().mode).toBe("default");
      const before = component.selectedPortal;

      component.mode = "view";

      expect(component.selectedPortal).not.toBe(before);
      expect(shown()).toBe(SingleAttackComponent);
      expect(params().mode).toBe("view");
      expect(params().items.map(i => i.id)).toEqual(["a"]);

      component.mode = "default";
      expect(params().mode).toBe("default");
    });

    it("shows the warnings again too, and keeps the view while the mode stays the same", () => {
      component.setSidePanel("warnings");
      component.mode = "view";
      expect(shown()).toBe(WarningsComponent);
      expect(params().mode).toBe("view");

      const portal = component.selectedPortal;
      component.mode = "view";
      expect(component.selectedPortal).toBe(portal);
    });

    it("stays closed when it was", () => {
      component.mode = "view";
      expect(component.sideNavOpened).toBe(false);
      component.setSidePanel({ items: ["a"] });
      expect(params().mode).toBe("view");
    });
  });

  describe("width", () => {
    it("is kept for the next visit", () => {
      component.width = 480;
      component.onResizeEnd();
      expect(create().width).toBe(480);
    });
  });

  // Tools → Attack palette: the palette is what the panel shows while nothing is selected
  describe("with a view for when nothing is selected", () => {
    let homeClosed: jest.Mock;
    let closed: jest.Mock;

    beforeEach(() => {
      homeClosed = jest.fn();
      closed = jest.fn();
      component.homeClosed.subscribe(homeClosed);
      component.closed.subscribe(closed);
      component.home = "palette";
    });

    it("opens with that view, and names it", () => {
      expect(component.sideNavOpened).toBe(true);
      expect(shown()).toBe(AttackPaletteComponent);
      expect(component.kind).toBe("component.sidepanel.kind.palette");
    });

    it("shows what is selected, and goes back to the view when nothing is", () => {
      component.setSidePanel({ items: ["a"] });
      expect(shown()).toBe(SingleAttackComponent);

      component.setSidePanel(null);

      expect(component.sideNavOpened).toBe(true);
      expect(shown()).toBe(AttackPaletteComponent);
    });

    it("goes back to the view when the close button is used on a selection, and lets the selection go", () => {
      component.setSidePanel({ items: ["a"] });

      component.dismiss();

      expect(closed).toHaveBeenCalledTimes(1);
      expect(homeClosed).not.toHaveBeenCalled();
      expect(shown()).toBe(AttackPaletteComponent);
    });

    it("closes, and says the view was closed, when the close button is used on the view itself", () => {
      component.dismiss();

      expect(component.sideNavOpened).toBe(false);
      expect(homeClosed).toHaveBeenCalledTimes(1);
      expect(closed).not.toHaveBeenCalled();
    });

    it("stays through Escape on the view, and closes a selection on Escape as before", () => {
      const escape = () => ({ key: "Escape", defaultPrevented: false, target: document.body, preventDefault: jest.fn() });

      const onHome = escape();
      component.onKeydown(onHome as unknown as KeyboardEvent);
      expect(onHome.preventDefault).not.toHaveBeenCalled();
      expect(component.sideNavOpened).toBe(true);

      component.setSidePanel({ items: ["a"] });
      const onSelection = escape();
      component.onKeydown(onSelection as unknown as KeyboardEvent);
      expect(onSelection.preventDefault).toHaveBeenCalled();
      expect(shown()).toBe(AttackPaletteComponent);
    });

    it("goes back to the view when the selected item is removed from the plan", () => {
      component.setSidePanel({ items: ["a"] });
      delete plan.a;

      component.refresh();

      expect(shown()).toBe(AttackPaletteComponent);
    });

    it("tells the view to read the plan again on a refresh", () => {
      const refreshed = jest.fn();
      params().refresh.subscribe(refreshed);

      component.refresh();

      expect(refreshed).toHaveBeenCalledTimes(1);
    });

    it("closes when the view is turned off, unless something is selected", () => {
      component.home = null;
      expect(component.sideNavOpened).toBe(false);

      component.home = "palette";
      component.setSidePanel({ items: ["a"] });
      component.home = null;
      expect(shown()).toBe(SingleAttackComponent);
      component.setSidePanel(null);
      expect(component.sideNavOpened).toBe(false);
    });
  });

  it("closes as before without a view for when nothing is selected", () => {
    component.setSidePanel({ items: ["a"] });

    component.setSidePanel(null);

    expect(component.sideNavOpened).toBe(false);
  });
});
