# fflogs-seed

Reads the boss attacks of public FFLogs kills and saves them to a Fight Time Line site as
**attack catalogs** and **boss templates**, so that a boss has something to start from before
anyone imports a report for it.

It works in two steps, so that what was read can be looked through before it is shown to anyone:

1. `collect` reads FFLogs and writes one JSON file per boss to a folder on this computer.
2. `publish` saves those files to a site through its API, as the account you sign in with.

Nothing changes on the server or in the app: the catalogs and templates are ordinary ones, owned
by that account, listed under their boss like any other.

## What it makes for a boss

- It finds the **slowest** public kills in FFLogs' speed ranking of the boss (five unless told
  otherwise, one per report). The fastest kills end before the late attacks come; the slowest show
  the whole fight, often up to the enrage. Kills that cannot be read (archived reports, mostly)
  are passed over; up to 40 are tried for a boss.
- Kills are asked for at the zone's highest difficulty (Savage where there is one). Only when
  FFLogs ranks no kill there is the next difficulty read (Delubrum Reginae is ranked at Normal),
  and the file says which it was.
- Each kill is read with the code of the app's own import of boss attacks
  (`src/core/BossAttackImport.ts`), so an attack looks as it does after "Import boss attacks".
- **Catalog**: every attack seen in any of the kills, once. An attack is listed from its hits
  (they tell its damage and who it hits); a cast is listed only when it never has a hit. Who it
  hits is what most kills say. Its damage is the middle value of all its hits in all the kills.
- **Boss template**: the timeline of the longest kill, casts and hits both, as an import leaves
  them. It has no phases: a log does not tell them.

Not kept: the names of players (they are not even asked for), what FFLogs recorded of each
player, report titles. The file of a boss lists the reports its kills are from, to tell where
the data comes from; `publish` does not send that list to the site.

## Running it

Node 22.15 or later (the project's Node 24 is fine), from `FightTimeLine/ClientApp`, after `npm install`:

```sh
npm run fflogs:seed -- zones
npm run fflogs:seed -- collect --zones 73
npm run fflogs:seed -- publish --site http://localhost:5000 --dry-run
npm run fflogs:seed -- publish --site http://localhost:5000
npm run fflogs:seed -- help
```

Secrets are read from the environment and never from the command line, so they do not end up in
the shell's history:

| Step | Variable | What |
| --- | --- | --- |
| `collect`, `zones` | `FFLOGS_CLIENT_ID`, `FFLOGS_CLIENT_SECRET` | An FFLogs API client, made in your FFLogs account. Use the development client, not the site's: the points this spends would be taken from the ones the site runs on. |
| `publish` | `FTL_USER`, `FTL_PASSWORD` | The account that will own the catalogs and templates. |

In PowerShell, for one window:

```powershell
$env:FFLOGS_CLIENT_ID = "..."; $env:FFLOGS_CLIENT_SECRET = "..."
```

### collect

| Option | |
| --- | --- |
| `--current` | The bosses of the zones FFLogs has not frozen, of those the app lists bosses for (no dungeons, no story versions). |
| `--all` | Every boss the app lists. A few hours: see the limits below. |
| `--zones 73,68` | The bosses of these zones (`zones` prints the ids). |
| `--encounters 101,102` | These bosses. |
| `--kills 5` | How many kills to read for each boss, 1 to 20. |
| `--difficulty 101` | FFLogs' difficulty to read, and no other. Without it, the highest of the zone, then its next ones when no kill is ranked there. |
| `--report <link>` | A kill of your choice instead of the ranking, for one boss (`--encounters` with one id), at whatever difficulty it is of. A link to a fight of a public report, or `<code>#<fight>`. May be given several times. |
| `--out fflogs-seed` | The folder of the files. The default is ignored by git. |
| `--force` | Reads again the bosses that have a file. Without it they are left alone, so a run that stopped is continued by running it again. |
| `--no-wait` | Stops (exit code 3) when FFLogs' points for the hour are spent, instead of waiting for them. |

A boss's file is `<out>/ffxiv/<encounter id>.json`. Look through it, change it by hand if you
like (a name, a tag, a damage value), delete the files of bosses you do not want published.

### publish

| Option | |
| --- | --- |
| `--site https://...` | The site. `https` only; `http` is taken for `localhost` alone. |
| `--encounters 101,102` | Only these bosses of the folder. |
| `--only catalogs` | Only catalogs, or `--only templates`. |
| `--private` | Saves them as private: only the account sees them. A way to check them on the real site first. |
| `--catalog-name "..."` | The catalog's name; `{boss}` and `{zone}` are filled in. Default `{boss} (FFLogs kills)`. |
| `--template-name "..."` | The boss template's name. Default `{boss} (FFLogs kill)`. |
| `--dry-run` | Signs in and says what would be made or changed; saves nothing. |

A second run **changes** the account's catalog and template of the same name and boss; it makes
no copies. Changing the name pattern between runs therefore makes new ones, and the old ones stay
until they are deleted in the app.

Checking certificates is never turned off. The script is started with `--use-system-ca`, so a
local site with a valid ASP.NET development certificate (`dotnet dev-certs https --trust`) is
trusted as the browser trusts it; a certificate that has expired is refused, and then the local
server's `http://localhost:5000` is the way.

Exit codes: 0 done, 1 something failed (FFLogs, the site, a boss that was refused), 2 the command
line or the environment is not right, 3 out of FFLogs points with `--no-wait`.

## Limits

- **FFLogs points.** A client has 3,600 points an hour. A boss costs about 20 to 45: finding the
  end of the ranking, then 3 or 4 per kill; one whose slowest kills are archived costs up to
  about 100, as each kill tried is a call. On 2026-12-12 `--current` was 59 bosses and took
  under 2,000 points and about ten minutes; `--all` was 189, which does not fit in an hour: the
  script waits for the points to come back, an hour at a time. Calls are made one at a time, a
  quarter of a second apart.
- **200 catalogs per account** (`AttackCatalogRules.MaxCatalogsPerUser`). `--all` comes close
  to it: when the account is full, `publish` stops with `tooManyCatalogs`.
- **300 attacks per catalog.** What is past that is left out and said.
- A boss whose kills are all archived on FFLogs, or that FFLogs has no speed ranking for (The
  Forked Tower: Blood on 2026-12-12), gets no file; the reason is printed. `--report` is the way
  for those. Older fights can end with fewer kills than asked for.
- Names are English (FFLogs' translation), as an import with "translate" on.

## Before publishing to the real site

These are not checked by the script; they are for whoever runs it.

- **FFLogs API terms.** The script reads public reports only (the client's token cannot read
  private ones, unlisted ones are not asked for, and each report's visibility is checked again),
  and it keeps no answer of FFLogs on disk as it came. Whether a site may show data *derived*
  from the API, collected in bulk and kept for good, is a question of the RPGLogs API terms of
  service that this README cannot answer: read the clauses on caching and on what may be shown to
  others, and ask RPGLogs if in doubt. The same goes for naming FFLogs in the names of what is published; the names are
  options.
- **Personal data.** No player or character name is read or kept. The report codes in a boss's
  file point to public reports that do name characters: keep the files off shared drives and out
  of the repo (the default folder is ignored by git), or delete the `kills` list once you have
  looked through a file.
- **The account.** Use one made for this, with a password of its own, not a personal account:
  its name is shown as the owner of every catalog and template. Deleting that account deletes
  all of them.

## Code

| File | |
| --- | --- |
| `run.mjs` | Bundles `main.ts` with esbuild (the one `@angular/build` installs) and runs it. |
| `main.ts` | The files on disk. |
| `cli.ts` | The three commands. |
| `args.ts` | The command line. |
| `fflogs.ts` | FFLogs' API: token, queries, waiting for points. |
| `collect.ts` | Picking bosses, reading a kill, making a boss's file. |
| `seed.ts` | Finding the slowest kills; the catalog and the template from the kills. |
| `site.ts`, `publish.ts` | The site's API, and saving a boss's file to it. |

The specs next to them run with the app's (`npm test`). `tsc -p tools/fflogs-seed/tsconfig.json`
type-checks the script.
