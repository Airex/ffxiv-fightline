import { Injectable, Inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { IBoss, IFight, IBossSearchEntry } from "../../core/Models";
import { IAttackCatalog, IAttackCatalogSummary } from "../../core/AttackCatalogs";
import { ISyncPage, ISyncReceipt } from "../../core/Collab/FightSyncSession";
import { IPlanVersion, IPlanVersionData } from "../../core/PlanVersions";
import { IFightService } from "./fight.service-interface";
import * as Gameserviceprovider from "../game.service-provider";
import * as Gameserviceinterface from "../game.service-interface";

@Injectable()
export class FightsService implements IFightService {
  constructor(
    @Inject(Gameserviceprovider.gameServiceToken) private gameService: Gameserviceinterface.IGameService,
    private httpClient: HttpClient,
    @Inject("BASE_URL") private basePath: string) { }

  headers = {
    fightService: "true"
  };

  getBosses(reference: number, searchString: string, privateOnly: boolean): Observable<IBossSearchEntry[]> {
    return this.httpClient.get<IBossSearchEntry[]>(this.basePath + `api/data/bosses/${reference}/${this.gameService.name}/${encodeURIComponent(searchString)}?privateOnly=${privateOnly}`,
      {
        headers: this.headers
      });
  }

  getBoss(id: string): Observable<IBoss> {
    return this.httpClient.get<IBoss>(this.basePath + `api/data/boss/${id}`,
      {
        headers: this.headers
      });
  }

  removeBosses(ids: string[]): Observable<any> {
    return this.httpClient.post<any[]>(this.basePath + "api/data/removeBosses",
      ids,
      {
        headers: this.headers
      });
  }

  saveBoss(boss: IBoss): Observable<IBoss> {
    return this.httpClient.post<IBoss>(this.basePath + "api/data/saveBoss", boss,
      {
        headers: this.headers
      });
  }

  getCatalogs(reference: number, mineOnly: boolean): Observable<IAttackCatalogSummary[]> {
    return this.httpClient.get<IAttackCatalogSummary[]>(
      this.basePath + `api/catalogs/${encodeURIComponent(this.gameService.name)}/${reference}`,
      {
        headers: this.headers,
        params: { mineOnly: String(mineOnly) }
      });
  }

  getCatalog(id: string): Observable<IAttackCatalog> {
    return this.httpClient.get<IAttackCatalog>(this.basePath + `api/catalogs/${encodeURIComponent(id)}`,
      {
        headers: this.headers
      });
  }

  saveCatalog(catalog: IAttackCatalog): Observable<IAttackCatalog> {
    return this.httpClient.post<IAttackCatalog>(this.basePath + "api/catalogs",
      { ...catalog, game: catalog.game || this.gameService.name },
      {
        headers: this.headers
      });
  }

  removeCatalogs(ids: string[]): Observable<number> {
    return this.httpClient.post<number>(this.basePath + "api/catalogs/remove",
      ids,
      {
        headers: this.headers
      });
  }

  getFight(id: string): Observable<IFight> {
    return this.httpClient.get<IFight>(this.basePath + `api/data/fight/${id}`,
      {
        headers: this.headers
      });
  }

  saveFight(fight: IFight): Observable<IFight> {
    return this.httpClient.post<IFight>(this.basePath + "api/data/saveFight", fight,
      {
        headers: this.headers
      });
  }

  getFightsForUser(): Observable<IFight[]> {
    return this.httpClient.get<IFight[]>(this.basePath + `api/data/fights/${this.gameService.name}`,
      {
        headers: this.headers
      });
  }

  removeFights(map: any[]): Observable<any> {
    return this.httpClient.post<any[]>(this.basePath + "api/data/removeFights",
      map,
      {
        headers: this.headers
      });
  }

  newFight(fraction: string = ""): Observable<IFight> {
    const fractionPart = fraction ? ":" + fraction : "";
    return this.httpClient.post<IFight>(this.basePath + `api/data/newFight/${this.gameService.name}${fractionPart}`,
      null,
      {
        headers: this.headers
      });
  }

  addCommands(fight: string, origin: string, first: number, connection: string | null, commands: string[]): Observable<ISyncReceipt> {
    return this.httpClient.post<ISyncReceipt>(this.basePath + "api/data/addCommands",
      {
        fight,
        origin,
        first,
        connection,
        commands
      },
      {
        headers: this.headers
      });
  }

  getCommandsAfter(fight: string, after: number): Observable<ISyncPage> {
    return this.httpClient.get<ISyncPage>(this.basePath + `api/data/commands/${encodeURIComponent(fight)}`,
      {
        headers: this.headers,
        params: { after: String(after) }
      });
  }

  getCommandsSince(fight: string, timestamp: number): Observable<ISyncPage> {
    return this.httpClient.get<ISyncPage>(this.basePath + `api/data/commands/${encodeURIComponent(fight)}`,
      {
        headers: this.headers,
        params: { since: String(timestamp) }
      });
  }

  getVersions(fight: string): Observable<IPlanVersion[]> {
    return this.httpClient.get<IPlanVersion[]>(this.basePath + `api/data/versions/${encodeURIComponent(fight)}`,
      {
        headers: this.headers
      });
  }

  getVersion(fight: string, version: string): Observable<IPlanVersionData> {
    return this.httpClient.get<IPlanVersionData>(
      this.basePath + `api/data/versions/${encodeURIComponent(fight)}/${encodeURIComponent(version)}`,
      {
        headers: this.headers
      });
  }

  createVersion(fight: string, name: string, data: string, automatic: boolean): Observable<IPlanVersion> {
    return this.httpClient.post<IPlanVersion>(this.basePath + `api/data/versions/${encodeURIComponent(fight)}`,
      { name, data, automatic },
      {
        headers: this.headers
      });
  }

  renameVersion(fight: string, version: string, name: string): Observable<IPlanVersion> {
    return this.httpClient.post<IPlanVersion>(
      this.basePath + `api/data/versions/${encodeURIComponent(fight)}/${encodeURIComponent(version)}/rename`,
      { name },
      {
        headers: this.headers
      });
  }

  removeVersion(fight: string, version: string): Observable<void> {
    return this.httpClient.post<void>(
      this.basePath + `api/data/versions/${encodeURIComponent(fight)}/${encodeURIComponent(version)}/remove`,
      null,
      {
        headers: this.headers
      });
  }
}
