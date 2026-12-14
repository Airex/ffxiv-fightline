import { raidZones } from "../../src/dialogs/bossTemplatesDialog/bossTemplates.model";
import * as FF from "../../src/core/FFLogs";
import { Args, CollectArgs, parseArgs, PublishArgs, USAGE, UsageError } from "./args";
import { collectBoss, selectBosses } from "./collect";
import { FFLogsApiSource, FFLogsClient, FFLogsError, OutOfPointsError } from "./fflogs";
import { Outcome, publishSeed } from "./publish";
import { BossSeed, isBossSeed } from "./seed";
import { SiteClient, SiteError } from "./site";

/*
 * Boss attacks from public FFLogs kills, as attack catalogs and boss templates of the site.
 * Two steps: "collect" reads FFLogs and writes one file per boss, to look through; "publish"
 * saves the files to a site through its API, as the account signed in. See README.md.
 * The commands are here; main.ts gives them the files of this disk.
 */

const GAME = "ffxiv";

/**
 * FFLogs' points one boss may cost at the worst: about 30 for finding its slowest kills, 3 or
 * 4 for each kill read, 2 for each of the kills tried that turn out to be archived. Before a
 * boss, the hour must have this many left.
 */
const POINTS_PER_BOSS = 150;

export interface Io {
  log(text: string): void;
  error(text: string): void;
}

export type Env = Record<string, string | undefined>;

/** The files of the bosses, one per boss in a folder per game: the disk, or a stand-in in a spec. */
export interface SeedFiles {
  /** The folder as the user would find it, for what is printed. */
  where(out: string): string;
  has(out: string, game: string, ref: number): Promise<boolean>;
  /** Written whole or not at all: a run that is stopped leaves no half file to publish. */
  write(out: string, game: string, ref: number, seed: BossSeed): Promise<void>;
  /**
   * The files of the game, each with what it holds (undefined for one that cannot be read);
   * null when there is no such folder.
   */
  read(out: string, game: string): Promise<{ name: string; value: unknown }[] | null>;
}

/** What the commands need of the computer. */
export interface Deps {
  files: SeedFiles;
  /** A new random id, for the ids of a run's attacks. */
  uuid(): string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/** A value of the environment that must be set; its name is said, never its value. */
function required(env: Env, name: string): string {
  const value = (env[name] || "").trim();
  if (!value) {
    throw new UsageError(`${name} is not set in the environment`);
  }
  return value;
}

function fflogsSource(env: Env, io: Io, deps: Deps): { client: FFLogsClient; source: FFLogsApiSource } {
  const client = new FFLogsClient({
    clientId: required(env, "FFLOGS_CLIENT_ID"),
    clientSecret: required(env, "FFLOGS_CLIENT_SECRET"),
    baseUrl: env.FFLOGS_BASE_URL,
    fetch: deps.fetch,
    sleep: deps.sleep,
    log: (text) => io.log(text),
  });
  return { client, source: new FFLogsApiSource(client) };
}

async function zones(env: Env, io: Io, deps: Deps): Promise<number> {
  const { source } = fflogsSource(env, io, deps);
  const all = await source.zones();
  const listed = new Set(raidZones(all.map((z) => ({ ...z, partitions: [] })) as unknown as FF.Zone[]).map((z) => z.id));
  all
    .slice()
    .sort((a, b) => b.id - a.id)
    .forEach((zone) => {
      const notes = [zone.frozen ? "frozen" : "current", listed.has(zone.id) ? "" : "not in the app's boss list"]
        .filter(Boolean)
        .join(", ");
      const difficulties = zone.difficulties.map((d) => `${d.id} ${d.name}`).join(", ");
      io.log(`zone ${zone.id}  ${zone.name}  (${notes}; difficulties: ${difficulties || "none"})`);
      zone.encounters.forEach((e) => io.log(`    ${e.id}  ${e.name}`));
    });
  return 0;
}

async function collect(args: CollectArgs, env: Env, io: Io, deps: Deps): Promise<number> {
  const { client, source } = fflogsSource(env, io, deps);
  const { files } = deps;
  const bosses = selectBosses(await source.zones(), args);
  const unknown = args.encounters.filter((id) => !bosses.some((b) => b.id === id));
  if (unknown.length) {
    io.error(`FFLogs has no boss with the id ${unknown.join(", ")}; "zones" lists them`);
    return 2;
  }
  if (!bosses.length) {
    io.error('No boss was picked; "zones" lists the zones and bosses');
    return 2;
  }
  io.log(`${bosses.length} bosses to read, ${args.kills} kills each, into ${files.where(args.out)}`);

  let id = 0;
  const batch = deps.uuid();
  // as the app numbers the attacks of a plan (Generators.IdGenerator)
  const nextId = () => `b${batch}|${++id}`;

  let written = 0;
  let skipped = 0;
  let empty = 0;
  for (const boss of bosses) {
    if (!args.force && (await files.has(args.out, GAME, boss.id))) {
      skipped++;
      io.log(`${boss.id} ${boss.name}: has a file already (--force reads it again)`);
      continue;
    }
    try {
      await client.reserve(POINTS_PER_BOSS, args.wait);
    } catch (error) {
      if (error instanceof OutOfPointsError) {
        io.error(error.message + "; run the same command again then: the bosses already read are kept");
        return 3;
      }
      throw error;
    }
    io.log(`${boss.id} ${boss.name} (${boss.zone.name})`);
    const seed = await collectBoss(source, boss, {
      game: GAME,
      kills: args.kills,
      reports: args.reports,
      log: (text) => io.log(text),
      nextId,
    });
    if (!seed) {
      empty++;
      continue;
    }
    await files.write(args.out, GAME, boss.id, seed);
    written++;
    io.log(
      `  ${seed.kills.length} kills, the longest ${clock(seed.kills[0].seconds)}: ` +
        `${seed.catalog.attacks.length} attacks in the catalog, ${seed.template.data.attacks.length} in the template`
    );
  }

  const rate = await client.rateLimit().catch(() => undefined);
  io.log(
    `Done: ${written} written, ${skipped} had a file, ${empty} without a kill to read; ${client.calls} calls of FFLogs` +
      (rate ? `, ${Math.round(rate.pointsSpentThisHour)} of ${rate.limitPerHour} points spent this hour` : "")
  );
  return 0;
}

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** The files of the folder, by boss; what is not a boss's file is said and left out. */
async function readSeeds(files: SeedFiles, out: string, only: readonly number[], io: Io): Promise<BossSeed[]> {
  const found = await files.read(out, GAME);
  if (!found) {
    throw new UsageError(`${files.where(out)} has no files of bosses: run "collect" first, or give --out`);
  }
  const seeds: BossSeed[] = [];
  const numbered = found
    .filter((file) => /^\d+\.json$/.test(file.name))
    .sort((a, b) => parseInt(a.name, 10) - parseInt(b.name, 10));
  for (const { name, value } of numbered) {
    if (!isBossSeed(value) || value.game !== GAME || `${value.ref}.json` !== name) {
      io.error(`${name}: not a boss's file, left out`);
      continue;
    }
    if (!only.length || only.includes(value.ref)) {
      seeds.push(value);
    }
  }
  return seeds;
}

async function publish(args: PublishArgs, env: Env, io: Io, deps: Deps): Promise<number> {
  const seeds = await readSeeds(deps.files, args.out, args.encounters, io);
  if (!seeds.length) {
    io.error("No boss's file to publish");
    return 2;
  }
  const user = required(env, "FTL_USER");
  const site = new SiteClient(args.site, deps.fetch);
  await site.signIn(user, required(env, "FTL_PASSWORD"));
  const mine = args.catalogs ? await site.myCatalogs(GAME) : [];
  io.log(
    `${seeds.length} bosses for ${args.site} as ${user}` +
      (args.isPrivate ? ", private" : ", public") +
      (args.dryRun ? " (dry run: nothing is saved)" : "")
  );

  // on a dry run nothing was made: it says what would be
  const said = (outcome: Outcome): string =>
    outcome === "none" ? "skipped" : args.dryRun ? `would be ${outcome}` : outcome;

  let failed = 0;
  for (const seed of seeds) {
    try {
      const result = await publishSeed(site, seed, mine, {
        user,
        catalogName: args.catalogName,
        templateName: args.templateName,
        isPrivate: args.isPrivate,
        catalogs: args.catalogs,
        templates: args.templates,
        dryRun: args.dryRun,
      });
      io.log(`${seed.ref} ${seed.boss}: catalog ${said(result.catalog)}, boss template ${said(result.template)}`);
    } catch (error) {
      if (!(error instanceof SiteError)) {
        throw error;
      }
      failed++;
      io.error(`${seed.ref} ${seed.boss}: ${error.message}`);
      // nothing later would be taken either
      if (error.status === 401 || error.problem === "tooManyCatalogs" || error.status === undefined) {
        io.error("Stopped: the bosses after this one were not published");
        return 1;
      }
    }
  }
  return failed ? 1 : 0;
}

export async function run(argv: readonly string[], env: Env, io: Io, deps: Deps): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    io.error((error as Error).message);
    io.error('Run it with "help" for the commands and their options');
    return 2;
  }
  try {
    switch (args.command) {
      case "help":
        io.log(USAGE);
        return 0;
      case "zones":
        return await zones(env, io, deps);
      case "collect":
        return await collect(args, env, io, deps);
      case "publish":
        return await publish(args, env, io, deps);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      io.error(error.message);
      return 2;
    }
    if (error instanceof FFLogsError || error instanceof SiteError) {
      io.error(error.message);
      return 1;
    }
    throw error;
  }
}
