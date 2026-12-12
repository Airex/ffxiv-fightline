import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { PopoverToggleDirective } from "./popoverToggle.directive";

describe("PopoverToggleDirective", () => {
  const setup = (visible: boolean) => {
    const popover = { component: { nzVisible: visible }, hide: jest.fn() };
    return { popover, directive: new PopoverToggleDirective(popover as unknown as NzPopoverDirective) };
  };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("closes a popover that was open when its button is clicked", () => {
    const { popover, directive } = setup(true);

    directive.remember();
    directive.toggle();

    // not within the click: the popover's own listener of the click would show it again
    expect(popover.hide).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(popover.hide).toHaveBeenCalledTimes(1);
  });

  it("leaves a popover that the click opens", () => {
    const { popover, directive } = setup(false);

    directive.remember();
    // the popover's own listener has shown it by the time the click is over
    popover.component.nzVisible = true;
    directive.toggle();
    jest.runAllTimers();

    expect(popover.hide).not.toHaveBeenCalled();
  });

  it("takes each click for itself", () => {
    const { popover, directive } = setup(true);

    directive.remember();
    directive.toggle();
    jest.runAllTimers();
    // a click that no pointer or key came before, as a script makes one: nothing is known of it
    directive.toggle();
    jest.runAllTimers();

    expect(popover.hide).toHaveBeenCalledTimes(1);
  });

  it("does nothing for a popover that is not made yet", () => {
    const popover = { component: undefined, hide: jest.fn() };
    const directive = new PopoverToggleDirective(popover as unknown as NzPopoverDirective);

    directive.remember();
    directive.toggle();
    jest.runAllTimers();

    expect(popover.hide).not.toHaveBeenCalled();
  });

  it("drops a close that is still to come when it is destroyed", () => {
    const { popover, directive } = setup(true);

    directive.remember();
    directive.toggle();
    directive.ngOnDestroy();
    jest.runAllTimers();

    expect(popover.hide).not.toHaveBeenCalled();
  });
});
