import { Component, Input } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { ROTATIONS_KEY } from "../../core/Rotation/storage";
import { DialogService } from "../../services/DialogService";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { RotationComponent } from "./rotation.component";
import { VIEW_KEY } from "./rotation.view";

@Component({ selector: "toolbar", template: "<ng-content></ng-content>" })
class ToolbarStubComponent {
  @Input() showHome = false;
  @Input() helpSection = "";
}

describe("the notes in the rotation planner", () => {
  let fixture: ComponentFixture<RotationComponent>;
  let dialogs: { openRotationNotes: jest.Mock };

  const page = () => fixture.componentInstance;
  const root = () => fixture.nativeElement as HTMLElement;
  const button = () => root().querySelector<HTMLButtonElement>(".rp-notes");
  const dot = () => button().querySelector(".rp-notes-dot");
  const field = () => root().querySelector<HTMLTextAreaElement>(".rp-note-field textarea");
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  };
  const saved = () => JSON.parse(localStorage.getItem(ROTATIONS_KEY)).items[0].doc;
  /** The rotation is saved a moment after a change. */
  const saving = () => new Promise((resolve) => setTimeout(resolve, 450));
  const type = (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event("change"));
    fixture.detectChanges();
  };
  /** The open panel with this class; the panels are drawn in the overlay of the page. */
  const panel = async (name: string) => {
    page().open[name] = true;
    await settle();
    return document.querySelector<HTMLElement>(name === "share" ? ".rp-share-panel" : ".rp-view");
  };

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem("lang", "en");
    dialogs = { openRotationNotes: jest.fn() };
    TestBed.configureTestingModule({
      imports: [RotationComponent],
      providers: [
        provideRouter([]), provideTranslateService(), provideNoopAnimations(), LanguageService,
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: DialogService, useValue: dialogs },
        { provide: ScreenNotificationsService, useValue: { info: jest.fn(), success: jest.fn(), warn: jest.fn(), error: jest.fn() } },
        { provide: rotationGalleryServiceToken, useValue: {} },
        { provide: gameServiceToken, useValue: { jobRegistry: { getJobs: () => [{ name: "DRK", icon: "drk.png" }], getAbilityForJob: (): undefined => undefined } } },
      ],
    });
    TestBed.overrideComponent(RotationComponent, { remove: { imports: [ToolbarComponent] }, add: { imports: [ToolbarStubComponent] } });
    fixture = TestBed.createComponent(RotationComponent);
    fixture.detectChanges();
    await settle();
    await page().newRotation("DRK");
    page().loadExample();
    await settle();
  });
  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
  });

  it("open from their button; Save changes the rotation in one step, and the dot says that there are some", async () => {
    expect(dot()).toBeNull();
    dialogs.openRotationNotes.mockResolvedValueOnce("## Why\n");
    button().click();
    await settle();
    expect(dialogs.openRotationNotes).toHaveBeenCalledWith({ job: page().job, text: "", lang: "en" });
    expect(page().doc.notes).toBe("## Why");
    expect(dot().getAttribute("aria-label")).toBe("rotation.notes.dot");
    await saving();
    expect(saved().notes).toBe("## Why");

    page().undo();
    fixture.detectChanges();
    expect(page().doc.notes).toBeUndefined();
    expect(page().doc.steps.length).toBeGreaterThan(0);
    expect(dot()).toBeNull();
    page().redo();
    dialogs.openRotationNotes.mockResolvedValueOnce(undefined);
    button().click();
    await settle();
    expect(dialogs.openRotationNotes).toHaveBeenLastCalledWith({ job: page().job, text: "## Why", lang: "en" });
    // closed without Save
    expect(page().doc.notes).toBe("## Why");
    expect(page().canRedo).toBe(false);
  });

  it("on an ability are written in the side panel, after the pull and before it, and taken when the field is left", async () => {
    page().selected = { part: "main", index: 1 };
    fixture.detectChanges();
    expect([field().value, field().maxLength, field().rows]).toEqual(["", 300, 2]);
    type("  weave\nit ");
    expect(page().doc.steps[1].n).toBe("weave it");
    expect(field().value).toBe("weave it");
    expect(root().querySelectorAll(".rt-noted")).toHaveLength(1);
    // a note alone does not make the dot of the rotation's notes
    expect(dot()).toBeNull();

    page().selected = { part: "prepull", index: 0 };
    fixture.detectChanges();
    expect(field().value).toBe("");
    type("early");
    expect(page().doc.prepull[0].n).toBe("early");
    expect(root().querySelectorAll(".rt-noted")).toHaveLength(2);
    await saving();
    expect([saved().steps[1].n, saved().prepull[0].n]).toEqual(["weave it", "early"]);

    // each is a step to undo
    page().undo();
    fixture.detectChanges();
    expect([page().doc.steps[1].n, page().doc.prepull[0].n]).toEqual(["weave it", undefined]);
    page().undo();
    expect(page().doc.steps[1].n).toBeUndefined();
  });

  it("on an ability are not lost, nor given to another, when another one is pressed on the track", () => {
    document.body.append(root());
    page().selected = { part: "main", index: 1 };
    fixture.detectChanges();
    const written = field();
    written.focus();
    written.value = "weave it";
    // as a browser does when a field that was typed in loses the cursor
    written.addEventListener("blur", () => written.dispatchEvent(new Event("change")), { once: true });
    const other = page().result.placed.find((p) => p.part !== "prepull" && p.index === 3);
    page().stepDown({ event: { button: 0, clientX: 0, clientY: 0, preventDefault: () => undefined } as PointerEvent, placed: other });
    window.dispatchEvent(new MouseEvent("pointerup"));
    fixture.detectChanges();
    expect(page().selected).toEqual({ part: "main", index: 3 });
    expect([page().doc.steps[1].n, page().doc.steps[3].n]).toEqual(["weave it", undefined]);
    expect(field().value).toBe("");
  });

  it("are not in a link, and Share says so only when there are some", async () => {
    let share = await panel("share");
    expect(share.querySelector(".rp-share-notes")).toBeNull();
    page().selected = { part: "main", index: 1 };
    fixture.detectChanges();
    const before = page().link;
    type("weave it");
    expect(page().link).toBe(before);
    share = await panel("share");
    expect(share.querySelector(".rp-share-notes").textContent).toBe("rotation.notes.shareHint");
  });

  it("have a View option, on at first and kept when it is switched off", async () => {
    page().selected = { part: "main", index: 1 };
    fixture.detectChanges();
    type("weave it");
    const view = await panel("view");
    const row = [...view.querySelectorAll<HTMLButtonElement>(".tp-switch-row")].find((r) => r.textContent.includes("rotation.notes.view"));
    expect(row.getAttribute("aria-checked")).toBe("true");
    expect(row.querySelector("svg").children).toHaveLength(1);
    row.click();
    fixture.detectChanges();
    expect(root().querySelector(".rt-noted")).toBeNull();
    expect(JSON.parse(localStorage.getItem(VIEW_KEY)).notes).toBe(false);
  });
});
