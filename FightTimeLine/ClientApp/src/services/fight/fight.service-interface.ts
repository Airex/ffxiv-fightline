import { IBoss, IFight, IBossSearchEntry } from "../../core/Models";
import { ISyncPage, ISyncReceipt } from "../../core/Collab/FightSyncSession";
import { Observable } from "rxjs";

export interface IFightService {
  getBosses(reference: number, searchString: string, privateOnly: boolean): Observable<IBossSearchEntry[]>;
  getBoss(id: string): Observable<IBoss>;
  removeBosses(map: any[]): Observable<any>;
  saveBoss(boss: IBoss): Observable<IBoss>;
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
}
