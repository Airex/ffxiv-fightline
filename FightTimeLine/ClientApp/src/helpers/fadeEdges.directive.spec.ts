import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FadeEdgesDirective } from "./fadeEdges.directive";

@Component({ template: `<div fadeEdges class="row">short</div>`, imports: [FadeEdgesDirective] })
class HostComponent {}

describe("a row that fades where it goes on", () => {
  const global = globalThis as { ResizeObserver?: unknown };
  const original = global.ResizeObserver;
  let resized: () => void;
  let disconnect: jest.Mock;

  beforeEach(() => {
    disconnect = jest.fn();
    global.ResizeObserver = class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {
        disconnect();
      }
    };
  });
  afterEach(() => {
    global.ResizeObserver = original;
  });

  const open = (scrollWidth: number) => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(".row");
    const layout = { scrollWidth, clientWidth: 100 };
    for (const key of ["scrollWidth", "clientWidth"] as const) {
      Object.defineProperty(row, key, { get: () => layout[key] });
    }
    return { fixture, row, layout, edges: () => ["more-left", "more-right"].filter((edge) => row.classList.contains(edge)) };
  };

  it("says on which side there is more, as it is scrolled", () => {
    const { row, edges } = open(300);
    resized();
    expect(edges()).toEqual(["more-right"]);
    for (const [left, expected] of [[80, ["more-left", "more-right"]], [200, ["more-left"]], [0, ["more-right"]]] as const) {
      row.scrollLeft = left;
      row.dispatchEvent(new Event("scroll"));
      expect(edges()).toEqual(expected);
    }
  });

  it("says nothing of a row that fits, until its content gets longer, and stops watching with the page", async () => {
    const { fixture, row, layout, edges } = open(100);
    resized();
    expect(edges()).toEqual([]);
    layout.scrollWidth = 160;
    // as another language does
    row.firstChild.nodeValue = "a longer text";
    await new Promise((resolve) => setTimeout(resolve));
    expect(edges()).toEqual(["more-right"]);
    fixture.destroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("does nothing where the browser cannot measure", () => {
    global.ResizeObserver = undefined;
    const { row, edges } = open(300);
    row.dispatchEvent(new Event("scroll"));
    expect(edges()).toEqual([]);
  });
});
