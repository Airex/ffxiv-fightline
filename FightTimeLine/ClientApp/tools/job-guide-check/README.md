# job-guide-check

After a patch, compares the ability data of every job (`src/Jobs/FFXIV`) with the official job
guides (https://na.finalfantasyxiv.com/jobguide/ and the de, fr and jp sites) and lists where they
differ. It is a list to work through by hand: the check **never changes the data**, and each
finding is checked against the guide before a number is changed (see `CONTRIBUTING.md`,
"Ability data").

## What it compares

Our side is what the help's mitigation reference shows: every job at level 100 with its traits
applied, and the abilities learnt by level 100 and not lost by then (`shownAtReferenceLevel` in
`src/dialogs/helpDialog/mitigationReference.ts`).

Each ability is found on the English page of its job by its name (case and spaces do not count).
The names in German, French and Japanese are then taken from the row with the same id on those
pages. Rows of the guide we have no ability for are not listed: our data holds the defensives and
a few other abilities, not every action. PvP rows are never read.

The **text of an ability** is its tooltip and the tooltips of the traits (up to level 100) on the
same page that name it: Enhanced Rampart changes Rampart's numbers in its own row. A value of
ours **agrees** when:

| What | Agrees when |
| --- | --- |
| level | it is the row's level |
| recast | it is the recast column, or "<value>s" is in the text. With charges, the recast of a charge. Not compared for a GCD (`gcd: true`): its cooldown in our data only keeps its uses apart |
| charges | it is "Maximum Charges: N" of the text (1 without charges on either side) |
| duration | each status's duration is a "Duration: Ns" of the text |
| potency | the ability's and each status's potency is a potency of the text ("a potency of N", "Cure Potency: N", "Potency: N", "a heal of N potency") |
| mitigation, shield, shield from a heal, healing increase, incoming healing increase, HP increase | each effect's value is an "N%" of the text. Also: a shield from a heal of 100% agrees with a barrier "equivalent to a heal of N potency" or "equaling the amount of HP restored"; a mitigation agrees with "suffer N% of all damage" as 100 − N (Sacred Soil's "suffer 90%" is 10%). The 100% mitigation of an invulnerability (`invuln: true`) is not compared: the guide gives no number for it |
| name (de), name (fr), name (ja) | it is the name on that language's row, spaces aside. Chinese has no official guide and is not compared |

An ability with a `source` (a better source than the guide) is compared too; its findings say
"our value from <source>".

So a finding means "the guide's text does not show this value", not "the value is wrong": a
value can be written in a way the check does not read, and a value FTL approximates has no
number in the tooltip. Those FTL keeps on purpose are on the known list.

## Known differences

`known.ts` lists the differences FTL keeps on purpose, each with the reason: Holy Sheltron's Oath
Gauge counted as two charges, Living Shadow's 16 s after its 6 s delay, a follow-up whose parent
is not in our data, and so on. An entry is `{ job, ability, what, ours, guide, why }` and matches
a finding on all of job, ability, what, ours and guide, as the report writes them. So when our
value or the guide's changes, the finding is back under Differs, and the entry is listed under
**Known entries no longer needed**: take it out, or change it once the new values are checked.

Known findings are listed under **Known differences** with their reason, counted on the console,
and do not make the check end with 2. An entry no longer needed does, so the list stays clean.
An entry of a job that was not compared (left out with `--jobs`, or its page not read) is not
called unneeded. Add an entry only for a finding checked by hand against the guide, with the
reason in a few words.

The guide marks the actions changed or added by a patch. The report lists the abilities of ours
it marks with the newest such date of all pages read (or since `--since`), whether they differ or
not: they are the first to look at after a patch.

An alias in `compare.ts` (`ALIASES`, our name → the guide's name) matches an ability the game has
renamed. Add one only when the guide's row is plainly the same ability; the report lists every
alias used.

## Running it

Node 22 or later (the project's Node 24 is fine), from `FightTimeLine/ClientApp`, after `npm install`:

```sh
npm run jobs:check
npm run jobs:check -- --jobs WAR,SCH --langs en
npm run jobs:check -- --cached
npm run jobs:check -- help
```

| Option | |
| --- | --- |
| `--jobs WAR,SCH` | Only these jobs. All without it. |
| `--langs en,de` | The languages to read: `en`, `de`, `fr`, `ja`. All four without it. English is always read; the others are for the names. |
| `--cached` | Reads the pages an earlier run saved instead of the guides: no network. A page that was never saved is an error. |
| `--since 2026-12-16` | Lists the abilities the guides mark as new or changed since that day, instead of those of the newest date. |
| `--out job-guide-check` | The folder of the report and the saved pages. The default is ignored by git. |

The pages are read one at a time, a second apart: all 21 jobs in four languages are 84 pages,
about a minute and a half. Each is saved to `<out>/pages/<site>/<job>.html`. The request names
the tool and nothing about who runs it. The script is started with `--use-system-ca`, as
`fflogs-seed` is; certificates are always checked.

The console shows the counts (with the known differences), the lines of "Differs" and the known
entries no longer needed. The whole list is `<out>/report.md`: the day of the run and of the
newest update in the guides, then **Differs** (a table per job: ability, what, ours, guide),
**Known differences** (with the reason of each), **Known entries no longer needed** (when there
are any), **Not in the guide** (abilities of ours with no row of the same name: our name may be
old, or it is not a job action, as Medicine), **Marked as updated by the guide** (a known
difference counts as differing there), and **Aliases used**. Pages that could not be read are
listed first.

Exit codes: 0 nothing differs, 2 something differs, is not in the guide, or a known entry is no
longer needed, 1 an error (a page that could not be read, a changed markup, a wrong option).

### When the guide's markup changes

The pages are read as plain text with the markup they had on 2026-12-20: a row per action with an
id the same in every language, the name in `<strong>`, "Lv. N", a recast cell and a tooltip
cell. When an English page has no actions, or a row it needs has no name, level or tooltip, the
check stops that page with "the guide's markup changed: <address>", ends with 1, and does not
call the job's abilities missing. `guide.ts` is then to be brought up to date with the new
markup.

## Code

| File | |
| --- | --- |
| `run.mjs` | Bundles `main.ts` with esbuild (the one `@angular/build` installs) and runs it. |
| `main.ts` | The network, the disk and the clock. |
| `cli.ts` | Reading the pages and the order of the run. |
| `args.ts` | The command line. |
| `guide.ts` | A guide page into its rows. |
| `ours.ts` | Our abilities and their values. |
| `compare.ts` | The findings, and the abilities marked as updated. |
| `known.ts` | The known differences, and taking them out of the findings. |
| `report.ts` | The Markdown report and the console's summary. |

The specs next to them run with the app's (`npm test`) on small made-up pages
(`page.fixture.ts`); no copy of a real guide page is kept in the repo.
`tsc -p tools/job-guide-check/tsconfig.json` type-checks the script.
