# rotation-seed

Publishes the openers the rotation planner offers to a Fight Time Line site, as **published
rotations**, so that the page of published rotations has something for every job before players
publish their own. Run it again when a job or an opener was added or changed.

Nothing changes on the server or in the app: they are ordinary published rotations, owned by the
account you sign in with, listed with everyone else's.

## What it publishes

One published rotation for every opener of every job (`openers` in `src/core/Rotation/jobs`), made
with the planner's own code: it is what you would get by picking the opener in a new rotation and
publishing it.

- It holds the opener only: no loop.
- It has the job's default stats and no party buffs. An opener made for a GCD has the speed that
  gives it, as in the planner.
- Its numbers (potency a second, GCD, length) are the planner's for exactly that.
- Its title is the opener's name; an opener without one is called "Standard opener", or
  "Opener 2" where the job has several.
- Its description is the same for all: "The job's usual opener, after The Balance's opener chart.
  Open it in the planner and make it yours."

The openers follow the opener charts of [The Balance](https://www.thebalanceffxiv.com/), and the
default description says so. Keep the source named when you write a description of your own.

## Running it

Node 22.15 or later (the project's Node 24 is fine), from `FightTimeLine/ClientApp`, after `npm install`:

```sh
npm run rotation:seed -- list
npm run rotation:seed -- publish --site https://... --dry-run
npm run rotation:seed -- publish --site https://...
npm run rotation:seed -- help
```

`list` prints what would be published. It reaches no site and needs no account.

`publish` reads the account from the environment and never from the command line, so that the
password does not end up in the shell's history:

| Variable | What |
| --- | --- |
| `FTL_USER`, `FTL_PASSWORD` | The account that will own the published rotations. Its name is shown on each of them. |

In PowerShell 7, for one window:

```powershell
$env:FTL_USER = "..."; $env:FTL_PASSWORD = Read-Host "Password" -MaskInput
```

| Option | |
| --- | --- |
| `--site https://...` | The site. `https` only; `http` is taken for `localhost` alone. |
| `--jobs DRK,SAM` | Only the openers of these jobs; for `list` too. |
| `--description "..."` | The description of every rotation, at most 500 characters; `""` for none. |
| `--dry-run` | Signs in, reads what the account has and says what would be made or changed; publishes nothing. |

It prints a line for each rotation (`made`, `changed`, `skipped`, or why it failed) and the totals.
Exit codes: 0 done, 1 something failed (the site, a rotation that was refused), 2 the command line
or the environment is not right.

## A second run

A rotation is found again by its **job and title** among the account's own:

- One that differs from what the planner has now is **updated**: it keeps its link, its likes and
  its bookmarks.
- One that is the same is **left alone**. An update moves its date and tells everyone who
  bookmarked it that it changed, so a run that has nothing to change writes nothing. The
  description counts: give the same `--description` as the last time, or all of them are updated.
- One that is not there is made. So an opener that was renamed is published under its new name, and
  the old one stays until you unpublish it.
- One a moderator removed is not touched; the opener is published as a new one.
- When the account has two of the same job and title, neither is touched: the line says so.

The script unpublishes nothing. That is done on the site: **Published rotations**, the **Mine** tab.

## Limits

- **50 published rotations per account** (`PublishedRotationRules.MaxRotationsPerUser`), those a
  moderator removed counted. When the new ones do not fit, nothing is published, and the script says
  how many there are and how many would be added.
- An opener with an ability that cannot be used where it is placed is not published; the rest are.
  `openers.spec.ts` fails for such an opener, so it should not get this far.

## Code

| File | |
| --- | --- |
| `run.mjs` | Bundles `main.ts` with esbuild (the one `@angular/build` installs) and runs it. |
| `main.ts` | The environment of this computer. |
| `cli.ts` | The two commands. |
| `args.ts` | The command line. |
| `openers.ts` | The openers as rotations, and the request each is published with. |
| `publish.ts` | What is new, what changed, and publishing it. |
| `../fflogs-seed/site.ts` | The site's API, shared with `fflogs-seed`. |

The specs next to them run with the app's (`npm test`). `tsc -p tools/rotation-seed/tsconfig.json`
type-checks the script.
