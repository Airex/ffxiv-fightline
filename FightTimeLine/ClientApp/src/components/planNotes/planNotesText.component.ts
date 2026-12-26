import {
  AfterViewChecked, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnDestroy, SecurityContext, ViewChild,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { Subscription } from "rxjs";
import { abilityKey } from "../../core/Rotation/notes";
import { copyText } from "../../pages/fightline/planAccess";
import { abilityImage } from "./abilityImage";

/** How long the Copy button says that the text was copied. */
const COPIED_MS = 1500;

/**
 * The notes of a plan as they are drawn: their Markdown as HTML (see planNotes.markdown.ts),
 * through Angular's sanitiser, and a Copy button on each code block. The notes of a rotation are
 * drawn here too, with the icons of the abilities they name.
 */
@Component({
  selector: "planNotesText",
  template: `<div #body class="notes-text" [innerHTML]="html"></div>`,
  styleUrls: ["./planNotesText.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class PlanNotesTextComponent implements AfterViewChecked, OnDestroy {
  @ViewChild("body", { static: true }) body: ElementRef<HTMLElement>;

  /** The icon of an ability by its name (`abilityIcons`): it goes before the name where that is in bold. None without. */
  @Input() abilityIcons?: ReadonlyMap<string, string>;

  html = "";
  /** The HTML that has its Copy buttons. */
  private finished = "";
  /** The icons it has. */
  private finishedIcons: ReadonlyMap<string, string> | undefined;
  private wanted: string | undefined;
  private readonly timers = new Map<HTMLButtonElement, ReturnType<typeof setTimeout>>();
  private readonly sub: Subscription;

  constructor(private translate: TranslateService, private cdr: ChangeDetectorRef, private sanitizer: DomSanitizer) {
    this.sub = this.translate.onLangChange.subscribe(() =>
      this.buttons().forEach((button) => this.say(button, marker("notes.copy")))
    );
  }

  @Input() set text(text: string) {
    this.wanted = text;
    // the Markdown library is loaded with the notes that need it, not with every plan
    import("./planNotes.markdown").then(({ notesHtml, plainHtml }) => {
      // the last text counts, whatever loads first
      if (text !== this.wanted) {
        return;
      }
      try {
        // the binding does it too; here, as the sanitiser gives up on some HTML with an error, and
        // in the drawing of the page a text somebody wrote would stop the page
        this.html = this.sanitizer.sanitize(SecurityContext.HTML, notesHtml(text)) || "";
      } catch (error) {
        console.error(error);
        this.html = plainHtml(text);
      }
      this.cdr.markForCheck();
    });
  }

  ngAfterViewChecked(): void {
    const another = this.html !== this.finished;
    if (another) {
      this.finished = this.html;
      this.forgetTimers();
      this.body.nativeElement.querySelectorAll("pre").forEach((block) => this.addCopy(block));
    }
    if (another || this.abilityIcons !== this.finishedIcons) {
      this.finishedIcons = this.abilityIcons;
      this.addIcons();
    }
  }

  ngOnDestroy(): void {
    this.wanted = undefined;
    this.forgetTimers();
    this.sub.unsubscribe();
  }

  /** Made here, as the buttons are: a picture never comes from the text. */
  private addIcons(): void {
    this.body.nativeElement.querySelectorAll(".notes-ability").forEach((image) => image.remove());
    if (!this.abilityIcons) {
      return;
    }
    this.body.nativeElement.querySelectorAll("strong").forEach((name) => {
      const icon = this.abilityIcons.get(abilityKey(name.textContent));
      if (icon) {
        name.prepend(abilityImage(icon));
      }
    });
  }

  /** The button is made here: the sanitiser lets none through from the text. */
  private addCopy(block: HTMLElement): void {
    const text = block.textContent;
    const frame = document.createElement("div");
    frame.className = "notes-code";
    block.replaceWith(frame);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "notes-copy";
    button.setAttribute("aria-live", "polite");
    this.say(button, marker("notes.copy"));
    button.addEventListener("click", async () => {
      const copied = await copyText(text, navigator.clipboard);
      this.say(button, copied ? marker("notes.copied") : marker("notes.copyFailed"));
      clearTimeout(this.timers.get(button));
      this.timers.set(button, setTimeout(() => this.say(button, marker("notes.copy")), COPIED_MS));
    });
    frame.append(button, block);
  }

  private say(button: HTMLButtonElement, key: string): void {
    button.textContent = this.translate.instant(key);
  }

  private buttons(): HTMLButtonElement[] {
    return Array.from(this.body.nativeElement.querySelectorAll<HTMLButtonElement>(".notes-copy"));
  }

  private forgetTimers(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
  }
}
