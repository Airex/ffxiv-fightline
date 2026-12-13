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

## Looking things up

`lookup.mjs` reads what a model needs and the data file does not hold:

```sh
npm run rotation:lookup -- actions DRG            # every action of the data file with its tooltip
npm run rotation:lookup -- traits DRG             # the traits: what level 100 changes
npm run rotation:lookup -- status "Power Surge"   # Status rows by name: id, stacks, text
npm run rotation:lookup -- names 25773            # a tooltip in de, fr, ja and cn: the name of a gauge
npm run rotation:lookup -- job DRG                # the modifier of the main stat
npm run rotation:lookup -- weapon "Lancer's Arm"  # auto-attack delay and weapon damage
```

## Adding a job

With Claude Code a job is added in two roles, set up in `.claude` at the repository root: the
`rotation-job` skill plans the job's model in the main session and reviews the result, and the
`rotation-job-builder` subagent builds it from that plan. By hand the steps are the same.


A job needs three things:

1. An entry in [`jobs.mjs`](jobs.mjs): the names of the `ClassJobCategory` rows of its actions
   (a job that starts as a class has two) and the ids of the `Status` rows its model names.
   Then run this script.
2. Its model, `src/core/Rotation/jobs/<JOB>.ts`: what the tooltips say in words. Potency and
   combo potency, what an action costs, needs, gives and grants, its gauges and statuses.
   `model.ts` documents every field, and the jobs that are there are the examples:
   - the tanks: `PLD.ts` for cast times and potency that changes with a status, `WAR.ts` for
     sure critical hits and recasts that get shorter, `GNB.ts` for weaponskills with a recast
     of their own;
   - `DRG.ts` for positionals, combos the game data ties to a lower level's action
     (`comboFrom`, `comboAs`), and a party buff the job gives itself (`party`);
   - `SAM.ts` for a status that shortens the global cooldown (`haste`), gauges emptied
     together (`spend`), and a trait that changed a cast time or a recast (`cast`, `recast`);
   - `MNK.ts` for a job without combos: forms (`group`, a requirement of `any`), a gauge that
     adds potency when it is there (`bonus`), and a gauge that fills by chance (`onCritical`);
   - `NIN.ts` for an action that is several presses in one step (`fixed`, `recastOf`);
   - `RPR.ts` for gauges that exist only under a status (`needs`);
   - `VPR.ts` for what the game shows after an action, once (`readies`, `needsReady`).

   Give the job its usual openers as `openers` (one is enough; a job with several names each):
   a spec plays them and fails if a step cannot be used. What the tooltips leave out (how much
   MP "Restores MP" is, when a pet hits, how long a jump locks you) comes from the community's
   sim work; say so in the file's header.
3. A line in `LOADERS` of `src/core/Rotation/jobs/index.ts`, a line in `src/core/Rotation/jobNames.ts`
   (the home page lists the jobs from it), and a spec like `DRK.spec.ts` for
   what `jobs.spec.ts` does not check for every job (statuses, costs, requirements).

Party buffs are in `src/core/Rotation/partyBuffs.ts`, with the percent, duration and recast of
their tooltips.

## What is not here

What an action does is not generated: tooltips are prose, and reading "Grants 3 stacks of
Delirium and Blood Weapon" into rules is done by hand, once per job, and checked by specs.
