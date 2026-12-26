import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { NotesEditorComponent } from "./notesEditor.component";

const EDGE = "/icons/edge.png";
const icons = new Map([["edge of shadow", EDGE], ["schattenscharte", EDGE]]);
const abilities = [{ name: "Edge of Shadow", icon: EDGE }, { name: "Salted Earth", icon: "/icons/salt.png" }];

describe("the notes editor", () => {
  let fixture: ComponentFixture<NotesEditorComponent>;
  let given: string[];

  const root = () => fixture.nativeElement as HTMLElement;
  const area = () => root().querySelector<HTMLElement>(".ne-text");
  const editor = () => fixture.componentInstance.editor;
  const button = (key: string) => root().querySelector<HTMLButtonElement>(".ne-do-" + key);
  const last = () => given[given.length - 1];
  const press = (key: string) => {
    button(key).click();
    fixture.detectChanges();
  };
  const open = (value = "", inputs: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(NotesEditorComponent);
    for (const [name, input] of Object.entries({ value, icons, abilities, label: "Notes", maxLength: 100, ...inputs })) {
      fixture.componentRef.setInput(name, input);
    }
    given = [];
    fixture.componentInstance.changed.subscribe((text) => given.push(text));
    fixture.detectChanges();
  };
  /** The text from its first \`from\` characters on, \`length\` long, in the first paragraph. */
  const select = (from: number, length: number) => {
    editor().commands.setTextSelection({ from: from + 1, to: from + 1 + length });
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NotesEditorComponent],
      providers: [
        provideTranslateService(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
      ],
    });
  });
  afterEach(() => fixture.destroy());

  it("shows the Markdown it is given as text, and says what it is", () => {
    open("## Why\n\nHold **Edge of Shadow**\n\n- one\n- _two_");
    expect(area().querySelector("h3").textContent).toBe("Why");
    expect([...area().querySelectorAll("li")].map((li) => li.textContent)).toEqual(["one", "two"]);
    expect([area().getAttribute("role"), area().getAttribute("aria-multiline"), area().getAttribute("aria-label")]).toEqual(["textbox", "true", "Notes"]);
    expect(area().getAttribute("contenteditable")).toBe("true");
    // opened is not changed
    expect(given).toEqual([]);
  });

  it("changes the text with its buttons, and shows what is on where the cursor is", () => {
    open("one two");
    select(4, 3);
    expect(button("bold").getAttribute("aria-pressed")).toBe("false");
    press("bold");
    expect(last()).toBe("one **two**");
    expect(button("bold").getAttribute("aria-pressed")).toBe("true");
    press("italic");
    expect(last()).toBe("one **_two_**");
    press("bold");
    press("italic");
    press("heading");
    expect(last()).toBe("## one two");
    press("subheading");
    expect(last()).toBe("### one two");
    press("subheading");
    press("bulletList");
    expect(last()).toBe("- one two");
    press("orderedList");
    expect(last()).toBe("1. one two");
    press("orderedList");
    press("blockquote");
    expect(last()).toBe("> one two");
    press("blockquote");
    press("codeBlock");
    expect(last()).toBe("```\none two\n```");
    // nothing stands out in code
    expect([button("bold").disabled, button("link").disabled, button("ability").disabled]).toEqual([true, true, true]);
  });

  it("undoes and does again, and gives the text it was opened with sign by sign", () => {
    open("* one\n* __two__");
    expect([button("undo").disabled, button("redo").disabled]).toEqual([true, true]);
    editor().commands.insertContentAt(editor().state.doc.content.size, { type: "paragraph", content: [{ type: "text", text: "more" }] });
    fixture.detectChanges();
    expect(last()).toBe("- one\n- **two**\n\nmore");
    press("undo");
    expect(last()).toBe("* one\n* __two__");
    press("redo");
    expect(last()).toBe("- one\n- **two**\n\nmore");
  });

  it("writes the name of an ability in bold, what is typed after it not", () => {
    open("Use ");
    fixture.componentInstance.focus();
    press("ability");
    const rows = [...root().querySelectorAll<HTMLButtonElement>(".ne-ability")];
    expect(rows.map((r) => [r.textContent.trim(), r.querySelector("img").getAttribute("src")])).toEqual([
      ["Edge of Shadow", EDGE], ["Salted Earth", "/icons/salt.png"],
    ]);
    rows[0].click();
    fixture.detectChanges();
    expect(root().querySelector(".ne-abilities")).toBeNull();
    editor().view.dispatch(editor().state.tr.insertText(" late"));
    expect(last()).toBe("Use **Edge of Shadow** late");
  });

  it("shows the icon of an ability before its name in bold, in any language, and not in the Markdown", () => {
    open("**Edge of Shadow**, **schattenscharte**, **Edge of Shadow late**, Edge of Shadow and **_Edge_ of Shadow**");
    const named = () => [...area().querySelectorAll<HTMLImageElement>("img.notes-ability")];
    expect(named()).toHaveLength(3);
    expect([named()[0].getAttribute("src"), named()[0].alt, named()[0].nextSibling.textContent]).toEqual([EDGE, "", "Edge of Shadow"]);
    select(0, 14);
    press("bold");
    expect(named()).toHaveLength(2);
    expect(last()).not.toContain("img");
  });

  describe("links", () => {
    const setLink = (address: string) => {
      if (!root().querySelector(".ne-link-panel")) {
        press("link");
      }
      root().querySelector<HTMLInputElement>(".ne-link-field").value = address;
      root().querySelector<HTMLFormElement>(".ne-link-panel").dispatchEvent(new Event("submit", { cancelable: true }));
      fixture.detectChanges();
    };

    it("lead to web addresses, and an empty address takes one away", () => {
      open("see the chart");
      select(8, 5);
      setLink("https://example.com/a");
      expect(last()).toBe("see the [chart](https://example.com/a)");
      expect(root().querySelector(".ne-link-panel")).toBeNull();
      select(9, 0);
      expect(button("link").getAttribute("aria-pressed")).toBe("true");
      press("link");
      expect(root().querySelector<HTMLInputElement>(".ne-link-field").value).toBe("https://example.com/a");
      setLink("example.com/b");
      expect(last()).toBe("see the [chart](https://example.com/b)");
      setLink("");
      expect(last()).toBe("see the chart");
    });

    it("write the address when nothing is selected", () => {
      open("");
      setLink("https://example.com/a");
      expect(last()).toBe("[https://example.com/a](https://example.com/a)");
    });

    it.each(["javascript:alert(1)", "ftp://example.com", "mailto:a@example.com", "//example.com", "nonsense"])("do not lead to %s", (address) => {
      open("see");
      select(0, 3);
      setLink(address);
      expect(given).toEqual([]);
      expect(root().querySelector(".ne-hint").textContent.trim()).toBe("rotation.notes.link.bad");
      expect(area().querySelector("a")).toBeNull();
    });

    it("are not followed by a click in the text", () => {
      open("[x](https://example.com/)");
      const click = new MouseEvent("click", { bubbles: true, cancelable: true });
      area().querySelector("a").dispatchEvent(click);
      expect(click.defaultPrevented).toBe(true);
    });

    it("close their field with Esc, which does not reach the dialog", () => {
      open("see");
      press("link");
      const outside = jest.fn();
      root().parentElement.addEventListener("keydown", outside);
      root().querySelector(".ne-link-field").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(outside).not.toHaveBeenCalled();
      expect(root().querySelector(".ne-link-panel")).toBeNull();
    });
  });

  it("counts the characters of the Markdown and says when there are too many", () => {
    open("**one**", { maxLength: 10 });
    const said = () => [root().querySelector(".ne-count").textContent, root().querySelector(".ne-count").classList.contains("full"), !!root().querySelector(".ne-too-long")];
    expect(said()).toEqual(["7 / 10", false, false]);
    editor().commands.insertContentAt(4, " two");
    fixture.detectChanges();
    expect(last()).toBe("**one two**");
    expect(said()).toEqual(["11 / 10", true, true]);
    expect(fixture.componentInstance.tooLong).toBe(true);
  });

  it("takes an outline into an empty text only, as one step", () => {
    open("");
    expect(fixture.componentInstance.isEmpty).toBe(true);
    fixture.componentInstance.insertMarkdown("## One\n\n\n\n## Two\n\n");
    fixture.detectChanges();
    expect([...area().children].map((e) => [e.tagName, e.textContent])).toEqual([["H3", "One"], ["P", ""], ["H3", "Two"], ["P", ""]]);
    expect(editor().state.selection.$from.parent.type.name).toBe("paragraph");
    expect(last()).toContain("## One");
    fixture.componentInstance.insertMarkdown("again");
    expect(last()).not.toContain("again");
    press("undo");
    expect(last()).toBe("");
  });

  it("puts nothing of a hostile text into the page but text and web links", () => {
    open('<img src=x onerror="alert(1)"><script>alert(1)</script> [x](javascript:alert(1)) ![p](https://example.com/a.png) ![q](data:image/png;base64,AAA)\n\n<svg onload=alert(1)>');
    expect(area().querySelectorAll("script, svg, iframe, img:not(.ProseMirror-separator)")).toHaveLength(0);
    expect([...area().querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["https://example.com/a.png"]);
    expect(area().textContent).toContain("<script>alert(1)</script>");
  });

  it("takes no file that is dropped on it, and does not let the browser open it", () => {
    open("one");
    const drop = Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { dataTransfer: { files: [{}], getData: () => "" } });
    area().dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(given).toEqual([]);
  });

  it("holds a text nobody can read as it was typed", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const text = ">".repeat(10000);
    open(text, { maxLength: 10000 });
    expect(area().textContent).toBe(text);
    error.mockRestore();
  });

  it("goes with its component", () => {
    open("one");
    const { editor: gone } = fixture.componentInstance;
    fixture.destroy();
    expect(gone.isDestroyed).toBe(true);
  });
});
