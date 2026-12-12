import { NzContextMenuService } from "ng-zorro-antd/dropdown";
import { AttackCopiesMenuComponent } from "./attackCopiesMenu.component";
import { PaletteEntry } from "./attackPalette.model";

describe("AttackCopiesMenuComponent", () => {
  let contextMenu: { create: jest.Mock; close: jest.Mock };
  let menu: AttackCopiesMenuComponent;

  const entry = (ids: string[], colors: (string | undefined)[] = ids.map(() => undefined)): PaletteEntry => ({
    known: { key: "k", name: "Akh Morn", count: ids.length, attack: { name: "Akh Morn", offset: "00:10" } },
    ids,
    colors,
  });
  const click = () => ({ preventDefault: jest.fn(), stopPropagation: jest.fn() }) as unknown as MouseEvent;

  beforeEach(() => {
    contextMenu = { create: jest.fn(), close: jest.fn() };
    menu = new AttackCopiesMenuComponent(contextMenu as unknown as NzContextMenuService);
  });

  it("opens at the pointer for the copies of the attack, with the colour they share", () => {
    const event = click();

    menu.open(event, entry(["a", "b"], ["red", "red"]));

    expect(event.preventDefault).toHaveBeenCalled();
    expect(menu.ids).toEqual(["a", "b"]);
    expect(menu.color).toBe("red");
    expect(contextMenu.create).toHaveBeenCalledTimes(1);
  });

  it("shows no colour as chosen when the copies differ, and none when they have none", () => {
    menu.open(click(), entry(["a", "b"], ["red", "blue"]));
    expect(menu.color).toBeUndefined();

    menu.open(click(), entry(["a", "b"]));
    expect(menu.color).toBe("");
  });

  // an attack of a catalog: the plan has no copy of it to select or change
  it("does not open for an attack the plan does not have, and keeps the browser's menu away", () => {
    const event = click();

    menu.open(event, entry([]));

    expect(event.preventDefault).toHaveBeenCalled();
    expect(contextMenu.create).not.toHaveBeenCalled();
  });

  it("says the colour that was picked for the copies, and closes", () => {
    const colored: unknown[] = [];
    menu.colored.subscribe((change) => colored.push(change));
    menu.open(click(), entry(["a", "b"]));

    menu.pick("red");
    menu.pick("");

    expect(colored).toEqual([{ ids: ["a", "b"], color: "red" }, { ids: ["a", "b"], color: "" }]);
    expect(contextMenu.close).toHaveBeenCalledTimes(2);
  });
});
