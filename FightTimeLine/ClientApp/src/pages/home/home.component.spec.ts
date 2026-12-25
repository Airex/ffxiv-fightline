// the test helpers first, as the other specs: loading the services first meets some of them half loaded
import "../../tests/testFunctions";
import { DatePipe, NgClass, NgTemplateOutlet } from "@angular/common";
import { Component, inject, NO_ERRORS_SCHEMA } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { provideTranslateService, TranslatePipe, TranslateService } from "@ngx-translate/core";
import { Subject } from "rxjs";
import { GALLERY_PATH } from "../../core/Gallery";
import { HomeComponent } from "./home.component";

const router = { navigateByUrl: jest.fn() };
const dialogs = { isAnyDialogOpened: false };

/** The page over the few things it reads as it opens, without its parts, which need services of their own. */
@Component({
  selector: "home-under-test",
  templateUrl: "./home.component.html",
  imports: [NgClass, NgTemplateOutlet, FormsModule, DatePipe, TranslatePipe],
  schemas: [NO_ERRORS_SCHEMA],
})
class HomeUnderTestComponent extends HomeComponent {
  constructor() {
    super(
      { authenticated: false, authenticatedChanged: new Subject() } as never,
      { on: () => new Subject() } as never,
      { showImport: true } as never,
      {} as never,
      dialogs as never,
      router as never,
      { load: () => ({ activities: [] as unknown[] }) } as never,
      { load: () => ({}) } as never,
      inject(TranslateService)
    );
  }
}

describe("Published plans on the home page", () => {
  let fixture: ComponentFixture<HomeUnderTestComponent>;

  const press = (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));

  beforeEach(() => {
    router.navigateByUrl.mockClear();
    dialogs.isAnyDialogOpened = false;
    TestBed.configureTestingModule({ imports: [HomeUnderTestComponent], providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(HomeUnderTestComponent);
    fixture.detectChanges();
  });

  it("is the last action of the Start column, and opens the page", () => {
    const actions = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(".start .actions .action")];
    const last = actions.at(-1);

    expect(last.querySelector(".action-name").textContent).toBe("home.publishedPlans");
    expect(last.querySelector("kbd").textContent).toBe("P");
    last.click();
    expect(router.navigateByUrl.mock.calls).toEqual([[GALLERY_PATH]]);
  });

  it("has the key P, which types in a field and does nothing under a dialog", () => {
    press("p");
    expect(router.navigateByUrl.mock.calls).toEqual([[GALLERY_PATH]]);

    press("p", (fixture.nativeElement as HTMLElement).querySelector("input"));
    press("p", document.body, { ctrlKey: true });
    dialogs.isAnyDialogOpened = true;
    press("p");
    expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
  });
});
