import { moveInList, nextIndex } from "./panel-keys";

describe("moving through the commands of a panel", () => {
  it("goes down and up, and stops at the ends", () => {
    expect(nextIndex(3, 0, "ArrowDown")).toBe(1);
    expect(nextIndex(3, 2, "ArrowDown")).toBeNull();
    expect(nextIndex(3, 2, "ArrowUp")).toBe(1);
    expect(nextIndex(3, 0, "ArrowUp")).toBeNull();
  });

  it("starts at the first command going down and at the last going up", () => {
    expect(nextIndex(3, -1, "ArrowDown")).toBe(0);
    expect(nextIndex(3, -1, "ArrowUp")).toBe(2);
  });

  it("goes to the first and the last with Home and End", () => {
    expect(nextIndex(3, 1, "Home")).toBe(0);
    expect(nextIndex(3, 1, "End")).toBe(2);
    expect(nextIndex(3, 0, "Home")).toBeNull();
    expect(nextIndex(3, 2, "End")).toBeNull();
  });

  it("leaves other keys and an empty list alone", () => {
    expect(nextIndex(3, 1, "Enter")).toBeNull();
    expect(nextIndex(3, 1, "ArrowRight")).toBeNull();
    expect(nextIndex(0, -1, "ArrowDown")).toBeNull();
  });
});

describe("the keys of a panel of commands", () => {
  let panel: HTMLElement;
  const key = (name: string, extra: Partial<KeyboardEvent> = {}) =>
    ({ key: name, preventDefault: jest.fn(), ...extra } as unknown as KeyboardEvent);
  const focused = () => (document.activeElement as HTMLElement).innerText;

  beforeEach(() => {
    panel = document.createElement("div");
    ["one", "two", "three"].forEach(name => {
      const button = document.createElement("button");
      button.setAttribute("data-command", "");
      button.innerText = name;
      panel.appendChild(button);
    });
    // something that is not a command
    panel.appendChild(document.createElement("button"));
    document.body.appendChild(panel);
  });

  afterEach(() => {
    panel.remove();
  });

  it("moves the focus between the commands only", () => {
    moveInList(panel, key("ArrowDown"));
    expect(focused()).toBe("one");

    moveInList(panel, key("End"));
    expect(focused()).toBe("three");

    moveInList(panel, key("ArrowUp"));
    expect(focused()).toBe("two");
  });

  // otherwise the arrow would scroll the panel
  it("takes its keys from the page, also at an end of the list", () => {
    moveInList(panel, key("End"));

    const event = key("ArrowDown");
    moveInList(panel, event);

    expect(focused()).toBe("three");
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("leaves other keys, shortcuts and a panel that is not drawn alone", () => {
    const enter = key("Enter");
    moveInList(panel, enter);
    expect(enter.preventDefault).not.toHaveBeenCalled();

    const shortcut = key("ArrowDown", { ctrlKey: true });
    moveInList(panel, shortcut);
    expect(shortcut.preventDefault).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);

    expect(() => moveInList(undefined, key("ArrowDown"))).not.toThrow();
  });
});
