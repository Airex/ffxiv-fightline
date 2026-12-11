import { InjectionToken } from '@angular/core';
import { HttpClient } from "@angular/common/http";
import { LocalStorageService } from './LocalStorageService';
import { IGameService } from './game.service-interface';
import { FFXIVGameService } from './game-ffxiv.service';
import { SettingsService } from './SettingsService';
import { FFLogsAuthService } from './FFLogsAuthService';

const gameServiceFactory = (
  httpClient: HttpClient,
  settings: SettingsService,
  storage: LocalStorageService,
  fflogsAuth: FFLogsAuthService) => {
  let serviceToReturn: IGameService;
  serviceToReturn = new FFXIVGameService(httpClient, settings, storage, fflogsAuth);

  return serviceToReturn;
};

export const gameServiceToken = new InjectionToken("IGameService");

export const gameServiceProvider =
{
  provide: gameServiceToken,
  useFactory: gameServiceFactory,
  deps: [HttpClient, SettingsService, LocalStorageService, FFLogsAuthService]
};
