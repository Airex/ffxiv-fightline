import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { of } from "rxjs";
import { loadRotationJob } from "../../core/Rotation/jobs";
import { RotationJob } from "../../core/Rotation/model";
import { ROTATION_NOTES_MAX } from "../../core/Rotation/storage";
import { DialogService } from "../../services/DialogService";
import { RotationNotesDialogComponent } from "./rotationNotesDialog.component";

describe("the Notes dialog of a rotation", () => {
  let job: RotationJob;
  let ref: { close: jest.Mock; updateConfig: jest.Mock };
  let confirm: jest.Mock;
  let fixture: ComponentFixture<RotationNotesDialogComponent>;

  const root = () => fixture.nativeElement as HTMLElement;
  const outline = () => root().querySelector<HTMLButtonElement>(".rn-outline");
  /** The buttons of the foot are drawn by the modal, which is not here: what they call is called. */
  const dialog = () => fixture.componentInstance;
  /** What the X, Esc and a click beside the dialog do. */
  const dismiss = async () => {
    const goes = ref.updateConfig.mock.calls[0][0].nzOnCancel();
    await Promise.resolve();
    await Promise.resolve();
    return goes;
  };
  const write = (text: string) => {
    dialog().editor.editor.commands.setContent(text, { contentType: "markdown", emitUpdate: true });
    fixture.detectChanges();
  };
  const open = (text = "", lang = "en") => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    ref = { close: jest.fn(), updateConfig: jest.fn() };
    confirm = jest.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      imports: [RotationNotesDialogComponent],
      providers: [
        provideTranslateService(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: NzModalRef, useValue: ref },
        { provide: NZ_MODAL_DATA, useValue: { job, text, lang } },
        { provide: DialogService, useValue: { confirm } },
      ],
    });
    fixture = TestBed.createComponent(RotationNotesDialogComponent);
    fixture.detectChanges();
  };

  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });
  afterEach(() => {
    fixture.destroy();
    fixture = undefined;
  });

  it("closes with the text on Save, as Markdown", () => {
    open("one");
    write("## Why\n\n**Edge of Shadow** first");
    dialog().save();
    expect(ref.close).toHaveBeenCalledWith("## Why\n\n**Edge of Shadow** first");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("closes with the text it was given when nothing was written, and with an empty one when all is taken out", () => {
    open("* one");
    dialog().save();
    expect(ref.close).toHaveBeenCalledWith("* one");
    write("");
    dialog().save();
    expect(ref.close).toHaveBeenLastCalledWith("");
  });

  it("closes with nothing on Cancel, and without asking while nothing is written", async () => {
    open("one");
    await dialog().cancel();
    expect(ref.close).toHaveBeenCalledWith();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("asks before what is written is lost, however it is closed, and stays when the answer is no", async () => {
    open("one");
    write("two");
    confirm.mockResolvedValueOnce(false);
    // the dialog closes itself: the modal never does
    expect(await dismiss()).toBe(false);
    expect(confirm).toHaveBeenCalledWith("notes.leave.title", "notes.leave.content", "notes.leave.ok");
    expect(ref.close).not.toHaveBeenCalled();

    // asked once at a time
    let answer: (leave: boolean) => void;
    confirm.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    dismiss();
    dismiss();
    expect(confirm).toHaveBeenCalledTimes(2);
    answer(true);
    await new Promise((resolve) => setTimeout(resolve));
    expect(ref.close).toHaveBeenCalledTimes(1);
    expect(ref.close).toHaveBeenCalledWith();
  });

  it("offers an outline while the text is empty, in the page's language", () => {
    open("one");
    expect(outline()).toBeNull();

    open();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("de", { rotation: { notes: { outline: { why: "Warum", abilities: "Achten", fight: "Anpassen", alternatives: "Alternativen" } } } });
    translate.use("de");
    outline().click();
    fixture.detectChanges();
    const written = [...root().querySelectorAll(".ne-text > *")].map((e) => [e.tagName, e.textContent]);
    expect(written).toEqual([["H3", "Warum"], ["P", ""], ["H3", "Achten"], ["P", ""], ["H3", "Anpassen"], ["P", ""], ["H3", "Alternativen"], ["P", ""]]);
    expect(dialog().text.split("\n").filter(Boolean)).toEqual(["## Warum", "## Achten", "## Anpassen", "## Alternativen"]);
    expect(outline()).toBeNull();
  });

  it("does not save a text that is too long", () => {
    open();
    write("a".repeat(ROTATION_NOTES_MAX));
    expect(dialog().tooLong).toBe(false);
    write("a".repeat(ROTATION_NOTES_MAX + 1));
    expect(dialog().tooLong).toBe(true);
    dialog().save();
    expect(ref.close).not.toHaveBeenCalled();
    expect(root().querySelector(".ne-too-long")).not.toBeNull();
  });

  it("lists the abilities of the job in the page's language, each name once, and knows their icons in all", () => {
    open("**Edge of Shadow**", "de");
    const names = dialog().abilities.map((a) => a.name);
    expect(names).toContain(job.actions[0].name.de);
    expect(new Set(names).size).toBe(names.length);
    expect(root().querySelectorAll(".ne-text .notes-ability")).toHaveLength(1);
  });
});
