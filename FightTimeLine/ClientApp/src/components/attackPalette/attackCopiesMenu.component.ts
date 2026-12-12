import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, ViewChild } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { NzContextMenuService, NzContextMenuServiceModule, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzMenuDirective, NzMenuDividerDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { ATTACK_COLORS, sharedColor } from "../sidepanel/sidepanel.model";
import { PaletteEntry } from "./attackPalette.model";

/**
 * The menu of an attack of the palette, for all its copies in the plan at once: select them,
 * change them together, colour them. Opened where it was asked for, by a right click or by
 * the button of the row. The page does what is chosen: the menu only says it.
 */
@Component({
  selector: "attackCopiesMenu",
  changeDetection: ChangeDetectionStrategy.Eager,
  // the module provides NzContextMenuService: the side panel draws the palette in a drawer, outside
  // the page that would have it
  imports: [NzContextMenuServiceModule, NzDropdownMenuComponent, NzIconDirective, NzMenuDirective, NzMenuDividerDirective, NzMenuItemComponent, TranslatePipe],
  styles: [`
    .acm-item { align-items: center; display: flex; gap: 8px; }
    .acm-colors { align-items: center; display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 12px 8px; }
    .acm-label { flex: 1 0 100%; font-size: 12px; opacity: 0.65; }
    .acm-swatch { border: 2px solid transparent; border-radius: 50%; cursor: pointer; height: 20px; padding: 0; width: 20px; }
    .acm-swatch.none { background: linear-gradient(to top right, transparent 44%, #ff4d4f 44%, #ff4d4f 56%, transparent 56%); border-color: rgba(128, 128, 128, 0.5); }
    .acm-swatch[aria-pressed="true"] { box-shadow: 0 0 0 2px #1890ff; }
    .acm-swatch:focus-visible { outline: 2px solid #1890ff; outline-offset: 2px; }
  `],
  template: `
    <nz-dropdown-menu #menu="nzDropdownMenu">
      <ul nz-menu>
        @if (canSelect) {
          <li nz-menu-item (click)="selected.emit(ids)">
            <span class="acm-item"><i nz-icon nzType="select" aria-hidden="true"></i>{{ "component.attackPalette.selectAll" | translate: { count: ids.length } }}</span>
          </li>
        }
        <li nz-menu-item (click)="edited.emit(ids)">
          <span class="acm-item"><i nz-icon nzType="edit" aria-hidden="true"></i>{{ "component.attackPalette.editAll" | translate: { count: ids.length } }}</span>
        </li>
        <li nz-menu-divider></li>
        <li class="acm-colors" role="group" [attr.aria-label]="'component.attackPalette.colorAll' | translate">
          <span class="acm-label">{{ "component.attackPalette.colorAll" | translate }}</span>
          <button type="button" class="acm-swatch none" [attr.aria-pressed]="color === ''"
            [attr.title]="'component.multipleAttack.noColor' | translate"
            [attr.aria-label]="'component.multipleAttack.noColor' | translate" (click)="pick('')"></button>
          @for (c of colors; track c.name) {
            <button type="button" class="acm-swatch" [style.background]="c.fill" [style.border-color]="c.edge"
              [attr.aria-pressed]="color === c.name"
              [attr.title]="'component.multipleAttack.colors.' + c.name | translate"
              [attr.aria-label]="'component.multipleAttack.colors.' + c.name | translate" (click)="pick(c.name)"></button>
          }
        </li>
      </ul>
    </nz-dropdown-menu>
  `,
})
export class AttackCopiesMenuComponent {
  readonly colors = ATTACK_COLORS;

  /** Whether the copies can be selected where the menu is: on the timeline, not in a table. */
  @Input() canSelect = true;
  /** The copies to select. */
  @Output() selected = new EventEmitter<string[]>();
  /** The copies to change together in the attack dialog. */
  @Output() edited = new EventEmitter<string[]>();
  /** The copies to colour, and the colour: "" takes their colour away. */
  @Output() colored = new EventEmitter<{ ids: string[]; color: string }>();

  @ViewChild("menu", { static: true }) private menu: NzDropdownMenuComponent;

  /** The copies the menu is open for. */
  ids: string[] = [];
  /** The colour all of them have: "" for none, undefined when they differ. */
  color: string | undefined;

  constructor(private contextMenu: NzContextMenuService) {}

  /** Opens the menu at the pointer for the copies of the attack. Nothing for an attack the plan does not have. */
  open(event: MouseEvent, entry: PaletteEntry): void {
    event.preventDefault();
    event.stopPropagation();
    if (!entry.ids.length) {
      return;
    }
    this.ids = [...entry.ids];
    this.color = sharedColor(entry.colors || []);
    this.contextMenu.create(event, this.menu);
  }

  pick(color: string): void {
    this.colored.emit({ ids: this.ids, color });
    this.contextMenu.close();
  }
}
