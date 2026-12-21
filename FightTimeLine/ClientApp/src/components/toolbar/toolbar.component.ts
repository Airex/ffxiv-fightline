import { Component, Input, Output, EventEmitter, Inject, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import { GoogleIdentityService } from "../../services/GoogleIdentityService";
import { UserStorageService } from "../../services/UserStorageService";
import { Router, RouterLink } from "@angular/router";
import { DialogService } from "../../services/index";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { IAuthenticationService, authenticationServiceToken, ChangeNotesService } from "../../services/index";
import * as Gameserviceprovider from "../../services/game.service-provider";
import * as Gameserviceinterface from "../../services/game.service-interface";
import { LanguageService } from "../../services/LanguageService";
import { ConsentService } from "../../services/ConsentService";
import { FeedbackService } from "../../services/FeedbackService";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import changeNotes from "../../changeNotes";
import { localeFor } from "../../helpers/locale";
import { TOOLBAR_LANGUAGES, initialsOf, latestChangeDate } from "./toolbar.utils";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NgTemplateOutlet } from "@angular/common";
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzMenuDirective, NzMenuItemComponent, NzMenuDividerDirective, NzMenuGroupComponent } from "ng-zorro-antd/menu";

@Component({
    selector: "toolbar",
    templateUrl: "./toolbar.component.html",
    styleUrls: ["./toolbar.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [RouterLink, NzTooltipDirective, NgTemplateOutlet, NzDropdownDirective, ɵNzTransitionPatchDirective, NzIconDirective, NzDropdownMenuComponent, NzMenuDirective, NzMenuItemComponent, NzMenuDividerDirective, NzMenuGroupComponent, TranslatePipe]
})
export class ToolbarComponent implements OnInit, OnDestroy {

  private expiredSubscription?: Subscription;

  /** True when the site offers Google sign-in: the account menu offers to link a Google account. */
  googleAvailable = false;

  /** True when the site takes feedback (the server has a Discord webhook): Send feedback is offered. */
  feedbackAvailable = false;

  /** True on pages other than home: the brand becomes a compact home link. */
  @Input() showHome: boolean;
  @Input() showRefresh: boolean;
  /** The section of the help that Help opens at: the page's own, when it has one. */
  @Input() helpSection?: string;
  @Output() refresh: EventEmitter<void> = new EventEmitter<void>();
  @Output() langChanged: EventEmitter<void> = new EventEmitter<void>();

  readonly languages = TOOLBAR_LANGUAGES;
  private readonly lastUpdate = latestChangeDate(changeNotes);

  public constructor(
    private dialogService: DialogService,
    @Inject(authenticationServiceToken) public authenticationService: IAuthenticationService,
    @Inject(Gameserviceprovider.gameServiceToken) public gameService: Gameserviceinterface.IGameService,
    private notification: ScreenNotificationsService,
    private changeNotesService: ChangeNotesService,
    private router: Router,
    private language: LanguageService,
    private translate: TranslateService,
    private google: GoogleIdentityService,
    private userStorage: UserStorageService,
    private consent: ConsentService,
    private feedback: FeedbackService
  ) {
  }

  ngOnInit(): void {
    this.google.available().then((available) => this.googleAvailable = available);
    this.feedback.enabled().then((enabled) => this.feedbackAvailable = enabled);
    this.expiredSubscription = this.userStorage.expired.subscribe(() => {
      this.notification.warn(this.translate.instant("component.toolbar.signInExpired"));
    });
  }

  ngOnDestroy(): void {
    this.expiredSubscription?.unsubscribe();
  }

  get currentLangCode(): string {
    const lang = this.language.current.toLowerCase();
    return lang === "jp" ? "ja" : lang;
  }

  get currentLang(): string {
    const found = this.languages.find(l => l.code === this.currentLangCode);
    return found ? found.short : this.currentLangCode.toUpperCase();
  }

  get initials(): string {
    return initialsOf(this.authenticationService.username);
  }

  get lastUpdated(): string {
    return this.lastUpdate
      ? new Intl.DateTimeFormat(localeFor(this.translate.getCurrentLang()), { dateStyle: "medium" }).format(this.lastUpdate)
      : "";
  }

  setLang(lang: string) {
    // the plan, if one was opened, follows it before langChanged: the table view redraws then
    this.language.set(lang);
    this.translate.use((localStorage.getItem("lang") || "en").replace("jp", "ja"));
    this.langChanged.emit();

  }

  onHome() {
    this.router.navigateByUrl("/");
  }

  onRefresh() {
    this.refresh.emit();
  }

  openSettings(): void {
    this.dialogService.openSettings();
  }

  showWhatsNewInt() {
    this.changeNotesService.load(true)
      .then(value => {
        this.dialogService.openWhatsNew(value);
      });
  }

  sendFeedback() {
    this.dialogService.openFeedback();
  }

  /** The privacy policy, terms and notices are pages of the server, outside the app. */
  openPrivacy() {
    window.open("/privacy", "_blank", "noopener");
  }

  /** The banner asks again whether analytics may be used. */
  cookieSettings() {
    this.consent.reopen();
  }

  showHelp(): Promise<void> {
    return this.dialogService.openHelp(this.helpSection);
  }

  login() {
    this.dialogService.openLogin();
  }

  /** The dialog signs in with the new account itself. */
  register() {
    this.dialogService.openRegister();
  }

  changeTheme() {
    (window as any).changeTheme(this.darkTheme ? "default" : "dark");
  }

  linkGoogle() {
    this.dialogService.openGoogleLink();
  }

  logout() {
    this.authenticationService.logout();
  }

  get darkTheme() {
    return localStorage.getItem("theme") === "dark";
  }

  onLoad(): void {
    if (!this.authenticationService.authenticated) {
      // plans are saved to an account: this is where to sign in
      this.login();
    } else {
      this.dialogService.openLoad();
    }
  }
}
