import { Observable } from "rxjs";
import * as FFLogs from "../core/FFLogs";
import * as Parser from "../core/Parser";
import type { PullSummary } from "../core/ReportStats";

export type GetEventsOptions = {
  bossAttacksOnly?: boolean
};

/** Whose parses: a character of the FFLogs account by its id, or any by name, server and region. */
export type ParsesCharacter = { id: number };

/** A character claimed on the connected FFLogs account. */
export interface FFLogsCharacter {
  id: number;
  name: string;
  /** The server's name, e.g. "Raiden". */
  server: string;
  /** The region's short name, e.g. "EU". */
  region: string;
  /** The character's rankings are hidden on FFLogs. */
  hidden: boolean;
}

export interface IDataService {
  getFight(code: string): Promise<FFLogs.ReportFightsResponse>;
  getEvents(code: string, instance: number, options: GetEventsOptions, callBack: (percentage: number) => void): Promise<Parser.Parser>;
  getZones(): Observable<FFLogs.Zone[]>;
  getParses(character: ParsesCharacter): Observable<FFLogs.Parse[]>;
  getCharacters(): Observable<FFLogsCharacter[]>;
  /** What the rotation planner's import reads of one player in a pull (see FFLogsService). */
  getPlayerEvents(code: string, fight: number, player: number, callBack: (percentage: number) => void): Promise<FFLogs.BaseEventFields[]>;
  /** What the report statistics read of these pulls of a report, one summary each (see FFLogsService). */
  getPullsForStats(code: string, fightIds: readonly number[], callBack: (percentage: number) => void): Promise<PullSummary[]>;
}
