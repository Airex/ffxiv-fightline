import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { ConsentService } from "../../services/ConsentService";

/**
 * The foot of the home page: the legal pages, cookie settings and the notices the site must show
 * (Square Enix's copyright, not being affiliated, where fight data comes from). The pages are
 * served by the server, so they are plain links. Not a View option: it is a legal notice.
 */
@Component({
  selector: "legalFooter",
  templateUrl: "./legalFooter.component.html",
  styleUrls: ["./legalFooter.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe]
})
export class LegalFooterComponent {
  readonly year = new Date().getUTCFullYear();

  constructor(private consent: ConsentService) { }

  cookieSettings(): void {
    this.consent.reopen();
  }
}
