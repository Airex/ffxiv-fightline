import { KeyHandlerDirective } from "./keyHandler.directive";

// the real service imports every dialog of the app; the directive only reads one flag of it
jest.mock("../services/DialogService", () => ({ DialogService: class {} }));

describe("KeyHandlerDirective", () => {
  let directive: KeyHandlerDirective;
  let commands: string[];
  let dialogs: { isAnyDialogOpened: boolean };

  const key = (code: string, target: unknown = document.body, extra: object = {}) => ({
    code,
    key: code,
    target,
    ctrlKey: false,
    ...extra,
  });

  beforeEach(() => {
    jest.useFakeTimers();
    dialogs = { isAnyDialogOpened: false };
    directive = new KeyHandlerDirective(dialogs as any);
    commands = [];
    directive.command.subscribe((c) => commands.push(c.name));
  });

  afterEach(() => {
    directive.ngOnDestroy();
    jest.useRealTimers();
  });

  it("turns keys pressed on the page into commands", () => {
    directive.onKeyDown(key("Delete"));
    directive.onKeyUp(key("Delete"));
    directive.onKeyDown(key("ArrowLeft"));
    directive.onKeyUp(key("ArrowLeft"));
    directive.onKeyDown(key("KeyZ", document.body, { ctrlKey: true }));
    directive.onKeyUp(key("KeyZ"));

    expect(commands).toEqual(["delete", "keyMove", "undo"]);
  });

  it.each(["input", "textarea", "select"])(
    "leaves keys typed into a %s alone",
    (tag) => {
      const field = document.createElement(tag);

      directive.onKeyDown(key("Delete", field));
      directive.onKeyDown(key("ArrowLeft", field));
      directive.onKeyDown(key("KeyZ", field, { ctrlKey: true }));
      jest.advanceTimersByTime(5000);

      expect(commands).toEqual([]);
    }
  );

  it("leaves keys typed into an editable element alone", () => {
    directive.onKeyDown(key("Delete", { tagName: "DIV", isContentEditable: true }));

    expect(commands).toEqual([]);
  });

  describe("with the focus in a menu or a panel", () => {
    let button: HTMLElement;

    beforeEach(() => {
      const overlay = document.createElement("div");
      overlay.className = "cdk-overlay-container";
      button = document.createElement("button");
      overlay.appendChild(button);
      document.body.appendChild(overlay);
    });

    afterEach(() => {
      document.querySelector(".cdk-overlay-container")?.remove();
    });

    // the arrows that move between the jobs of Add Job also moved what was selected on the timeline
    it("leaves Delete and the arrows to it", () => {
      directive.onKeyDown(key("ArrowLeft", button));
      directive.onKeyDown(key("ArrowRight", button));
      directive.onKeyDown(key("Delete", button));
      jest.advanceTimersByTime(5000);

      expect(commands).toEqual([]);
    });

    it("still undoes and redoes", () => {
      directive.onKeyDown(key("KeyZ", button, { ctrlKey: true }));
      directive.onKeyUp(key("KeyZ"));
      directive.onKeyDown(key("KeyY", button, { ctrlKey: true }));
      directive.onKeyUp(key("KeyY"));

      expect(commands).toEqual(["undo", "redo"]);
    });
  });

  it("ignores keys while a dialog is open", () => {
    dialogs.isAnyDialogOpened = true;

    directive.onKeyDown(key("Delete"));

    expect(commands).toEqual([]);
  });

  it("repeats a held key twice a second, however many keydown events the browser sends", () => {
    directive.onKeyDown(key("ArrowRight"));
    // auto-repeat of the browser while the key is held
    directive.onKeyDown(key("ArrowRight"));
    directive.onKeyDown(key("ArrowRight"));
    expect(commands.length).toBe(3);

    jest.advanceTimersByTime(2000);

    // one timer: 4 more in 2 seconds, not 4 for each of the keydown events
    expect(commands.length).toBe(7);
  });

  it("stops repeating when the key is released", () => {
    directive.onKeyDown(key("ArrowRight"));
    directive.onKeyUp(key("ArrowRight"));

    jest.advanceTimersByTime(5000);

    expect(commands.length).toBe(1);
  });

  it("stops repeating when the window loses focus with the key held", () => {
    directive.onKeyDown(key("ArrowRight"));
    directive.onBlur();

    jest.advanceTimersByTime(5000);

    expect(commands.length).toBe(1);
  });
});
