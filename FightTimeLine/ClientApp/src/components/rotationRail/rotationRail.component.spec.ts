import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import type { RotationPreview } from "../../core/RotationGallery";
import { RotationRailComponent } from "./rotationRail.component";

// the project has no @types/node: what the specs use of Node
declare const __dirname: string;
declare function require(id: string): any;

const PREVIEW: RotationPreview = {
  before: [{ icon: "tbn.png", at: -3, gcd: false }],
  steps: [{ icon: "slash.png", gcd: true }, { icon: "edge.png", gcd: false }],
};

describe("the rail", () => {
  const draw = (inputs: Record<string, unknown> = {}) => {
    TestBed.configureTestingModule({ imports: [RotationRailComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(RotationRailComponent);
    Object.entries({ preview: PREVIEW, ...inputs }).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  };

  it("draws the icons in order, hidden from screen readers", () => {
    const { element } = draw();
    expect(element.getAttribute("aria-hidden")).toBe("true");
    expect([...element.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(
      ["tbn", "slash", "edge"].map((name) => `/assets/images/ffhqicons/${name}.png`)
    );
    expect(element.querySelectorAll(".icon.gcd")).toHaveLength(1);
    expect(element.style.width).toBe("107px");
  });

  it("hides an icon that does not load", () => {
    const { element } = draw();
    const [first, second] = [...element.querySelectorAll("img")];
    first.dispatchEvent(new Event("error"));
    expect([first.style.visibility, second.style.visibility]).toEqual(["hidden", ""]);
  });

  it("writes the seconds before the pull and the pull only when it is told to", () => {
    expect(draw().element.querySelectorAll(".time")).toHaveLength(0);
    TestBed.resetTestingModule();
    expect([...draw({ labels: true }).element.querySelectorAll(".time")].map((t) => t.textContent)).toEqual(["-3", "rotation.track.pull"]);
  });

  it("plays when it is told to, and draws nothing without a preview", () => {
    const { fixture, element } = draw();
    expect(element.querySelector(".rail.play")).toBeNull();
    fixture.componentRef.setInput("playing", true);
    fixture.detectChanges();
    expect(element.querySelector(".rail.play")).not.toBeNull();
    fixture.componentRef.setInput("preview", null);
    fixture.detectChanges();
    expect(element.querySelector(".rail")).toBeNull();
  });

  it("has every animation behind the wish for less motion, and those of a hover behind a pointer that hovers", () => {
    const css: string = require("fs").readFileSync(require("path").join(__dirname, "rotationRail.component.css"), "utf8");
    const [still, ...moving] = css.split("@media (prefers-reduced-motion: no-preference)");
    expect(still).not.toContain("animation:");
    expect(moving).toHaveLength(2);
    expect(moving[0]).not.toContain(":hover");
    expect(moving[1].trimStart().startsWith("and (hover: hover)")).toBe(true);
  });
});
