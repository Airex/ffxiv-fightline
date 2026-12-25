import { IAuthenticationService } from "./authentication/authentication.service-interface";
import { authenticationServiceProvider, authenticationServiceToken } from "./authentication/authentication.service-provider";
import { IFightService } from "./fight/fight.service-interface";
import { fightServiceToken, fightServiceProvider } from "./fight/fight.service-provider";
import { rotationGalleryServiceProvider } from "./rotationGallery/rotationGallery.service-provider";
import { DialogService } from "./DialogService";
import { RecentActivityService } from "./RecentActivitiesService";
import { SettingsService } from "./SettingsService";
import { UserService } from "./UserService";
import { ScreenNotificationsService } from "./ScreenNotificationsService";
import { LocalStorageService } from "./LocalStorageService";
import { DispatcherPayloads, DispatcherService } from "./dispatcher.service";
import { ChangeNotesService, IChangeNote } from "./changeNotes.service";
import * as Gameserviceprovider from "./game.service-provider";
import { FFXIVApiService } from "./FFxivApiService";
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
  authenticationServiceProvider,
  authenticationServiceToken,
  fightServiceProvider,
  fightServiceToken,
  FFXIVApiService,
  IChangeNote,
  ChangeNotesService
};

// FightHubService and FightSyncService (SignalR) are imported from their files: whatever this file
// names is loaded with the home page.

/**
 * The services that need a provider at the root: the others are provided in root by their
 * class and land in the bundle of the code that injects them.
 */
export const ServicesModuleComponents =
  [
    { provide: "DispatcherPayloads", useFactory: () => new DispatcherService<DispatcherPayloads>() },
    authenticationServiceProvider,
    fightServiceProvider,
    rotationGalleryServiceProvider,
    Gameserviceprovider.gameServiceProvider,
  ];
