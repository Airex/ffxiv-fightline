import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from "@angular/core";
import { Subscription } from "rxjs";
import { TranslatePipe } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { AnalyticsChoice, ConsentService } from "../../services/ConsentService";

/**
 * Asks once whether Google Analytics may be used, and again from Help → Cookie settings.
 * Both answers are equally easy: two buttons of the same size, nothing chosen for the visitor.
 * Not a View option: it is a legal notice, and it goes away once answered.
 */
@Component({
  selector: "consentBanner",
  templateUrl: "./consentBanner.component.html",
  styleUrls: ["./consentBanner.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, TranslatePipe]
})
export class ConsentBannerComponent implements OnInit, OnDestroy {
  visible = false;
  private subscription?: Subscription;

  constructor(public consent: ConsentService, private cdr: ChangeDetectorRef) { }

  ngOnInit(): void {
    this.subscription = this.consent.asking.subscribe((asking) => {
      this.visible = asking;
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  /** The choice made before, shown when the visitor reopens the banner. */
  get current(): AnalyticsChoice | null {
    return this.consent.answered ? this.consent.analytics : null;
  }

  choose(choice: AnalyticsChoice): void {
    this.consent.choose(choice);
  }

  close(): void {
    this.consent.dismiss();
  }
}
