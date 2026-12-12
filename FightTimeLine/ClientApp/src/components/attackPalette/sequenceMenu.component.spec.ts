import { NzContextMenuService } from "ng-zorro-antd/dropdown";
import { KnownSequence } from "../../core/AttackSequences";
import { SequenceMenuComponent } from "./sequenceMenu.component";

describe("SequenceMenuComponent", () => {
  let contextMenu: { create: jest.Mock; close: jest.Mock };
  let menu: SequenceMenuComponent;

  const sequence = (catalog?: string): KnownSequence => ({
    key: "sequence:s1",
    name: "Opening",
    sequence: { id: "s1", name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Morn" } }] },
    ...(catalog ? { catalog } : {}),
  });
  const click = () => ({ preventDefault: jest.fn(), stopPropagation: jest.fn() }) as unknown as MouseEvent;

  beforeEach(() => {
    contextMenu = { create: jest.fn(), close: jest.fn() };
    menu = new SequenceMenuComponent(contextMenu as unknown as NzContextMenuService);
  });

  it("opens at the pointer for the sequence, in place of the browser's menu", () => {
    const event = click();
    const opened = sequence();

    menu.open(event, opened);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(menu.sequence).toBe(opened);
    expect(contextMenu.create).toHaveBeenCalledTimes(1);
  });

  it("is for the sequence it was opened for last", () => {
    const fromCatalog = sequence("Alice's");

    menu.open(click(), sequence());
    menu.open(click(), fromCatalog);

    expect(menu.sequence).toBe(fromCatalog);
    expect(contextMenu.create).toHaveBeenCalledTimes(2);
  });
});
