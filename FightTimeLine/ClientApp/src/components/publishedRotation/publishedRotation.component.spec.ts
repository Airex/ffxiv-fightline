import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { Role } from "../../core/Models";
import { formatPreview, PublishedRotation } from "../../core/RotationGallery";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { PublishedRotationComponent } from "./publishedRotation.component";

const rotationOf = (change: Partial<PublishedRotation> = {}): PublishedRotation => ({
  id: "a".repeat(32), title: "Standard opener", description: null, owner: "Alice", job: "DRK", level: 100,
  preview: formatPreview({ before: [{ icon: "tbn.png", at: -3, gcd: false }], steps: [{ icon: "slash.png", gcd: true }] }),
  pps: 1812.44, gcd: 250, opener: 31, loop: 120, buffs: false, likes: 7, liked: false, bookmarked: false, updatedSince: false,
  published: "2026-12-20T10:00:00Z", modified: "2026-12-24T10:00:00Z", mine: false, canRemove: false, removed: null, ...change,
});

describe("a published rotation as the page lists it", () => {
  let fixture: ComponentFixture<PublishedRotationComponent>;

  const draw = (rotation: PublishedRotation, inputs: Record<string, unknown> = {}) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [PublishedRotationComponent],
      providers: [
        provideRouter([]), provideTranslateService(), provideNoopAnimations(), LanguageService,
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: gameServiceToken, useValue: { jobRegistry: { getJob: (name: string) =>
          name === "DRK" ? { name, role: Role.Tank, icon: "drk.png", fullName: "Dark Knight" } : undefined } } },
      ],
    });
    fixture = TestBed.createComponent(PublishedRotationComponent);
    Object.entries({ rotation, ...inputs }).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => localStorage.setItem("lang", "en"));
  afterEach(() => localStorage.clear());

  it("is a link to the rotation's page, with its rail and its numbers", () => {
    const e = draw(rotationOf());
    expect(e.querySelector("a.card-link").getAttribute("href")).toBe("/rotations/" + "a".repeat(32));
    expect(e.querySelector(".item").className).toContain("rows");
    expect(e.querySelector(".item").className).toContain("tank");
    // the rail plays when the row is pointed at
    expect(e.querySelector(".item").classList).toContain("rail-play");
    expect(e.querySelectorAll("rotation-rail img")).toHaveLength(2);
    expect([...e.querySelectorAll(".fact b")].map((b) => b.textContent)).toEqual(["1,812.4", "2.50", "31 s", "120 s"]);
    expect(e.querySelector(".tag")).toBeNull();
  });

  it("leaves the loop out without one, and says when party buffs are counted", () => {
    const e = draw(rotationOf({ loop: 0, buffs: true }));
    expect(e.querySelectorAll(".fact")).toHaveLength(3);
    expect(e.querySelector(".tag.quiet").textContent).toContain("rotationGallery.fact.buffs");
  });

  it("shows a title with markup in it as text", () => {
    const title = '<img src=x onerror="alert(1)">';
    const e = draw(rotationOf({ title, owner: "<b>Bob</b>" }));
    expect(e.querySelector(".card-link").textContent).toBe(title);
    expect(e.querySelector(".title img, .by b")).toBeNull();
  });

  it("shows the description as text, whole in its title: on a row under the date, on a card under the head", () => {
    const description = "Holds both <b>charges</b>\nfor the burst.";
    const row = draw(rotationOf({ description }));
    const line = row.querySelector<HTMLElement>(".who .date + .description");
    expect([line.textContent, line.title, line.children.length]).toEqual([description, description, 0]);
    // it lies over the link, and opens the rotation all the same
    const opened = jest.fn((e: Event) => e.preventDefault());
    row.querySelector(".card-link").addEventListener("click", opened);
    line.click();
    expect(opened).toHaveBeenCalledTimes(1);

    const card = draw(rotationOf({ description }), { view: "cards" });
    expect(card.querySelectorAll(".description")).toHaveLength(1);
    expect(card.querySelector(".who + .description").textContent).toBe(description);
    expect(card.querySelector(".item").classList).toContain("described");
  });

  it("has no room for a description it does not have", () => {
    for (const view of ["rows", "cards"]) {
      const e = draw(rotationOf(), { view });
      expect(e.querySelector(".description")).toBeNull();
      expect(e.querySelector(".item").classList).not.toContain("described");
    }
  });

  it("is there without a rail when its preview cannot be read, and with the letters of a job it does not know", () => {
    const e = draw(rotationOf({ job: "XYZ", preview: '{"v":1,"before":[],"steps":[["../x.png",1]]}' }));
    expect(e.querySelector("rotation-rail")).toBeNull();
    expect(e.querySelector(".job-letters").textContent).toBe("XYZ");
    expect(e.querySelector(".card-link").textContent).toBe("Standard opener");
  });

  it("asks for a like and a bookmark, whose buttons wait while one is on its way", () => {
    const e = draw(rotationOf({ liked: true }));
    const asked: string[] = [];
    fixture.componentInstance.like.subscribe(() => asked.push("like"));
    fixture.componentInstance.bookmark.subscribe(() => asked.push("bookmark"));
    e.querySelector<HTMLButtonElement>(".act.like").click();
    e.querySelector<HTMLButtonElement>(".act.bookmark").click();
    expect(asked).toEqual(["like", "bookmark"]);
    expect(e.querySelector(".act.like").getAttribute("aria-pressed")).toBe("true");
    fixture.componentRef.setInput("busy", true);
    fixture.detectChanges();
    expect(e.querySelector<HTMLButtonElement>(".act.like").disabled).toBe(true);
  });

  it("shows its owner the likes as a number and a menu, and why a moderator removed it", () => {
    const e = draw(rotationOf({ mine: true, canRemove: true, removed: { reason: "Names", date: "2026-12-24T10:00:00Z" } }));
    expect(e.querySelector(".act.like")).toBeNull();
    expect(e.querySelector(".likes").textContent).toContain("7");
    expect(e.querySelector(".act.more")).not.toBeNull();
    expect(e.querySelector(".act.bookmark")).toBeNull();
    expect(e.querySelector(".removed").textContent).toContain("rotationGallery.removed");
  });

  it("tells that it was updated since only where it is asked to", () => {
    expect(draw(rotationOf({ updatedSince: true })).querySelector(".tag.updated")).toBeNull();
    expect(draw(rotationOf({ updatedSince: true }), { tellUpdated: true }).querySelector(".tag.updated")).not.toBeNull();
  });

  it("is a card with the job's picture behind it, and has neither link nor buttons when it is only shown", () => {
    expect(draw(rotationOf(), { view: "cards" }).querySelector(".item.cards .crest").getAttribute("src")).toBe("drk.png");
    const still = draw(rotationOf(), { still: true });
    expect(still.querySelector("a, button")).toBeNull();
    expect(still.querySelector(".item").classList).not.toContain("rail-play");
    expect(still.querySelector("rotation-rail")).not.toBeNull();
  });
});
