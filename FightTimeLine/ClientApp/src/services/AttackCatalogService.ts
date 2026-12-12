import { Inject, Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";
import {
  CatalogSource,
  IAttackCatalog,
  loadPicks,
  pickedFor,
  savePicks,
  withPick,
} from "../core/AttackCatalogs";
import { IFightService } from "./fight/fight.service-interface";
import { fightServiceToken } from "./fight/fight.service-provider";
import { IGameService } from "./game.service-interface";
import { gameServiceToken } from "./game.service-provider";
import { LocalStorageService } from "./LocalStorageService";

/**
 * The server said the catalog is not there for this user: removed, or made private by its
 * owner. Not 401: that is the user's own private catalog while signed out, which is back
 * once they sign in.
 */
const GONE = [403, 404];

/**
 * The catalogs of boss attacks picked for a boss, with their attacks, for where an attack is
 * added. Which catalogs are picked is kept in the browser; their attacks are read from the
 * server once and kept while the page is open.
 */
@Injectable({ providedIn: "root" })
export class AttackCatalogService {
  private readonly read = new Map<string, CatalogSource>();
  private readonly reading = new Map<string, Promise<CatalogSource | null>>();

  constructor(
    @Inject(fightServiceToken) private fights: IFightService,
    @Inject(gameServiceToken) private game: IGameService,
    private storage: LocalStorageService
  ) {}

  /** The ids of the catalogs picked for the boss, in the order they were picked. */
  picked(ref: number): string[] {
    return pickedFor(loadPicks(this.storage), this.game.name, ref);
  }

  /** Picks the catalog for the boss, or not. Answers the catalogs picked then. */
  setPicked(ref: number, id: string, on: boolean): string[] {
    savePicks(this.storage, withPick(loadPicks(this.storage), this.game.name, ref, id, on));
    return this.picked(ref);
  }

  /**
   * The catalogs picked for the boss, with their attacks. One the server no longer gives
   * (removed, or made private by its owner) is unpicked; one that could not be read now is
   * left out and tried again the next time.
   */
  async sources(ref: number): Promise<CatalogSource[]> {
    const read = await Promise.all(this.picked(ref).map((id) => this.source(ref, id)));
    return read.filter((source): source is CatalogSource => !!source);
  }

  /** What is read already of the catalogs picked for the boss, for a caller that cannot wait. */
  ready(ref: number): CatalogSource[] {
    return this.picked(ref)
      .map((id) => this.read.get(id))
      .filter((source): source is CatalogSource => !!source);
  }

  /** The catalog as it was just read or saved: no need to ask the server for it again. */
  remember(catalog: IAttackCatalog): void {
    if (catalog?.id) {
      this.read.set(catalog.id, {
        id: catalog.id,
        name: catalog.name,
        attacks: catalog.attacks || [],
        sequences: catalog.sequences || [],
      });
      this.reading.delete(catalog.id);
    }
  }

  /** The catalog was removed: it is neither kept nor picked. */
  forget(ref: number, id: string): void {
    this.read.delete(id);
    this.reading.delete(id);
    this.setPicked(ref, id, false);
  }

  private source(ref: number, id: string): Promise<CatalogSource | null> {
    const known = this.read.get(id);
    if (known) {
      return Promise.resolve(known);
    }
    let reading = this.reading.get(id);
    if (!reading) {
      reading = firstValueFrom(this.fights.getCatalog(id)).then(
        (catalog) => {
          this.remember(catalog);
          return this.read.get(id) || null;
        },
        (error) => {
          this.reading.delete(id);
          if (GONE.includes(error?.status)) {
            this.setPicked(ref, id, false);
          }
          return null;
        }
      );
      this.reading.set(id, reading);
    }
    return reading;
  }
}
