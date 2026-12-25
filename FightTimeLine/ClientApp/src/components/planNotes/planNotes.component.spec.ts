import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of, Subject } from "rxjs";
import { PLAN_NOTE_MAX } from "../../core/PlanNotes";
import { DialogService } from "../../services/DialogService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { PlanNotesService } from "../../services/PlanNotesService";
import { VisStorageService } from "../../services/VisStorageService";
import { boss, play } from "../../tests/testFunctions";
import { SIDEPANEL_DATA, SidePanelMode } from "../sidepanel/ISidePanelComponent";
import { NotesButtonComponent } from "./notesButton.component";
import { PlanNotesComponent } from "./planNotes.component";
import { PlanNotesTextComponent } from "./planNotesText.component";

let plan: ReturnType<typeof play>;
let notes: PlanNotesService;
let refresh: Subject<void>;
let confirm: jest.Mock;

const configure = (mode: SidePanelMode = "default", keeps?: jest.Mock) => {
  const dispatcher = new DispatcherService<DispatcherPayloads>();
  dispatcher.on("planNote").subscribe((text) => plan.controller.setPlanNote(text));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PlanNotesComponent, NotesButtonComponent, PlanNotesTextComponent, FormsModule],
    providers: [
      provideTranslateService(),
      provideNoopAnimations(),
      { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
      { provide: DialogService, useValue: { confirm } },
      { provide: "DispatcherPayloads", useValue: dispatcher },
      { provide: VisStorageService, useValue: { holders: plan.holders } },
      { provide: SIDEPANEL_DATA, useValue: { items: [], mode, refresh, keeps } },
    ],
  });
  notes = TestBed.inject(PlanNotesService);
  notes.planId = () => "p1";
  notes.canChange = () => true;
};

/** Draws again until what loads on demand (the Markdown library) is there. */
const settle = async (fixture: ComponentFixture<unknown>) => {
  for (let i = 0; i < 3; i++) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};
const root = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("lang", "en");
  confirm = jest.fn(() => Promise.resolve(true));
  refresh = new Subject();
  plan = play(boss("0:10", "Hit"));
  configure();
});
afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

describe("the notes in the side panel", () => {
  let fixture: ComponentFixture<PlanNotesComponent>;
  const open = async (mode?: SidePanelMode) => {
    if (mode) {
      configure(mode);
    }
    fixture = TestBed.createComponent(PlanNotesComponent);
    await settle(fixture);
  };
  const button = (name: string) => root(fixture).querySelector<HTMLButtonElement>(".notes-" + name);
  const field = () => root(fixture).querySelector<HTMLTextAreaElement>("textarea");
  const click = async (name: string) => {
    button(name).click();
    await settle(fixture);
  };
  const type = async (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event("input"));
    await settle(fixture);
  };
  const drawn = () => root(fixture).querySelector(".notes-text")?.innerHTML;

  it("are drawn, and can be edited by who may change the plan", async () => {
    plan.controller.setPlanNote("# Strategy\n\n**LB3**");
    await open();
    expect(drawn()).toContain("<h2>Strategy</h2>");
    expect(drawn()).toContain("<strong>LB3</strong>");
    expect(button("edit")).not.toBeNull();
    expect(field()).toBeNull();
  });

  it("count as read once they are shown", async () => {
    plan.controller.setPlanNote("One");
    expect(notes.isRead("One")).toBe(false);
    await open();
    expect(notes.isRead("One")).toBe(true);
  });

  it("invite who may change the plan to write them, and say to a reader that there are none", async () => {
    await open();
    expect(root(fixture).textContent).toContain("notes.empty");
    expect(button("write")).not.toBeNull();

    await open("view");
    expect(root(fixture).textContent).toContain("notes.none");
    expect(root(fixture).querySelectorAll("button")).toHaveLength(0);
  });

  it("are only read on a view-only plan, and where the page changes nothing", async () => {
    plan.controller.setPlanNote("One");
    await open("view");
    expect(drawn()).toContain("One");
    expect(button("edit")).toBeNull();

    // a phone: the panel has the mode of the page there
    for (const mode of ["default", "table"] as const) {
      configure(mode);
      notes.canChange = () => false;
      await open();
      expect(button("edit")).toBeNull();
    }
    await open("table");
    expect(button("edit")).not.toBeNull();
  });

  it("are saved as typed, in one step, and read on this device from then on", async () => {
    await open();
    await click("write");
    await type("  - LB3\n");
    expect(root(fixture).textContent).toContain("component.singleAbility.unsaved");
    await click("save");

    expect(plan.holders.note).toBe("  - LB3\n");
    expect(field()).toBeNull();
    expect(drawn()).toContain("LB3");
    expect(notes.isRead("  - LB3\n")).toBe(true);
    plan.controller.history.undo();
    expect(plan.holders.note).toBe("");
  });

  it("stay as they are on Cancel, and are no step when they are saved unchanged", async () => {
    plan.controller.setPlanNote("One");
    const executed = jest.fn();
    plan.controller.history.commandExecuted.subscribe(executed);
    await open();
    await click("edit");
    expect(field().value).toBe("One");
    await type("Two");
    await click("cancel");
    expect(drawn()).toContain("One");
    expect(notes.draft).toBeNull();

    await click("edit");
    await click("save");
    expect(executed).not.toHaveBeenCalled();
    expect(field()).toBeNull();
  });

  it("are removed by saving an empty text", async () => {
    plan.controller.setPlanNote("One");
    await open();
    await click("edit");
    await type(" \n ");
    await click("save");
    expect(plan.holders.note).toBe("");
    expect(button("write")).not.toBeNull();
  });

  it("count their characters and take at most 10,000", async () => {
    await open();
    await click("write");
    await type("a".repeat(1234));
    const count = () => root(fixture).querySelector(".notes-count");
    expect(count().textContent).toBe("1,234 / 10,000");
    expect(count().classList).not.toContain("full");
    expect(field().maxLength).toBe(PLAN_NOTE_MAX);

    await type("a".repeat(PLAN_NOTE_MAX + 1));
    expect(count().textContent).toBe("10,000 / 10,000");
    expect(count().classList).toContain("full");
    await click("save");
    expect(plan.holders.note).toHaveLength(PLAN_NOTE_MAX);
  });

  it("are shown as they will look with Preview, and go on being written after", async () => {
    await open();
    await click("write");
    await type("**LB3**");
    expect(drawn()).toBeUndefined();

    root(fixture).querySelector<HTMLButtonElement>("nz-switch button").click();
    await settle(fixture);
    expect(drawn()).toContain("<strong>LB3</strong>");
    expect(field().style.display).toBe("none");

    root(fixture).querySelector<HTMLButtonElement>("nz-switch button").click();
    await settle(fixture);
    expect([field().style.display, field().value, drawn()]).toEqual(["", "**LB3**", undefined]);
  });

  it("show what somebody else saved at once while they are read, and count as read", async () => {
    plan.controller.setPlanNote("One");
    await open();
    plan.controller.history.applyRemote({ name: "setPlanNote", params: { prev: "One", value: "Theirs" } });
    refresh.next();
    await settle(fixture);
    expect(drawn()).toContain("Theirs");
    expect(notes.isRead("Theirs")).toBe(true);
  });

  it("keep the text being written when somebody else saves, and say so: Cancel shows theirs", async () => {
    plan.controller.setPlanNote("One");
    await open();
    await click("edit");
    await type("Mine");
    const said = () => root(fixture).textContent.includes("notes.changedMeanwhile");
    expect(said()).toBe(false);

    plan.controller.history.applyRemote({ name: "setPlanNote", params: { prev: "One", value: "Theirs" } });
    refresh.next();
    await settle(fixture);
    expect([said(), field().value, notes.isRead("Theirs")]).toEqual([true, "Mine", false]);

    await click("cancel");
    expect(drawn()).toContain("Theirs");
    expect(notes.isRead("Theirs")).toBe(true);
  });

  it("replace what somebody else saved on Save", async () => {
    plan.controller.setPlanNote("One");
    await open();
    await click("edit");
    await type("Mine");
    plan.controller.history.applyRemote({ name: "setPlanNote", params: { prev: "One", value: "Theirs" } });
    await click("save");
    expect(plan.holders.note).toBe("Mine");
    plan.controller.history.undo();
    expect(plan.holders.note).toBe("Theirs");
  });

  it("are not lost when the plan does not take them any more", async () => {
    await open();
    await click("write");
    await type("Mine");
    plan.controller.history.viewOnly = true;
    await click("save");
    expect(plan.holders.note).toBe("");
    expect(notes.draft.text).toBe("Mine");
  });

  it("tell the panel of the text it has to ask about", async () => {
    const keeps = jest.fn();
    configure("default", keeps);
    await open();
    expect(keeps).toHaveBeenCalledWith(notes);
  });
});

describe("the text of the notes", () => {
  const draw = async (text: string) => {
    const fixture = TestBed.createComponent(PlanNotesTextComponent);
    fixture.componentRef.setInput("text", text);
    await settle(fixture);
    return fixture;
  };
  const clipboard = (writeText: jest.Mock) => Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  afterEach(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));

  it("has a Copy button on each code block, which copies it as typed and says so for a moment", async () => {
    const writeText = jest.fn(() => Promise.resolve());
    clipboard(writeText);
    const fixture = await draw("```\n/p <se.1>\n  stack\n```\n\ntext `code`\n\n```\ntwo\n```");
    const buttons = [...root(fixture).querySelectorAll<HTMLButtonElement>(".notes-code > .notes-copy")];
    expect(buttons.map((b) => b.textContent)).toEqual(["notes.copy", "notes.copy"]);

    jest.useFakeTimers();
    try {
      buttons[0].click();
      await jest.advanceTimersByTimeAsync(0);
      expect(writeText).toHaveBeenCalledWith("/p <se.1>\n  stack");
      expect(buttons.map((b) => b.textContent)).toEqual(["notes.copied", "notes.copy"]);
      await jest.advanceTimersByTimeAsync(1500);
      expect(buttons[0].textContent).toBe("notes.copy");
    } finally {
      jest.useRealTimers();
    }
  });

  it("says when the browser does not let it copy", async () => {
    clipboard(jest.fn(() => {
      throw new Error("denied");
    }));
    const fixture = await draw("```\none\n```");
    const button = root(fixture).querySelector<HTMLButtonElement>(".notes-copy");
    button.click();
    await settle(fixture);
    expect(button.textContent).toBe("notes.copyFailed");
  });

  it("is drawn again when it changes, with its buttons", async () => {
    const fixture = await draw("```\none\n```");
    fixture.componentRef.setInput("text", "```\ntwo\n```\n\n```\nthree\n```");
    await settle(fixture);
    expect(root(fixture).querySelectorAll(".notes-copy")).toHaveLength(2);
    expect(root(fixture).textContent).not.toContain("one");
  });

  it("puts nothing harmful into the page", async () => {
    const fixture = await draw('<img src=x onerror="alert(1)"><script>alert(1)</script> [x](javascript:alert(1)) ![p](https://example.com/a.png)');
    expect(root(fixture).querySelectorAll("img, script")).toHaveLength(0);
    expect([...root(fixture).querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["https://example.com/a.png"]);
  });
});

describe("the Notes button", () => {
  const draw = async () => {
    const fixture = TestBed.createComponent(NotesButtonComponent);
    await settle(fixture);
    return fixture;
  };
  const button = (fixture: ComponentFixture<unknown>) => root(fixture).querySelector("button");
  const dot = (fixture: ComponentFixture<unknown>) => root(fixture).querySelector(".notes-dot");

  it("is there for who may change the plan, and for a reader when there are notes", async () => {
    let fixture = await draw();
    expect([!!button(fixture), !!dot(fixture)]).toEqual([true, false]);

    notes.canChange = () => false;
    fixture = await draw();
    expect(button(fixture)).toBeNull();

    plan.controller.setPlanNote("One");
    fixture = await draw();
    expect([!!button(fixture), !!dot(fixture)]).toEqual([true, true]);
  });

  it("marks its dot while the notes are not read as they are, and says so", async () => {
    plan.controller.setPlanNote("One");
    const fixture = await draw();
    const state = () => [dot(fixture).classList.contains("changed"), dot(fixture).getAttribute("aria-label")];
    expect(state()).toEqual([true, "notes.dotChanged"]);

    notes.markRead("One");
    await settle(fixture);
    expect(state()).toEqual([false, "notes.dot"]);

    plan.controller.setPlanNote("Two");
    await settle(fixture);
    expect(state()).toEqual([true, "notes.dotChanged"]);
  });

  it("asks the page to show the notes", async () => {
    const fixture = await draw();
    const opened = jest.fn();
    fixture.componentInstance.opened.subscribe(opened);
    button(fixture).click();
    expect(opened).toHaveBeenCalledTimes(1);
  });
});
