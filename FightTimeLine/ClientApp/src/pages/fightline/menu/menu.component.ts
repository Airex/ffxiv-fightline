import { Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { moveInList } from "../panel-keys";
import { MenuCommand, MenuCommandId, MenuGroup, menuGroups, MenuItem, TableChoice, TableTemplate } from "./menu.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { PopoverToggleDirective } from "../../../helpers/popoverToggle.directive";
import { PanelColumnsDirective } from "../panel-columns";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { TranslatePipe } from "@ngx-translate/core";

/**
 * The menu button of the plan toolbar and its panel: what is done with the plan as a whole.
 * Every command says in a line what it does. The page does it. A table page has the same menu,
 * for the table it is on.
 */
@Component({
    selector: "planMenu",
    templateUrl: "./menu.component.html",
    styleUrls: ["../toolbar-panel.css", "../toolbar-commands.css", "./menu.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzPopoverDirective, PopoverToggleDirective, NzTooltipDirective, NzIconDirective, TranslatePipe, PanelColumnsDirective]
})
export class MenuComponent {
  /** The game has FFLogs reports to import from. */
  @Input() showImport = false;
  /** Someone is signed in: plans can be saved to an account and opened from it. */
  @Input() signedIn = false;
  /** The table the menu is on; none on the timeline. */
  @Input() table?: TableTemplate;
  /** The commands that cannot be used now; read when the menu opens. */
  @Input() disabled: readonly MenuCommandId[] = [];
  /** The plan is set to Only editors: the menu says what its link lets others do. */
  @Input() editorsOnly = false;
  /** The page shows a published copy, not a plan. */
  @Input() published = false;
  @Output() command: EventEmitter<MenuCommand> = new EventEmitter();

  open = false;
  groups: MenuGroup[] = [];

  @ViewChild("trigger", { read: ElementRef }) trigger?: ElementRef<HTMLElement>;
  @ViewChild("panel") panel?: ElementRef<HTMLElement>;
  @ViewChild(NzPopoverDirective) private popover?: NzPopoverDirective;

  /** Moves the panel back into the window once it takes more columns (panel-columns.ts). */
  readonly repositionPanel = () => this.popover?.updatePosition();

  onOpenChange(open: boolean): void {
    if (open) {
      this.groups = menuGroups({
        showImport: this.showImport,
        signedIn: this.signedIn,
        table: this.table,
        disabled: this.disabled,
        editorsOnly: this.editorsOnly,
        published: this.published,
      });
      // keyboard users land in the panel, which is drawn outside the toolbar
      setTimeout(() => this.panel?.nativeElement.focus());
    } else if (this.open && this.panel?.nativeElement.contains(document.activeElement)) {
      // closed with the keyboard: the focus would be lost with the panel. After a click
      // somewhere else on the page it is where the click put it, and stays there
      this.trigger?.nativeElement.focus();
    }
    this.open = open;
  }

  close(): void {
    this.open = false;
    this.trigger?.nativeElement.focus();
  }

  /** Escape closes the panel. The panel does so itself while the focus is in it: this is for when it is not. */
  @HostListener("document:keydown.escape")
  onEscape(): void {
    if (this.open) {
      this.close();
    }
  }

  /** The arrow keys, Home and End move between the commands, as in a menu. */
  onKey(event: KeyboardEvent): void {
    moveInList(this.panel?.nativeElement, event);
  }

  run(item: MenuItem): void {
    if (item.id !== "openTable" && !item.disabled) {
      this.send({ id: item.id });
    }
  }

  openTable(choice: TableChoice): void {
    this.send({ id: "openTable", template: choice.template });
  }

  trackGroup(_: number, group: MenuGroup): string {
    return group.id;
  }

  trackItem(_: number, item: MenuItem): string {
    return item.id;
  }

  // the menu is out of the way before the page opens a dialog or another tab. The focus goes back
  // to the button first: a command that opens nothing (Export) would leave it on the page, and a
  // dialog takes it from there and gives it back when it closes
  private send(command: MenuCommand): void {
    this.close();
    this.command.emit(command);
  }
}
