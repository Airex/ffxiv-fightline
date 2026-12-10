import { HttpClient } from "@angular/common/http";
import { ChangeDetectorRef } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { of, Subject } from "rxjs";
import { HELP_LANGUAGES } from "./help.sections";
import { HelpDialogComponent } from "./helpDialog.component";

// ngx-markdown loads marked, an ES module jest does not run; the component only names these
jest.mock("ngx-markdown", () => ({ MarkdownComponent: class {}, provideMarkdown: () => [] }));

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("HelpDialogComponent", () => {
  let answers: Subject<string>[];
  let langChange: Subject<unknown>;
  let cdr: { markForCheck: jest.Mock };
  let language: string;

  const open = () => {
    const dialog = new HelpDialogComponent(
      { destroy: jest.fn() } as unknown as NzModalRef,
      { get: () => { const a = new Subject<string>(); answers.push(a); return a; } } as unknown as HttpClient,
      {
        getCurrentLang: () => language,
        onLangChange: langChange,
        get: (key: string) => of(key),
        instant: (key: string) => key,
      } as unknown as TranslateService,
      cdr as unknown as ChangeDetectorRef,
      null);
    dialog.ngOnInit();
    return dialog;
  };

  const answerAll = (text = "text") => {
    for (const a of answers.splice(0)) {
      a.next(text);
      a.complete();
    }
  };

  beforeEach(() => {
    answers = [];
    langChange = new Subject();
    cdr = { markForCheck: jest.fn() };
    language = "de";
  });

  it("marks the view when the texts for the search arrive", () => {
    open();
    expect(cdr.markForCheck).not.toHaveBeenCalled();

    answerAll();

    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  // the reference is made from the job data, not a file: its tables are searched too
  it("finds an ability in the mitigation reference", () => {
    const dialog = open();
    answerAll();

    dialog.search("Holy Sheltron");

    expect(dialog.groups.flatMap((g) => g.sections.map((s) => s.id))).toEqual(["mitigation-reference"]);
  });

  it("marks the view when a section falls back to English", () => {
    const dialog = open();

    dialog.onMarkdownError();

    expect(dialog.shownLanguage).toBe(HELP_LANGUAGES[0]);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("marks the view when the language changes", () => {
    open();
    language = "fr";

    langChange.next({});

    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });
});
