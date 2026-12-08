import { Component, inject, ChangeDetectionStrategy } from "@angular/core";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";

@Component({
    selector: "loadingDialog",
    templateUrl: "./loadingDialog.component.html",
    styleUrls: ["./loadingDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LoadingDialogComponent {

    public text: string = inject(NZ_MODAL_DATA, { optional: true }) || "Loading...";

    constructor(
        public dialogRef: NzModalRef
        ) {
    }
}

