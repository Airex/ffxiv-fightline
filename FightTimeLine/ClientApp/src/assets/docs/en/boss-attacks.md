# Boss attacks and phases

## Adding and editing an attack

Double-click an empty spot of the boss row to add an attack, or double-click an existing attack to edit it. **+ Attack** in the top bar adds one 10 seconds after the last attack, then selects it. While the plan has no attacks, the boss row says how to add the first. The **Attack** tab of the dialog has (the cursor starts in the name):

| Field | Meaning |
| --- | --- |
| **Attack name** | Shown on the timeline. Attacks with the same name are listed as *Similar*. |
| **Damage type** | *Physical*, *Magical* or *Unaspected*. Mitigation that works only on one type is counted only for that type. |
| **Hits** | Who the attack hits. **Raidwide**: everyone takes the full damage. **Targeted**: each player picked takes the full damage. **Stack**: the players picked share the damage evenly. Pick players, or groups: **Boss's target** (the tank the boss targets when the attack lands, *Provoke* included), **Tanks**, **Healers** and **DPS**. A boss template keeps the groups but not the players, who are the plan's own. An attack with nobody picked hits no one, and is listed under the warnings (the red ⚠ button), as is an attack on the boss's target when the boss has none. |
| **Boss can't be targeted** | Tick it for an attack the boss makes while it cannot be targeted, as during an intermission. Reprisal, Feint, Addle and Dismantle do nothing against it, and a use of them for it is warned about. |
| **Time** | `mm:ss` from the pull; `m:ss` or a number of seconds works too. Scroll the mouse wheel over the field to change it by 1 second. Hold **Shift** to change it by 10 seconds, or **Ctrl** to change it by 1 minute. |
| **Color** | Colours the attack on the timeline and in tables. The crossed-out circle takes the colour away. |
| **Tags** | Labels you can filter by. Type any tag you like. Who the attack hits is set under **Hits**. In plans from before **Hits** existed, the tags **Tank Buster**, **Share Damage** and **AoE** still decide it until you change **Hits**, and they are kept in step with it for older versions of the site. |
| **Attack source** | Which enemy uses it, for fights with several enemies. |
| **Raw damage** | Damage before mitigation. Needed for death warnings and HP numbers. Type it as `120000`, `120,000`, `300k` or `1.5k`. |
| **Description** | Notes for your party, shown in the side panel and in tables. |

- **Add** (for a new attack) or **Save** saves this attack. **Enter** in a field does the same. Saving an attack you did not change adds nothing to undo.
- **Save to all** saves the changes to **every attack with the same name**; each keeps its own time. This is handy to set the damage or tags of a mechanic that repeats. It is offered when the plan has more than one attack with that name, and says how many.
- An empty name, or a time that is not `mm:ss`, is marked in red and the attack is not saved.

The **FFLogs sync** and **Phases** tabs are for [boss templates](#templates) and are explained there.

## The attack in the side panel

Click an attack to see:

- its time, type, tags, source, raw damage and description, with an ✎ button to edit it;
- **Pin** (the pin button, for imported attacks only): an attack imported from FFLogs comes either from the boss's casts or from the damage your party took, and the Filter shows only one of the two (see [Filter and View options](#view-filter)). A pinned attack is shown whichever one you choose;
- **Copy**: copies the attack and turns on the *Copy & Paste* tool. Double-click the boss row to paste it at that time, then click **Done**.
- the mitigation for this attack, explained in [Checking mitigation](#mitigation);
- **Similar**: every attack with the same name. Click a time to jump to it, or **select all** to select every one of them.
- **FFLogs data**: the real damage each player took, for imported fights.

## Several attacks at once

Select several attacks with **Ctrl**+click, or with *select all* in *Similar*. The side panel then shows:

- **Distance**: the time from the first selected attack to the last. Select two to measure the gap between them;
- **Copy** and **Remove** for all of them;
- **Set Color**: click a colour to colour all of them at once, or the crossed-out circle to take their colour away;
- **Selection**: the selected attacks in time order. Click one to select only it.

To duplicate a whole sequence, select it, click **Copy**, and double-click the boss row where the copy should start. The attacks keep their spacing.

## Phases

Phases mark parts of the fight, such as downtime, intermissions or adds. They show as coloured bands on the boss row.

1. Choose **Tools → Phases**.
2. Double-click the boss row where the phase starts, then where it ends. The top bar says which of the two it waits for.
3. Click **Done** in the top bar, or press **Esc**, to finish.

Click a phase to give it a **comment** (its name: press **Enter** or click **Save**) and a **colour**, or to **Remove** it. **+** after the colours picks any other colour. If phases overlap, clicking there lists all of them: choose one. Turn on **View → Phases in party area** to see the bands behind your party's rows too.
