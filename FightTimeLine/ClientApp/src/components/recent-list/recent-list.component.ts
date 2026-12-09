import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { NzListComponent, NzListHeaderComponent, NzListItemComponent, NzListItemMetaComponent } from 'ng-zorro-antd/list';
import { NzDropdownADirective, NzDropdownDirective, NzDropdownMenuComponent } from 'ng-zorro-antd/dropdown';
import { NzTooltipDirective } from 'ng-zorro-antd/tooltip';
import { ɵNzTransitionPatchDirective } from 'ng-zorro-antd/core/transition-patch';
import { NzIconDirective } from 'ng-zorro-antd/icon';
import { NgClass, DatePipe } from '@angular/common';
import { NzPopconfirmDirective } from 'ng-zorro-antd/popconfirm';
import { NzMenuDirective, NzMenuItemComponent } from 'ng-zorro-antd/menu';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
    selector: 'app-recent-list',
    templateUrl: './recent-list.component.html',
    styleUrls: ['./recent-list.component.css'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzListComponent, NzListHeaderComponent, NzListItemComponent, NzDropdownADirective, NzDropdownDirective, NzTooltipDirective, ɵNzTransitionPatchDirective, NzIconDirective, NgClass, NzPopconfirmDirective, NzDropdownMenuComponent, NzMenuDirective, NzMenuItemComponent, NzListItemMetaComponent, DatePipe, TranslatePipe]
})
export class RecentListComponent {

  @Input() data: any[] = [];
  @Input() header: string;

  @Output() changed: EventEmitter<void> = new EventEmitter<void>();
  @Output() pinChanged: EventEmitter<string> = new EventEmitter<string>();
  @Output() deleted: EventEmitter<string> = new EventEmitter<string>();

  constructor(
    private router: Router
  ) { }

  getBossIcon(id) {
    return "https://assets.rpglogs.com/img/ff/bosses/" + id + "-icon.jpg"
  }

  pin($event, item) {
    $event.stopPropagation();
    $event.preventDefault();
    this.pinChanged.emit(item.id);
  }

  unpin($event, item) {
    $event.stopPropagation();
    $event.preventDefault();

    this.pinChanged.emit(item.id);
  }

  delete(item) {
    this.deleted.emit(item.id);
  }

  listopentablevisiblechange(item: HTMLElement, visible: boolean) {
    item.className = visible ? "forcevisible" : "";
  }

  onOpenTable(item, name) {
    window.open("/table/" + item.id + "/" + name, "_blank");
  }

  onClick(url: string) {
    this.router.navigateByUrl(url);
  }

}
