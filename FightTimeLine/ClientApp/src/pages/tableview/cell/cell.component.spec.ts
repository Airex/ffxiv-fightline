import { IExportItemCheckbox } from "../../../core/ExportModels";
import { CellComponent } from "./cell.component";

describe("CellComponent", () => {
  const item = (checked: boolean, disabled = false) => {
    const onChanged = jest.fn();
    return {
      onChanged,
      item: { type: "checkbox", id: "a/b", checked, disabled, state: "available", onChanged } as IExportItemCheckbox,
    };
  };
  const click = () => ({ stopPropagation: jest.fn() }) as unknown as MouseEvent & { stopPropagation: jest.Mock };

  it("uses an ability that is ready, and keeps the click from the row", () => {
    const cell = new CellComponent();
    const { item: ready, onChanged } = item(false);
    const event = click();

    cell.toggle(ready, event);

    expect(onChanged).toHaveBeenCalledWith("a/b", true);
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it("removes the use of an ability that is used", () => {
    const cell = new CellComponent();
    const { item: used, onChanged } = item(true);

    cell.toggle(used, click());

    expect(onChanged).toHaveBeenCalledWith("a/b", false);
  });

  it("does nothing for an ability that cannot be used, or where the table is read", () => {
    const cell = new CellComponent();
    const blocked = item(false, true);
    cell.toggle(blocked.item, click());
    expect(blocked.onChanged).not.toHaveBeenCalled();

    cell.editable = false;
    const ready = item(false);
    const event = click();
    cell.toggle(ready.item, event);
    expect(ready.onChanged).not.toHaveBeenCalled();
    // the click still selects the row
    expect(event.stopPropagation).not.toHaveBeenCalled();
  });
});
