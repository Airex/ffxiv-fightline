# rotation-data

Writes the game data the **rotation planner** reads, into `src/core/Rotation/data`:

- `<JOB>.json`: the job's actions (name in five languages, level, kind, recast, cast time,
  combo, recast group, charges, tooltip) and the statuses its model names.
- `potions.json`: the potions of each main stat, newest first, with their bonus and recast as
  high quality.

The numbers are the game's own, read from [XIVAPI v2](https://v2.xivapi.com). Chinese names
come from the data of the Chinese client
([ffxiv-datamining-cn](https://github.com/thewakingsands/ffxiv-datamining-cn)), which is a
patch or more behind: a name it does not have stays English.

## Running it

Node 22 or later (the project's Node 24 is fine), from `FightTimeLine/ClientApp`:

```sh
npm run rotation:data          # every job of jobs.mjs
npm run rotation:data -- DRK   # one job
```

Run it after a game patch, look at the diff of the JSON files, and run the specs: they compare
the hand-made models with the tooltips and fail where a potency, a cost or a duration changed.

## Adding a job

A job needs three things:

1. An entry in [`jobs.mjs`](jobs.mjs): the names of the `ClassJobCategory` rows of its actions
   (a job that starts as a class has two) and the ids of the `Status` rows its model names.
   Then run this script.
2. Its model, `src/core/Rotation/jobs/<JOB>.ts`: what the tooltips say in words. Potency and
   combo potency, what an action costs, needs, gives and grants, its gauges and statuses.
   The four tanks are the examples (`PLD.ts` for cast times and potency that changes with a
   status, `WAR.ts` for sure critical hits and recasts that get shorter, `GNB.ts` for
   weaponskills with a recast of their own), and `model.ts` documents every field. Give the job
   its usual opener as `example`: a spec plays it and fails if a step cannot be used. What the tooltips leave out
   (how much MP "Restores MP" is, when a pet hits) comes from the community's sim work; say so
   in the file's header.
3. A line in `LOADERS` of `src/core/Rotation/jobs/index.ts`, and a spec like `DRK.spec.ts` for
   what `jobs.spec.ts` does not check for every job (statuses, costs, requirements).

Party buffs are in `src/core/Rotation/partyBuffs.ts`, with the percent, duration and recast of
their tooltips.

## What is not here

What an action does is not generated: tooltips are prose, and reading "Grants 3 stacks of
Delirium and Blood Weapon" into rules is done by hand, once per job, and checked by specs.
