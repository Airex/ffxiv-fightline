---
name: verify
description: How to run the FTL client and drive it in headless Edge to see a change working (plan page, tables, side panels, menus, Image).
---

# Verify a client change in the running app

## Server
- Check port 4200 first (`Get-NetTCPConnection -LocalPort 4200`). The user often has their own `ng serve` there: use it, never stop it.
- Else, from `FightTimeLine/ClientApp`: `fnm exec --using=24 node node_modules/@angular/cli/bin/ng.js serve --port 4200` (run in the background). `npx` is not found under `fnm exec`.
- `ng serve` uses mock services: signed in as "Dummy"; `/dummy` is a plan with a WAR (Bloodwhetting 2:50, Reprisal 3:11) and one attack at 2:58. The plan has no name.
- The mock keeps no new commands: a new tab reloads only that mock plan, so jobs or uses added in one tab are not in the next.

## Browser
No automation package is installed. Drive headless Edge over CDP from a node script (`fnm exec --using=24 node --experimental-websocket script.mjs`):
- Launch `msedge.exe --headless=new --remote-debugging-port=N --user-data-dir=<absolute temp dir> --disable-component-update --disable-background-networking --disable-sync --disk-cache-size=1 --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling`.
- At the end stop every msedge process whose command line holds that profile folder (`Get-CimInstance Win32_Process`), then delete the folder. Killing the launcher alone leaves the profile locked.
- Visit `/` first, then close "What's new" (`.ant-modal-close`) and the analytics banner (Decline) after each load.
- Use real input (`Input.dispatchMouseEvent` pressed + released at the element's centre). Find new tabs by polling `http://127.0.0.1:N/json` before and after a click.
- Set up data through the page when the UI path is not what is being checked: `ng.getComponent(document.querySelector('tableview'))` has `addJob('WHM')` and `fightLineController.history.factory.createFromData({ name: 'useAbility', params: { id, jobGroup, abilityName, time: 'mm:ss', loaded: false, jobActor: null, settings: [] } }, view)`, executed with `history.combineAndExecute([...])`. WHM has only its oGCDs in the job data (no Medica).
- `Browser.setDownloadBehavior { behavior: 'allow', downloadPath }` captures Menu → Image → Save as a PNG.

## Useful paths
- Job side panel: click the job label on the plan (`.vis-label`) or a job's column header in `/table/dummy/defence`.
- Table menu: `.tv-menu-slot button`; its items are not `li`: match the element whose text starts with the item name and its hint (e.g. `/^\s*Image\s+Save or copy/`). The Image title field is `#tv-image-title`.
- Table options: the `Options` button; a player choice is `.ant-radio-button-wrapper`.
