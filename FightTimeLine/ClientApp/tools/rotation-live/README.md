# rotation-live

Writes the fixtures of `src/core/Rotation/live.spec.ts`: for each job of the rotation planner, one
real pull from a public FFLogs report, anonymised, as the rotation import reads it. The spec
imports each one, plays it and checks that it plays with no error and no warning: the log always
wins.

For each job it takes the top public kill of FFLogs' DPS ranking of The Tyrant (encounter 103); a
job with no ranking there is tried on 104, then 101. The kill is read with the same queries and
filters as the site's import (`getPlayerEvents` in `src/services/FFLogs-data.service.ts`), so a
fixture is what the page would load.

## What a fixture keeps

`src/core/Rotation/live/<JOB>.json`, one line of JSON, starting with `about` (the fight, the job and
"anonymised from a public FFLogs report"):

- the player's begincast and cast events, their Medicated status, and their own statuses at the pull;
- the other players' casts of party buffs and of Closed Position (whose partner the dancer is);
- when enemies could be targeted;
- the pull's length, whether it was a kill, the encounter's id and the boss's name;
- for each actor a new small id, its type and its job, nothing else;
- the names of the abilities used, since the import maps some ids by name.

Left out: the report's code and title, every player's and pet's name, servers, dates (times count
from the pull), stats and gear, other statuses, and the abilities no kept event uses. Before a file
is written the tool checks that no player's name, server or the report's code is in it; it stops on
that job if one is, without saying which.

## Running it

From `FightTimeLine/ClientApp`, Node 24:

```sh
npm run rotation:live                 # all 21 jobs
npm run rotation:live -- BRD NIN      # some of them
npm run rotation:live -- DRK --encounter 104 --out some/folder
```

The FFLogs client is read from `FFLOGS_CLIENT_ID` and `FFLOGS_CLIENT_SECRET`, or else from the
server's user secrets (`FFLogs:ClientId`, `FFLogs:ClientSecret` of the FightTimeLine project). Use the
development client, not the site's. The tool never prints or writes them. A run costs a few dozen
calls of FFLogs' API.

## Data and terms

The fixtures come from reports their owners made public on FFLogs. They are anonymised as above
(no names, no report codes, no dates) and used only as test fixtures of the import; nothing of them
is shown to users. Before the fixtures are released with the app, the owner should check that
FFLogs' API terms allow keeping such data in the repository.
