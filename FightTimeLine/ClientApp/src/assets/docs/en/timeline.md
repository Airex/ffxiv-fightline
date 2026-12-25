# Working with the timeline

The plan has two parts that always scroll together: the **boss row** at the top and the **party area** below it. Drag the divider between them to give either more room.

## Moving around

| Do this | To |
| --- | --- |
| Mouse wheel | Move back and forth in time |
| Hold the left mouse button on an empty spot and drag | Move back and forth in time |
| **Ctrl** + mouse wheel | Zoom in and out (from 3 to 30 minutes on screen) |
| Refresh button (⟳, top right) | Redraw the timeline if it looks out of place |

Time is shown as `minutes:seconds` from the pull. The timeline covers 30 seconds before the pull up to 30 minutes after it.

## Adding things

| Double-click on… | To… |
| --- | --- |
| an empty spot of the **boss row** | add a boss attack at that time |
| an **ability row** | use that ability at that time |
| a **boss attack** | edit the attack |
| the empty row of a **tank job** | make that tank the boss's first target |

## Selecting

- Click an item to select it. Its details open in the [side panel](#mitigation).
- Hold **Ctrl** and click to select several items. With several attacks or abilities selected, the side panel offers actions for all of them at once.
- Click the name of a job or ability on the left to see its options.

The side panel shows what is selected. Close it with **×** or **Esc**, or click an empty spot of the timeline. Drag its left edge to make it wider: it keeps that width. Click the title of a part, such as *Mitigations*, to fold it away; it stays folded for the next item.

## Moving and removing

- **Drag** a selected item to change its time. If several are selected, they move together.
- Press **←** or **→** to move the selection by 1 second. Hold **Ctrl** to move it by 10 seconds. Hold the key down to keep moving.
- An ability cannot be moved onto a time when it is still on recast. The move is refused.
- **Drag the end of the effect** of an ability the player can end early, such as *Passage of Arms*, to say after how many seconds it ends. See [Checking mitigation](#mitigation).
- Press **Delete** to remove the selected items.
- **Ctrl+Z** undoes and **Ctrl+Y** redoes. You can also use the *Undo* and *Redo* buttons. They undo only your own changes, not those of people editing with you.

## Arranging rows

- Drag a job's name up or down to change the order of the jobs. Drag an ability's name to reorder the abilities within its job.
- Double-click a **job name** to collapse the job into fewer rows, and double-click it again to expand it.
- Double-click an **ability name** to switch that row to compact view.

## Tools

The **Tools** panel lists the tools and says what each one is for. A tool switches the timeline into a special mode. While a tool is on, its name and what to do next show in the top bar in place of the **Tools** button. Click **Done** or press **Esc** to turn the tool off.

- **Phases.** Double-click the boss row once where a phase starts and once where it ends. See [Boss attacks and phases](#boss-attacks).
- **Copy & Paste.** Double-click the boss row to paste copied boss attacks at that time. It can be turned on once boss attacks are copied.
- **Attack palette.** Shows the plan's attacks in the side panel. Click one there to turn the **Stamp** tool on: each double-click on the boss row then adds that attack at that time. See [Boss attacks and phases](#boss-attacks). A sequence is placed the same way.
