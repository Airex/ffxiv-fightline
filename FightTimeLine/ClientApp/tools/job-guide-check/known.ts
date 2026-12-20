import { Finding, JobResult } from "./compare";

/*
 * Differences from the guides that FTL keeps on purpose, each with the reason. A known entry
 * matches a finding on all five of job, ability, what, ours and guide: when either value
 * changes, the finding is listed under Differs again and the entry under "Known entries no
 * longer needed", so the list stays short and true.
 */

export interface KnownDifference {
  job: string;
  ability: string;
  /** As the finding says it: recast, charges, duration, mitigation… */
  what: string;
  ours: string;
  guide: string;
  /** Why FTL keeps its value. */
  why: string;
}

export const KNOWN: readonly KnownDifference[] = [
  {
    job: "PLD",
    ability: "Bulwark",
    what: "mitigation",
    ours: "18%",
    guide: "none",
    why: "a block; the guide gives no number, and 18% is not from an official source (unverified)",
  },
  {
    job: "PLD",
    ability: "Holy Sheltron",
    what: "recast",
    ours: "30s",
    guide: "5s",
    why: "Oath Gauge: 50 a use, about 50 every 30 s from auto-attacks, 100 at most; modelled as 2 charges a 30 s",
  },
  {
    job: "PLD",
    ability: "Holy Sheltron",
    what: "charges",
    ours: "2",
    guide: "1",
    why: "Oath Gauge: 50 a use, about 50 every 30 s from auto-attacks, 100 at most; modelled as 2 charges a 30 s",
  },
  {
    job: "DRK",
    ability: "Living Shadow",
    what: "duration",
    ours: "16s",
    guide: "22s, 30s",
    why: "6 s delay + 16 s = the guide's 22 s",
  },
  {
    job: "AST",
    ability: "Earthly Star",
    what: "duration",
    ours: "20s",
    guide: "10s",
    why: "the star goes off by itself at 20 s (10 s Earthly Dominance, then 10 s Giant Dominance)",
  },
  {
    job: "AST",
    ability: "Minor Arcana",
    what: "recast",
    ours: "60s",
    guide: "1s",
    why: "follows Astral Draw or Umbral Draw, which our data has no follow-up for",
  },
  {
    job: "SCH",
    ability: "Energy Drain",
    what: "recast",
    ours: "3s",
    guide: "1s",
    why: "Aetherflow, 3 a minute, shared with other actions",
  },
  {
    job: "DNC",
    ability: "Technical Step",
    what: "duration",
    ours: "20s",
    guide: "15s",
    why: "our status is Technical Finish's party buff, 20 s after a 4 s dance",
  },
  {
    job: "NIN",
    ability: "Hollow Nozuchi",
    what: "recast",
    ours: "1s",
    guide: "no recast (-)",
    why: "follows Doton, which our data has no follow-up for",
  },
  {
    job: "RPR",
    ability: "Enshroud",
    what: "recast",
    ours: "30s",
    guide: "5s",
    why: "Shroud Gauge 50 a use; 30 s keeps uses from overlapping the 30 s Enshroud",
  },
  {
    job: "SAM",
    ability: "Tsubame-gaeshi",
    what: "recast",
    ours: "60s",
    guide: "2.5s",
    why: "follows Midare Setsugekka or Tendo Setsugekka, which our data has no follow-up for",
  },
  {
    job: "SMN",
    ability: "Revelation",
    what: "recast",
    ours: "1s",
    guide: "no recast (-)",
    why: "follows the Phoenix summon, which our data has no follow-up for",
  },
  {
    job: "WHM",
    ability: "Afflatus Solace",
    what: "charges",
    ours: "3",
    guide: "1",
    why: "Lilies: one every 20 s, 3 at most, shared by Afflatus Solace and Afflatus Rapture; modelled as 3 charges a 20 s, shared",
  },
  {
    job: "WHM",
    ability: "Afflatus Rapture",
    what: "charges",
    ours: "3",
    guide: "1",
    why: "Lilies: one every 20 s, 3 at most, shared by Afflatus Solace and Afflatus Rapture; modelled as 3 charges a 20 s, shared",
  },
];

export interface KnownFinding extends Finding {
  why: string;
}

export interface KnownSplit {
  /** The results without the known findings. */
  results: JobResult[];
  known: KnownFinding[];
  /** The entries of the jobs compared that matched no finding. */
  unused: KnownDifference[];
}

const matches = (k: KnownDifference, f: Finding): boolean =>
  k.job === f.job && k.ability === f.ability && k.what === f.what && k.ours === f.ours && k.guide === f.guide;

/**
 * Takes the known differences out of the findings. An entry of a job that was not compared
 * (left out with --jobs, or its page not read) is not called unused.
 */
export function splitKnown(results: readonly JobResult[], known: readonly KnownDifference[] = KNOWN): KnownSplit {
  const found: KnownFinding[] = [];
  const used = new Set<KnownDifference>();
  const rest = results.map((r) => ({
    ...r,
    findings: r.findings.filter((f) => {
      const entry = known.find((k) => matches(k, f));
      if (!entry) {
        return true;
      }
      used.add(entry);
      found.push({ ...f, why: entry.why });
      return false;
    }),
  }));
  const compared = new Set(results.map((r) => r.job));
  return {
    results: rest,
    known: found,
    unused: known.filter((k) => compared.has(k.job) && !used.has(k)),
  };
}
