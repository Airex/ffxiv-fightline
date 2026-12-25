import { ChangeDetectionStrategy, Component, Input, OnChanges } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import type { RotationPreview } from "../../core/RotationGallery";
import { RailLayout, railLayout } from "./rotationRail.model";

/**
 * The first abilities of a published rotation as a row of real ability icons. It plays, with a
 * lit line passing over it, when `playing` is set, and while the pointer or the focus is on an
 * ancestor with the class `rail-play`. The icons have no names: it is hidden from screen readers,
 * and whoever shows it says in words what the rotation is.
 */
@Component({
  selector: "rotation-rail",
  templateUrl: "./rotationRail.component.html",
  styleUrls: ["./rotationRail.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { "aria-hidden": "true", "[style.width.px]": "layout?.width", "[style.height.px]": "layout?.height" },
})
export class RotationRailComponent implements OnChanges {
  @Input() preview: RotationPreview | null = null;
  @Input() gcdSize = 34;
  @Input() weaveSize = 24;
  /** The seconds before the pull over what is used then, and "Pull" at its line. */
  @Input() labels = false;
  /** Set, it plays once. */
  @Input() playing = false;

  layout: RailLayout | null = null;

  ngOnChanges(): void {
    this.layout = this.preview && railLayout(this.preview, this.gcdSize, this.weaveSize);
  }

  /** An icon that is not there leaves its place empty, without the browser's broken picture. */
  hide(event: Event): void {
    (event.target as HTMLElement).style.visibility = "hidden";
  }
}
