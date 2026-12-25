import { SecurityContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DomSanitizer } from "@angular/platform-browser";
import { notesHtml } from "./planNotes.markdown";

/** The notes as the page gets them: through Angular's sanitiser. */
const drawn = (text: string): HTMLElement => {
  const element = document.createElement("div");
  element.innerHTML = TestBed.inject(DomSanitizer).sanitize(SecurityContext.HTML, notesHtml(text));
  return element;
};
const count = (element: HTMLElement, selector: string) => element.querySelectorAll(selector).length;

describe("the notes drawn from their Markdown", () => {
  it("have headings one size down", () => {
    const element = drawn("# One\n## Two\n###### Six");
    expect([...element.children].map((h) => [h.tagName, h.textContent])).toEqual([["H2", "One"], ["H3", "Two"], ["H6", "Six"]]);
  });

  it("have lists, with ticks as signs, and bold text", () => {
    const element = drawn("- **LB3** at 8:00\n  - inner\n\n1. first\n2. second\n\n- [x] done\n- [ ] to do");
    expect(element.querySelector("ul > li > strong").textContent).toBe("LB3");
    expect(element.querySelector("ul ul > li").textContent).toBe("inner");
    expect(count(element, "ol > li")).toBe(2);
    expect(count(element, "input")).toBe(0);
    expect(element.textContent).toContain("\u2611 done");
    expect(element.textContent).toContain("\u2610 to do");
  });

  it("have a line for each line typed", () => {
    expect(notesHtml("T1: Rampart\nT2: Reprisal")).toBe("<p>T1: Rampart<br>T2: Reprisal</p>\n");
  });

  it("have links to http and https addresses, in a new tab that knows nothing of this one", () => {
    const element = drawn("[raid plan](https://example.com/p?a=1&b=2) http://example.com/x www.example.com");
    const links = [...element.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://example.com/p?a=1&b=2", "http://example.com/x", "http://www.example.com/"]);
    for (const a of links) {
      expect([a.getAttribute("target"), a.getAttribute("rel")]).toEqual(["_blank", "noopener noreferrer nofollow"]);
    }
    expect(links[0].textContent).toBe("raid plan");
  });

  it("have code blocks with the text exactly as typed", () => {
    const macro = "/macroicon \"Reprisal\"\n/p <se.1>  Reprisal &amp; <wait.3>\n\n   *not bold*";
    const element = drawn("Macro:\n\n```txt\n" + macro + "\n```\n\nand `<se.1>`");
    expect(element.querySelector("pre > code").textContent).toBe(macro);
    expect(element.querySelector("pre > code").hasAttribute("class")).toBe(false);
    expect(element.querySelector("p code").textContent).toBe("<se.1>");
    expect(drawn("    indented\n").querySelector("pre > code").textContent).toBe("indented");
  });

  it("show everything typed that means nothing in Markdown", () => {
    expect(drawn("[MT]: Rampart").textContent.trim()).toBe("[MT]: Rampart");
    expect(drawn("<T1> **uses** a < b").innerHTML.trim()).toBe("<p>&lt;T1&gt; <strong>uses</strong> a &lt; b</p>");
  });
});

// the notes of a published plan are written by a stranger
describe("notes written to do harm", () => {
  const nothingRuns = (element: HTMLElement) => {
    expect(count(element, "script, img, iframe, style, object, embed, form, input, svg, link, meta, base")).toBe(0);
    for (const el of element.querySelectorAll("*")) {
      expect([...el.attributes].filter((a) => /^on|^style$|^src/i.test(a.name))).toEqual([]);
    }
    for (const a of element.querySelectorAll("a")) {
      expect(a.getAttribute("href")).toMatch(/^https?:\/\//);
    }
  };

  // each is shown as it was typed, and does nothing
  it.each([
    "<script>alert(1)</script>",
    "text <script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    '<iframe src="https://example.com"></iframe>',
    '<a href="javascript:alert(1)">x</a>',
    "[x](javascript:alert(1))",
    "[x](JaVaScRiPt:alert(1))",
    "[x](&#106;avascript:alert(1))",
    "<javascript:alert(1)>",
    "[x](data:text/html,<b>x</b>)",
    "[x](vbscript:msgbox)",
    "[x](file:///c:/x)",
    "[x](//example.com)",
    "[x](/gallery)",
    "![x](data:image/png;base64,AAA)",
    '<p onclick="alert(1)">x</p>',
    "<style>body{display:none}</style>",
    "<svg onload=alert(1)>",
  ])("%s", (text) => {
    const element = drawn(text);
    nothingRuns(element);
    expect(count(element, "a")).toBe(0);
    expect(element.textContent.trim()).toBe(text);
  });

  it("cannot name a dangerous address apart from its link", () => {
    const element = drawn("[x][1]\n\n[1]: javascript:alert(1)");
    nothingRuns(element);
    expect(count(element, "a")).toBe(0);
  });

  it("load no picture: it is a link with its text, or with its address", () => {
    const element = drawn("![x](https://example.com/a.png) ![](https://example.com/b.png)");
    nothingRuns(element);
    expect([...element.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["x", "https://example.com/a.png"],
      ["https://example.com/b.png", "https://example.com/b.png"],
    ]);

    const linked = drawn("[![x](https://example.com/a.png)](https://example.com/)");
    nothingRuns(linked);
    expect([...linked.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["x", "https://example.com/"]]);
    expect(drawn("![<img src=x onerror=alert(1)>](https://example.com/a.png)").querySelector("a").textContent).toBe("<img src=x onerror=alert(1)>");
  });

  it("cannot leave the title of a link with a quote", () => {
    for (const text of ['[x](https://example.com "a \\" onmouseover=\\"alert(1)")', "[x](https://example.com 'a \" onmouseover=\"alert(1)')"]) {
      const element = drawn(text);
      nothingRuns(element);
      expect(element.querySelector("a").getAttribute("title")).toBe('a " onmouseover="alert(1)');
    }
  });

  it("are shown as typed when they are nested deeper than can be read", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const text = ">".repeat(10000);
    expect(drawn(text).textContent).toBe(text);
    error.mockRestore();
  });

  it("are harmless before the sanitiser too", () => {
    const element = document.createElement("div");
    const parsed = new DOMParser().parseFromString(notesHtml("<script>alert(1)</script>\n<img src=x onerror=alert(1)>\n[x](javascript:alert(1))"), "text/html");
    element.append(...parsed.body.childNodes);
    nothingRuns(element);
  });
});
