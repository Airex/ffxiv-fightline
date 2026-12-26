import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { PlanNotesTextComponent } from "./planNotesText.component";

const ICON = "/assets/images/ffhqicons/DarkKnight/edge.png";
const icons: ReadonlyMap<string, string> = new Map([["edge of shadow", ICON], ["schattenscharte", ICON]]);

describe("the abilities named in drawn notes", () => {
  let fixture: ComponentFixture<PlanNotesTextComponent>;
  const body = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(".notes-text");
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const draw = async (text: string, map?: ReadonlyMap<string, string>) => {
    fixture = TestBed.createComponent(PlanNotesTextComponent);
    fixture.componentRef.setInput("text", text);
    if (map) {
      fixture.componentRef.setInput("abilityIcons", map);
    }
    await settle();
  };
  const images = () => [...body().querySelectorAll("img")];

  // the library is loaded with the first notes: here before, so that no test waits for it
  beforeAll(() => import("./planNotes.markdown"));
  beforeEach(() => TestBed.configureTestingModule({ imports: [PlanNotesTextComponent], providers: [provideTranslateService()] }));

  it("have their icon before the name where it is in bold and nothing else is", async () => {
    await draw("Hold **Edge of Shadow**, **_SCHATTENSCHARTE_** and ** x**. **Edge of Shadow late**, Edge of Shadow, _Edge of Shadow_", icons);
    expect(images()).toHaveLength(2);
    for (const image of images()) {
      expect([image.getAttribute("src"), image.getAttribute("alt"), image.className]).toEqual([ICON, "", "notes-ability"]);
      expect(image.parentElement.tagName).toBe("STRONG");
      expect(image.parentElement.firstChild).toBe(image);
    }
    // it is a picture, no text: what is copied is the name
    expect(body().querySelector("strong").textContent).toBe("Edge of Shadow");
  });

  it("have it once, however often the page is drawn, and again with another text or other icons", async () => {
    await draw("**Edge of Shadow**", icons);
    await settle();
    fixture.detectChanges();
    expect(images()).toHaveLength(1);

    fixture.componentRef.setInput("text", "**Edge of Shadow** and **Edge of Shadow**");
    await settle();
    expect(images()).toHaveLength(2);

    fixture.componentRef.setInput("abilityIcons", new Map([["edge of shadow", "/other.png"]]));
    await settle();
    expect(images().map((i) => i.getAttribute("src"))).toEqual(["/other.png", "/other.png"]);
    fixture.componentRef.setInput("abilityIcons", undefined);
    await settle();
    expect(images()).toHaveLength(0);
  });

  it("are drawn as before without the icons", async () => {
    await draw("**Edge of Shadow** and `code`");
    expect(body().innerHTML.trim()).toBe("<p><strong>Edge of Shadow</strong> and <code>code</code></p>");
  });

  it("bring no picture and no script of a hostile text with them", async () => {
    await draw(
      '<script>alert(1)</script> <img src=x onerror="alert(1)"> [x](javascript:alert(1)) ![p](https://example.com/a.png) **<img src=x onerror=alert(1)>** **Edge of Shadow**',
      new Map([...icons, ["<img src=x onerror=alert(1)>", '"><script>alert(1)</script>']])
    );
    expect(body().querySelectorAll("script, [onerror]")).toHaveLength(0);
    expect(images().every((image) => image.className === "notes-ability")).toBe(true);
    // the name with markup in it is text, and so is what stands for its address
    expect(images()).toHaveLength(2);
    expect(images()[0].getAttribute("src")).toBe('"><script>alert(1)</script>');
    expect([...body().querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["https://example.com/a.png"]);
    expect(body().textContent).toContain("<script>alert(1)</script>");
  });
});
