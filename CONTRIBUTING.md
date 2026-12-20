# Contributing

Planned work is tracked in [GitHub issues](https://github.com/Airex/ffxiv-fightline/issues). Use the words of the glossary, [`CONTEXT.md`](CONTEXT.md), in code comments, UI text, help pages and translations.

## Every visual feature can be switched off

Anything that changes what the timeline or a table draws gets an on/off option. Checklist for a new option:

1. A key in `IView` and a default in `defaultView()` (`src/core/Models.ts`).
2. An entry in `VIEW_GROUPS` (`src/pages/fightline/view/view.model.ts`) with a label and a one-line hint, so it shows in the toolbar's View panel.
3. An entry in the Settings default-view list (`src/dialogs/settingsDialog/settings.model.ts`, next to `colorfulDurations`), so users can set their own default.
4. Texts in all six files under `src/assets/i18n` (including `template.json`), with the words of the glossary.
5. The View help page under `src/assets/docs/<en|de|fr|ja|cn>/`, and a line in the newest file of `src/assets/changelog`.
6. Specs: with the option off, the app draws exactly what it drew before the feature; with it on, it draws the feature.

Paths are under `FightTimeLine/ClientApp`. A plan saved before an option existed must open with that option at its default. **New visual features start off**, unless the issue says otherwise, so current users see no change until they turn them on.

Changes to the calculation that draw nothing new (shields used up across hits, for example) are not View options. Where such a change needs a switch, its issue says so.

## Ability data

Check every number against the official job guides (https://na.finalfantasyxiv.com/jobguide/) for the current patch before changing it, and give the source in the ability's `source` or `note` field where it helps. After a patch, `npm run jobs:check` (`tools/job-guide-check`) lists where our data differs from the guides; it changes nothing, and each finding is still checked by hand.
