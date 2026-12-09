import { Component, Input, OnInit, TemplateRef, ChangeDetectionStrategy } from "@angular/core";
import { keepSectionOpen, sectionOpen } from "../sidepanel/sidepanel.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NgTemplateOutlet } from "@angular/common";

let next = 0;

/**
 * A part of a view of the side panel, with a header that opens and closes it. Whether it is
 * open is kept by its `name`: it was kept by its translated header, so it was forgotten when
 * the language changed, and every part started closed.
 */
@Component({
    selector: "sidepanel-area",
    templateUrl: "./area.component.html",
    styleUrls: ["./area.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NgTemplateOutlet]
})
export class AreaComponent implements OnInit {
  @Input() header: string;
  /** Keeps the part open or closed from one item to the next and between visits. */
  @Input() name: string;
  /** Shown after the header, such as how many lines the part has. */
  @Input() count: number | string | undefined;
  /** Buttons at the right of the header. */
  @Input() extra: TemplateRef<void> | undefined;

  opened = true;
  readonly bodyId = "sp-section-" + ++next;

  ngOnInit(): void {
    this.opened = sectionOpen(this.storage, this.name || this.header);
  }

  toggle(): void {
    this.opened = !this.opened;
    keepSectionOpen(this.storage, this.name || this.header, this.opened);
  }

  private get storage(): Storage | undefined {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  }
}
