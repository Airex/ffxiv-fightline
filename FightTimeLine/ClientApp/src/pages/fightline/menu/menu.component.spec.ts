import { ElementRef } from "@angular/core";
import { MenuComponent } from "./menu.component";
import { MenuCommand, MenuItem } from "./menu.model";

describe("MenuComponent", () => {
  let commands: MenuCommand[];

  const create = (signedIn = true, showImport = true) => {
    const component = new MenuComponent();
    component.signedIn = signedIn;
    component.showImport = showImport;
    component.command.subscribe(c => commands.push(c));
    return component;
  };

  const item = (component: MenuComponent, id: string): MenuItem =>
    component.groups.flatMap(g => g.items).find(i => i.id === id)!;

  beforeEach(() => {
    commands = [];
  });

  it("lists the commands for the plan as it is when it opens", () => {
    const component = create(false, false);
    expect(component.groups).toEqual([]);

    component.onOpenChange(true);

    expect(component.open).toBe(true);
    expect(component.groups.map(g => g.id)).toEqual(["plan", "tables"]);
    expect(item(component, "save").hintKey).toBe("fightline.toolbar.menu.hint.saveSignedOut");
  });

  it("lists the commands of the table it is on", () => {
    const component = create();
    component.table = "defence";

    component.onOpenChange(true);

    expect(item(component, "openTimeline")).toBeDefined();
    expect(item(component, "tableView")).toBeUndefined();
    expect(item(component, "openTable").choices!.map(c => c.template)).not.toContain("defence");
  });

  it("says what the link of a plan set to Only editors lets others do", () => {
    const component = create();
    component.editorsOnly = true;

    component.onOpenChange(true);

    expect(item(component, "copyLink").hintKey).toBe("fightline.toolbar.menu.hint.copyLinkEditorsOnly");
  });

  it("offers nothing to publish on a published copy", () => {
    const component = create();
    component.onOpenChange(true);
    expect(item(component, "publish")).toBeDefined();

    component.published = true;
    component.onOpenChange(true);
    expect(item(component, "publish")).toBeUndefined();
  });

  it("does not ask the page for a command that cannot be used now", () => {
    const component = create();
    component.table = "defence";
    component.disabled = ["image"];
    component.onOpenChange(true);

    component.run(item(component, "image"));

    expect(commands).toEqual([]);
    expect(component.open).toBe(true);
  });

  it("follows a sign-in the next time it opens", () => {
    const component = create(false);
    component.onOpenChange(true);
    component.onOpenChange(false);

    component.signedIn = true;
    component.onOpenChange(true);

    expect(item(component, "save").hintKey).toBe("fightline.toolbar.menu.hint.save");
  });

  it("asks the page for the command and closes", () => {
    const component = create();
    component.onOpenChange(true);

    component.run(item(component, "save"));

    expect(commands).toEqual([{ id: "save" }]);
    expect(component.open).toBe(false);
  });

  // Export opens nothing: the focus would be left on the page when the panel goes
  it("gives the focus back to its button before it asks the page for the command", () => {
    const component = create();
    const button = document.createElement("button");
    const panel = document.createElement("div");
    const command = document.createElement("button");
    panel.appendChild(command);
    document.body.append(button, panel);
    component.trigger = new ElementRef(button);
    component.panel = new ElementRef(panel);
    component.onOpenChange(true);
    command.focus();
    let focusedWhenAsked: Element | null = null;
    component.command.subscribe(() => focusedWhenAsked = document.activeElement);

    component.run(item(component, "export"));
    // the popover reports the close it was told of
    component.onOpenChange(false);

    expect(focusedWhenAsked).toBe(button);
    expect(document.activeElement).toBe(button);
    button.remove();
    panel.remove();
  });

  it("asks the page for the table that is chosen", () => {
    const component = create();
    component.onOpenChange(true);
    const openTable = item(component, "openTable");

    component.openTable(openTable.choices![2]);

    expect(commands).toEqual([{ id: "openTable", template: "mitigations" }]);
    expect(component.open).toBe(false);
  });

  // the row that offers the tables is not a command of its own
  it("does nothing for Open as Table without a table", () => {
    const component = create();
    component.onOpenChange(true);

    component.run(item(component, "openTable"));

    expect(commands).toEqual([]);
    expect(component.open).toBe(true);
  });

  it("moves between its commands with the arrow keys", () => {
    const component = create();
    component.onOpenChange(true);
    const panel = document.createElement("div");
    const first = document.createElement("button");
    const second = document.createElement("button");
    [first, second].forEach(b => { b.setAttribute("data-command", ""); panel.appendChild(b); });
    document.body.appendChild(panel);
    component.panel = new ElementRef(panel);

    component.onKey({ key: "ArrowDown", preventDefault: jest.fn() } as unknown as KeyboardEvent);
    component.onKey({ key: "ArrowDown", preventDefault: jest.fn() } as unknown as KeyboardEvent);

    expect(document.activeElement).toBe(second);
    panel.remove();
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
    const command = document.createElement("button");
    panel.appendChild(command);
    document.body.append(button, panel);
    component.trigger = new ElementRef(button);
    component.panel = new ElementRef(panel);
    component.onOpenChange(true);
    command.focus();

    component.onOpenChange(false);

    expect(document.activeElement).toBe(button);
    button.remove();
    panel.remove();
  });

  // a click on the timeline closes the menu: the keys that follow are for the timeline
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

  it("does nothing on Escape while it is closed", () => {
    const component = create();

    component.onEscape();

    expect(component.open).toBe(false);
  });
});
