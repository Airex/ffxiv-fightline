import { IAuthenticationService } from "./authentication/authentication.service-interface";
import { authenticationServiceProvider, authenticationServiceToken } from "./authentication/authentication.service-provider";
import { IFightService } from "./fight/fight.service-interface";
import { fightServiceToken, fightServiceProvider } from "./fight/fight.service-provider";
import { DialogService } from "./DialogService";
import { RecentActivityService } from "./RecentActivitiesService";
import { SettingsService } from "./SettingsService";
import { UserService } from "./UserService";
import { ScreenNotificationsService } from "./ScreenNotificationsService";
import { LocalStorageService } from "./LocalStorageService";
import { DispatcherPayloads, DispatcherService } from "./dispatcher.service";
import { ChangeNotesService, IChangeNote } from "./changeNotes.service";
import { FightHubService } from "./FightHubService";
import { FightSyncService, IFightSyncHandlers } from "./FightSyncService";
import * as Gameserviceprovider from "./game.service-provider";
import { FFXIVApiService } from "./FFxivApiService";
import { VisStorageService } from "./VisStorageService";
import { UserStorageService } from "./UserStorageService";
import { SessionStorageService } from "./SessionStorageService";
import { GoogleIdentityService } from "./GoogleIdentityService";

export {
  IAuthenticationService,
  GoogleIdentityService,
  DialogService,
  IFightService,
  RecentActivityService,
  SettingsService,
  UserService,
  ScreenNotificationsService,
  SessionStorageService,
  LocalStorageService,
  DispatcherService,
  IFightSyncHandlers,
  authenticationServiceProvider,
  authenticationServiceToken,
  fightServiceProvider,
  fightServiceToken,
  FFXIVApiService,
  FightHubService,
  FightSyncService,
  IChangeNote,
  ChangeNotesService
};

export const ServicesModuleComponents =
  [
    DialogService,
    RecentActivityService,
    SettingsService,
    UserService,
    ScreenNotificationsService,
    LocalStorageService,
    SessionStorageService,
    { provide: "DispatcherPayloads", useFactory: () => new DispatcherService<DispatcherPayloads>() },
    FightHubService,
    FightSyncService,
    ChangeNotesService,
    authenticationServiceProvider,
    fightServiceProvider,
    Gameserviceprovider.gameServiceProvider,
    UserStorageService,
    GoogleIdentityService,
    VisStorageService,
    FFXIVApiService
  ];

