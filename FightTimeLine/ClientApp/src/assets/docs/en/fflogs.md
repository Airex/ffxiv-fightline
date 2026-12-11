# Importing from FFLogs

Import a pull from an [FFLogs](https://www.fflogs.com) report to start from what really happened: the boss's attacks with their real timings, your party's jobs, and every ability each player used.

## Import a fight

1. Copy the report's link from FFLogs, such as `https://www.fflogs.com/reports/aBcD1234eFgH5678`. The 16-character report code alone works too.
2. Do one of these:
   - on the home page, paste it into the search box and press **Enter**, or paste it anywhere on the page, or drag it onto the page;
   - choose **Import from FFLogs** on the home page, or **Menu → FFLogs → Import** in a plan, and paste the link into the dialog.
3. Pick the fight from the list. Each line shows the pull number and how long it lasted, then *Kill*, or *Wipe* with the phase and the boss's remaining HP. The list starts with the kills: choose **All pulls** to see the wipes too. Trash pulls are not listed.

If FFLogs is still processing a new report, the dialog says so. Click **Try again** a minute later.

If the link already names a fight (it ends in something like `#fight=12`), that fight opens straight away.

The import opens as a **new plan** with its own link. The report is not changed.

## Your latest parses

Enter your character's name and server under **Settings → FFLogs**. The import dialog then lists your latest logged fights, and you can import one with a click without looking for the link.

## Replace only the boss's attacks

**Menu → FFLogs → Import Boss Attacks** takes the attacks from another report and **replaces** the boss's attacks in the current plan. Your party and its cooldowns stay. Use it to bring in a cleaner pull, or a pull of the same fight by another group.

## Compare a pull with the plan

**Menu → FFLogs → Compare with Pull** reads a pull of a report and shows how it followed the plan. Nothing is added to the plan: the pull is not saved, not shared with those planning with you, and closing the comparison or reloading the page drops it.

Each player of the pull is matched with a job of the plan by job and name; a job the plan has once and the pull has once is matched whatever the name. Then each planned use is **on time** (within the window, 3 s at first), **late** or **early** by how much, or **missed**, and each use of the pull the plan does not have is listed too. A use of the pull is the planned one up to half its cooldown away.

On the timeline, **View → Pull Comparison** (turned on when a comparison opens, for that tab only) draws a tick on the ability's row at the time of each use in the pull: green on time, amber late or early, hollow red at the planned time when missed, grey when it is not in the plan. Point at a tick for the times; click it to select the planned use. The bar at the bottom counts the uses each way, names the players it could not match, sets the window (**On time within … s**, kept for next time), opens the comparison as the **Pull comparison** table in a new tab (for a saved plan), and **Close** ends it.

## After the import

- Imported attacks can be timed by the boss's casts or by the damage your party took. Switch between them in **Filter → Attack times from FFLogs**. See [Filter and View options](#view-filter).
- Click an attack to see the damage each player really took, under **FFLogs data**. Hits of the same attack within a second make one attack: each player's hits are added up, and *hits* says how many there were. Its damage is what the hardest hit player took in all, and the *AoE* and *Tank Buster* tags go by how many players it hit.
- **View → Highlight Loaded** marks the ability uses that came from the log, so you can tell them from the ones you add.
- You can edit everything, like any other plan.

## Import settings

Under **Settings → FFLogs** you can set:

- **Boss Attack Source**: whether new imports show attacks by *Cast* or by *Damage* at first;
- **Sort Order After Import**: drag the jobs into the order they should have in imported plans;
- **Character** and server, for *Your latest parses*;
- **Translate**: asks FFLogs for English ability names. Turn it on if the log was recorded with a game client in another language.

If a report does not load, see [FAQ and troubleshooting](#faq).
