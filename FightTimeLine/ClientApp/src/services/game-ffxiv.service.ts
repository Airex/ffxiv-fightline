import { Injectable } from '@angular/core';
import { IJobRegistryService } from "./jobregistry.service-interface";
import { IDataService } from "./data.service-interface";
import { IFraction } from "../core/Models";
import { HttpClient } from '@angular/common/http';
import { LocalStorageService } from './LocalStorageService';
import { FFLogsService } from './FFLogs-data.service';
import { SettingsService } from './SettingsService';
import { IGameService } from './game.service-interface';
import { FFXIVJobRegistryService } from './jobregistry-ffxiv.service';
import { FFLogsAuthService } from './FFLogsAuthService';

@Injectable()
export class FFXIVGameService implements IGameService {
  private readonly dataServiceValue: IDataService;
  private readonly jobRegistryValue: IJobRegistryService;


  constructor(
    private httpClient: HttpClient,
    private settings: SettingsService,
    private storage: LocalStorageService,
    private fflogsAuth: FFLogsAuthService) {

    this.jobRegistryValue = new FFXIVJobRegistryService();
    this.dataServiceValue = new FFLogsService(
      this.jobRegistryValue,
      this.httpClient,
      this.settings,
      this.storage,
      this.fflogsAuth);

  }

  extractFraction(game: string): IFraction {
    return null;
  }

  get fractions(): IFraction[] {
    return null;
  }

  get showImport(): boolean {
    return true;
  }

  get dataService(): IDataService {
    return this.dataServiceValue;
  }

  get name(): string {
    return "ffxiv";
  }

  get jobRegistry(): IJobRegistryService {
    return this.jobRegistryValue;
  }
}


