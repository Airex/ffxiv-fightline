import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { SnowComponent } from "./snow.component";

@Component({ template: `<div class="around"><home-snow></home-snow></div>`, imports: [SnowComponent] })
class HostComponent {}

describe("the snow of the home page", () => {
  const global = globalThis as { ResizeObserver?: unknown };
  const original = global.ResizeObserver;
  const context = { setTransform: jest.fn(), clearRect: jest.fn(), beginPath: jest.fn(), arc: jest.fn(), fill: jest.fn() };
  let resized: () => void;
  let hidden: boolean;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    hidden = false;
    jest.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    global.ResizeObserver = class {
      constructor(callback: () => void) { resized = callback; }
      observe() { }
      disconnect() { }
    };
  });

  afterEach(() => {
    global.ResizeObserver = original;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const open = (width = 1440) => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const around = (fixture.nativeElement as HTMLElement).querySelector(".around");
    Object.defineProperty(around, "clientWidth", { get: () => width });
    Object.defineProperty(around, "clientHeight", { get: () => 800 });
    resized();
    return { fixture, snow: around.querySelector("home-snow"), canvas: around.querySelector("canvas") };
  };

  it("fills what it is put in, and draws every flake on each frame, for the eye only", () => {
    const { fixture, snow, canvas } = open();
    expect(snow.getAttribute("aria-hidden")).toBe("true");
    expect([canvas.style.width, canvas.style.height]).toEqual(["1440px", "800px"]);
    jest.advanceTimersByTime(17);
    expect(context.arc).toHaveBeenCalledTimes(70);
    fixture.destroy();
  });

  it("stops while the tab is hidden, and for good with the page", () => {
    const { fixture } = open(390);
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    jest.advanceTimersByTime(1000);
    expect(context.arc).not.toHaveBeenCalled();
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    jest.advanceTimersByTime(17);
    expect(context.arc).toHaveBeenCalledTimes(40);
    fixture.destroy();
    expect(jest.getTimerCount()).toBe(0);
  });
});
