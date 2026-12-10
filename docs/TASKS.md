# Planned work: ideas from ffxiv-timeline-app

Tasks taken from a review of a similar planner (`E:/Sources/ffxiv-timeline-app`, React + Tauri, MIT), done on 2026-12-10.
Its glossary (`CONTEXT.md`) and domain code (`src/domain/*.ts`) are the reference for how each idea works there.
Ordered by phase; within a phase, top to bottom. Tick a box when the task is merged.

## Status

- **2026-12-10: Phases 0, 1 and 3–6 are committed to master, and S2 of Phase 2. S1 and D6 were closed without being done (not important, the user's decision). Nothing is open.** P3.4 also fixed the "Boss can't be targeted" mark of Phase 1, which was not saved with the plan.
- **Phase 0 and Phase 1:** Specs, type check, production build and a check in headless Edge all pass. Found and fixed on the way:
  - The warnings panel never filled: `warnings.worker.ts` always posted an empty list. The page now works the warnings out itself, 400 ms after the plan stops changing (`FightTimeLineController.planChanged`), and the worker is gone.
  - Death warnings had the id `death_<job>`, so a player's deaths in different attacks were merged into one, and clicking it selected nothing. Now there is one per attack and player, pointing at the attack (`Warning.jobId` names the player).
  - The spec helper `play()` dropped the attack tags, so `aoe`, `tb` and `shared` in specs had no effect.
- Jest runs at most 4 workers (`maxWorkers` in `package.json`).

## Rule: every visual feature can be switched off

Anything that changes what the timeline or table draws gets an on/off option. Checklist for a new option:

1. A key in `IView` and a default in `defaultView()` (`src/core/Models.ts`).
2. An entry in `VIEW_GROUPS` (`src/pages/fightline/view/view.model.ts`) with a label and a one-line hint, so it shows in the toolbar's View panel.
3. An entry in the Settings default-view list (`src/dialogs/settingsDialog/settings.model.ts`, next to `colorfulDurations`), so users can set their own default.
4. Texts in all six files under `src/assets/i18n` (including `template.json`), with the words of the glossary in [`CONTEXT.md`](../CONTEXT.md).
5. The View help page under `src/assets/docs/<en|de|fr|ja|cn>/`, and a line in the newest file of `src/assets/changelog`.
6. Specs: the option off draws exactly what the app drew before the feature; the option on draws the feature.

A plan saved before an option existed must open with that option at its default. **Defaults: new visual features start off**, unless the task says otherwise, so current users see no change until they turn them on.

Tasks that change the calculation and draw nothing new (shields used up across hits, for example) are not View options. Where such a task needs a switch, it says so.

---

## Phase 0: bugs found in the review

- [x] **B1. Shield multiplied by the HP buff.** `src/core/Defensives/functions.ts:604-606` calculates HP left as `hp * (1 + hpIncrease) * (1 + shield) - damage * (1 - mitigation)`, so a shield is also scaled by any max-HP buff. Change it to `hp * (1 + hpIncrease) + absorbed - damage * (1 - mitigation)`. Spec: a player with a 10% HP buff and a 10 000 shield survives exactly 10 000 more damage than with the buff alone.
- [x] **B2. "No shield" counts as 1 HP of shield.** `src/core/Defensives/visitors.ts:257`: `(agg?.absorbed || 1) / hp` should be `(agg?.absorbed ?? 0) / hp`. Hidden today by rounding to three decimals.
- [x] **B3. Overused charges are never reported.** `AbilityUsageMap.warning` is set when an ability is used more often than its charges allow (`src/core/Defensives/functions.ts`, around line 208), but nothing reads it. Show it in the warnings panel (`src/core/Warnings.ts`, `components/warnings`), clickable to select the ability like the other warnings.
- [x] **B4. "Share Damage" is not split.** Each tank takes the full damage. Fixed properly by P4.1. Until then, split the damage between the tanks it hits.

## Phase 1: small wins

- [x] **Q1. Boss untargetable: Reprisal, Addle and Feint do not count.** These are mitigations that put a debuff on the boss. A boss attack with the new "Boss can't be targeted" checkbox in the boss attack dialog ignores them in the mitigation calculation. Phases are not used for this: they also mark intermissions and adds, where the boss can still be targeted. Needs a flag on those abilities (for example `bossDebuff: true` in `src/Jobs/FFXIV/*.ts`). No View option. Each debuff used for such an attack gets a warning ("No effect: the boss cannot be targeted"), in the attack's side panel and in the warnings list.
- [x] **Q2. Number fields accept `300k`, `1.5k` and `1,500`.** One shared parser (pure function plus spec) used by every damage and HP field: the boss attack dialog, the job stats dialog, Settings → Parties. The reference is `src/ui/parse-number.ts` in the other app. Note: `nz-input-number` blocks these characters, so the fields become text inputs with validation.
- [x] **Q3. Explain why an ability can't be used.** In the table view's "use ability here" picker and in the attack side panel's list of available defensives, show unusable abilities greyed out with the reason: "on cooldown until 1:18", "no charges left", "shared cooldown with Nascent Flash".
  - **View option `showUnavailableAbilities`** (default on). Off = hide them, as today.

## Phase 2: sharing

- [x] **S1. Copy as Discord text.** *Closed 2026-12-10, not done: not important (the user's decision).* A new "Share" entry in the plan menu opens a dialog that builds a text digest and copies it to the clipboard (with `navigator.clipboard`, as S2 does).
  - One line per boss attack, grouped by phase: time, name, optional damage type and damage, then the mitigations active at that hit and who presses them.
  - Use lists, not tables: Discord does not render markdown tables.
  - Options, remembered in browser storage: time range (typed, or picked from a phase); label players by job, name or both; show attacks with no mitigation; list each mitigation only at its first hit; header with plan name and party.
  - A pure renderer with a spec matrix covering each option; the dialog only gathers the options. The reference is `src/ui/share-markdown.ts` and its test in the other app.
  - This is an action, not a View option.
  - Decided 2026-12-10: the digest is in the site's language (ability names from the job data's `translation`; attack names as the plan has them). Use `navigator.clipboard`, not a library (`ngx-clipboard` was removed, unused). The user chose to build S2 first and leave S1 for later.
- [x] **S2. Save the table view as a PNG.** A button in the table view saves the visible table as an image file or copies it to the clipboard. Options: a title, hide rows with no mitigation. The image matches what is on screen (hidden columns stay hidden). Use the `html-to-image` package (MIT), loaded with `import()` only when the button is used, and add its chunk to the bundle-size check.
  - Done: **Image** in the table view's top bar (shown on phones and read-only tables too) opens a popover with a title (the plan's name at first), "Hide attacks without mitigation or shield" (an attack is kept when anyone it hits has mitigation or a shield, from `calculateMitigationForAllAttacks`), **Save PNG** and **Copy** (only where `ClipboardItem` exists). The table is drawn whole for a moment (no scroll, rows chosen, nothing selected) and the edit controls and filter icons are left out. Code in `src/pages/tableview/tableImage.ts` with a spec; `html-to-image` 1.11.13 is pinned and builds as its own 15 kB chunk, and a spec fails if any file imports it statically. Angular's budgets cannot watch a lazy chunk by name, so that spec is the check. A full-width tag in a cell lost the 8 px right margin of tags, which made the picture's columns wider than the screen's.
  - This is an action, not a View option.

## Phase 3: survival on the timeline

Do these in order: P3.1 changes the numbers that P3.2 and P3.3 draw.

- [x] **P3.1. Shields used up across hits.** Walk the boss attacks in time order and keep, for each player, a list of active shields with the HP left in each. Damage after mitigation drains the shield expiring soonest first (ties: the one applied first). A drained shield ends early. Today every active shield counts in full on every hit (`src/core/Defensives/visitors.ts`). It runs on the page, with the warnings (`calculateMitigationForAllAttacks` in `src/core/Defensives/functions.ts`, 400 ms after the plan stops changing): the worker is gone since Phase 0. Measure it on a 10-minute plan with 8 players together with P3.2. Specs: two raidwides 5 s apart under one shield; two shields with different end times.
  - **Switch: a plan setting "Shields carry over between hits"** (stored with the plan so everyone in a shared session sees the same warnings). Default on for new plans; plans saved before the setting existed open with it off, so their warnings don't change.
- [x] **P3.2. HP bar on each player's row at every hit.** At the time of each boss attack, the row of each player it hits shows a small stacked bar: HP left (green), HP missing (light; red when the hit kills), shield left (orange, from the left edge), with the damage number on top. Same pixel width for every player; each part is a share of that player's max HP. Hits at the same second are summed into one bar. Drawn from the worker's results; no new calculation on the page.
  - **View option `hpBars`** (group "bars", default off).
  - Must not slow scrolling on a 10-minute plan with 8 players: measure before and after. Measured on 2026-12-10 in headless Edge (8 players, a hit every 5 s for 10 minutes, 820 bars, 228 in a 3-minute window): one scroll step (move the window and redraw) took 0.14 ms with the bars off and 0.88 ms with them on.
  - Phones (`COMPACT_QUERY`): instead of the bar, one dot per player per hit, green if they survive, red if the hit kills.
- [x] **P3.3. Kills shown on the boss attack.** A boss attack that kills at least one player gets a red outline on the timeline and in the table view, with the names in its tooltip. Uses the same results as the warnings panel.
  - **View option `lethalAttacks`** (group "bars", default on: it shows what the warnings panel already says).
- [x] **P3.4. HP carried over between hits.** By default every hit starts from full HP, as today. On a player's HP bar (P3.2), a click toggles "not healed before this hit": that hit then starts from the HP left after the player's previous hit. A run of such hits is linked by a small chain mark. Stored on the boss attack as a list of player ids, so old plans are unchanged. Ctrl+click marks several bars at once.
  - Needs P3.2 to be visible to edit; the stored flags still count when `hpBars` is off. The side panel of the attack shows them too, so they can be changed with the bars off.
  - Done as `IBossAbility.notHealed` (job ids). Ctrl+click is read as "mark this hit for everyone it reaches". Hits of one second count as one, as the HP bars draw them, so a marked hit goes on from what the whole second before left. Boss templates are saved without the marks; "save to all with the same name" keeps each attack's own.

## Phase 4: how an attack hits

- [x] **P4.1. Hit pattern and chosen players.** Each boss attack gets a hit pattern: **raidwide** (everyone), **targeted** (players picked in the dialog each take the full damage), **stack** (the damage is split evenly between the picked players). It replaces the tag-based rules ("AoE", "Tank Buster", "Share Damage"). Old plans and templates map their tags to a pattern on load (Tank Buster keeps following the boss target and Provoke). Saved plans and templates hold the new pattern **and** keep writing the matching tags, so older clients and a teammate on an old tab in a shared session still read them; the tags can be dropped in a later release. Pick the players in the boss attack dialog, and on the attack's side panel.
  - Done as `IBossAbility.hitPattern` and `hitTargets` (`src/core/HitPattern.ts`). A pick is players (job ids) and groups: `@target` (the boss's target, Provoke included), `@tanks`, `@healers`, `@dps`. Boss templates keep the groups and drop the players (the user chose this over party slots or players only). An attack without a stored pattern is read from its tags and keeps following them; the pattern is stored, with the matching tag set, once it is changed in the dialog or the side panel. The three hit tags are no longer offered in the tags field. A stored pattern wins over the tags if an older client changes them.
- [x] **P4.2. Warning: no players picked.** A targeted or stack attack with nobody picked raises a warning and counts no damage.
  - Also warns when the players picked are no longer in the plan, and when only the boss's target is picked and the boss has none at that time (`Warnings.nobodyHit`). The message is in English, as all warning messages are today.
- [x] **P4.3. Colour attacks by hit pattern.** Today attacks are coloured by damage type. Add a choice: colour by damage type, by hit pattern, or not at all, with user-set colours in Settings → Colors (next to the ability colours). Done: View → Attack colors (`attackColorBy`), and a "Boss attacks" group in Settings → Colors that also sets the Physical and Magical colours.
  - **View option `attackColorBy`**: a choice of three rather than a switch; "damage type" is today's look and the default.
- [x] **P4.4. Attacks that fire several times.** Check how FTL imports a multi-hit attack from FFLogs. The other app makes one attack per hit and sums hits at the same second; keep whichever fits FTL's sync rules. Done: FTL keeps one attack per hit window (a hit more than a second after the first starts a new attack) and adds up each player's hits in it, with `hits` in the FFLogs data. The sync rules match raw FFLogs events, so either way works with them; one attack per hit would stack labels at the same second, and the HP tracking already treats same-second attacks as one. The AoE and Tank Buster tags now count players, not hits. The attack's damage is the hardest hit player's total, even when the others were hit fewer times (the user's choice, after importing a pull where Mammoth Meteor hit 5 of 8 players twice: an underestimate would hide deaths).

## Phase 5: ability data

Check every number against the game or the wiki before changing it. The other app's values are a starting point, not a source.

- [x] **D1. Stronger first window.** For example Holy Sheltron, Heart of Corundum, Bloodwhetting and Nascent Flash give extra mitigation for their first 4 s. Model it as a second effect on the ability, if FTL's effects can't already express it. Done: already in FTL as a second 4 s status on each ability (Knight's Resolve, Clarity of Corundum, Stem the Flow); the values match the official job guides for Patch 7.5, and specs in tests/Mitigations.spec.ts pin them. Holy Sheltron's `cooldown` was 8 against the guide's 5 s recast; set to 5 (the user's choice; with charges it only sets the bar's length).
- [x] **D2. Bonus when cast under another ability.** Intervention gets +10% when cast while Rampart or Guardian is active on the paladin. Done: already in FTL (`InterventionMitigationModifier`); it applies to Intervention's own 10%, not Knight's Resolve, and only when Rampart or Guardian was up when Intervention was cast, as the 7.5 job guide says. Specs added.
- [x] **D3. Shake It Off.** It ends Thrill of Battle, Damnation and Bloodwhetting on the warrior (FTL already cuts durations through `relatedAbilities`), and its shield grows by 2% for each effect it ended. Done: already in FTL (`relatedAbilities`, `ShakeItOffAbilityConsumedModifier`, `ShakeItOffMitigationModifier`) and covered by existing specs; 15% barrier for 30 s, +2% per effect ended, as in the 7.5 job guide.
- [x] **D4. Follow-up abilities.** These pairs are Divine Caress after Temperance, Sun Sign after Neutral Sect, and Consolation after Summon Seraph.
  - [x] First, a warning when the follow-up is used outside its parent's window (30 s for Divine Caress and Sun Sign; Seraph's 22 s for Consolation). Done: `IAbility.followUp` (`of`, `window`, `once`), `followUpProblems` and `Warnings.followUp`. Windows checked against the 7.5 job guides. The user chose that a second Divine Caress or Sun Sign in the same window warns too (`once`); the guide doesn't say the effect is consumed, so that is [VERIFY in game]. Divine Caress's level was fixed to 100.
  - [x] Then, optionally: placing the parent adds the follow-up in the middle of its window, and deleting the parent deletes it. **Switch in Settings: "Add follow-up abilities automatically"**, default off. Done: `IMainSettings.addFollowUps` (Settings → Plan defaults → Editing). Only uses placed by hand (`loaded` false), not loads or imports or pastes; one undo step for both. Deleting removes the follow-ups in the deleted use's window that no other use of the parent covers, so nothing is stored to link them.
- [x] **D5. Mitigation reference in Help.** A help page per job, built from the ability data in `src/Jobs/FFXIV/*.ts`: cooldown, duration, mitigation % by damage type, shield, who it covers, charges, shared cooldowns. Generated, never typed by hand, so it can't drift from the code. Add a source link per ability in the data (the other app keeps a `wiki_url` and short notes on approximations). Done: Help → Mitigation reference, generated at runtime by `dialogs/helpDialog/mitigationReference.ts` from the job registry at level 100 (effects describe themselves with `describe()`; a modifier class's static `noteKey` gives its note). The user chose every ability, and one official job guide link per job, with optional per-ability `source` and `note` fields in the data.

- [x] **D6. Chinese name of Damnation.** *Closed 2026-12-10, not done: not important (the user's decision).* The job data has the English name for Warrior Damnation in Chinese (`cn: "Damnation"`). The official Chinese site could not be read automatically; check the name in the Chinese client or job guide and fix `WAR.ts` and the note `help.reference.note.shakeItOff` in lang_cn.json.

## Phase 6: engineering

- [x] **E1. Tests on every pull request.** The only workflow today, `.github/workflows/docker-image.yml`, builds the Docker image. Add a workflow that runs `jest`, `ng build` and `dotnet test FightTimeLine.Tests` on pull requests. Done: `.github/workflows/tests.yml`, on pushes to master only (the user's choice: they commit to master directly, without pull requests). Client: Node 24, `npm ci`, `jest --ci`, production build (as the Docker image; it also checks budgets). Server: .NET 11, `dotnet test -c Release` (Debug would run npm install). Actions pinned to release commits, read-only token. Checked locally: jest in UTC, no import case mismatches, production build, 154 server tests.
- [x] **E2. A glossary.** A short `CONTEXT.md` with one word for each concept (boss attack, ability, defensive, mitigation, downtime, phase) and the words to avoid. It keeps code, help pages and translations consistent. Done: `CONTEXT.md` at the root: the word to say for each concept, its name in the code (the code's `fight` is the help's plan, `downtime` is phase), words to avoid, and the main words in de/fr/ja/cn as the UI uses them. Writing it found strings of this session that did not follow it (German "Schadensreduktion", Chinese "Boss" and "Boss模板"); they were fixed. German "Reduktion" in the side panel and table view became "Mitigation", as everywhere else (the user's choice).

## Decisions (2026-12-10)

- P3.1: "Shields carry over between hits" is a **plan setting**, so everyone in a shared session sees the same deaths. On for new plans, off for existing ones.
- P3.2: on phones, the HP bars become **one dot per player per hit** (green survives, red dies).
- P4.1: saved plans and templates hold the **new hit pattern and keep the old tags** for compatibility.
- S2: the PNG is made with **`html-to-image`, loaded on demand**.
