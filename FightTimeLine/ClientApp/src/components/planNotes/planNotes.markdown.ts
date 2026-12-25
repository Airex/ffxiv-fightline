import { Marked, Tokens } from "marked";
import { Utils } from "../../core/Utils";

/*
 * Draws the notes of a plan, which anybody can have written: the plan can be another person's.
 * The library is the one the help is drawn with, in an instance of its own, so that neither
 * changes how the other draws. What it gives still goes through Angular's sanitiser, as HTML.
 */

/** The address when it can be a link: a whole one, of http or https. */
function webAddress(href: string): string | undefined {
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const escape = (text: string): string => Utils.escapeHtml(text);

const linkTo = (address: string, title: string | null | undefined, label: string): string =>
  `<a href="${escape(address)}"${title ? ` title="${escape(title)}"` : ""} target="_blank" rel="noopener noreferrer nofollow">${label}</a>`;

/** What a picture is called: its text, or its address when it has none. */
const pictureName = (picture: Tokens.Image): string => picture.text.trim() || picture.href;

const drawer = new Marked({
  gfm: true,
  // a line typed is a line shown
  breaks: true,
  tokenizer: {
    // no HTML: a tag is text like any other, also the <se.1> of a macro
    html: () => undefined,
    tag: () => undefined,
    // "[MT]: Rampart" is a line of the notes, not the address of a link kept apart, which is not shown
    def: () => undefined,
  },
  renderer: {
    // nothing comes here while the tokenizer finds no HTML; if it did, it would be text too
    html: ({ text }) => escape(text),
    // one size down: the title of the panel is above it
    heading({ tokens, depth }) {
      const size = Math.min(depth + 1, 6);
      return `<h${size}>${this.parser.parseInline(tokens)}</h${size}>\n`;
    },
    // without the break the library adds at the end: Copy takes the text of the block
    code: ({ text, codeBlockStyle }) =>
      `<pre><code>${escape(codeBlockStyle === "indented" ? text.replace(/\n$/, "") : text)}</code></pre>\n`,
    // a field for a tick would be taken out by the sanitiser
    checkbox: ({ checked }) => (checked ? "\u2611 " : "\u2610 "),
    // an address that is no link stays as it was typed
    link(token) {
      const address = webAddress(token.href);
      if (!address) {
        return escape(token.raw);
      }
      // a picture in a link is its text: there is no link in a link
      const label = token.tokens.map((t) =>
        t.type === "image" ? { type: "text", raw: t.raw, text: pictureName(t as Tokens.Image) } : t
      );
      return linkTo(address, token.title, this.parser.parseInline(label));
    },
    // never loaded: a link to it
    image(token) {
      const address = webAddress(token.href);
      return address ? linkTo(address, token.title, escape(pictureName(token))) : escape(token.raw);
    },
  },
});

/** The text as it was typed, as HTML. */
export const plainHtml = (text: string): string => `<pre><code>${escape(text)}</code></pre>`;

/** The HTML of the notes. Text the library cannot read (thousands of nested quotes) is shown as it was typed. */
export function notesHtml(text: string): string {
  try {
    return drawer.parse(text, { async: false });
  } catch (error) {
    console.error(error);
    return plainHtml(text);
  }
}
