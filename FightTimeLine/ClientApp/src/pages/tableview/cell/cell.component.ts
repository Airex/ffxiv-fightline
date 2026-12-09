import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from "@angular/core";
import { IExportCell, IExportItemCheckbox, IExportItemCommon, isExportItemCheckbox, isExportItemCommon } from "../../../core/ExportModels";


@Component({
    selector: "cell",
    templateUrl: "./cell.component.html",
    styleUrls: ["./cell.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class CellComponent {


  @Input() input: IExportCell;
  @Input() showOffset = false;
  @Input() showIcon = true;
  @Input() showText = true;
  @Input() showTarget = true;

  @Input() iconSize = 16;
  /** the item drawn as selected */
  @Input() selectedId: string = null;
  /** false where the table is read: nothing is ticked or dragged */
  @Input() editable = true;
  @Output() selected = new EventEmitter<string>();
  @Output() dragStarted = new EventEmitter<string>();

  isExportItemCommon(item: any): item is IExportItemCommon {
    return isExportItemCommon(item);
  }

  isExportItemCheckbox(item: any): item is IExportItemCheckbox {
    return isExportItemCheckbox(item);
  }

  select(id: string, $event?: any) {
    if ($event) {
      $event.stopPropagation();
      $event.preventDefault();
    }

    if (this.selected) {
      this.selected.emit(id);
    }
  }

  /** A click on the state of an ability: uses it, or removes the use. Not where the table is read. */
  toggle(item: IExportItemCheckbox, $event: MouseEvent) {
    if (item.disabled || !this.editable) {
      return;
    }
    $event.stopPropagation();
    item.onChanged(item.id, !item.checked);
  }

  onDragStart(id: string, $event?: any){
    if (this.dragStarted) {
      this.dragStarted.emit(id);
    }
  }
}
