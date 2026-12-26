import { TestBed } from "@angular/core/testing";
import { loadRotationJob } from "../../core/Rotation/jobs";
import { simulate } from "../../core/Rotation/simulate";
import { exampleOf } from "../../core/Rotation/testing";
import { openerChart } from "../../pages/rotation/image/openerChart";
import { OpenerChartComponent } from "./openerChart.component";

describe("the drawn opener chart", () => {
  const draw = async (header?: boolean, marks?: ReadonlyMap<number, number>) => {
    const job = await loadRotationJob("DRK");
    const doc = exampleOf(job);
    const chart = openerChart(job, simulate(job, doc), doc, { gcds: 5, names: true, buffs: new Set(), header, marks });
    const fixture = TestBed.createComponent(OpenerChartComponent);
    fixture.componentRef.setInput("chart", chart);
    fixture.componentRef.setInput("title", "Standard Opener");
    if (header !== undefined) {
      fixture.componentRef.setInput("header", header);
    }
    fixture.detectChanges();
    return { element: fixture.nativeElement as HTMLElement, chart, fixture };
  };

  it("has its title, as the image does", async () => {
    const { element } = await draw();
    expect(element.querySelector(".oc-head .oc-title").textContent).toBe("Standard Opener");
  });

  it("has none when it is asked to do without, and all of its abilities", async () => {
    const { element, chart } = await draw(false);
    expect(element.querySelector(".oc-head")).toBeNull();
    expect(element.textContent).not.toContain("Standard Opener");
    expect(element.querySelectorAll(".oc-icon")).toHaveLength(chart.steps.length);
  });

  it("has the number of a note at the top right corner of its icon, and none without", async () => {
    expect((await draw(false)).element.querySelector(".oc-badge")).toBeNull();
    const { element, chart } = await draw(false, new Map([[1, 1], [4, 2]]));
    const badges = [...element.querySelectorAll<HTMLElement>(".oc-badge")];
    expect(badges.map((b) => b.textContent)).toEqual(["1", "2"]);
    const step = chart.steps.find((s) => s.index === 4);
    expect([badges[1].style.left, badges[1].style.top]).toEqual([`${step.x + step.size / 2}px`, `${step.y}px`]);
  });

  it("has nothing to tap as an image; asked for it, a button over each icon that tells which one was tapped", async () => {
    const { element, chart, fixture } = await draw(false);
    expect(element.querySelector("button")).toBeNull();
    const tapped = jest.fn();
    fixture.componentInstance.stepTapped.subscribe(tapped);
    fixture.componentRef.setInput("tappable", true);
    fixture.detectChanges();
    const buttons = [...element.querySelectorAll<HTMLElement>("button.oc-tap")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(chart.steps.map((s) => s.name.en));
    const { x, y, size } = chart.steps[2];
    const { left, top, width, height } = buttons[2].style;
    expect([left, top, width, height]).toEqual([x - size / 2, y, size, size].map((v) => v + "px"));
    buttons[2].click();
    expect(tapped.mock.calls).toEqual([[chart.steps[2]]]);
  });
});
