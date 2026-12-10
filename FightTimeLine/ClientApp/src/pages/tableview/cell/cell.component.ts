import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, HostBinding } from "@angular/core";
import { IExportCell, IExportItemCheckbox, IExportItemCommon, isExportItemCheckbox, isExportItemCommon } from "../../../core/ExportModels";
import { NgClass } from "@angular/common";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { FormsModule } from "@angular/forms";
import { NzTagComponent } from "ng-zorro-antd/tag";
import { CdkDrag } from "@angular/cdk/drag-drop";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";


@Component({
    selector: "cell",
    templateUrl: "./cell.component.html",
    styleUrls: ["./cell.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NgClass, NzCheckboxComponent, FormsModule, NzTagComponent, CdkDrag, NzTooltipDirective]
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

  /** Its plain items one under another, as the lines of a player's damage taken. */
  @HostBinding("class.lines")
  get lines(): boolean {
    return !!this.input?.lines;
  }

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
