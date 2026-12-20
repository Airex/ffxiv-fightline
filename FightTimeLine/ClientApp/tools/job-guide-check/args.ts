/* The command line of the check. */

export const USAGE = `Compares the ability data of each job with the official job guides and lists where they differ.
It never changes the data.

  npm run jobs:check -- [options]
      --jobs WAR,SCH       only these jobs (all without it)
      --langs en,de        the guides' languages to read: en, de, fr, ja (all four without it;
                           en is always read, the others are for the names)
      --cached             reads the pages saved by an earlier run instead of the guides
      --since 2026-12-16   lists the abilities the guides mark as updated since that day,
                           instead of those of the newest update
      --out job-guide-check  the folder of the report and the saved pages
      help                 this text

Exit codes: 0 nothing differs, 2 something differs or is not in the guide, 1 an error.
`;

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export const LANGS = ["en", "de", "fr", "ja"] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_OUT = "job-guide-check";

export interface CheckArgs {
  command: "check";
  /** Short names, in capitals; empty for every job. */
  jobs: string[];
  /** en first. */
  langs: Lang[];
  cached: boolean;
  /** YYYY-MM-DD. */
  since?: string;
  /** The start of that day (UTC), in Unix seconds. */
  sinceSeconds?: number;
  out: string;
}

export type Args = { command: "help" } | CheckArgs;

const FLAGS = ["cached", "help"];
const VALUES = ["jobs", "langs", "since", "out"];

function list(value: string): string[] {
  return value
    .split(",")
    .map((v) => v.trim())
    .filter((v) => !!v);
}

export function parseArgs(argv: readonly string[]): Args {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "help" || arg === "-h") {
      return { command: "help" };
    }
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
    if (values.has(name)) {
      throw new UsageError(`--${name} is given more than once`);
    }
    values.set(name, value);
  }
  if (flags.has("help")) {
    return { command: "help" };
  }

  const langs = list(values.get("langs") ?? LANGS.join(",")).map((l) => l.toLowerCase());
  const unknown = langs.find((l) => !(LANGS as readonly string[]).includes(l));
  if (unknown) {
    throw new UsageError(`--langs takes ${LANGS.join(", ")}, not "${unknown}"`);
  }

  const since = values.get("since");
  let sinceSeconds: number | undefined;
  if (since !== undefined) {
    const ms = /^\d{4}-\d{2}-\d{2}$/.test(since) ? Date.parse(since + "T00:00:00Z") : NaN;
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== since) {
      throw new UsageError(`--since takes a day such as 2026-12-16, not "${since}"`);
    }
    sinceSeconds = ms / 1000;
  }

  return {
    command: "check",
    jobs: list(values.get("jobs") ?? "").map((j) => j.toUpperCase()),
    langs: LANGS.filter((l) => l === "en" || langs.includes(l)),
    cached: flags.has("cached"),
    since,
    sinceSeconds,
    out: values.get("out") || DEFAULT_OUT,
  };
}
