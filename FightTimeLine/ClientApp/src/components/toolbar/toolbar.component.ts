import { Component, Input, Output, EventEmitter, Inject, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { Subscription } from "rxjs";
import { GoogleIdentityService } from "../../services/GoogleIdentityService";
import { UserStorageService } from "../../services/UserStorageService";
import { Router } from "@angular/router";
import { DialogService } from "../../services/index";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { IAuthenticationService, authenticationServiceToken, ChangeNotesService } from "../../services/index";
import * as Gameserviceprovider from "../../services/game.service-provider";
import * as Gameserviceinterface from "../../services/game.service-interface";
import { VisStorageService } from "src/services/VisStorageService";
import { TranslateService } from "@ngx-translate/core";
import changeNotes from "../../changeNotes";
import { localeFor } from "../../helpers/locale";
import { TOOLBAR_LANGUAGES, initialsOf, latestChangeDate } from "./toolbar.utils";

@Component({
    selector: "toolbar",
    templateUrl: "./toolbar.component.html",
    styleUrls: ["./toolbar.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ToolbarComponent implements OnInit, OnDestroy {

  private expiredSubscription?: Subscription;

  /** True when the site offers Google sign-in: the account menu offers to link a Google account. */
  googleAvailable = false;

  /** True on pages other than home: the brand becomes a compact home link. */
  @Input() showHome: boolean;
  @Input() showRefresh: boolean;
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
    private visStorage: VisStorageService,
    private translate: TranslateService,
    private google: GoogleIdentityService,
    private userStorage: UserStorageService
  ) {
  }

  ngOnInit(): void {
    this.google.available().then((available) => this.googleAvailable = available);
    this.expiredSubscription = this.userStorage.expired.subscribe(() => {
      this.notification.warn(this.translate.instant("component.toolbar.signInExpired"));
    });
  }

  ngOnDestroy(): void {
    this.expiredSubscription?.unsubscribe();
  }

  get currentLangCode(): string {
    const lang = (this.visStorage.presenter.language || "en").toLowerCase();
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

    this.visStorage.presenter.setLang(lang);
    {
      const all = this.visStorage.holders.abilities.getAll();
      all.forEach(a => a.applyData({}));
      this.visStorage.holders.abilities.update(all);
    }

    {
      const all = this.visStorage.holders.jobs.getAll();
      all.forEach(a => a.applyData({}));
      this.visStorage.holders.jobs.update(all);
    }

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
        this.dialogService.openWhatsNew(null, value);
      });
  }

  gotoDiscord() {
    window.open("https://discord.gg/xRppKj4", "_blank", "noopener");
  }

  gotoGithub() {
    window.open("https://github.com/Airex/ffxiv-fightline/issues", "_blank", "noopener");
  }

  privacy() {
    window.open("/privacy", "_blank", "noopener");
  }

  showHelp(): Promise<void> {
    return this.dialogService.openHelp();
  }

  login() {
    this.dialogService.openLogin();
  }

  register() {
    this.dialogService.openRegister()
      .then(result => {
        if (result) {
          this.authenticationService
            .login(result.username, result.password)
            .subscribe((): void => {
            });
        }
      });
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
      this.notification.showSignInRequired(() => { this.login(); });
    } else {
      this.dialogService.openLoad();
    }
  }
}
