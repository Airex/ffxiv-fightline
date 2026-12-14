---
name: rotation-job
description: Adds a job to the rotation planner (FightTimeLine/ClientApp, src/core/Rotation) in two roles. This session plans the job's model on Fable and reviews the result, and the rotation-job-builder subagent builds it on Opus. Use it whenever the user asks to add, plan or model a job, a role or "the next jobs" for the rotation planner, or sends opener charts for jobs it does not have yet.
argument-hint: "<JOB> [JOB ...]"
model: fable
---

# Adding a job to the rotation planner

Jobs to add: $ARGUMENTS

The work is split in two. **This session plans and reviews.** Deciding how a job's mechanics map onto the model takes judgment about the game and about the search, and a wrong decision is expensive to find later. **The `rotation-job-builder` subagent builds**, on Opus: the model file, specs and texts are long, follow the plan, and are proven by specs against the tooltips. Do not write the job's model, specs or engine changes in this session.

This session should be on Fable. If it runs on another model, say so before planning and ask the user to switch with `/model`.

Paths are relative to `FightTimeLine/ClientApp`. Node 24 is reached with `fnm exec --using=24 -- node ...`.

## 1. Gather

1. If no job was named, ask which in the question dialog.
2. Get the tooltips. Add a line to `tools/rotation-data/jobs.mjs`, `JOBS.<JOB> = { categories: [...], statuses: [49] }` (a job that starts as a class has two categories, "DRG" and "LNC DRG"), and run `fnm exec --using=24 -- node --use-system-ca tools/rotation-data/run.mjs <JOB>`. The builder puts in the real list of statuses later.
3. Read all of it with `tools/rotation-data/lookup.mjs`: `actions <JOB>` (every tooltip), `traits <JOB>` (what level 100 changes: haste, cast times and recasts the action rows still have the old value of), `status "<Name>" ...` (row ids; several rows can share a name, the text tells the job's own from the PvP one), `names <actionId> ...` (a tooltip in the other four languages, for the name of a gauge), `job <JOB>` (the main stat's modifier), `weapon "<category>"` (auto-attack delay).
4. Openers come from the user's charts (The Balance's pictures) in this conversation. Read a chart literally: each weaponskill in order, what is woven after it, and the times before the pull. For a job without a chart, ask in the question dialog whether they will send one or the opener should be written from the guides and marked as unchecked.

## 2. Plan

Write one plan for each job. It is the builder's whole brief, so it must stand on its own. It does not copy potencies: the builder takes numbers from the tooltips and specs compare them. It says:

- **The job**: main stat, role, the modifier of its main stat, auto-attack delay, a trait that shortens the global cooldown, the folder of its icons, and which existing job file is the closest example.
- **Gauges**: id, name in five languages, maximum, what the fight starts with.
- **Statuses**: id, `Status` row, duration, and what each does in the model's terms: raises damage or a hit rate, shortens the global cooldown, is kept up all fight, ends with the next weaponskill, shuts another out, is the job's own party buff.
- **Each mechanic and the model field that carries it.** `model.ts` has the fields and `tools/rotation-data/README.md` says which job shows which. Name what the game swaps in for what, the level 100 action each combo continues from, the actions that hit every enemy, and what Fill must leave to the player (a ranged attack, a dash).
- **What is not from a tooltip**, each with where it comes from and how sure it is. These go into the file's header and the help page, and to the user as unverified.
- **Engine changes**, only where no field can say it: what the new field means, where it is read, that the jobs already there do not change, and what it is worth to Fill.
- **The openers**: each step by name and action id, with what the chart leaves out and why you add it.
- **The tests**: one line for each mechanic.
- **The texts**: the notes for "What the models leave out" in the help page, and the changelog line.

Before handing it over, check the plan against the tooltips and the traits once more: every mechanic is in it, or is left out with a reason the user has agreed to. Do not drop a part a player would expect and report it afterwards as a limit. Ask in the question dialog.

Things that went wrong before, to plan around:

- A weaponskill can take another time than 2.5 seconds, or be several presses in one step. Say which, and whether speed shortens it.
- Fill values what a line still holds: gauges, stacks, a combo under way. If that worth is more than using it gives, the search hoards it and stalls. For a new kind of gauge or status, say what one unit is worth and what realises it.
- A loop must repeat. Where the job's cycle does not divide into two minutes, say what Fill should do.
- A buff the job gives the whole party is one of its own statuses (`party`), so it is not counted twice.
- A cast before the pull starts 0.1 seconds earlier than it is long (Veraero III at -5.1, Fire III at -3.6), or the first spell at the pull is late and the opener's spec fails.
- Actions the game shows on one button and that take turns over more than two minutes (a Summoner's summons, a Pictomancer's motifs) get a `button`: a step then plays the form that is due, and a loop repeats.
- A caster's MP is kept by `refill` (Lucid Dreaming), and for a search its MP costs are no costs. A job whose rotation is built on MP (Black Mage) gets no `refill` and needs `filler` and a `worth` for the gauge: no rule finds them.
- An opener's floor of potency a second is per job (`OPENER_FLOOR` in `jobs.spec.ts`): a chart that runs on for 40 seconds or more averages well under a burst. Give the builder the number to expect, or tell it to report the number and leave the floor to you.
- With procs at their average rate a loop written for one pass may not play in the next (Red Mage, Black Mage): say in the plan that a Fill with a blemish is better than one with failing steps, and have the builder report what it writes and stop, not tune worths until a test passes.
- A builder you continue with a message can send a stale notice of completion before its new report: look at the working tree before you take its work as done.

## 3. Hand over

Start the builder with the Agent tool, `subagent_type: "rotation-job-builder"`, and the plan as its prompt. If that type is not offered in this session, use `general-purpose` with `model: "opus"` and put the text of `.claude/agents/rotation-job-builder.md` before the plan.

One builder at a time: jobs share files (`LOADERS`, `jobNames.ts`, `FILLED`, `jobs.mjs`, the help page). An engine change that several jobs need goes first, as a run of its own. While a builder works, plan the next job, and do not touch the files it is working on.

## 4. Review

The builder's report is a claim, not a proof.

1. Read it against the plan, then read the diff of the model file and of any engine change, not only the summary.
2. Run the whole suite: `fnm exec --using=24 -- node node_modules/jest/bin/jest.js`.
3. Look at what Fill wrote for the job. A rotation a player would not play means the plan or the engine is wrong: correct the plan and send the builder again.
4. When the page changed, check it in the browser as the project's notes describe.
5. Tell the user what was built, what is approximated and what is not verified, and ask in the question dialog whether to commit and what comes next. Do not commit without their word, and do not push.
