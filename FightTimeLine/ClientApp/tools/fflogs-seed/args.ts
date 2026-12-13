import { isReportCode } from "./fflogs";
import { DEFAULT_CATALOG_NAME, DEFAULT_TEMPLATE_NAME } from "./publish";
import { RankedKill } from "./seed";

/* The command line of the script. Passwords and secrets are never read from it: see main.ts. */

export const USAGE = `Boss attacks from public FFLogs kills, as attack catalogs and boss templates.

  zones
      Lists FFLogs' zones and bosses with their ids.

  collect (--current | --all | --zones <ids> | --encounters <ids>) [options]
      Reads the slowest public kills of each boss and writes one file per boss.
      --current            the bosses of the zones FFLogs has not frozen
      --all                every boss the app lists
      --zones 73,68        the bosses of these zones
      --encounters 101,102 these bosses
      --kills 5            how many kills to read for each boss (1 to 20)
      --difficulty 101     FFLogs' difficulty, instead of each zone's highest
      --report <link>      a kill of your own choice, for one boss (--encounters with one id);
                           may be given several times; FFLogs' rankings are not read then
      --out fflogs-seed    the folder of the files
      --force              reads again the bosses that have a file
      --no-wait            stops when FFLogs' points for the hour are spent, instead of waiting

  publish --site <address> [options]
      Saves the files as catalogs and boss templates of the account signed in.
      --site https://...   the site
      --out fflogs-seed    the folder of the files
      --encounters 101,102 only these bosses
      --only catalogs      only catalogs, or only templates
      --private            saves them as private (public otherwise)
      --catalog-name "..." the catalog's name; {boss} and {zone} are filled in
      --template-name "..." the boss template's name
      --dry-run            says what would be made or changed, and saves nothing

Read from the environment, never from the command line:
  collect: FFLOGS_CLIENT_ID, FFLOGS_CLIENT_SECRET     publish: FTL_USER, FTL_PASSWORD
`;

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export interface CollectArgs {
  command: "collect";
  current: boolean;
  all: boolean;
  zones: number[];
  encounters: number[];
  kills: number;
  difficulty?: number;
  reports: RankedKill[];
  out: string;
  force: boolean;
  wait: boolean;
}

export interface PublishArgs {
  command: "publish";
  site: string;
  out: string;
  encounters: number[];
  catalogs: boolean;
  templates: boolean;
  isPrivate: boolean;
  catalogName: string;
  templateName: string;
  dryRun: boolean;
}

export type Args = { command: "help" } | { command: "zones" } | CollectArgs | PublishArgs;

export const DEFAULT_OUT = "fflogs-seed";
export const DEFAULT_KILLS = 5;
export const MAX_KILLS = 20;

const FLAGS = ["current", "all", "force", "no-wait", "private", "dry-run", "help"];
const VALUES = [
  "zones", "encounters", "kills", "difficulty", "report", "out", "site", "only", "catalog-name", "template-name",
];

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

/** Whole numbers above 0, from "73,68". */
function ids(name: string, values: string[] | undefined): number[] {
  const result: number[] = [];
  (values || []).forEach((value) =>
    value.split(",").forEach((part) => {
      const id = Number(part.trim());
      if (!Number.isInteger(id) || id <= 0) {
        throw new UsageError(`--${name} takes ids such as 73,68, not "${part}"`);
      }
      if (!result.includes(id)) {
        result.push(id);
      }
    })
  );
  return result;
}

function one(name: string, values: string[] | undefined): string | undefined {
  if (values && values.length > 1) {
    throw new UsageError(`--${name} is given more than once`);
  }
  return values?.[0];
}

/**
 * A kill named by hand: a link to a fight of a report, as the browser shows it
 * (https://www.fflogs.com/reports/<code>?fight=18, or with #fight=18), or <code>#18.
 */
export function parseReport(value: string): RankedKill {
  const text = value.trim();
  const short = /^([A-Za-z0-9]+)[#:](\d+)$/.exec(text);
  if (short && isReportCode(short[1])) {
    return { code: short[1], fightId: Number(short[2]), duration: 0 };
  }
  const link = /\/reports\/([A-Za-z0-9]+)(?:[/?#]|$)/.exec(text);
  const fight = /[?#&]fight=(\d+)(?:&|$)/.exec(text);
  if (link && isReportCode(link[1]) && fight && Number(fight[1]) > 0) {
    return { code: link[1], fightId: Number(fight[1]), duration: 0 };
  }
  throw new UsageError(
    `"${value}" does not name a fight of a report: give a link with fight=<number>, or <code>#<number>`
  );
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
  const allowed = (flagNames: string[], valueNames: string[]) => {
    flags.forEach((flag) => {
      if (!flagNames.includes(flag)) {
        throw new UsageError(`--${flag} is not an option of ${command}`);
      }
    });
    values.forEach((_, name) => {
      if (!valueNames.includes(name)) {
        throw new UsageError(`--${name} is not an option of ${command}`);
      }
    });
  };

  switch (command) {
    case "zones":
      allowed([], []);
      return { command: "zones" };

    case "collect": {
      allowed(["current", "all", "force", "no-wait"], ["zones", "encounters", "kills", "difficulty", "report", "out"]);
      const zones = ids("zones", values.get("zones"));
      const encounters = ids("encounters", values.get("encounters"));
      const current = flags.has("current");
      const all = flags.has("all");
      if (!current && !all && !zones.length && !encounters.length) {
        throw new UsageError("collect needs the bosses to read: --current, --all, --zones or --encounters");
      }
      const kills = Number(one("kills", values.get("kills")) ?? DEFAULT_KILLS);
      if (!Number.isInteger(kills) || kills < 1 || kills > MAX_KILLS) {
        throw new UsageError(`--kills takes a number from 1 to ${MAX_KILLS}`);
      }
      const difficultyText = one("difficulty", values.get("difficulty"));
      const difficulty = difficultyText === undefined ? undefined : Number(difficultyText);
      if (difficulty !== undefined && (!Number.isInteger(difficulty) || difficulty <= 0)) {
        throw new UsageError("--difficulty takes FFLogs' number of a difficulty, such as 101");
      }
      const reports = (values.get("report") || []).map(parseReport);
      if (reports.length && (current || all || zones.length || encounters.length !== 1)) {
        throw new UsageError("--report is for one boss: give it with --encounters and one id");
      }
      return {
        command: "collect",
        current,
        all,
        zones,
        encounters,
        kills,
        difficulty,
        reports,
        out: one("out", values.get("out")) || DEFAULT_OUT,
        force: flags.has("force"),
        wait: !flags.has("no-wait"),
      };
    }

    case "publish": {
      allowed(["private", "dry-run"], ["site", "out", "encounters", "only", "catalog-name", "template-name"]);
      const site = one("site", values.get("site"));
      if (!site) {
        throw new UsageError("publish needs the site: --site https://...");
      }
      const only = one("only", values.get("only"));
      if (only !== undefined && only !== "catalogs" && only !== "templates") {
        throw new UsageError("--only takes catalogs or templates");
      }
      const catalogName = one("catalog-name", values.get("catalog-name")) ?? DEFAULT_CATALOG_NAME;
      const templateName = one("template-name", values.get("template-name")) ?? DEFAULT_TEMPLATE_NAME;
      if (!catalogName.trim() || !templateName.trim()) {
        throw new UsageError("A name cannot be empty");
      }
      return {
        command: "publish",
        site,
        out: one("out", values.get("out")) || DEFAULT_OUT,
        encounters: ids("encounters", values.get("encounters")),
        catalogs: only !== "templates",
        templates: only !== "catalogs",
        isPrivate: flags.has("private"),
        catalogName,
        templateName,
        dryRun: flags.has("dry-run"),
      };
    }

    default:
      throw new UsageError(`"${command}" is not a command: zones, collect or publish`);
  }
}
