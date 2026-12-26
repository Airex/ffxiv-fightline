import type { JSONContent } from "@tiptap/core";
import { webAddress } from "../../helpers/webAddress";

/*
 * How the text of the notes editor becomes Markdown. Tiptap's Markdown writes the document; here it
 * is made ready for that, so that the notes are drawn (planNotes.markdown.ts) as they were written:
 *  - a character that would mean something where it stands is written as its number (&#35; for the
 *    "#" of a line that starts with one). Markdown reads it back as the character;
 *  - so is a letter beside bold, italic or struck text where Markdown would not see the sign's end
 *    otherwise ("**「A」**は"), the way remark does it;
 *  - a web address that was typed becomes a link, as the notes draw it.
 */

// two characters no text has (Unicode keeps them for programs) hold the number until it is written:
// what Tiptap escapes in between leaves them alone
const OPEN = "\uFDD0";
const CLOSE = "\uFDD1";
const HELD = /\uFDD0([0-9a-f]+)\uFDD1/g;

const held = (char: string): string => OPEN + char.codePointAt(0).toString(16) + CLOSE;

/** The Markdown Tiptap wrote, with the characters held written as their numbers. */
export const released = (markdown: string): string => markdown.replace(HELD, (_, hex: string) => `&#${parseInt(hex, 16)};`);

/** The marks written with a sign on both sides. */
const SIGNS = ["bold", "italic", "strike"];
const LISTS = ["bulletList", "orderedList"];
/** What Markdown's reader takes for punctuation beside a sign: not an emoji, which it sees half of. */
const isPunctuation = (char: string): boolean => char.length === 1 && /[\p{P}\p{S}]/u.test(char);

const has = (node: JSONContent, mark: string): boolean => !!node.marks?.some((m) => m.type === mark);
const isText = (node: JSONContent | undefined): boolean => node?.type === "text" && !!node.text;
/** Text that is written with something in front of it and behind: "`", "[" and ")". */
const isWrapped = (node: JSONContent): boolean => has(node, "code") || has(node, "link");

/** A document without the empty lines at its end. */
export function withoutEnd(doc: JSONContent): JSONContent {
  const content = [...(doc.content || [])];
  while (content.length && content[content.length - 1].type === "paragraph" && !content[content.length - 1].content?.length) {
    content.pop();
  }
  return { ...doc, content };
}

/** The document as Tiptap's Markdown is to write it. */
export function writable(node: JSONContent): JSONContent {
  if (!node.content || node.type === "codeBlock") {
    return node;
  }
  if (node.type === "paragraph" || node.type === "heading") {
    return { ...node, content: line(node.content, node.type === "heading") };
  }
  const content: JSONContent[] = [];
  for (const child of node.content) {
    const last = content[content.length - 1];
    if (last && last.type === child.type && LISTS.includes(child.type)) {
      // Markdown has one list there
      content[content.length - 1] = { ...last, content: [...last.content, ...(child.content || [])] };
    } else {
      content.push(child);
    }
  }
  return { ...node, content: content.map(writable) };
}

/** What a paragraph or a heading holds. */
function line(content: JSONContent[], heading: boolean): JSONContent[] {
  const nodes = trimmed(content).flatMap((node) => (isText(node) && !isWrapped(node) ? linked(node) : [node]));
  /** The characters to hold: for each node, their places in its text. */
  const hold = nodes.map(() => new Set<number>());
  nodes.forEach((node, i) => {
    if (!isText(node)) {
      return;
    }
    if (!isWrapped(node)) {
      // no links (see `linked`): Markdown would make one of "www.example.com" and of an e-mail address
      for (const match of node.text.matchAll(/www(?=\.)|(?:https?|ftp)(?=:\/\/)|[^\s@](?=@[a-z0-9])/gi)) {
        hold[i].add(match.index + match[0].length);
      }
    }
  });
  // a character held is another neighbour for the sign on its other side
  let more = true;
  while (more) {
    more = nodes.some((node, i) => isText(node) && isText(nodes[i + 1]) && besideSigns(node, nodes[i + 1], hold[i], hold[i + 1]));
  }
  let start = 0;
  while (start < nodes.length) {
    let end = start;
    while (end < nodes.length && nodes[end].type !== "hardBreak") {
      end++;
    }
    lineStart(nodes.slice(start, end), hold.slice(start, end));
    start = end + 1;
  }
  if (heading) {
    const last = nodes.length - 1;
    // the "#" at the end of a heading are taken for a part of its sign
    const closing = last >= 0 && isText(nodes[last]) && !isWrapped(nodes[last]) ? /#(?=\s*$)/.exec(nodes[last].text) : null;
    if (closing) {
      hold[last].add(closing.index);
    }
  }
  return nodes.map((node, i) => (hold[i].size ? { ...node, text: withHeld(node.text, hold[i]) } : node));
}

/**
 * The lines without the spaces around them, and without the empty lines at both ends: they are not
 * drawn, and four spaces in front make code of a line.
 */
function trimmed(content: JSONContent[]): JSONContent[] {
  const nodes = content.map((node) => ({ ...node }));
  const trim = (order: JSONContent[], cut: (text: string) => string) => {
    let edge = true;
    for (const node of order) {
      if (edge && node.type === "text") {
        node.text = cut(node.text || "");
      }
      edge = node.type === "hardBreak" || (edge && node.type === "text" && !node.text);
    }
  };
  trim(nodes, (text) => text.trimStart());
  trim([...nodes].reverse(), (text) => text.trimEnd());
  const shown = nodes.filter((node) => node.type !== "text" || node.text);
  while (shown[0]?.type === "hardBreak") {
    shown.shift();
  }
  while (shown[shown.length - 1]?.type === "hardBreak") {
    shown.pop();
  }
  return shown;
}

function withHeld(text: string, places: ReadonlySet<number>): string {
  let result = "";
  for (let i = 0; i < text.length; ) {
    const char = String.fromCodePoint(text.codePointAt(i));
    result += places.has(i) ? held(char) : char;
    i += char.length;
  }
  return result;
}

/** A text with its web addresses as links; what stands behind one ("see https://example.com.") is not part of it. */
function linked(node: JSONContent): JSONContent[] {
  const parts: JSONContent[] = [];
  let at = 0;
  const add = (text: string, href?: string) => {
    if (text) {
      parts.push({ ...node, text, ...(href ? { marks: [...(node.marks || []), { type: "link", attrs: { href } }] } : {}) });
    }
  };
  for (const match of node.text.matchAll(/(?<=^|[\s(\p{Ps}*_~])https?:\/\/[^\s<>"]+/giu)) {
    const address = match[0].replace(/[?!.,:;*_'"~)\]\p{Ps}\p{Pe}]+$/u, "");
    const href = webAddress(address);
    if (href) {
      add(node.text.slice(at, match.index));
      add(address, href);
      at = match.index + address.length;
    }
  }
  add(node.text.slice(at));
  return parts;
}

/**
 * Where bold, italic or struck text starts or ends in the middle of a word, or with punctuation at
 * its edge, Markdown sees no sign there: the letter on the other side is held, which ends and
 * starts with punctuation. Whether one was held.
 */
function besideSigns(before: JSONContent, after: JSONContent, holdBefore: Set<number>, holdAfter: Set<number>): boolean {
  const last = [...before.text].pop();
  const first = String.fromCodePoint(after.text.codePointAt(0));
  if (!last.trim() || !first.trim()) {
    return false;
  }
  const lastPlace = before.text.length - last.length;
  const opens = SIGNS.filter((mark) => has(after, mark) && !has(before, mark));
  const closes = SIGNS.filter((mark) => has(before, mark) && !has(after, mark));
  // text that is written with something at its edge: "`", "[" and ")", or a character held
  const sameLink = linkOf(before) === linkOf(after);
  const isEdge = (node: JSONContent, isHeld: boolean) => isHeld || has(node, "code") || (has(node, "link") && !sameLink);
  const isLastEdge = isEdge(before, holdBefore.has(lastPlace));
  const isFirstEdge = isEdge(after, holdAfter.has(0));
  // a sign beside another one stands beside punctuation
  const needs = (signs: string[], edge: boolean, char: string) =>
    signs.includes("italic") || signs.length > 1 || edge || /[\p{P}\p{S}]/u.test(char);
  if (opens.length && !closes.length && !isLastEdge && !isPunctuation(last) && needs(opens, isFirstEdge, first)) {
    holdBefore.add(lastPlace);
    return true;
  }
  if (closes.length && !opens.length && !isFirstEdge && !isPunctuation(first) && needs(closes, isLastEdge, last)) {
    holdAfter.add(0);
    return true;
  }
  return false;
}

/** The address and the title of the link a text is in; "" for none. */
const linkOf = (node: JSONContent): string => {
  const link = node.marks?.find((mark) => mark.type === "link");
  return link ? JSON.stringify([link.attrs?.href, link.attrs?.title ?? null]) : "";
};

/** What would make a heading, a list or a rule of a line: the text before the sign, and the sign. */
const LINE_SIGNS = [
  /^(\s*)#{1,6}(?:\s|$)/,
  /^(\s*)[-+](?:\s|$)/,
  /^(\s*)(?:-{2,}|=+)\s*$/,
  /^(\s*\d{1,9})[.)](?:\s|$)/,
];

function lineStart(nodes: JSONContent[], hold: Set<number>[]): void {
  const first = nodes.findIndex((node) => isText(node) && !!node.text.trim());
  if (first < 0 || nodes[first].marks?.length) {
    return;
  }
  const text = nodes.slice(first).map((node) => node.text || "").join("");
  for (const sign of LINE_SIGNS) {
    const match = sign.exec(text);
    if (match && match[1].length < nodes[first].text.length) {
      hold[first].add(match[1].length);
    }
  }
}
