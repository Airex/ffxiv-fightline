# Filter and View options

Both menus change only what you see, never the plan itself. Your choices are remembered for each plan in this browser, and a saved plan keeps the filter and view it was saved with.

## Filter

When the filter hides something, the **Filter** button shows a number: how many ability types, tags, sources and damage types are switched off. The top of the panel says the same, and **Show all** brings everything back.

### Ability types

Show or hide ability rows by type. The types are grouped under **Defense**, **Damage**, **Healing** and **Other**. The checkbox of a group switches the whole group, and **All** and **None** switch every type.

**Show Unused** also shows abilities that are not used anywhere in the plan. Turn it off to keep the plan short and show only what is used.

To set this for one job only, use the job's own filter. See [Jobs and abilities](#party).

### Boss attacks

- **Tags**: show only the attacks with the selected tags. **Other** stands for the attacks without a tag.
- **Source**: show only the attacks of the selected enemies. It is listed when the attacks of the plan name their enemy. **Other** stands for the attacks without one.
- **Damage type**: show or hide magical, physical and unaspected attacks.
- **Attack times from FFLogs**: for imported fights, the boss's attacks are timed either by the boss's **Cast** events or by the **Damage** your party took. Switch between the two. [Pinned](#boss-attacks) attacks are shown either way. It is listed when the plan has imported attacks. The default is set under **Settings → FFLogs import**.

### Fight level

Plan at level 50, 60, 70, 80, 90 or 100. Jobs then have only the abilities and traits of that level, so you can plan older content as it is played now with level sync. Job stats still at their default follow the level too, see [Jobs and abilities](#party).

### Presets

A preset saves how the plan looks: the filter, the view options, and for each job its hidden rows, compact rows and row order. Use presets to switch between a "tanks only" or "healers only" layout and the full plan, for example.

- Click **New**, type a name and click **Save** to keep how the plan looks now as a preset.
- Select a preset in the list to apply it: its filter, its view options and the rows of each job.
- What you change afterwards does not change the preset. Click **Update** to store how the plan looks now in the selected preset.
- **Attach to plan** stores the selected preset in the plan itself, so that everyone who opens the plan can use it.
- **Manage** opens **Settings → Presets**, where you rename and delete presets.

Presets are kept in this browser.

When you select a preset, the page's link gets `?preset=<name>` added. A saved plan opened with that link starts with the preset applied, if the preset is attached to the plan or saved in that browser.

## View

Each option has a small picture of what it draws. The picture is in color while the option is on.

| Option | What it shows |
| --- | --- |
| **Compact View** | Draws every ability row thinner, to fit more on the screen. |
| **Party at the top** | Starts the party's rows right under the boss row. Without it, when the rows do not fill the timeline, they sit at the bottom by the time scale and the empty space is between the boss row and the party; with it the empty space goes to the bottom. Off at first. |
| **Clock restarts at a checkpoint** | After a [checkpoint](#boss-attacks), the time scale, tooltips, side panels and warnings show the time since the checkpoint, as the game's own timer does. Without it, times are counted from the pull. Times you type are always counted from the pull. It changes nothing in a plan without a checkpoint. A table has a switch of its own for it, under **Options**. On at first. |
| **Vertical Boss Attacks** | Writes the boss's attack names vertically, which helps when many attacks are close together. |
| **Attack colors** | What the dot before a boss attack's name shows: **Damage type** (red for physical, blue for magical, as before), **Hits** (raidwide, targeted or stack, see [Boss attacks and phases](#boss-attacks)) or **None**. The colors are set in **Settings → Colors**. Damage type at first. |
| **Attack Chips** | A strip above the boss row with the plan's attacks as chips, each once. Click a chip, then double-click the boss row to add that attack again; right-click it to select, change or colour all its copies. See [Boss attacks and phases](#boss-attacks). Off at first. |
| **Phases in party area** | Draws the phase bands behind the party's rows too, not only on the boss row. |
| **Damage Buffs Heatmap** | Shades the background where party damage buffs are active. Where several overlap, the shade is darker, so you can see where your buffs line up. |
| **Mitigation Curve** | A row under the boss attacks: the mitigation every player has over time, one line for physical and one for magical damage, and shields as a share of HP shaded under them. It takes the lowest player, so a tank's own cooldown does not lift it. The line of the next attack's damage type is drawn strongly. Each attack with damage is a spike: faint up to its raw damage, solid up to what the mitigation leaves. Hover a stretch or a spike for its numbers. The boss area grows by the row. Off at first. |
| **Abilities Availability Map** | Marks on each ability row when the ability is ready to use. |
| **OGCD attacks as points** | Draws damage oGCDs that leave no status as points instead of bars. |
| **Colorful Durations** | Colours the effect part of each bar by its type (shield, mitigation, buff…). You can pick the colours under **Settings → Colors**. |
| **Statuses as rows** | When an ability gives several statuses, draws each one as its own line inside the bar. |
| **Mark uses ended by hand** | A line on the bar where the effect of a use is ended by hand, see [Checking mitigation](#mitigation). It draws nothing until a use is ended by hand. On at first. |
| **Highlight Loaded** | Marks the ability uses that came from an FFLogs import, so you can tell them from the ones you added. |
| **HP Bars** | At every hit, a small bar on the row of each player it hits: HP left in green, HP missing in grey (red when the hit kills), the shield left in orange from the left edge, and the damage taken above it. Every bar is the same width, so each part is a share of that player's max HP. Hits in the same second make one bar. Point at a bar for the numbers. On a phone each bar is a dot: green when the player lives, red when they die. Click a bar to mark that the player is not healed before the hit (see [Checking mitigation](#mitigation)). Off at first. |
| **Close Calls** | Rings in amber the HP bar of a hit that a player survives with little HP left: less than the share set under **Settings → Plan defaults → Warnings** (10% at first). On a phone the dot is amber. The same hits are listed in the warnings. Off at first. |
| **Lethal Attacks** | Outlines in red, on the timeline and in the tables, each boss attack that kills at least one player, and names who dies in its tooltip. These are the deaths the warnings list shows. On at first. |
| **Pull Comparison** | While the plan is compared with an FFLogs pull (**Menu → FFLogs → Compare with Pull**), a tick on each ability's row at the time of each use in the pull: green on time, amber late or early, hollow red at the planned time when missed, hollow grey at the planned time when not reached, grey when not in the plan. When the pull follows the boss's timeline, a tick is as far from the planned use as the pull was late or early against the boss. Opening a comparison turns it on for that tab only. Off at first. |
| **Report Statistics** | While the plan is summed up against the pulls of a report (**Menu → FFLogs → Report Statistics**), a tick on each ability's row at each planned use a pull reached: green when on time in every pull, amber when not in some, red when not in most; and a dark red tick on the boss row where players died, on the plan's timeline when the pulls follow the boss's. Opening the statistics turns it on for that tab only. Off at first. |
| **Version Differences** | While a version is compared with the plan (**Menu → Versions → Compare**), a tick on each ability's row: dashed and hollow where a moved use was in the version, hollow where a removed use was, filled where a use was added; on the boss row the same for attacks, with a filled amber tick on a changed attack. Starting a comparison turns it on for that tab only. Off at first. |
| **Unavailable defensives** | Lists, in the side panel of an attack, the defensives that cannot cover it, and why. On by default. |

The first six are under **Layout**, the next four under **Behind the rows**, the next eleven under **Ability bars** and the last one under **Side panel**.

The default filter and view for new plans are set under **Settings → Plan defaults**.
