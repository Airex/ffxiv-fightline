import { SiteClient, SiteError } from "../fflogs-seed/site";
import { Args, DEFAULT_DESCRIPTION, ListArgs, parseArgs, PublishArgs, USAGE, UsageError } from "./args";
import { openerProblem, openerRotations } from "./openers";
import { NoRoomError, Outcome, publishRotations } from "./publish";

/*
 * The rotation planner's own openers, as published rotations of a site: "list" shows what would
 * be published, "publish" publishes it through the site's API, as the account signed in. See
 * README.md. The commands are here; main.ts gives them the environment of this computer.
 */

export interface Io {
  log(text: string): void;
  error(text: string): void;
}

export type Env = Record<string, string | undefined>;

/** What the commands need of the computer. */
export interface Deps {
  fetch?: typeof fetch;
}

/** A value of the environment that must be set; its name is said, never its value. */
function required(env: Env, name: string): string {
  const value = (env[name] || "").trim();
  if (!value) {
    throw new UsageError(`${name} is not set in the environment`);
  }
  return value;
}

async function list(args: ListArgs, io: Io): Promise<number> {
  const items = await openerRotations(DEFAULT_DESCRIPTION, args.jobs);
  const width = Math.max(0, ...items.map((item) => item.request.title.length));
  let failing = 0;
  for (const item of items) {
    const { job, title, gcd, pps, opener } = item.request;
    const problem = openerProblem(item);
    failing += problem ? 1 : 0;
    io.log(
      `${job}  ${title.padEnd(width)}  GCD ${(gcd / 100).toFixed(2)}  ${pps.toFixed(1).padStart(6)} potency a second  ` +
        `${String(opener).padStart(3)} s  ${item.before} before the pull, ${item.after} after` +
        (problem ? `  NOT TO BE PUBLISHED: ${problem}` : "")
    );
  }
  io.log(`${items.length} rotations` + (failing ? `, ${failing} not to be published` : ""));
  return failing ? 1 : 0;
}

async function publish(args: PublishArgs, env: Env, io: Io, deps: Deps): Promise<number> {
  const user = required(env, "FTL_USER");
  const password = required(env, "FTL_PASSWORD");
  const site = new SiteClient(args.site, deps.fetch);
  const items = await openerRotations(args.description, args.jobs);
  await site.signIn(user, password);
  io.log(`${items.length} rotations for ${args.site} as ${user}` + (args.dryRun ? " (dry run: nothing is published)" : ""));

  // on a dry run nothing was made: it says what would be
  const said = (outcome: Outcome): string =>
    outcome === "none" ? "skipped" : args.dryRun && outcome !== "failed" ? `would be ${outcome}` : outcome;

  const results = await publishRotations(site, items, {
    dryRun: args.dryRun,
    report: ({ job, title, outcome, reason }) =>
      outcome === "failed" ? io.error(`${job} ${title}: failed: ${reason}`) : io.log(`${job} ${title}: ${said(outcome)}`),
  });

  const count = (outcome: Outcome): number => results.filter((result) => result.outcome === outcome).length;
  const outcomes: Outcome[] = ["made", "changed", "none", "failed"];
  io.log("Done: " + outcomes.map((outcome) => `${count(outcome)} ${said(outcome)}`).join(", "));
  return count("failed") ? 1 : 0;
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
      case "list":
        return await list(args, io);
      case "publish":
        return await publish(args, env, io, deps);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      io.error(error.message);
      return 2;
    }
    if (error instanceof SiteError || error instanceof NoRoomError) {
      io.error(error.message);
      return 1;
    }
    throw error;
  }
}
