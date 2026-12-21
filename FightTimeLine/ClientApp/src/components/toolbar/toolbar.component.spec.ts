import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { provideNzIcons } from "ng-zorro-antd/icon";
import {
  FileProtectOutline, GiftOutline, MessageOutline, MoonOutline, MoreOutline, QuestionCircleOutline, ReadOutline,
  SafetyOutline, SettingOutline, UserOutline,
} from "@ant-design/icons-angular/icons";
import { Subject } from "rxjs";
import { ToolbarComponent } from "./toolbar.component";
import { DialogService } from "../../services/DialogService";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { gameServiceToken } from "../../services/game.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { ChangeNotesService } from "../../services/changeNotes.service";
import { LanguageService } from "../../services/LanguageService";
import { GoogleIdentityService } from "../../services/GoogleIdentityService";
import { UserStorageService } from "../../services/UserStorageService";
import { ConsentService } from "../../services/ConsentService";
import { FeedbackService } from "../../services/FeedbackService";

describe("ToolbarComponent", () => {
  let fixture: ComponentFixture<ToolbarComponent>;
  let openFeedback: jest.Mock;

  /** The toolbar drawn, with the server saying feedback is `enabled` or not. */
  async function draw(enabled: boolean) {
    openFeedback = jest.fn();
    TestBed.configureTestingModule({
      imports: [ToolbarComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        // the icons the app loads from its assets
        provideNzIcons([FileProtectOutline, GiftOutline, MessageOutline, MoonOutline, MoreOutline, QuestionCircleOutline,
          ReadOutline, SafetyOutline, SettingOutline, UserOutline]),
        { provide: DialogService, useValue: { openFeedback, openHelp: jest.fn() } },
        { provide: authenticationServiceToken, useValue: { authenticated: false } },
        { provide: gameServiceToken, useValue: {} },
        { provide: ScreenNotificationsService, useValue: { warn: jest.fn() } },
        { provide: ChangeNotesService, useValue: {} },
        { provide: LanguageService, useValue: { current: "en" } },
        { provide: GoogleIdentityService, useValue: { available: () => Promise.resolve(false) } },
        { provide: UserStorageService, useValue: { expired: new Subject<void>() } },
        { provide: ConsentService, useValue: { reopen: jest.fn() } },
        { provide: FeedbackService, useValue: { enabled: () => Promise.resolve(enabled) } },
      ],
    });
    fixture = TestBed.createComponent(ToolbarComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    fixture?.nativeElement.remove();
    document.querySelectorAll(".cdk-overlay-container").forEach((e) => e.remove());
  });

  /** Opens the menu of the button and gives the texts of its items. */
  async function menu(button: string): Promise<HTMLElement[]> {
    fixture.nativeElement.querySelector(button).click();
    await fixture.whenStable();
    return [...document.querySelectorAll<HTMLElement>(".cdk-overlay-container li[nz-menu-item]")];
  }

  const texts = (items: HTMLElement[]) => items.map((i) => i.textContent.replace(/\s+/g, " ").trim());

  // the ? menu on a wide screen, the ⋯ menu on a narrow one
  const MENUS = [".icon-btn.wide-only[nz-dropdown]", ".icon-btn.narrow-only"];

  it.each(MENUS)("offers Send feedback when the site takes it: %s", async (button) => {
    await draw(true);

    const items = await menu(button);

    expect(texts(items)).toContain("component.toolbar.sendFeedback");
    expect(texts(items).indexOf("component.toolbar.sendFeedback")).toBe(texts(items).indexOf("component.toolbar.privacy") - 1);
    items.find((i) => i.classList.contains("feedback-item")).click();
    expect(openFeedback).toHaveBeenCalledTimes(1);
  });

  it.each(MENUS)("leaves Send feedback out when the site does not take it: %s", async (button) => {
    await draw(false);

    const items = await menu(button);

    expect(texts(items)).not.toContain("component.toolbar.sendFeedback");
    expect(texts(items)).toContain("component.toolbar.privacy");
  });

  it.each(MENUS)("no longer sends anyone to GitHub: %s", async (button) => {
    await draw(true);

    const items = await menu(button);

    expect(texts(items)).not.toContain("component.toolbar.feedback");
    expect(items.some((i) => i.querySelector('[nztype="github"]'))).toBe(false);
  });
});
