import { ChangeDetectionStrategy, Component, EventEmitter, Output, ViewChild } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { NzContextMenuService, NzContextMenuServiceModule, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { KnownSequence } from "../../core/AttackSequences";

/**
 * The menu of a sequence of the palette: a sequence of the plan is changed or deleted, one of
 * a catalog is kept in the plan, where it can be changed. Opened where it was asked for, by a
 * right click or by the button of the row. The page does what is chosen: the menu only says it.
 */
@Component({
  selector: "sequenceMenu",
  changeDetection: ChangeDetectionStrategy.Eager,
  // the module provides NzContextMenuService: the side panel draws the palette in a drawer, outside
  // the page that would have it
  imports: [NzContextMenuServiceModule, NzDropdownMenuComponent, NzIconDirective, NzMenuDirective, NzMenuItemComponent, TranslatePipe],
  styles: [`
    .sqm-item { align-items: center; display: flex; gap: 8px; }
  `],
  template: `
    <nz-dropdown-menu #menu="nzDropdownMenu">
      <ul nz-menu>
        @if (sequence?.catalog) {
          <li nz-menu-item (click)="kept.emit(sequence)">
            <span class="sqm-item"><i nz-icon nzType="import" aria-hidden="true"></i>{{ "component.attackPalette.sequenceKeep" | translate }}</span>
          </li>
        } @else {
          <li nz-menu-item (click)="edited.emit(sequence)">
            <span class="sqm-item"><i nz-icon nzType="edit" aria-hidden="true"></i>{{ "component.attackPalette.sequenceEdit" | translate }}</span>
          </li>
          <li nz-menu-item nzDanger (click)="removed.emit(sequence)">
            <span class="sqm-item"><i nz-icon nzType="delete" aria-hidden="true"></i>{{ "component.attackPalette.sequenceRemove" | translate }}</span>
          </li>
        }
      </ul>
    </nz-dropdown-menu>
  `,
})
export class SequenceMenuComponent {
  /** The plan's sequence to change in its dialog. */
  @Output() edited = new EventEmitter<KnownSequence>();
  /** The plan's sequence to delete. */
  @Output() removed = new EventEmitter<KnownSequence>();
  /** The catalog's sequence to keep in the plan. */
  @Output() kept = new EventEmitter<KnownSequence>();

  @ViewChild("menu", { static: true }) private menu: NzDropdownMenuComponent;

  /** The sequence the menu is open for. */
  sequence: KnownSequence | null = null;

  constructor(private contextMenu: NzContextMenuService) {}

  /** Opens the menu at the pointer for the sequence. */
  open(event: MouseEvent, sequence: KnownSequence): void {
    event.preventDefault();
    event.stopPropagation();
    this.sequence = sequence;
    this.contextMenu.create(event, this.menu);
  }
}
