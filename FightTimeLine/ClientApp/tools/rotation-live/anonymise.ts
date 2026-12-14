import { V2Event, V2Report } from "../../src/core/FFLogsV2";

/*
 * One pull of a public FFLogs report made into a test fixture of the rotation import
 * (src/core/Rotation/live.spec.ts): only what the import reads of one player, with no name, no
 * report code and no date. Pure: what was loaded comes in, the fixture goes out.
 */

/** The player's events the import reads besides their casts: the potion's status (Medicated). */
const MEDICATED = 1000049;

/** What was loaded of a kill: the report, and the events `getPlayerEvents` asks for (party and enemies). */
export interface LoadedKill {
  report: V2Report;
  fightId: number;
  /** The report's id of the player whose rotation the fixture is. */
  playerId: number;
  events: V2Event[];
}

/** A fixture: the import's input, anonymised. */
export interface LiveFixture {
  /** What it is: the fight, the job and where it comes from. */
  about: string;
  job: string;
  encounter: { id: number; name: string };
  /** The fixture's ids of the pull and the player. */
  fight: number;
  player: number;
  report: V2Report;
  events: V2Event[];
}

/**
 * The fixture of `kill`; `encounterName` names the fight in its header (the English name of the
 * ranking: a report in another language names its pulls in that one). Kept: the player's begincast, cast and Medicated events and their
 * statuses at the pull, the other players' casts of party buffs (`buffActions`, and the dance
 * partner's), when enemies could be targeted, the pull's length, outcome and boss. Every actor gets
 * a new small id, and keeps only its type and job; times count from the pull. Left out: the
 * report's code and title, names, servers, dates, stats and gear, other statuses, and the
 * abilities no kept event uses.
 */
export function anonymise(kill: LoadedKill, job: string, buffActions: ReadonlySet<number>, encounterName?: string): LiveFixture {
  const fight = (kill.report.fights || []).find((f) => f.id === kill.fightId);
  if (!fight) {
    throw new Error(`no pull ${kill.fightId} in the report`);
  }
  const start = fight.startTime;
  const actors = kill.report.masterData?.actors || [];
  const players = new Set(fight.friendlyPlayers || []);

  // new ids: the player first, the party next, then whatever else the events name
  const ids = new Map<number, number>();
  const idOf = (id: number) => {
    if (!ids.has(id)) {
      ids.set(id, ids.size + 1);
    }
    return ids.get(id);
  };
  idOf(kill.playerId);
  [...players].sort((a, b) => a - b).forEach(idOf);

  const kept = kill.events.filter((e) => {
    if (e.sourceID === kill.playerId) {
      return e.type === "begincast" || e.type === "cast" || e.type === "combatantinfo" || (e.type === "applybuff" && e.abilityGameID === MEDICATED);
    }
    return e.type === "targetabilityupdate" || (e.type === "cast" && typeof e.abilityGameID === "number" && buffActions.has(e.abilityGameID));
  });

  const events: V2Event[] = kept
    .slice()
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((e) => {
      const out: V2Event = { timestamp: e.timestamp - start, type: e.type };
      if (typeof e.sourceID === "number") {
        out.sourceID = idOf(e.sourceID);
      }
      if (typeof e.targetID === "number" && e.targetID >= 0) {
        out.targetID = idOf(e.targetID);
      }
      if (typeof e.abilityGameID === "number") {
        out.abilityGameID = e.abilityGameID;
      }
      if (e.type === "targetabilityupdate" && typeof e.targetable === "number") {
        out.targetable = e.targetable;
      }
      if (e.type === "combatantinfo") {
        // the player's own statuses at the pull (a potion drunk before it), without names
        const auras = (Array.isArray(e.auras) ? e.auras : []) as { source?: number; ability?: number; stacks?: number }[];
        out.auras = auras
          .filter((a) => a.source === kill.playerId && typeof a.ability === "number")
          .map((a) => ({ source: idOf(kill.playerId), ability: a.ability, stacks: a.stacks ?? 0 }));
      }
      return out;
    });

  const used = new Set(events.map((e) => e.abilityGameID).filter((id): id is number => typeof id === "number"));
  const abilities = (kill.report.masterData?.abilities || [])
    .filter((a) => used.has(a.gameID))
    .map((a) => ({ gameID: a.gameID, name: a.name }) as { gameID: number; name: string; icon: string; type: string });
  const byOld = new Map(actors.map((a) => [a.id, a]));
  const keptActors = [...ids.entries()]
    .filter(([old]) => byOld.has(old))
    .map(([old, id]) => ({ id, type: byOld.get(old).type, subType: byOld.get(old).subType }) as V2Report["masterData"]["actors"][number]);

  const length = fight.endTime - start;
  const name = fight.name || "";
  const report: V2Report = {
    code: "",
    title: "",
    startTime: 0,
    endTime: length,
    visibility: "public",
    fights: [{
      id: 1, encounterID: fight.encounterID, name, kill: !!fight.kill, startTime: 0, endTime: length,
      friendlyPlayers: [...players].map(idOf).sort((a, b) => a - b),
    }],
    masterData: { abilities, actors: keptActors },
  };
  return {
    about: `${encounterName || name} · ${job} · anonymised from a public FFLogs report`,
    job,
    encounter: { id: fight.encounterID, name: encounterName || name },
    fight: 1,
    player: idOf(kill.playerId),
    report,
    events,
  };
}

/**
 * What of the report's people and its identity is still in `text` (a fixture as written): the
 * players' names, their servers, the report's code. Empty when there is none.
 */
export function leftIn(text: string, original: V2Report): string[] {
  const lower = text.toLowerCase();
  const words = new Set<string>();
  // a server as a value of its own: as a word it can be part of an ability's name (Enkindle Phoenix)
  const values = new Set<string>();
  for (const actor of original.masterData?.actors || []) {
    if (actor.type === "Player" && actor.name) {
      words.add(actor.name);
    }
    if (actor.server) {
      values.add(actor.server);
    }
  }
  if (original.code) {
    words.add(original.code);
  }
  return [
    ...[...words].filter((w) => w.trim().length >= 3 && lower.includes(w.toLowerCase())),
    ...[...values].filter((v) => lower.includes(JSON.stringify(v).toLowerCase())),
  ];
}
