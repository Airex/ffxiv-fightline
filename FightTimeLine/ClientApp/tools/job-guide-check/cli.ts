import { IJob } from "../../src/core/Models";
import { jobGuideUrl } from "../../src/dialogs/helpDialog/mitigationReference";
import { Args, CheckArgs, parseArgs, USAGE, UsageError } from "./args";
import { compareJob, JobResult, NameLang, newestMark, updatedList } from "./compare";
import { checkedRows, GuideRow, MarkupChangedError, parseGuide } from "./guide";
import { KNOWN, KnownDifference, splitKnown } from "./known";
import { abilityFacts, referenceAbilities, referenceJobs } from "./ours";
import { markdown, Outcome, Problem, summary } from "./report";

/*
 * The check: reads the job guide pages (or the copies an earlier run saved), compares our
 * abilities with them and writes the report. Nothing of the job data is changed. main.ts gives
 * it the network, the disk and the clock of this computer; the specs give it stand-ins.
 */

/** Sent with every request: the tool, and nothing about who runs it. */
export const USER_AGENT = "job-guide-check (Fight Time Line developer tool)";

/** The time between two requests to the guides' site, in milliseconds. */
export const PAUSE_MS = 1000;

export interface Io {
  log(text: string): void;
  error(text: string): void;
}

/** The files of a run: the disk, or a stand-in in a spec. Paths are joined with "/". */
export interface CheckFiles {
  /** The path as the user would find it, for what is printed. */
  where(path: string): string;
  /** null when there is no such file. */
  read(path: string): Promise<string | null>;
  write(path: string, text: string): Promise<void>;
}

export interface PageResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

export interface Deps {
  files: CheckFiles;
  fetch(url: string, init: { headers: Record<string, string> }): Promise<PageResponse>;
  sleep(ms: number): Promise<void>;
  now(): Date;
  /** The jobs at level 100; the app's own unless a spec gives others. */
  jobs?: () => IJob[];
  /** The known differences (known.ts) unless a spec gives others. */
  known?: readonly KnownDifference[];
}

/** na.finalfantasyxiv.com/jobguide/warrior/ → na, warrior. */
function placeOf(url: string): { site: string; slug: string } {
  const found = /^https:\/\/([a-z]+)\.finalfantasyxiv\.com\/jobguide\/([a-z]+)\/?$/.exec(url);
  if (!found) {
    throw new Error(`not a job guide's address: ${url}`);
  }
  return { site: found[1], slug: found[2] };
}

export const pageFile = (out: string, url: string): string => {
  const { site, slug } = placeOf(url);
  return `${out}/pages/${site}/${slug}.html`;
};

async function check(args: CheckArgs, io: Io, deps: Deps): Promise<number> {
  const all = (deps.jobs ?? referenceJobs)();
  const unknown = args.jobs.filter((name) => !all.some((j) => j.name.toUpperCase() === name));
  if (unknown.length) {
    io.error(`No job ${unknown.join(", ")}; the jobs are ${all.map((j) => j.name).join(", ")}`);
    return 1;
  }
  const jobs = args.jobs.length ? all.filter((j) => args.jobs.includes(j.name.toUpperCase())) : all;

  const problems: Problem[] = [];
  let requests = 0;
  const page = async (url: string): Promise<string | null> => {
    const file = pageFile(args.out, url);
    if (args.cached) {
      const saved = await deps.files.read(file);
      if (saved === null) {
        problems.push({ url, message: `not saved in ${deps.files.where(file)}: run once without --cached` });
      }
      return saved;
    }
    if (requests++) {
      await deps.sleep(PAUSE_MS);
    }
    let response: PageResponse;
    try {
      response = await deps.fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "text/html" } });
    } catch (error) {
      problems.push({ url, message: `could not be read: ${(error as Error).message}` });
      return null;
    }
    if (!response.ok) {
      problems.push({ url, message: `HTTP ${response.status}` });
      return null;
    }
    const html = await response.text();
    await deps.files.write(file, html);
    return html;
  };
  const markupChanged = (error: unknown): boolean => {
    if (error instanceof MarkupChangedError) {
      problems.push({ url: error.url, message: `the guide's markup changed: ${error.detail}` });
      return true;
    }
    return false;
  };

  io.log(
    `${jobs.length} jobs, languages ${args.langs.join(", ")}` +
      (args.cached ? `, from the pages saved in ${deps.files.where(args.out + "/pages")}` : `, about ${Math.ceil((jobs.length * args.langs.length * PAUSE_MS) / 60000)} min`)
  );
  const results: JobResult[] = [];
  const pages: GuideRow[][] = [];
  for (const job of jobs) {
    const url = jobGuideUrl(job, "en");
    const html = await page(url);
    if (html === null) {
      // without the English page there is nothing to compare: its other languages are not read
      continue;
    }
    let rows: GuideRow[];
    try {
      rows = checkedRows(html, url);
    } catch (error) {
      if (markupChanged(error)) {
        continue;
      }
      throw error;
    }
    pages.push(rows);

    const names: Partial<Record<NameLang, GuideRow[]>> = {};
    for (const lang of args.langs.filter((l) => l !== "en") as NameLang[]) {
      const otherUrl = jobGuideUrl(job, lang);
      const other = await page(otherUrl);
      if (other === null) {
        continue;
      }
      const otherRows = parseGuide(other);
      if (!otherRows.some((r) => r.kind === "action")) {
        problems.push({ url: otherUrl, message: "the guide's markup changed: no rows of actions" });
        continue;
      }
      pages.push(otherRows);
      names[lang] = otherRows;
    }

    try {
      results.push(
        compareJob({ job: job.name, url, abilities: referenceAbilities(job).map(abilityFacts), rows, names })
      );
    } catch (error) {
      if (!markupChanged(error)) {
        throw error;
      }
    }
  }

  const newest = newestMark(pages);
  const split = splitKnown(results, deps.known ?? KNOWN);
  const outcome: Outcome = {
    date: deps.now().toISOString().slice(0, 10),
    newest,
    since: args.since,
    langs: args.langs,
    results: split.results,
    known: split.known,
    unused: split.unused,
    // a known difference still differs: it is marked so in the list of updated abilities
    updated: updatedList(results, newest, args.sinceSeconds),
    problems,
  };
  const report = `${args.out}/report.md`;
  await deps.files.write(report, markdown(outcome));
  summary(outcome, deps.files.where(report)).forEach((line) => io.log(line));
  problems.forEach((p) => io.error(`${p.url}: ${p.message}`));

  if (problems.length) {
    return 1;
  }
  // a known difference does not count; a known entry no longer needed does, to keep the list clean
  return split.unused.length || split.results.some((r) => r.findings.length || r.missing.length) ? 2 : 0;
}

export async function run(argv: readonly string[], io: Io, deps: Deps): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      io.error(error.message);
      io.error('Run it with "help" for the options');
      return 1;
    }
    throw error;
  }
  if (args.command === "help") {
    io.log(USAGE);
    return 0;
  }
  return check(args, io, deps);
}
