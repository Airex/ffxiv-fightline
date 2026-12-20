import { IBoss, IFight, IBossSearchEntry } from "../../core/Models";
import { IAttackCatalog, IAttackCatalogSummary } from "../../core/AttackCatalogs";
import { ISyncPage, ISyncReceipt } from "../../core/Collab/FightSyncSession";
import { IPlanVersion, IPlanVersionData } from "../../core/PlanVersions";
import { Observable } from "rxjs";

export interface IFightService {
  getBosses(reference: number, searchString: string, privateOnly: boolean): Observable<IBossSearchEntry[]>;
  getBoss(id: string): Observable<IBoss>;
  removeBosses(map: any[]): Observable<any>;
  saveBoss(boss: IBoss): Observable<IBoss>;
  /** The catalogs of boss attacks of a boss: the public ones and the user's own; with `mineOnly`, the user's own. */
  getCatalogs(reference: number, mineOnly: boolean): Observable<IAttackCatalogSummary[]>;
  /** A catalog with its attacks. Fails with 401 or 403 for a private one of somebody else, 404 for one that is gone. */
  getCatalog(id: string): Observable<IAttackCatalog>;
  /**
   * Makes a catalog (no id) or changes the user's own. Answers the catalog as the server
   * kept it; fails with 400 and `{ problem }` for one that breaks a rule.
   */
  saveCatalog(catalog: IAttackCatalog): Observable<IAttackCatalog>;
  /** Removes the user's own catalogs among those named; answers how many were removed. */
  removeCatalogs(ids: string[]): Observable<number>;
  saveFight(fight: IFight): Observable<IFight>;
  getFight(id: string): Observable<IFight>;
  getFightsForUser(): Observable<IFight[]>;
  removeFights(map: any[]): Observable<any>;
  newFight(fraction: string): Observable<IFight>;
  /**
   * Stores commands made in an editing session, in their order, all of them or none.
   * @param origin the editing session
   * @param first number of the first command among those of the session
   * @param connection hub connection of the session, when it has one
   * @param commands the commands, each as JSON
   */
  addCommands(fight: string, origin: string, first: number, connection: string | null, commands: string[]): Observable<ISyncReceipt>;
  /** The commands of the fight with an id above `after`. */
  getCommandsAfter(fight: string, after: number): Observable<ISyncPage>;
  /** The commands of the fight stored after a time: for a saved fight that does not tell the id it was saved at. */
  getCommandsSince(fight: string, timestamp: number): Observable<ISyncPage>;
  /** The named versions of a plan, newest first, without the plans they keep. Anyone who can open the plan reads them. */
  getVersions(fight: string): Observable<IPlanVersion[]>;
  /** A version with the plan it keeps. Fails with 404 when it is gone, or is not one of this plan. */
  getVersion(fight: string, version: string): Observable<IPlanVersionData>;
  /**
   * Keeps the plan as a version. Only the owner of a saved plan does: 401, 403, or 409 with
   * `{ problem: "notSaved" }`; a plan with as many named versions as it may have answers 409 with
   * `{ problem: "tooManyVersions" }`. An automatic one replaces the oldest automatic one.
   * @param data the plan as Save writes it
   */
  createVersion(fight: string, name: string, data: string, automatic: boolean): Observable<IPlanVersion>;
  /** Gives the owner's version another name. */
  renameVersion(fight: string, version: string, name: string): Observable<IPlanVersion>;
  /** Deletes the owner's version. */
  removeVersion(fight: string, version: string): Observable<void>;
}
