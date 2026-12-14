import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { V2Event, V2EventsPage, V2Report } from "../../src/core/FFLogsV2";
import { FFLOGS_JOBS } from "../../src/core/FFLogsJobs";
import { ROTATION_JOB_NAMES } from "../../src/core/Rotation/jobNames";
import { CLOSED_POSITION, ENDING, PARTY_BUFFS } from "../../src/core/Rotation/partyBuffs";
import { FFLogsClient } from "../fflogs-seed/fflogs";
import { anonymise, leftIn } from "./anonymise";

/* The script as Node runs it: fetches a top public kill for each job and writes its fixture. See README.md. */

/** The id of the server project's user secrets, where the development FFLogs client is kept. */
const USER_SECRETS_ID = "23a8cb97-0a01-46fc-a685-66a0167bacb9";
/** The Tyrant first; a job with no ranking there is tried on these next. */
const ENCOUNTERS = [103, 104, 101];
/** Kills of a ranking tried before a job is given up: some reports cannot be read. */
const TRIES = 5;

// The queries and filters of the site's import (services/FFLogs-data.service.ts, `getPlayerEvents`,
// and the server's FFLogs controller), copied: the fixtures are what the page would load.
const BEFORE_PULL_MS = 30 * 1000;
const ROTATION_PARTY_FILTER = "type in ('begincast', 'cast', 'combatantinfo') or (type in ('applybuff') and ability.id in (1000049))";
const ROTATION_ENEMY_FILTER = "type in ('targetabilityupdate')";
const FIGHTS = `query ($code: String!, $translate: Boolean) { reportData { report(code: $code) {
  code title startTime endTime visibility zone { id name } archiveStatus { isArchived isAccessible }
  fights(translate: $translate) { id encounterID name difficulty size kill inProgress standardComposition
    startTime endTime bossPercentage fightPercentage lastPhase lastPhaseAsAbsoluteIndex lastPhaseIsIntermission
    friendlyPlayers friendlyPets { id gameID petOwner } enemyNPCs { id gameID instanceCount groupCount petOwner }
    enemyPets { id gameID petOwner } phaseTransitions { id startTime } }
  masterData(translate: $translate) { lang abilities { gameID name icon type } actors { id gameID name type subType server petOwner icon } }
  phases { encounterID separatesWipes phases { id name isIntermission } } } } }`;
const EVENTS = `query ($code: String!, $fight: Int!, $start: Float, $end: Float, $filter: String, $translate: Boolean, $hostility: HostilityType, $resources: Boolean) {
  reportData { report(code: $code) { events(fightIDs: [$fight], startTime: $start, endTime: $end, filterExpression: $filter,
    translate: $translate, hostilityType: $hostility, includeResources: $resources, limit: 10000) { data nextPageTimestamp } } } }`;
const RANKINGS = `query ($e: Int!, $spec: String) { worldData { encounter(id: $e) { name
  characterRankings(className: "Global", specName: $spec, metric: dps) } } }`;

interface Ranking {
  name: string;
  server?: { name?: string };
  report: { code: string; fightID: number };
}

/** The development FFLogs client: from the environment, else from the server's user secrets. Never printed. */
function credentials(): { clientId: string; clientSecret: string } {
  const fromEnv = { clientId: process.env.FFLOGS_CLIENT_ID || "", clientSecret: process.env.FFLOGS_CLIENT_SECRET || "" };
  if (fromEnv.clientId && fromEnv.clientSecret) {
    return fromEnv;
  }
  const file = process.platform === "win32"
    ? path.join(process.env.APPDATA || "", "Microsoft", "UserSecrets", USER_SECRETS_ID, "secrets.json")
    : path.join(os.homedir(), ".microsoft", "usersecrets", USER_SECRETS_ID, "secrets.json");
  try {
    // (the file starts with a byte-order mark)
    const secrets = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, "")) as Record<string, string>;
    const found = { clientId: secrets["FFLogs:ClientId"] || "", clientSecret: secrets["FFLogs:ClientSecret"] || "" };
    if (found.clientId && found.clientSecret) {
      return found;
    }
  } catch {
    // no such file: said below
  }
  throw new Error("No FFLogs client: set FFLOGS_CLIENT_ID and FFLOGS_CLIENT_SECRET, or the server's user secrets FFLogs:ClientId and FFLogs:ClientSecret");
}

function parse(args: string[]): { jobs: string[]; encounters: number[]; out: string } {
  const jobs: string[] = [];
  let encounters = ENCOUNTERS;
  // (run from FightTimeLine/ClientApp, as `npm run rotation:live` is)
  let out = path.resolve("src", "core", "Rotation", "live");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--encounter") {
      encounters = [Number(args[++i])];
    } else if (args[i] === "--out") {
      out = path.resolve(args[++i]);
    } else {
      jobs.push(args[i].toUpperCase());
    }
  }
  const unknown = jobs.filter((j) => !ROTATION_JOB_NAMES.includes(j));
  if (unknown.length || encounters.some((e) => !Number.isInteger(e))) {
    throw new Error(`Usage: rotation-live [JOB ...] [--encounter <id>] [--out <folder>]; jobs: ${ROTATION_JOB_NAMES.join(" ")}`);
  }
  return { jobs: jobs.length ? jobs : [...ROTATION_JOB_NAMES], encounters, out };
}

export async function main(args: string[]): Promise<number> {
  const { jobs, encounters, out } = parse(args);
  const client = new FFLogsClient({ ...credentials(), log: (text) => console.log(text) });
  const buffActions = new Set([...PARTY_BUFFS.flatMap((b) => b.actions), CLOSED_POSITION, ENDING]);
  const specOf = (job: string) => Object.keys(FFLOGS_JOBS).find((k) => FFLOGS_JOBS[k].jobName === job);

  const allEvents = async (code: string, fight: number, start: number, end: number, filter: string, hostility: string) => {
    const data: V2Event[] = [];
    let from = start;
    for (let page = 0; page < 200; page++) {
      const answer = await client.query<{ reportData: { report: { events: V2EventsPage } } }>(EVENTS, {
        code, fight, start: from, end, filter, translate: true, hostility, resources: false,
      });
      const events = answer.reportData.report.events;
      data.push(...(events.data || []));
      if (typeof events.nextPageTimestamp !== "number" || events.nextPageTimestamp <= from) {
        break;
      }
      from = events.nextPageTimestamp;
    }
    return data;
  };

  await mkdir(out, { recursive: true });
  let total = 0;
  let failed = 0;
  for (const job of jobs) {
    const spec = specOf(job);
    let written = false;
    for (const encounter of encounters) {
      if (written) {
        break;
      }
      const ranked = await client.query<{ worldData: { encounter: { name: string; characterRankings: unknown } } }>(RANKINGS, { e: encounter, spec });
      const raw = ranked.worldData.encounter?.characterRankings;
      const rankings = ((typeof raw === "string" ? JSON.parse(raw) : raw) as { rankings?: Ranking[] })?.rankings || [];
      for (const top of rankings.slice(0, TRIES)) {
        try {
          const report = (await client.query<{ reportData: { report: V2Report } }>(FIGHTS, { code: top.report.code, translate: true })).reportData.report;
          const fight = report?.fights?.find((f) => f.id === top.report.fightID);
          const player = report?.masterData?.actors?.find(
            (a) => a.type === "Player" && a.name === top.name && a.subType === spec && (fight?.friendlyPlayers || []).includes(a.id)
          );
          if (!fight || !player || report.visibility !== "public") {
            continue;
          }
          const start = Math.max(0, fight.startTime - BEFORE_PULL_MS);
          const party = await allEvents(report.code, fight.id, start, fight.endTime, ROTATION_PARTY_FILTER, "Friendlies");
          const enemies = await allEvents(report.code, fight.id, start, fight.endTime, ROTATION_ENEMY_FILTER, "Enemies");
          const fixture = anonymise({ report, fightId: fight.id, playerId: player.id, events: [...party, ...enemies] }, job, buffActions, ranked.worldData.encounter.name);
          const text = JSON.stringify(fixture);
          const left = leftIn(text, report);
          if (left.length) {
            // never written: say how many, not what
            throw new Error(`${left.length} name(s) or code(s) of the report are still in the fixture`);
          }
          await writeFile(path.join(out, `${job}.json`), text + "\n", "utf8");
          total += text.length + 1;
          console.log(`${job}: ${fixture.encounter.name} (${encounter}), ${fixture.events.length} events, ${Math.round((text.length + 1) / 1024)} KiB`);
          written = true;
          break;
        } catch (error) {
          console.log(`${job}: a kill of ${encounter} could not be used: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
    if (!written) {
      console.log(`${job}: no public kill found on ${encounters.join(", ")}`);
      failed++;
    }
  }
  console.log(`${jobs.length - failed} fixture(s), ${Math.round(total / 1024)} KiB in all, in ${out}`);
  return failed ? 1 : 0;
}
