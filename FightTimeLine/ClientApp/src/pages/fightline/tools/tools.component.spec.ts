import { ElementRef } from "@angular/core";
import { ITool, ToolsManager } from "../../../core/ToolsManager";
import { ToolsComponent } from "./tools.component";

describe("ToolsComponent", () => {
  let manager: ToolsManager;
  let phases: ITool & { state: string };
  let copyPaste: ITool & { state: string; count: number };
  let calls: string[];

  const tool = <T extends object>(name: string, extra: T): ITool & T => ({
    name,
    handleAction: () => false,
    activate: () => { calls.push(name + " on"); },
    deactivate: () => { calls.push(name + " off"); },
    refresh: () => undefined,
    ...extra,
  });

  const create = () => {
    const component = new ToolsComponent();
    component.manager = manager;
    return component;
  };

  const escape = (target: unknown = document.body, defaultPrevented = false) =>
    ({ key: "Escape", target, defaultPrevented } as unknown as KeyboardEvent);

  beforeEach(() => {
    calls = [];
    phases = tool("Phases", { state: "start" });
    copyPaste = tool("Copy & Paste", { state: "empty", count: 0 });
    manager = new ToolsManager();
    manager.register(phases);
    manager.register(copyPaste);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  describe("the list of tools", () => {
    it("is made when the panel opens, with what each tool has to work with then", () => {
      const component = create();
      component.onOpenChange(true);
      expect(component.rows.map(r => [r.name, r.idle])).toEqual([["Phases", false], ["Copy & Paste", true]]);

      component.onOpenChange(false);
      copyPaste.state = "ready";
      copyPaste.count = 2;
      component.onOpenChange(true);

      expect(component.rows[1]).toMatchObject({ idle: false, count: 2 });
    });

    it("turns the chosen tool on and closes", () => {
      const component = create();
      component.onOpenChange(true);

      component.use(component.rows[0]);

      expect(manager.active).toBe("Phases");
      expect(component.open).toBe(false);
      expect(component.active).toMatchObject({ name: "Phases", stepKey: "fightline.toolbar.tools.phases.start" });
    });

    it("asks the page for auto-plan, closes, and turns no tool on", () => {
      const component = create();
      const asked = jest.fn();
      component.autoPlan.subscribe(asked);
      const palette = jest.fn();
      component.palette.subscribe(palette);
      component.open = true;
      component.togglePalette();
      expect(palette).toHaveBeenCalledTimes(1);
      expect(component.open).toBe(false);
      component.onOpenChange(true);

      component.openAutoPlan();

      expect(asked).toHaveBeenCalledTimes(1);
      expect(component.open).toBe(false);
      expect(manager.active).toBeNull();
    });

    // the row and the Tools button go with the panel
    it("gives the focus to Done once it is drawn", () => {
      jest.useFakeTimers();
      try {
        const component = create();
        component.onOpenChange(true);
        jest.runAllTimers();
        const done = document.createElement("button");
        document.body.appendChild(done);

        component.use(component.rows[0]);
        component.done = new ElementRef(done);
        jest.runAllTimers();

        expect(document.activeElement).toBe(done);
      } finally {
        jest.useRealTimers();
      }
    });

    it("leaves the focus where it is when the page turns a tool on", () => {
      jest.useFakeTimers();
      try {
        const component = create();
        const copy = document.createElement("button");
        const done = document.createElement("button");
        document.body.append(copy, done);
        copy.focus();
        copyPaste.state = "ready";

        manager.setActive("Copy & Paste");
        component.done = new ElementRef(done);
        jest.runAllTimers();

        expect(document.activeElement).toBe(copy);
      } finally {
        jest.useRealTimers();
      }
    });

    it("does not turn on a tool that has nothing to work with", () => {
      const component = create();
      component.onOpenChange(true);

      component.use(component.rows[1]);

      expect(manager.active).toBeNull();
      expect(component.open).toBe(true);
    });
  });

  describe("a tool that is on", () => {
    it("says what it waits for now", () => {
      const component = create();
      manager.setActive("Phases");
      expect(component.active!.stepKey).toBe("fightline.toolbar.tools.phases.start");

      phases.state = "end";

      expect(component.active!.stepKey).toBe("fightline.toolbar.tools.phases.end");
    });

    // Copy in the side panel turns the tool on without the panel
    it("is shown when the page turned it on", () => {
      const component = create();
      copyPaste.state = "ready";
      copyPaste.count = 3;

      manager.setActive("Copy & Paste");

      expect(component.active).toMatchObject({ name: "Copy & Paste", count: 3, stepKey: "fightline.toolbar.tools.copyPaste.ready" });
    });

    it("is turned off by Done", () => {
      const component = create();
      manager.setActive("Phases");

      component.finish();

      expect(manager.active).toBeNull();
      expect(component.active).toBeNull();
      expect(calls).toEqual(["Phases on", "Phases off"]);
    });

    it("is turned off by Escape on the page", () => {
      const component = create();
      manager.setActive("Phases");

      component.onEscape(escape());

      expect(manager.active).toBeNull();
    });

    // Done goes with the tool: the focus would be lost
    it("is turned off by Escape on Done, which gives the focus to the Tools button", () => {
      jest.useFakeTimers();
      try {
        const component = create();
        manager.setActive("Phases");
        const toolOn = document.createElement("span");
        const done = document.createElement("button");
        toolOn.appendChild(done);
        const button = document.createElement("button");
        document.body.append(toolOn, button);
        component.toolOn = new ElementRef(toolOn);
        component.trigger = new ElementRef(button);
        done.focus();

        component.onEscape(escape(done));
        jest.runAllTimers();

        expect(manager.active).toBeNull();
        expect(document.activeElement).toBe(button);
      } finally {
        jest.useRealTimers();
      }
    });

    it("leaves the focus where it is when Escape on the page turns the tool off", () => {
      jest.useFakeTimers();
      try {
        const component = create();
        manager.setActive("Phases");
        const button = document.createElement("button");
        document.body.appendChild(button);
        component.trigger = new ElementRef(button);

        component.onEscape(escape());
        jest.runAllTimers();

        expect(manager.active).toBeNull();
        expect(document.activeElement).toBe(document.body);
      } finally {
        jest.useRealTimers();
      }
    });

    it("stays on when Escape is for a field that is typed in", () => {
      const component = create();
      manager.setActive("Phases");

      component.onEscape(escape(document.createElement("input")));
      component.onEscape(escape(document.createElement("textarea")));

      expect(manager.active).toBe("Phases");
    });

    // Escape closes those first
    it("stays on when Escape is for a dialog, a menu or another panel", () => {
      const component = create();
      manager.setActive("Phases");

      const overlay = document.createElement("div");
      overlay.className = "cdk-overlay-container";
      const inMenu = document.createElement("button");
      overlay.appendChild(inMenu);
      document.body.appendChild(overlay);
      component.onEscape(escape(inMenu));
      expect(manager.active).toBe("Phases");
      overlay.remove();

      for (const className of ["ant-modal-wrap", "tp-panel"]) {
        const open = document.createElement("div");
        open.className = className;
        document.body.appendChild(open);
        component.onEscape(escape());
        expect(manager.active).toBe("Phases");
        open.remove();
      }

      component.onEscape(escape(document.body, true));
      expect(manager.active).toBe("Phases");

      component.onEscape(escape());
      expect(manager.active).toBeNull();
    });
  });

  describe("the panel", () => {
    it("closes on Escape before a tool is left, and gives the focus back to its button", () => {
      const component = create();
      const button = document.createElement("button");
      document.body.appendChild(button);
      component.trigger = new ElementRef(button);
      component.onOpenChange(true);

      component.onEscape(escape());

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(button);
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

      expect(document.activeElement).toBe(button);
    });

    it("does not take the focus when a click on the page closes it", () => {
      const component = create();
      const button = document.createElement("button");
      document.body.appendChild(button);
      component.trigger = new ElementRef(button);
      component.onOpenChange(true);

      component.onOpenChange(false);

      expect(component.open).toBe(false);
      expect(document.activeElement).toBe(document.body);
    });

    it("does nothing on Escape with no panel open and no tool on", () => {
      const component = create();

      component.onEscape(escape());

      expect(component.open).toBe(false);
      expect(manager.active).toBeNull();
    });
  });
});
