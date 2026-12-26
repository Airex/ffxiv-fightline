import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild,
} from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { Editor, EditorOptions, JSONContent } from "@tiptap/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { localeFor } from "../../helpers/locale";
import { webAddress } from "../../helpers/webAddress";
import { AbilityIcons } from "./abilityIcons.extension";
import { HEADING, notesExtensions, SUBHEADING } from "./notesEditor.extensions";

/** An ability of the job, as the picker lists it: its name in the page's language. */
export interface NotesAbility {
  name: string;
  icon: string;
}

type Panel = "link" | "ability";

/** A button over the text. */
interface BarButton {
  key: string;
  label: string;
  icon?: string;
  /** Drawn in place of an icon. */
  glyph?: string;
  /** Its name is written beside it. */
  named?: boolean;
  /** What it does is on where the cursor is; none for a button that only does something once. */
  active?: () => boolean;
  disabled?: () => boolean;
  /** What it opens under the bar. */
  panel?: Panel;
  run: () => void;
}

let count = 0;

/**
 * A rich text editor of notes that are kept as Markdown: Tiptap, holding only what the notes are
 * drawn with (notesEditor.extensions.ts), so what is written here is what is read. The text goes
 * in and out as Markdown.
 */
@Component({
  selector: "notes-editor",
  templateUrl: "./notesEditor.component.html",
  // what is written looks as it will be drawn: the styles of the drawn notes come first
  styleUrls: ["../planNotes/planNotesText.component.css", "./notesEditor.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TranslatePipe, CustomScrollDirective, NzButtonComponent, ɵNzTransitionPatchDirective, NzWaveDirective, NzIconDirective],
})
export class NotesEditorComponent implements OnInit, OnDestroy {
  /** The Markdown the editor opens with; a later change of it is not taken. */
  @Input() value = "";
  @Input() maxLength = Infinity;
  /** The job's abilities, for the picker. */
  @Input() abilities: readonly NotesAbility[] = [];
  /** The icon of an ability by its name (`abilityIcons`), drawn before a name in bold. */
  @Input() icons: ReadonlyMap<string, string> = new Map();
  /** What the text is, read out: "Notes". */
  @Input() label = "";

  /** The Markdown after every change of the text. */
  @Output() changed = new EventEmitter<string>();

  @ViewChild("area", { static: true }) area: ElementRef<HTMLElement>;
  /** What is opened under the bar takes the cursor. */
  @ViewChild("address") set addressField(field: ElementRef<HTMLInputElement> | undefined) {
    field?.nativeElement.select();
  }
  @ViewChild("abilityList") set abilityList(list: ElementRef<HTMLElement> | undefined) {
    list?.nativeElement.querySelector("button")?.focus({ preventScroll: true });
  }

  readonly areaId = `notes-editor-${++count}`;
  editor: Editor;
  /** The text as it is now, in Markdown. */
  text = "";
  panel: Panel | null = null;
  /** What was typed as the address of a link is none. */
  badLink = false;

  /** The Markdown the editor makes of `value` itself: the same text, maybe with other signs. */
  private first = "";
  private readonly inCode = () => this.editor.isActive("codeBlock");

  readonly buttons: BarButton[][] = [
    [
      this.mark("bold", "bold", marker("rotation.notes.bar.bold"), () => this.editor.chain().focus().toggleBold().run()),
      this.mark("italic", "italic", marker("rotation.notes.bar.italic"), () => this.editor.chain().focus().toggleItalic().run()),
    ],
    [
      this.heading("heading", HEADING, marker("rotation.notes.bar.heading")),
      this.heading("subheading", SUBHEADING, marker("rotation.notes.bar.subheading")),
      this.block("bulletList", { icon: "unordered-list" }, marker("rotation.notes.bar.bulletList"), () => this.editor.chain().focus().toggleBulletList().run()),
      this.block("orderedList", { icon: "ordered-list" }, marker("rotation.notes.bar.numberedList"), () => this.editor.chain().focus().toggleOrderedList().run()),
      this.block("blockquote", { glyph: "\u201D" }, marker("rotation.notes.bar.quote"), () => this.editor.chain().focus().toggleBlockquote().run()),
      this.block("codeBlock", { icon: "code" }, marker("rotation.notes.bar.codeBlock"), () => this.editor.chain().focus().toggleCodeBlock().run()),
    ],
    [
      {
        key: "link", icon: "link", label: marker("rotation.notes.bar.link"), panel: "link", active: () => this.editor.isActive("link"),
        disabled: this.inCode, run: () => this.togglePanel("link"),
      },
      {
        key: "ability", icon: "thunderbolt", label: marker("rotation.notes.bar.ability"), named: true, panel: "ability",
        disabled: this.inCode, run: () => this.togglePanel("ability"),
      },
    ],
    [
      {
        key: "undo", icon: "undo", label: marker("fightline.toolbar.undo"), disabled: () => !this.editor.can().undo(),
        run: () => this.editor.chain().focus().undo().run(),
      },
      {
        key: "redo", icon: "redo", label: marker("fightline.toolbar.redo"), disabled: () => !this.editor.can().redo(),
        run: () => this.editor.chain().focus().redo().run(),
      },
    ],
  ];

  constructor(private translate: TranslateService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.editor = this.open();
    this.first = this.text = this.editor.getMarkdown();
    if (this.first === this.value.trimEnd()) {
      this.first = this.text = this.value;
    }
  }

  ngOnDestroy(): void {
    this.editor?.destroy();
  }

  private open(): Editor {
    const options: Partial<EditorOptions> = {
      element: this.area.nativeElement,
      extensions: notesExtensions([AbilityIcons.configure({ icons: this.icons })]),
      // its few rules are in the styles of the component
      injectCSS: false,
      editorProps: {
        attributes: { id: this.areaId, class: "ne-text", role: "textbox", "aria-multiline": "true", "aria-label": this.label },
        handleDOMEvents: {
          // a link of the text is written, not followed
          click: (_, event) => stay(event),
          auxclick: (_, event) => stay(event),
          // there are no pictures: the browser would open a dropped file in place of the page
          drop: (_, event) => {
            if (event.dataTransfer?.files.length) {
              event.preventDefault();
            }
            return false;
          },
        },
      },
      onTransaction: () => this.cdr.markForCheck(),
      onUpdate: () => this.updated(),
    };
    try {
      return new Editor({ ...options, content: this.value, contentType: "markdown" });
    } catch (error) {
      // a text the library cannot read (thousands of nested quotes) is there as it was typed
      console.error(error);
      return new Editor({ ...options, content: plain(this.value) });
    }
  }

  private updated(): void {
    const text = this.editor.getMarkdown();
    // back to the text it was opened with: that one, sign by sign
    this.text = text === this.first ? this.value : text;
    this.changed.emit(this.text);
    this.cdr.markForCheck();
  }

  /** There is nothing in it but empty lines. */
  get isEmpty(): boolean {
    return !this.text.trim();
  }

  get tooLong(): boolean {
    return this.text.length > this.maxLength;
  }

  get count(): string {
    return `${this.format(this.text.length)} / ${this.format(this.maxLength)}`;
  }

  format(value: number): string {
    return new Intl.NumberFormat(localeFor(this.translate.getCurrentLang())).format(value);
  }

  // ---------------------------------------------------------------- what the page asks

  focus(): void {
    this.editor.commands.focus("end");
  }

  /** Puts a text in an empty editor, as a change that can be undone, and the cursor in its first empty line. */
  insertMarkdown(markdown: string): void {
    if (!this.isEmpty) {
      return;
    }
    this.editor.commands.setContent(markdown, { contentType: "markdown", emitUpdate: true });
    let line: number | undefined;
    this.editor.state.doc.descendants((node, pos) => {
      if (line === undefined && node.isTextblock && !node.content.size) {
        line = pos + 1;
      }
    });
    this.editor.commands.focus(line ?? "end");
  }

  // ---------------------------------------------------------------- the bar

  private mark(key: string, icon: string, label: string, run: () => void): BarButton {
    return { key, icon, label, run, active: () => this.editor.isActive(key), disabled: this.inCode };
  }

  private block(key: string, look: { icon?: string; glyph?: string }, label: string, run: () => void): BarButton {
    return { key, ...look, label, run, active: () => this.editor.isActive(key) };
  }

  private heading(key: string, level: 2 | 3, label: string): BarButton {
    return {
      key, glyph: "H", label, active: () => this.editor.isActive("heading", { level }),
      run: () => this.editor.chain().focus().toggleHeading({ level }).run(),
    };
  }

  /** The arrow keys go along the bar, as in any toolbar. */
  moveInBar(event: KeyboardEvent): void {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) {
      return;
    }
    const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (at >= 0) {
      event.preventDefault();
      buttons[(at + step + buttons.length) % buttons.length].focus();
    }
  }

  private togglePanel(panel: Panel): void {
    this.badLink = false;
    this.panel = this.panel === panel ? null : panel;
  }

  /** Esc closes what is open under the bar, not the dialog the editor is in. */
  closePanel(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.panel = null;
    this.editor.commands.focus();
  }

  /** The address of the link the cursor is in. */
  get linkNow(): string {
    return this.editor.getAttributes("link").href || "";
  }

  /** The text selected, or the link the cursor is in, leads to the address; an empty one takes the link away. */
  setLink(typed: string): void {
    const text = typed.trim();
    if (!text) {
      this.editor.chain().focus().extendMarkRange("link").unsetLink().run();
      this.panel = null;
      return;
    }
    const href = webAddress(text) ?? (/^[^\s:/]+\.[^\s:/]+(?:\/\S*)?$/.test(text) ? webAddress("https://" + text) : undefined);
    if (!href) {
      this.badLink = true;
      return;
    }
    const chain = this.editor.chain().focus();
    if (this.editor.state.selection.empty && !this.editor.isActive("link")) {
      // nothing to lead there: the address is written too
      chain.insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href } }] }).unsetMark("link").run();
    } else {
      chain.extendMarkRange("link").setLink({ href }).run();
    }
    this.panel = null;
  }

  /** The name of the ability in bold; what is typed after it is not. */
  insertAbility(name: string): void {
    this.panel = null;
    this.editor.chain().focus().insertContent({ type: "text", text: name, marks: [{ type: "bold" }] }).unsetBold().run();
  }

  /** A press on the empty room under the text puts the cursor at its end. */
  focusBelow(event: MouseEvent): void {
    if (event.target === event.currentTarget && event.offsetX < this.area.nativeElement.clientWidth) {
      event.preventDefault();
      this.focus();
    }
  }
}

/** A click on a link of the text leaves the page where it is. */
function stay(event: Event): boolean {
  if ((event.target as HTMLElement | null)?.closest?.("a")) {
    event.preventDefault();
  }
  return false;
}

/** A text as it was typed: a paragraph for each line. */
const plain = (text: string): JSONContent => ({
  type: "doc",
  content: text.split("\n").map((line) => ({ type: "paragraph", ...(line ? { content: [{ type: "text", text: line }] } : {}) })),
});
