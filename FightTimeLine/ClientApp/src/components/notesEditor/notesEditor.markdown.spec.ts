import { getSchema, JSONContent } from "@tiptap/core";
import { notesHtml } from "../planNotes/planNotes.markdown";
import { notesExtensions, notesMarkdown, writeMarkdown } from "./notesEditor.extensions";

// the editor's own list of extensions, without a page
const manager = notesMarkdown();
const schema = getSchema(notesExtensions());

/** What the editor writes of a text it read. */
const written = (markdown: string): string => writeMarkdown(manager, schema.nodeFromJSON(manager.parse(markdown)).toJSON());
/** The notes as they are drawn, but for white space. */
const drawn = (markdown: string): string => {
  const shown = document.createElement("div");
  shown.innerHTML = notesHtml(markdown);
  return shown.innerHTML.replace(/\s+/g, " ").replace(/ ?(<\/?(?:p|li|ul|ol|blockquote|h\d|br|hr|pre)>) ?/g, "$1").trim();
};

const text = (value: string, ...marks: string[]): JSONContent =>
  ({ type: "text", text: value, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const link = (value: string, href: string, ...marks: string[]): JSONContent =>
  ({ type: "text", text: value, marks: [{ type: "link", attrs: { href } }, ...marks.map((type) => ({ type }))] });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
/** What the editor writes of these blocks, and what is drawn of it. */
const write = (...content: JSONContent[]): string => writeMarkdown(manager, schema.nodeFromJSON({ type: "doc", content }).toJSON());
const page = (...content: JSONContent[]): string => drawn(write(...content));

describe("the notes as the editor writes them", () => {
  it.each([
    ["paragraphs and lines", "one\n\ntwo\nthree"],
    ["headings", "## Why this opener\n\ntext\n\n### Smaller"],
    ["bold, italic and struck text", "**bold** _italic_ *too* ~~struck~~ **_both_** **a _b_ c**"],
    ["bold in the middle of a word", "Geirs**kog**ul"],
    ["lists", "- one\n- two\n  - inner\n  - more\n- three\n\n1. first\n2. second"],
    ["a list that starts at another number", "3. third\n4. fourth"],
    ["a list with paragraphs and code", "1. one\n\n   more\n\n2. two\n   ```\n   code\n   ```"],
    ["other signs of lists", "* one\n* two\n\n1) first\n2) second"],
    ["quotes", "> one\n> two\n>\n> - three\n>\n> > four"],
    ["links", "[guide](https://example.com/a_b?x=1&y=2 \"A \\\"title\\\"\") https://example.com/c_d. <https://example.com>"],
    ["a link with brackets in its address", "[x](<https://example.com/a_(b)>) [y](https://example.com/a_(b))"],
    ["code", "`a * b` and `` a ` b ``"],
    ["blocks of code", "```\n/p <se.1>\n\n  **stack**\n```\n\n~~~js\nx\n~~~\n\n    indented\n\nend"],
    ["code with backticks in it", "````\n```\nx\n```\n````"],
    ["a rule", "one\n\n---\n\ntwo\n\n***"],
    ["signs that mean nothing where they stand", "a < b & c > d, 5 * 3, a_b_c, # no, [MT]: Rampart, <T1> **uses** it"],
    ["signs taken away", "\\# no \\*heading\\* \\- &lt;b&gt; &amp;amp; &copy; &#35;"],
    ["ticks", "- [x] done\n- [ ] to do"],
    ["a table, which stays its lines", "| a | b |\n| --- | --- |\n| 1 | **2** |"],
    ["pictures, which are links", "![x](https://example.com/a.png) ![](https://example.com/b.png)\n\n![x](https://example.com/a.png)\n\n[![x](https://example.com/a.png)](https://example.com/)"],
    ["addresses that are no links", "[x](javascript:alert(1)) [y](/gallery) www.example.com a@example.com"],
    ["emoji and other languages", "**「シャドウフラッド」**は使わない。**Schattenscharte** früh 😀**x**😀"],
  ])("draw as they were read: %s", (_what, markdown) => {
    const again = written(markdown);
    expect(drawn(again)).toBe(drawn(markdown));
    // and what was written once stays as it is
    expect(written(again)).toBe(again);
  });

  it("have the two sizes of headings the editor has", () => {
    expect(written("# One\n\n## Two\n\n### Three\n\n###### Six")).toBe("## One\n\n## Two\n\n### Three\n\n### Six");
  });

  it("have no empty lines at the end, and nothing for an empty text", () => {
    expect(write(paragraph(text("a")), paragraph(), paragraph())).toBe("a");
    expect(write(paragraph())).toBe("");
    expect(write(paragraph(text("  ")))).toBe("");
  });

  // each would be something else than the text it was typed as
  it.each([
    "# no heading", "- no list", "+ no list", "1. no list", "12) no list", "---", "===", "- - -", "> no quote", "```", "~~~", "*no*", "_no_",
    "**no**", "~~no~~", "`no`", "[no](/gallery)", "![no](x)", "<b>no</b>", "&amp; &copy; &#35;", "\\*", '"https://example.com"', "ftp://example.com",
    "a@example.com", "www.example.com", "    no code", "<https", "!",
  ])("keep the signs that were typed as text: %s", (typed) => {
    const shown = document.createElement("div");
    shown.innerHTML = page(paragraph(text(typed)));
    expect(shown.textContent).toBe(typed.trim());
    expect([...shown.querySelectorAll("*")].map((e) => e.tagName)).toEqual(["P"]);
    // on the second line of a paragraph too
    shown.innerHTML = page(paragraph(text("a"), { type: "hardBreak" }, text(typed)));
    expect(shown.textContent).toBe("a" + typed.trim());
    expect([...shown.querySelectorAll("*")].map((e) => e.tagName)).toEqual(["P", "BR"]);
  });

  it("make a link of a web address that was typed", () => {
    expect(write(paragraph(text("see https://example.com/a_b."), text(" (https://example.com/c)", "bold")))).toBe(
      "see [https://example.com/a\\_b](https://example.com/a_b). **([https://example.com/c](https://example.com/c))**"
    );
  });

  it("end bold, italic and links where they were ended, whatever stands beside them", () => {
    expect(page(paragraph(text("「A」", "bold"), text("は")))).toBe("<p><strong>「A」</strong>は</p>");
    expect(page(paragraph(text("a"), text("b", "italic"), text("c")))).toBe("<p>a<em>b</em>c</p>");
    expect(page(paragraph(text("a"), text("(b)", "bold"), text("c")))).toBe("<p>a<strong>(b)</strong>c</p>");
    expect(page(paragraph(text("a "), text(" b ", "bold"), text(" c")))).toBe("<p>a <strong>b</strong> c</p>");
    // bold and italic that cross
    expect(page(paragraph(text("a", "bold"), text("b", "bold", "italic"), text("c", "italic")))).toBe(
      "<p><strong>a<em>b</em></strong><em>c</em></p>"
    );
    expect(page(paragraph(text("a"), text("b", "bold"), text(".", "bold", "italic")))).toBe("<p>a<strong>b<em>.</em></strong></p>");
    expect(page(paragraph(link("a.", "https://example.com/", "bold"), link("b", "https://example.com/")))).toContain("><strong>a.</strong>b</a>");
  });

  it("write a heading as one line, with the signs at its end", () => {
    const heading = { type: "heading", attrs: { level: 2 }, content: [text("one"), { type: "hardBreak" }, text("two #")] };
    expect(page(heading)).toBe("<h3>one two #</h3>");
  });

  it("have one list where two stand under each other", () => {
    const list = (value: string) => ({ type: "bulletList", content: [{ type: "listItem", content: [paragraph(text(value))] }] });
    expect(write(list("one"), list("two"))).toBe("- one\n- two");
  });
});

describe("notes with what the editor does not hold", () => {
  it.each([
    "<img src=x onerror=alert(1)>", "<script>alert(1)</script>", '<iframe src="https://example.com"></iframe>', "<svg onload=alert(1)>",
    '<a href="javascript:alert(1)">x</a>', "[x](javascript:alert(1))", "[x](&#106;avascript:alert(1))", "![x](data:image/png;base64,AAA)",
    "<table><tr><td>x</td></tr></table>", "<u>x</u>",
  ])("are read as text: %s", (markdown) => {
    const read = manager.parse(markdown);
    expect(JSON.stringify(read)).not.toContain('"marks"');
    expect(read.content.map((block) => block.type)).toEqual(["paragraph"]);
    expect(read.content[0].content.map((part) => part.text).join("")).toBe(markdown);
    // and drawn as text again
    const shown = document.createElement("div");
    shown.innerHTML = notesHtml(written(markdown));
    expect(shown.textContent.trim()).toBe(markdown);
    expect(shown.querySelectorAll("img, script, iframe, svg, a, table, u")).toHaveLength(0);
  });
});
