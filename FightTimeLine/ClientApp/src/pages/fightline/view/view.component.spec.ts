import { ElementRef } from "@angular/core";
import { defaultView, IView } from "../../../core/Models";
import { PresenterManager } from "../../../core/PresentationManager";
import { LocalStorageService } from "../../../services/LocalStorageService";
import { VisStorageService } from "../../../services/VisStorageService";
import { ViewComponent } from "./view.component";

describe("ViewComponent", () => {
  let presenter: PresenterManager;
  let emitted: IView[];

  const create = () => {
    const component = new ViewComponent({ presenter } as unknown as VisStorageService);
    component.changed.subscribe(view => emitted.push(view));
    return component;
  };

  beforeEach(() => {
    localStorage.clear();
    presenter = new PresenterManager(new LocalStorageService());
    emitted = [];
  });

  it("lists every view option", () => {
    const keys = create().groups.flatMap(g => g.options.map(o => o.key));

    expect(keys.sort()).toEqual(Object.keys(defaultView()).sort());
  });

  it("switches an option on and off, and gives the page the view", () => {
    const component = create();

    component.toggle("buffmap");
    expect(presenter.view.buffmap).toBe(true);
    expect(emitted[0]).toBe(presenter.view);

    component.toggle("buffmap");
    expect(presenter.view.buffmap).toBe(false);
    expect(emitted).toHaveLength(2);
  });

  it("switches Party at the top on and off", () => {
    const component = create();

    component.toggle("partyAtTop");
    expect(presenter.view.partyAtTop).toBe(true);

    component.toggle("partyAtTop");
    expect(presenter.view.partyAtTop).toBe(false);
    expect(emitted).toHaveLength(2);
  });

  it("chooses what the dot of a boss attack shows, damage type first", () => {
    const component = create();
    expect(component.valueOf("attackColorBy")).toBe("damageType");

    component.choose("attackColorBy", "hitPattern");
    expect(presenter.view.attackColorBy).toBe("hitPattern");
    expect(emitted).toHaveLength(1);

    // choosing what is chosen changes nothing
    component.choose("attackColorBy", "hitPattern");
    expect(emitted).toHaveLength(1);
  });

  it("gives a view kept by an older version the default choice", () => {
    const component = create();
    const { attackColorBy: _, ...old } = defaultView();
    presenter.view = old as IView;

    expect(component.valueOf("attackColorBy")).toBe("damageType");
  });

  it("moves between the values of a choice with the arrow keys", () => {
    const component = create();
    const option = component.groups.flatMap(g => g.options).find(o => o.key === "attackColorBy")!;
    const group = document.createElement("div");
    const buttons = [0, 1, 2].map(() => group.appendChild(Object.assign(document.createElement("button"), { role: "radio" })));
    buttons.forEach(b => b.setAttribute("role", "radio"));
    const event = new KeyboardEvent("keydown", { key: "ArrowLeft", cancelable: true });
    Object.defineProperty(event, "currentTarget", { value: buttons[0] });

    component.onChoiceKey(event, option, 0);

    expect(presenter.view.attackColorBy).toBe("none");
    expect(event.defaultPrevented).toBe(true);
  });

  // a preset or the settings may hold the view that was there
  it("leaves the view it started from as it was", () => {
    const component = create();
    const before = presenter.view;

    component.toggle("compactView");

    expect(before.compactView).toBe(false);
    expect(component.view.compactView).toBe(true);
  });

  it("follows the view a preset brings", () => {
    const component = create();

    presenter.view = { ...defaultView(), statusesAsRows: true };

    expect(component.view.statusesAsRows).toBe(true);
  });

  it("closes on Escape, and gives the focus back to its button", () => {
    const component = create();
    const button = document.createElement("button");
    document.body.appendChild(button);
    component.trigger = new ElementRef(button);
    component.onOpenChange(true);

    component.onEscape();

    expect(component.open).toBe(false);
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it("gives the focus back to its button when it closes with the focus in it", () => {
    const component = create();
    const button = document.createElement("button");
    const panel = document.createElement("div");
    const row = document.createElement("button");
    panel.appendChild(row);
    document.body.append(button, panel);
    component.trigger = new ElementRef(button);
    component.panel = new ElementRef(panel);
    component.onOpenChange(true);
    row.focus();

    component.onOpenChange(false);

    expect(component.open).toBe(false);
    expect(document.activeElement).toBe(button);
    button.remove();
    panel.remove();
  });

  // a click on the timeline closes the panel: the keys that follow are for the timeline
  it("does not take the focus when a click on the page closes it", () => {
    const component = create();
    const button = document.createElement("button");
    document.body.appendChild(button);
    component.trigger = new ElementRef(button);
    component.onOpenChange(true);

    component.onOpenChange(false);

    expect(component.open).toBe(false);
    expect(document.activeElement).toBe(document.body);
    button.remove();
  });

  it("leaves the focus where a click outside the panel put it", () => {
    const component = create();
    const button = document.createElement("button");
    const elsewhere = document.createElement("input");
    document.body.append(button, elsewhere);
    component.trigger = new ElementRef(button);
    component.onOpenChange(true);
    elsewhere.focus();

    component.onOpenChange(false);

    expect(component.open).toBe(false);
    expect(document.activeElement).toBe(elsewhere);
    button.remove();
    elsewhere.remove();
  });

  it("does nothing on Escape while it is closed", () => {
    const component = create();

    component.onEscape();

    expect(component.open).toBe(false);
  });
});
