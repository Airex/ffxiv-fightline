import { ChangeDetectionStrategy, Component, Inject, Optional } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { NZ_MODAL_DATA } from "ng-zorro-antd/modal";

/** A spinner over the page while something takes a while. The caller closes it. */
@Component({
    selector: "loadingDialog",
    templateUrl: "./loadingDialog.component.html",
    styleUrls: ["./loadingDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LoadingDialogComponent {
  /** The key of the text under the spinner. */
  readonly text: string;

  constructor(@Optional() @Inject(NZ_MODAL_DATA) text: string | null) {
    this.text = text || marker("system.loading");
  }
}
