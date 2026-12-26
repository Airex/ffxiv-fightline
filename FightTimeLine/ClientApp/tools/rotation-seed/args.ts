import { ROTATION_JOBS } from "../../src/core/Rotation/jobs";
import { ROTATION_GALLERY_LIMITS } from "../../src/core/RotationGallery";

/* The command line of the script. The account's password is never read from it: see cli.ts. */

/** The openers are The Balance's charts: whoever opens a rotation reads where it comes from. */
export const DEFAULT_DESCRIPTION =
  "The job's usual opener, after The Balance's opener chart. Open it in the planner and make it yours.";

export const USAGE = `The rotation planner's own openers, as published rotations of a site.

  list [--jobs DRK,SAM]
      Lists the rotations that would be published. Reaches no site and needs no account.

  publish --site <address> [options]
      Publishes them as the account signed in; updates those that changed since, and leaves the rest.
      --site https://...   the site
      --jobs DRK,SAM       only the openers of these jobs
      --description "..."  the description of every rotation, at most ${ROTATION_GALLERY_LIMITS.description} characters; "" for none
      --dry-run            says what would be made or changed, and publishes nothing

Read from the environment, never from the command line:
  publish: FTL_USER, FTL_PASSWORD
`;

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export interface ListArgs {
  command: "list";
  /** Only these jobs; empty for all. */
  jobs: string[];
}

export interface PublishArgs {
  command: "publish";
  site: string;
  /** Only these jobs; empty for all. */
  jobs: string[];
  description: string;
  dryRun: boolean;
}

export type Args = { command: "help" } | ListArgs | PublishArgs;

const FLAGS = ["dry-run", "help"];
const VALUES = ["site", "jobs", "description"];

/** The options of a command line: flags, and values by name (a name can come several times). */
function options(argv: readonly string[]): { flags: Set<string>; values: Map<string, string[]> } {
  const flags = new Set<string>();
  const values = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      throw new UsageError(`"${arg}" is not an option`);
    }
    const equals = arg.indexOf("=");
    const name = arg.slice(2, equals < 0 ? undefined : equals);
    if (FLAGS.includes(name) && equals < 0) {
      flags.add(name);
      continue;
    }
    if (!VALUES.includes(name)) {
      throw new UsageError(`--${name} is not an option`);
    }
    const value = equals < 0 ? argv[++i] : arg.slice(equals + 1);
    if (value === undefined || (equals < 0 && value.startsWith("--"))) {
      throw new UsageError(`--${name} needs a value`);
    }
    values.set(name, [...(values.get(name) || []), value]);
  }
  return { flags, values };
}

/** The jobs named, from "DRK,SAM", each once. */
function jobsOf(values: string[] | undefined): string[] {
  const jobs = (values || []).flatMap((value) => value.split(",").map((part) => part.trim()));
  const unknown = jobs.filter((job) => !ROTATION_JOBS.includes(job));
  if (unknown.length) {
    throw new UsageError(
      `The rotation planner has no job ${unknown.map((job) => `"${job}"`).join(", ")}; it has ${ROTATION_JOBS.join(", ")}`
    );
  }
  return [...new Set(jobs)];
}

function one(name: string, values: string[] | undefined): string | undefined {
  if (values && values.length > 1) {
    throw new UsageError(`--${name} is given more than once`);
  }
  return values?.[0];
}

export function parseArgs(argv: readonly string[]): Args {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    return { command: "help" };
  }
  const { flags, values } = options(rest);
  if (flags.has("help")) {
    return { command: "help" };
  }
  const allowed = (names: string[]) => {
    [...flags, ...values.keys()].forEach((name) => {
      if (!names.includes(name)) {
        throw new UsageError(`--${name} is not an option of ${command}`);
      }
    });
  };

  switch (command) {
    case "list":
      allowed(["jobs"]);
      return { command: "list", jobs: jobsOf(values.get("jobs")) };

    case "publish": {
      allowed(["site", "jobs", "description", "dry-run"]);
      const site = one("site", values.get("site"));
      if (!site) {
        throw new UsageError("publish needs the site: --site https://...");
      }
      const description = (one("description", values.get("description")) ?? DEFAULT_DESCRIPTION).trim();
      if (description.length > ROTATION_GALLERY_LIMITS.description) {
        throw new UsageError(
          `--description takes at most ${ROTATION_GALLERY_LIMITS.description} characters, not ${description.length}`
        );
      }
      return { command: "publish", site, jobs: jobsOf(values.get("jobs")), description, dryRun: flags.has("dry-run") };
    }

    default:
      throw new UsageError(`"${command}" is not a command: list or publish`);
  }
}
