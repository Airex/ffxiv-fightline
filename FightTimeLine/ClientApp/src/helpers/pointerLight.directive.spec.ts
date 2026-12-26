import { Component, NgZone } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { PointerLightDirective } from "./pointerLight.directive";

@Component({ template: `<button pointerLight>light</button>`, imports: [PointerLightDirective] })
class HostComponent {}

describe("the light under the pointer", () => {
  const open = () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector("button");
    button.getBoundingClientRect = () => ({ left: 100, top: 40 }) as DOMRect;
    const move = (clientX: number, clientY: number) => button.dispatchEvent(new MouseEvent("pointermove", { clientX, clientY }));
    const light = () => [button.style.getPropertyValue("--mx"), button.style.getPropertyValue("--my")];
    return { fixture, move, light };
  };

  it("is where the pointer is on the element, and follows it", () => {
    const { move, light } = open();
    expect(light()).toEqual(["", ""]);
    move(112, 45);
    expect(light()).toEqual(["12px", "5px"]);
    move(130, 60);
    expect(light()).toEqual(["30px", "20px"]);
  });

  it("does not have Angular check the page on every move", () => {
    const { move } = open();
    const stable = jest.fn();
    const subscription = TestBed.inject(NgZone).onMicrotaskEmpty.subscribe(stable);
    move(112, 45);
    expect(stable).not.toHaveBeenCalled();
    subscription.unsubscribe();
  });

  it("goes with the element", () => {
    const { fixture, move, light } = open();
    fixture.destroy();
    move(112, 45);
    expect(light()).toEqual(["", ""]);
  });
});
