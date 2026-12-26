import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, Inject, Input, OnChanges, OnDestroy, OnInit, Output,
  ViewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { TranslatePipe } from "@ngx-translate/core";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { Subscription } from "rxjs";
import { SupportedLanguages } from "../../core/Models";
import { parsePreview, PublishedRotation, RotationPreview } from "../../core/RotationGallery";
import { localeFor } from "../../helpers/locale";
import { jobTile, ROLE_GROUPS, RoleColor } from "../../pages/fightline/addJob/addJob.model";
import { IGameService } from "../../services/game.service-interface";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { RotationRailComponent } from "../rotationRail/rotationRail.component";

/** How the page shows the rotations: a row each with the whole of its rail, or a grid of cards. */
export type RotationView = "rows" | "cards";

/**
 * A published rotation as the page lists it: as a row or as a card, with its rail, its numbers,
 * and what a visitor does with it. The whole of it is the link to the rotation's page; its
 * buttons lie over the link. The Publish dialog shows one too, `still`: without the link and the buttons.
 */
@Component({
  selector: "published-rotation",
  templateUrl: "./publishedRotation.component.html",
  styleUrls: ["./publishedRotation.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, TranslatePipe, RotationRailComponent, NzDropdownDirective, NzDropdownMenuComponent, NzIconDirective, NzMenuDirective,
    NzMenuItemComponent, NzTooltipDirective, ɵNzTransitionPatchDirective,
  ],
})
export class PublishedRotationComponent implements OnInit, OnChanges, OnDestroy {
  @Input({ required: true }) rotation!: PublishedRotation;
  @Input() view: RotationView = "rows";
  /** Only shown: no link, no buttons. */
  @Input() still = false;
  /** Its like, bookmark or removal is on its way. */
  @Input() busy = false;
  /** Say that it was updated since the user looked: in the list of their bookmarks. */
  @Input() tellUpdated = false;

  @Output() like = new EventEmitter<void>();
  @Output() bookmark = new EventEmitter<void>();
  @Output() unpublish = new EventEmitter<void>();

  @ViewChild("link") private link?: ElementRef<HTMLAnchorElement>;

  /** None for a preview that cannot be read: the row is shown without a rail. */
  preview: RotationPreview | null = null;
  jobName = "";
  jobIcon = "";
  role: RoleColor | "" = "";
  pps = "";
  gcd = "";
  updated = "";

  private sub?: Subscription;

  constructor(
    @Inject(gameServiceToken) private gameService: IGameService,
    private language: LanguageService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.language.changed.subscribe(() => {
      this.describe();
      this.cdr.markForCheck();
    });
  }

  ngOnChanges(): void {
    this.describe();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  /** A click on what lies over the link without being a button. */
  openIt(): void {
    this.link?.nativeElement.click();
  }

  /** What is shown of the rotation, in the page's language. */
  private describe(): void {
    const { rotation } = this;
    const lang = this.language.current;
    const locale = localeFor(lang);
    this.preview = parsePreview(rotation.preview);
    const job = this.gameService.jobRegistry.getJob(rotation.job);
    // a job this version does not know has its three letters
    const tile = job && jobTile(job, SupportedLanguages[lang.replace("jp", "ja") as keyof typeof SupportedLanguages] || SupportedLanguages.en);
    this.jobName = tile?.fullName || rotation.job;
    this.jobIcon = tile?.icon || "";
    this.role = (tile && ROLE_GROUPS.find((g) => g.role === tile.role)?.color) || "";
    this.pps = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(rotation.pps);
    // to two digits, as the planner writes it
    this.gcd = (rotation.gcd / 100).toFixed(2);
    const date = new Date(rotation.modified);
    this.updated = isNaN(date.valueOf()) ? "" : new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
  }
}
