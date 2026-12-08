# Filter and View options

Both menus change only what you see, never the plan itself. Your choices are remembered for each plan in this browser, and a saved plan keeps the filter and view it was saved with.

## Filter

### Ability Types

Show or hide ability rows by type: single-target and party defense, damage buffs, oGCD damage, healing and healing buffs, utility and enmity. The checkbox at the top turns all of them on or off.

**Show Unused** also shows abilities that are not used anywhere in the plan. Turn it off to keep the plan short and show only what is used.

To set this for one job only, use the job's own filter. See [Jobs and abilities](#party).

### Boss attacks

- **Boss Attack Tags**: show only the attacks with the selected tags.
- **Boss Attack Source**: show only the attacks of the selected enemies, in fights with more than one.
- **Boss Attack Damage Type**: show or hide magical, physical and unaspected attacks.
- **FFLogs Attack Source**: for imported fights, the boss's attacks are timed either by the boss's **Cast** events or by the **Damage** your party took. Switch between the two. [Pinned](#boss-attacks) attacks are shown either way. The default is set under **Settings → FFLogs**.

### Fight Level

Plan at level 50, 60, 70, 80, 90 or 100. Jobs then have only the abilities and traits of that level, so you can plan older content as it is played now with level sync.

### Presets

A preset saves how the plan looks: the filter, the view options, and for each job its hidden rows, compact rows and row order. Use presets to switch between a "tanks only" or "healers only" layout and the full plan, for example.

- Type a name in the box at the bottom of the list and click **Save**. To change a preset, select it, then click **Update**.
- Select a preset to apply it.
- **Attach preset to timeline** stores the selected preset in the plan itself, so that everyone who opens the plan can use it.

Presets are kept in this browser. Delete them under **Settings → Presets**.

When you select a preset, the page's link gets `?preset=<name>` added. A saved plan opened with that link starts with the preset applied, if the preset is attached to the plan or saved in that browser.

## View

| Option | What it shows |
| --- | --- |
| **Phases in party area** | Draws the phase bands behind the party's rows too, not only on the boss row. |
| **Damage Buffs Heatmap** | Shades the background where party damage buffs are active. Where several overlap, the shade is darker, so you can see where your buffs line up. |
| **OGCD attacks as points** | Draws damage oGCDs that leave no status as points instead of bars. |
| **Vertical Boss Attacks** | Writes the boss's attack names vertically, which helps when many attacks are close together. |
| **Compact View** | Draws every ability row thinner, to fit more on the screen. |
| **Highlight Loaded** | Marks the ability uses that came from an FFLogs import, so you can tell them from the ones you added. |
| **Abilities Availability Map** | Marks on each ability row when the ability is ready to use. |
| **Colorful Durations** | Colours the effect part of each bar by its type (shield, mitigation, buff…). You can pick the colours under **Settings → Colors**. |
| **Statuses as rows** | When an ability gives several statuses, draws each one as its own line inside the bar. |

The default filter and view for new plans are set under **Settings → Main**.
