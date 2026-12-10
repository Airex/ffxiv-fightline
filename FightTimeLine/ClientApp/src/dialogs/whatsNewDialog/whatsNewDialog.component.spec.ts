import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { IChangeNote } from "../../services/changeNotes.service";
import { WhatsNewDialogComponent } from "./whatsNewDialog.component";

// ngx-markdown loads marked, an ES module jest does not run; the component only names these
jest.mock("ngx-markdown", () => ({ MarkdownComponent: class {}, provideMarkdown: () => [] }));

describe("WhatsNewDialogComponent", () => {
  const note = (key: string, y: number, m: number, d: number): IChangeNote => ({ key, date: new Date(y, m - 1, d) });
  const notes = Array.from({ length: 13 }, (_, i) => note(`${i + 1}.1.2020`, 2020, 1, i + 1));
  let dialogRef: { destroy: jest.Mock };

  const open = (given: IChangeNote[] | null, lang = "en") =>
    new WhatsNewDialogComponent(
      dialogRef as unknown as NzModalRef,
      given,
      { getCurrentLang: () => lang } as unknown as TranslateService
    );

  beforeEach(() => (dialogRef = { destroy: jest.fn() }));

  it("shows the latest update first, whatever order the notes came in", () => {
    const dialog = open(notes);

    expect(dialog.shown.map((n) => n.key)).toEqual(["13.1.2020"]);
    expect(dialog.remaining).toBe(12);
  });

  // the notes were kept by browsers for 30 days: a new address leaves those copies unused
  it("asks for the notes of a release at an address of this release", () => {
    expect(open(notes).noteUrl("8.12.2026")).toBe("./assets/changelog/8.12.2026.md?v=2");
  });

  it("shows ten earlier updates at a time", () => {
    const dialog = open(notes);

    dialog.more();
    expect(dialog.shown.length).toBe(11);
    expect(dialog.remaining).toBe(2);

    dialog.more();
    expect(dialog.shown.length).toBe(13);
    expect(dialog.remaining).toBe(0);
  });

  it("shows nothing without notes", () => {
    const dialog = open(null);

    expect(dialog.shown).toEqual([]);
    expect(dialog.remaining).toBe(0);
  });

  it("tells other languages that the notes are in English", () => {
    expect(open(notes).englishOnly).toBe(false);
    expect(open(notes, "de").englishOnly).toBe(true);
  });

  it("closes", () => {
    open(notes).close();

    expect(dialogRef.destroy).toHaveBeenCalled();
  });
});
