import { AmountInputComponent } from "./amountInput.component";

describe("AmountInputComponent", () => {
  const create = (lang = "en") => {
    const translate = { getCurrentLang: () => lang } as any;
    const cdr = { markForCheck: jest.fn() } as any;
    const component = new AmountInputComponent(translate, cdr);
    const changes: (number | null)[] = [];
    component.registerOnChange((v) => changes.push(v));
    component.registerOnTouched(() => {});
    return { component, changes };
  };

  it("shows the model's number in full", () => {
    const { component } = create("de");
    component.writeValue(120000);
    expect(component.text).toBe("120.000");
  });

  it("gives the model the number as it is typed", () => {
    const { component, changes } = create();
    component.onInput("3");
    component.onInput("30");
    component.onInput("300k");
    expect(changes).toEqual([3, 30, 300000]);
  });

  it("writes the number out in full on leaving the field", () => {
    const { component } = create();
    component.onInput("1.5k");
    component.onBlur();
    expect(component.text).toBe("1,500");
  });

  it("gives null for an empty field", () => {
    const { component, changes } = create();
    component.writeValue(5);
    component.onInput("");
    expect(changes).toEqual([null]);
  });

  it("marks a text that is not a number and leaves the model alone", () => {
    const { component, changes } = create();
    component.writeValue(5);
    component.onInput("abc");
    component.onBlur();
    expect(component.invalid).toBe(true);
    expect(component.text).toBe("abc");
    expect(changes).toEqual([]);
  });

  it("keeps the number within its bounds", () => {
    const { component, changes } = create();
    component.max = 1000;
    component.onInput("5k");
    expect(changes).toEqual([1000]);
  });
});
