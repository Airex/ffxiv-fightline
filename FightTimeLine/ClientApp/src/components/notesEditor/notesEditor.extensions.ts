import type { AnyExtension, JSONContent, MarkdownParseHelpers, MarkdownParseResult, MarkdownRendererHelpers, MarkdownToken } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import { Markdown, MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { Marked } from "marked";
import { webAddress } from "../../helpers/webAddress";
import { released, withoutEnd, writable } from "./notesEditor.markdown";

/*
 * What the text of the notes editor can hold, and how it is read from Markdown and written as it.
 * It holds what the notes are drawn with (planNotes.markdown.ts) and nothing more: no pictures, no
 * tables, no HTML. The notes read can be anybody's: what the drawing shows as typed text is text
 * here too.
 */

/** The two sizes of headings: "##" and "###". */
export const HEADING = 2;
export const SUBHEADING = 3;

const text = (value: string): JSONContent => ({ type: "text", text: value });

/** The mark on what it stands around, once: Markdown can have bold text in bold text. */
const marked = (name: string, content: JSONContent[], helpers: MarkdownParseHelpers, attrs?: object): MarkdownParseResult =>
  helpers.applyMark(name, content.map((node) => (node.marks ? { ...node, marks: node.marks.filter((mark) => mark.type !== name) } : node)), attrs);

const markedText = (name: string) => (token: MarkdownToken, helpers: MarkdownParseHelpers) =>
  marked(name, helpers.parseInline(token.tokens || []), helpers);

/** A web address as a link, anything else as it was typed; as the notes draw it. */
const linkOf = (token: MarkdownToken, helpers: MarkdownParseHelpers, content: JSONContent[]): MarkdownParseResult => {
  const href = webAddress(token.href || "");
  return href ? marked("link", content, helpers, { href, title: token.title || null }) : text(token.raw || "");
};

/** A picture is a link to it, with its text or its address. */
const pictureName = (token: MarkdownToken): string => (token.text || "").trim() || token.href || "";

/** What the parts of StarterKit do otherwise here, by their names. */
const CHANGES: Record<string, object> = {
  paragraph: {
    // one that is a picture only is a paragraph with a link
    parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers) => {
      const tokens = token.tokens || [];
      const blank = tokens.length === 1 && (tokens[0].raw === "&nbsp;" || tokens[0].raw === "\u00A0");
      return helpers.createNode("paragraph", undefined, blank ? [] : helpers.parseInline(tokens));
    },
  },
  heading: {
    // drawn as the notes draw them, a size down; pasted text brings any size
    renderHTML: ({ node, HTMLAttributes }: { node: { attrs: { level: number } }; HTMLAttributes: object }) =>
      [node.attrs.level === HEADING ? "h3" : "h4", HTMLAttributes, 0],
    parseHTML: () => [1, 2, 3, 4, 5, 6].map((size) => ({ tag: `h${size}`, attrs: { level: size <= 3 ? HEADING : SUBHEADING } })),
    // of the six sizes of Markdown the nearest of the two
    parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers) =>
      helpers.createNode("heading", { level: token.depth > HEADING ? SUBHEADING : HEADING }, helpers.parseInline(token.tokens || [])),
    // a heading is one line
    renderMarkdown: (node: JSONContent, helpers: MarkdownRendererHelpers) =>
      node.content ? `${"#".repeat(node.attrs.level)} ${helpers.renderChildren(node.content).replace(/\s*\n\s*/g, " ")}` : "",
  },
  // where two of them cross, Tiptap would write HTML
  bold: { markdownOptions: {}, parseMarkdown: markedText("bold") },
  strike: { parseMarkdown: markedText("strike") },
  italic: {
    markdownOptions: {},
    parseMarkdown: markedText("italic"),
    // not the sign of bold: "***" could be read in two ways
    renderMarkdown: (node: JSONContent, helpers: MarkdownRendererHelpers) => `_${helpers.renderChildren(node)}_`,
  },
  link: {
    parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers) =>
      // a picture in a link is its text
      linkOf(token, helpers, helpers.parseInline((token.tokens || []).map((t) =>
        t.type === "image" ? { type: "text", raw: t.raw, text: pictureName(t) } : t
      ))),
    renderMarkdown: (node: JSONContent, helpers: MarkdownRendererHelpers) => {
      const label = helpers.renderChildren(node);
      const href = webAddress(node.attrs?.href || "")?.replace(/\\/g, "%5C");
      const title = node.attrs?.title ? ` "${String(node.attrs.title).replace(/["\\]/g, "\\$&")}"` : "";
      return href ? `[${label}](${/[()]/.test(href) ? `<${href}>` : href}${title})` : label;
    },
  },
  codeBlock: {
    parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers) =>
      helpers.createNode("codeBlock", undefined, token.text ? [text(token.text)] : []),
    // more backticks around it than it has in it
    renderMarkdown: (node: JSONContent) => {
      const code = (node.content || []).map((part) => part.text || "").join("");
      const fence = "`".repeat(Math.max(3, ...(code.match(/`+/g) || []).map((run) => run.length + 1)));
      return `${fence}\n${code}\n${fence}`;
    },
  },
  // "---" under a line would make a heading of it
  horizontalRule: { renderMarkdown: () => "***" },
  // Markdown's own ordered lists only (1, 2, 3), read as the others are
  orderedList: {
    markdownTokenizer: null,
    parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers) =>
      token.ordered ? helpers.createNode("orderedList", { start: token.start || 1 }, helpers.parseChildren(token.items || [])) : [],
  },
};

/** A tick of a list, which the notes draw as a sign. */
const Ticks = Extension.create({
  name: "ticks",
  markdownTokenName: "checkbox",
  parseMarkdown: (token) => text(token.checked ? "\u2611 " : "\u2610 "),
});

const Pictures = Extension.create({
  name: "pictures",
  markdownTokenName: "image",
  parseMarkdown: (token, helpers) => linkOf(token, helpers, [text(pictureName(token))]),
});

/** "&nbsp;" and the others with a name, of which Tiptap knows four: the characters they stand for. */
const Entities = Extension.create({
  name: "entities",
  markdownTokenizer: {
    name: "entity",
    level: "inline",
    start: (source: string) => source.search(/&[a-z][a-z\d]*;/i),
    tokenize: (source: string) => {
      const raw = /^&[a-z][a-z\d]*;/i.exec(source)?.[0];
      return raw ? { type: "entity", raw, text: characterOf(raw) } : undefined;
    },
  },
  markdownTokenName: "entity",
  parseMarkdown: (token) => text(token.text),
});

function characterOf(entity: string): string {
  const field = document.createElement("textarea");
  // the name of a character and nothing more: see the tokenizer
  field.innerHTML = entity;
  return field.value;
}

const NotesKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() || []).map((part) => (CHANGES[part.name] ? (part as AnyExtension).extend(CHANGES[part.name]) : part));
  },
});

/**
 * The library the Markdown is read with: the one the notes are drawn with, in an instance of its
 * own, so that both find the same in a text (Tiptap brings an older one). It has what Tiptap uses
 * of the library.
 */
const reader = (): MarkdownManager["instance"] =>
  new Marked({
    gfm: true,
    breaks: true,
    // no HTML, no addresses kept apart and no tables: their lines are text (see planNotes.markdown.ts)
    tokenizer: { html: () => undefined, tag: () => undefined, def: () => undefined, table: () => undefined },
  }) as unknown as MarkdownManager["instance"];

/** Tiptap's Markdown, whose `getMarkdown()` gives a text the notes draw as it was written. */
const NotesMarkdown = Markdown.extend({
  onBeforeCreate(event) {
    this.parent?.(event);
    this.editor.getMarkdown = () => writeMarkdown(this.editor.markdown, this.editor.getJSON());
  },
});

/** The Markdown of a document, without the empty lines at its end. */
export const writeMarkdown = (manager: MarkdownManager, doc: JSONContent): string =>
  released(manager.serialize(withoutEnd(writable(doc)))).trimEnd();

/** The extensions of the notes editor. `more` are those that only show something. */
export function notesExtensions(more: AnyExtension[] = []): AnyExtension[] {
  return [
    NotesKit.configure({
      heading: { levels: [HEADING, SUBHEADING] },
      underline: false,
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: "https",
        isAllowedUri: (url) => !!webAddress(url),
      },
    }),
    Ticks,
    Pictures,
    Entities,
    NotesMarkdown.configure({ marked: reader() }),
    ...more,
  ];
}

/** Reads and writes the notes without an editor, as it does. */
export const notesMarkdown = (extensions = notesExtensions()): MarkdownManager =>
  new MarkdownManager({ extensions, marked: reader() });
