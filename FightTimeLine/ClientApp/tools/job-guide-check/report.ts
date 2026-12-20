import { Finding, JobResult, Updated } from "./compare";
import { KnownDifference, KnownFinding } from "./known";

/* What a run found: the Markdown file in full, and a short summary for the console. */

export interface Problem {
  url: string;
  message: string;
}

export interface Outcome {
  /** The day of the run, YYYY-MM-DD. */
  date: string;
  /** The newest mark of the guides read, in Unix seconds; 0 when none has one. */
  newest: number;
  /** The date given with --since, YYYY-MM-DD. */
  since?: string;
  langs: readonly string[];
  /** Without the known findings. */
  results: JobResult[];
  /** The findings of the known list (known.ts), with the reason for each. */
  known?: KnownFinding[];
  /** The entries of the known list that matched no finding. */
  unused?: KnownDifference[];
  updated: Updated[];
  /** Pages that could not be read or whose markup changed. */
  problems: Problem[];
}

/** A Unix time as its day, YYYY-MM-DD (UTC). */
export function day(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/** A Markdown table cell: a | would end it. */
const cell = (text: string): string => String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");
const row = (cells: string[]): string => "| " + cells.map(cell).join(" | ") + " |";

const guideCell = (f: Finding): string => (f.note ? `${f.guide} (${f.note})` : f.guide);

export interface Counts {
  jobs: number;
  compared: number;
  differ: number;
  findings: number;
  notFound: number;
  updated: number;
  problems: number;
}

export function counts(o: Outcome): Counts {
  const findings = o.results.flatMap((r) => r.findings);
  return {
    jobs: o.results.length,
    compared: o.results.reduce((n, r) => n + r.matched.length, 0),
    differ: new Set(findings.map((f) => `${f.job}|${f.ability}`)).size,
    findings: findings.length,
    notFound: o.results.reduce((n, r) => n + r.missing.length, 0),
    updated: o.updated.length,
    problems: o.problems.length,
  };
}

/** ", 3 known differences, 1 known entry no longer needed", or nothing when there are none. */
function knownCounts(o: Outcome): string {
  const known = o.known?.length ?? 0;
  const unused = o.unused?.length ?? 0;
  return (
    (known ? `, ${known} known difference${known === 1 ? "" : "s"}` : "") +
    (unused ? `, ${unused} known entr${unused === 1 ? "y" : "ies"} no longer needed` : "")
  );
}

export function markdown(o: Outcome): string {
  const c = counts(o);
  const marked = o.since ? `since ${o.since}` : o.newest ? day(o.newest) : "none";
  const out: string[] = [
    "# Job guide check",
    "",
    `Run on ${o.date}. Newest update marked in the guides: ${o.newest ? day(o.newest) : "none"}. ` +
      `Languages: ${o.langs.join(", ")}.`,
    "",
    `${c.jobs} jobs, ${c.compared} abilities compared: ${c.differ} differ (${c.findings} findings), ` +
      `${c.notFound} not in the guide, ${c.updated} marked as updated${knownCounts(o)}.`,
    "",
    "Each finding is to be checked by hand against the guide: the check reads text, and a value " +
      "can be written in a way it does not recognise.",
  ];

  if (o.problems.length) {
    out.push("", "## Pages not read", "");
    o.problems.forEach((p) => out.push(`- ${p.url}: ${p.message}`));
  }

  out.push("", "## Differs", "");
  const differing = o.results.filter((r) => r.findings.length);
  if (!differing.length) {
    out.push("Nothing.");
  }
  differing.forEach((r, i) => {
    if (i) {
      out.push("");
    }
    out.push(`### ${r.job}`, "", row(["Ability", "What", "Ours", "Guide"]), row(["---", "---", "---", "---"]));
    r.findings.forEach((f) => out.push(row([f.ability, f.what, f.ours, guideCell(f)])));
  });

  out.push("", "## Known differences", "");
  if (!o.known?.length) {
    out.push("None.");
  } else {
    out.push(row(["Job", "Ability", "What", "Ours", "Guide", "Why"]), row(["---", "---", "---", "---", "---", "---"]));
    o.known.forEach((f) => out.push(row([f.job, f.ability, f.what, f.ours, guideCell(f), f.why])));
  }

  if (o.unused?.length) {
    // the value changed on one side, or the finding is gone: the entry is to be taken out or changed
    out.push("", "## Known entries no longer needed", "");
    out.push(row(["Job", "Ability", "What", "Ours", "Guide"]), row(["---", "---", "---", "---", "---"]));
    o.unused.forEach((k) => out.push(row([k.job, k.ability, k.what, k.ours, k.guide])));
  }

  out.push("", "## Not in the guide", "");
  const missing = o.results.flatMap((r) => r.missing);
  if (!missing.length) {
    out.push("Nothing.");
  } else {
    out.push(row(["Job", "Ability", "Level"]), row(["---", "---", "---:"]));
    missing.forEach((m) => out.push(row([m.job, m.ability, String(m.level)])));
  }

  out.push("", `## Marked as updated by the guide (${marked})`, "");
  if (!o.updated.length) {
    out.push("Nothing.");
  } else {
    out.push(row(["Job", "Ability", "Date", "Differs"]), row(["---", "---", "---", "---"]));
    o.updated.forEach((u) => out.push(row([u.job, u.ability, day(u.date), u.differs ? "yes" : "no"])));
  }

  out.push("", "## Aliases used", "");
  const aliases = o.results.flatMap((r) => r.aliases.map((a) => ({ job: r.job, ...a })));
  if (!aliases.length) {
    out.push("None.");
  } else {
    out.push(row(["Job", "Ours", "Guide"]), row(["---", "---", "---"]));
    aliases.forEach((a) => out.push(row([a.job, a.ours, a.guide])));
  }
  return out.join("\n") + "\n";
}

/** The console's summary: the counts, the lines of "Differs" and the known entries no longer needed. */
export function summary(o: Outcome, reportPath: string): string[] {
  const c = counts(o);
  const lines = [
    `${c.jobs} jobs, ${c.compared} abilities compared: ${c.differ} differ (${c.findings} findings), ` +
      `${c.notFound} not in the guide, ${c.updated} marked as updated` +
      (o.newest || o.since ? ` (${o.since ? "since " + o.since : day(o.newest)})` : "") +
      knownCounts(o) +
      (c.problems ? `; ${c.problems} pages not read` : ""),
  ];
  o.results.forEach((r) =>
    r.findings.forEach((f) => lines.push(`  ${f.job} ${f.ability}: ${f.what} ours ${f.ours}, guide ${guideCell(f)}`))
  );
  (o.unused || []).forEach((k) =>
    lines.push(`  no longer needed: ${k.job} ${k.ability}: ${k.what} ours ${k.ours}, guide ${k.guide}`)
  );
  lines.push(`Report: ${reportPath}`);
  return lines;
}
