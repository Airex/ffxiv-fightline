# rotation-data

Writes the game data the **rotation planner** reads, into `src/core/Rotation/data`:

- `<JOB>.json`: the job's actions (name in five languages, level, kind, recast, cast time,
  combo, recast group, charges, tooltip) and the statuses its model names, each with its icon id.
  An action that costs MP has `mp`, the game data's cost in MP points (tooltips do not say it).
- `partyStatuses.json`: the statuses the party's buffs put on the player (`PARTY_STATUSES` in
  [`jobs.mjs`](jobs.mjs)).
- `potions.json`: the potions of each main stat, newest first, with their bonus and recast as
  high quality.

The numbers are the game's own, read from [XIVAPI v2](https://v2.xivapi.com). Chinese names
come from the data of the Chinese client
([ffxiv-datamining-cn](https://github.com/thewakingsands/ffxiv-datamining-cn)), which is a
patch or more behind: a name it does not have stays English.

It also keeps the game's **status icons** in `src/assets/images/statuses`, one WebP file for each
icon id a status of those files needs (`icons.mjs`). A status that stacks has an icon for each count,
the number drawn in it, one id after the other. The site serves its own copies: a visitor's browser
never asks XIVAPI for them.

## Running it

Node 22 or later (the project's Node 24 is fine), from `FightTimeLine/ClientApp`:

```sh
npm run rotation:data          # every job of jobs.mjs
npm run rotation:data -- DRK   # one job
npm run rotation:icons         # only the status icons, from the JSON files as they are
```

`rotation:data` syncs the icons too, always for all the JSON files, so one command after a patch is
enough. The sync downloads every icon and writes a file only when it is new or its picture changed,
deletes the files no status needs any more, and lists what it did. When a download fails it says
which, deletes nothing and ends with an error: run `rotation:icons` again.

Run it after a game patch, look at the diff of the JSON files, and run the specs: they compare
the hand-made models with the tooltips and fail where a potency, a cost or a duration changed, or
where a status has no icon file.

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
   - `VPR.ts` for what the game shows after an action, once (`readies`, `needsReady`);
   - `SMN.ts` for a caster: cast times, MP that comes back by itself and with Lucid Dreaming
     (`CASTER_MP` and `LUCID_DREAMING` in `roles.ts`, `refill`), a pet with several hits (`pet`,
     `hits`), and actions that are forms of one button (`button`);
   - `PCT.ts` for forms of one button that take turns, kept by a hidden status (`hidden`,
     `strength`), haste for some spells only (`hasteFor`), and a spell whose global cooldown
     speed does not shorten (`fixedGlobal`);
   - `RDM.ts` for statuses that make a spell instant (`swift`, `afterCast`), a chance that a
     status or a gauge makes sure (`sureWith`, `chanceWhen`), and damage for magic only
     (`magicOnly`, `physical`);
   - `BLM.ts` for elements that change the potency, cast time and cost of a spell (`aspect`,
     `aspects`), MP that the rotation is built on (`byStacks` for what an ice spell restores,
     `takesAll` and `leaves` for Despair and Flare), a cast that Fill starts an empty rotation
     with before the pull (`precast`), and what a GCD is worth to Fill when every spell has a
     cost (`filler`);
   - `WHM.ts` for a healer: damage over time the job keeps up (`dot.kept`), spells that feed a
     gauge another one spends (`feeders`), and a spender used as soon as its cost is there
     (`onRecast` for a spell without a recast of its own);
   - `AST.ts` for statuses that are up when the fight starts (`start`), a status that takes
     seconds off casts (`castLess`), a timer that counts from its use even before the pull
     (`fromUse`), and a burst of cards played in turn (`order` and `burst`);
   - `SGE.ts` for a press that comes before a spell and is held in it (the Eukrasian spells:
     `fixed` with a variant under Eukrasia, `when`), two abilities that keep MP up (`refill` as a
     list), and two damages over time that take each other's place (`dot.instead`).

   Give the job its usual openers as `openers` (one is enough; a job with several names each):
   a spec plays them and fails if a step cannot be used. A caster's opener that starts with a
   cast before the pull puts it at least 0.1 s earlier than the cast is long (a Red Mage's
   Veraero III of 5 s at -5.1), so that the first spell at the pull is not late. What the tooltips leave out (how much
   MP "Restores MP" is, when a pet hits, how long a jump locks you) comes from the community's
   sim work; say so in the file's header.
3. A line in `LOADERS` of `src/core/Rotation/jobs/index.ts`, a line in `src/core/Rotation/jobNames.ts`
   (the home page lists the jobs from it), and a spec like `DRK.spec.ts` for
   what `jobs.spec.ts` does not check for every job (statuses, costs, requirements).

Once the job is released, `npm run rotation:seed` publishes its openers to a site, for the page of
published rotations (see [its README](../rotation-seed/README.md)).

Damage over time names the status that shows it: `dot.status` when the model asks for it (a spell the
job keeps up, or starts over), else `dot.shows`, which is only drawn on the track. A spec fails for
one that has neither, and no lane from a grant.

Party buffs are in `src/core/Rotation/partyBuffs.ts`, with the percent, duration and recast of
their tooltips and the status each puts on the player; that id goes into `PARTY_STATUSES` too.

## What is not here

What an action does is not generated: tooltips are prose, and reading "Grants 3 stacks of
Delirium and Blood Weapon" into rules is done by hand, once per job, and checked by specs.
