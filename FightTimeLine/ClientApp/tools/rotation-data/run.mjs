// Writes the game data the rotation planner reads: for each job its actions (names, recast,
// cast time, combo, charges, tooltip) and statuses, the statuses of the party's buffs, and the
// potions, into src/core/Rotation/data. Then it syncs the statuses' icons (icons.mjs).
// The numbers are the game's own, read from XIVAPI v2; Chinese names come from the data of the
// Chinese client (it is a patch or more behind: a name it does not have stays English).
//
// Usage: node tools/rotation-data/run.mjs [JOB ...]      (no job: every job of jobs.mjs)
// What a job's actions do (potency, gauges, statuses) is not written here: that is the
// hand-made model in src/core/Rotation/jobs/<JOB>.ts, which a spec checks against the tooltips.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncIcons } from "./icons.mjs";
import { JOBS, PARTY_STATUSES, POTION_STATS } from "./jobs.mjs";

const API = "https://v2.xivapi.com/api";
const CN = "https://raw.githubusercontent.com/thewakingsands/ffxiv-datamining-cn/master";
const LANGS = ["de", "fr", "ja"];
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../../src/core/Rotation/data");

async function getJson(url, params) {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${url}?${query}`, { headers: { "User-Agent": "rotation-data" } });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${url}?${query}`);
  }
  return response.json();
}

/** Every row of a search, following its cursor. */
async function search(sheet, query, fields, transient) {
  const rows = [];
  let cursor;
  let version;
  do {
    const params = cursor ? { cursor, limit: "200" } : { sheets: sheet, query, fields, limit: "200" };
    if (transient) {
      params.transient = transient;
    }
    if (cursor) {
      params.fields = fields;
    }
    const page = await getJson(`${API}/search`, params);
    version = page.version;
    rows.push(...page.results);
    cursor = page.next;
  } while (cursor);
  return { rows, version };
}

const nameFields = ["Name", ...LANGS.map((l) => `Name@lang(${l})`)].join(",");

/**
 * The primary cost types of the Action sheet that are MP, its value in hundreds of MP: 3 is MP
 * (Fire IV 8, 800 MP), 4 all the MP there is, with the least (Despair and Flare 8, 800 MP), 76 MP
 * that a status may waive (Paradox 16, 1,600 MP). 72, 73 and 74: MP with an attunement as a
 * second condition, the Summoner's Ruby, Topaz and Emerald spells (Ruby Rite 3, as Ruin III's MP
 * cost of 3 is 300 MP). 96 and 92: MP with a status or paint as a second condition, the
 * Pictomancer's Red, Green, Blue, Cyan, Yellow and Magenta spells (96) and Holy in White and Comet
 * in Black (92), with values of 3 and 4. 78: MP with the Mana Stacks as a second condition, the
 * Red Mage's Verflare and Verholy, with a value of 4. 70: MP under Eukrasia, the Sage's Eukrasian
 * spells, with values of 4 (Eukrasian Dosis III, Eukrasian Dyskrasia) and 8 (Eukrasian Diagnosis,
 * Eukrasian Prognosis II). Those readings are by the pattern of the values, not checked in the
 * game. Other types are gauges, statuses or stacks.
 */
const MP_COSTS = new Set([3, 4, 70, 72, 73, 74, 76, 78, 92, 96]);

/** What an action costs in MP, or undefined (no field) when its primary cost is not MP. */
function mpOf(fields) {
  const value = fields.PrimaryCostValue;
  return MP_COSTS.has(fields["PrimaryCostType@as(raw)"]) && value > 0 ? value * 100 : undefined;
}

function names(fields, cn) {
  const name = { en: fields.Name };
  for (const lang of LANGS) {
    name[lang] = fields[`Name@lang(${lang})`] || fields.Name;
  }
  name.cn = cn || fields.Name;
  return name;
}

/** id -> name of a sheet of the Chinese client; empty when it cannot be read. */
async function chineseNames(sheet) {
  try {
    const response = await fetch(`${CN}/${sheet}.csv`);
    if (!response.ok) {
      throw new Error(String(response.status));
    }
    const result = new Map();
    // a row starts "id,"name",": the name is the first text column of Action and Status
    for (const match of (await response.text()).matchAll(/^(\d+),"((?:[^"]|"")*)"/gm)) {
      if (match[2]) {
        result.set(Number(match[1]), match[2].replace(/""/g, '"'));
      }
    }
    return result;
  } catch (error) {
    console.warn(`Chinese names of ${sheet} were not read (${error.message}): English is used.`);
    return new Map();
  }
}

async function readJob(job, cnActions, cnStatuses) {
  const config = JOBS[job];
  const fields = `${nameFields},ClassJobLevel,ActionCategory.Name,Recast100ms,Cast100ms,ActionCombo@as(raw),CooldownGroup,AdditionalCooldownGroup,MaxCharges,IsPlayerAction,IsRoleAction,PreservesCombo,PrimaryCostType@as(raw),PrimaryCostValue`;
  const categories = config.categories.map((c) => `ClassJobCategory.Name="${c}"`).join(" ");
  const own = await search("Action", `+(${categories}) +IsPvP=false`, fields, "Description");
  // the actions every job of the role has (Rampart, Feint)
  const role = await search(
    "Action",
    `+IsRoleAction=true +ClassJobCategory.${job}=true +IsPvP=false +IsPlayerAction=true`,
    fields,
    "Description"
  );
  const version = own.version;
  const actions = [...own.rows, ...role.rows]
    .filter((r, i, all) => r.fields.Name && all.findIndex((o) => o.row_id === r.row_id) === i)
    .map((r) => ({
      id: r.row_id,
      name: names(r.fields, cnActions.get(r.row_id)),
      level: r.fields.ClassJobLevel,
      kind: r.fields.ActionCategory.fields.Name,
      recast: r.fields.Recast100ms / 10,
      cast: r.fields.Cast100ms / 10,
      // in MP points; no field for an action that costs none
      mp: mpOf(r.fields),
      comboFrom: r.fields["ActionCombo@as(raw)"] || 0,
      group: r.fields.CooldownGroup,
      // a weaponskill with a recast of its own is in two groups: its own and the global cooldown's
      group2: r.fields.AdditionalCooldownGroup,
      // the sheet has the charges before traits add to them; the tooltip says what level 100 has
      charges: Number(/Maximum Charges: (\d+)/.exec(r.transient?.Description || "")?.[1] ?? r.fields.MaxCharges),
      player: r.fields.IsPlayerAction,
      preservesCombo: r.fields.PreservesCombo,
      // its icon is in the role's folder, not the job's
      role: r.fields.IsRoleAction,
      description: (r.transient?.Description || "").replace(/\r/g, ""),
    }))
    .sort((a, b) => a.id - b.id);

  return { job, version, actions, statuses: await readStatuses(config.statuses, cnStatuses) };
}

/** Rows of the Status sheet. `icon`: the game's icon id, the first of its stacks for one that stacks (see icons.mjs). */
async function readStatuses(ids, cnStatuses) {
  const statuses = [];
  for (const id of ids) {
    const row = await getJson(`${API}/sheet/Status/${id}`, { fields: `${nameFields},MaxStacks,Icon` });
    statuses.push({ id, name: names(row.fields, cnStatuses.get(id)), maxStacks: row.fields.MaxStacks, icon: row.fields.Icon.id });
  }
  return statuses;
}

async function readPotions() {
  const potions = [];
  for (const stat of POTION_STATS) {
    const { rows } = await search(
      "Item",
      `+Name~"Gemdraught of ${stat}"`,
      `${nameFields},Cooldowns,ItemAction.Data,LevelItem@as(raw)`
    );
    for (const row of rows) {
      // ItemAction.Data: the status it gives, its ItemFood row, its duration
      const [status, food, duration] = row.fields.ItemAction.fields.Data;
      // ItemFood keeps its bonuses as columns: one array per property, an entry per stat
      const bonus = (await getJson(`${API}/sheet/ItemFood/${food}`, {
        fields: "BaseParam[].Name,IsRelative,ValueHQ,MaxHQ",
      })).fields;
      const index = bonus.BaseParam.findIndex((p) => p.fields?.Name === stat);
      if (index < 0 || !bonus.IsRelative[index]) {
        throw new Error(`No ${stat} bonus in percent found for ${row.fields.Name}`);
      }
      const param = { ValueHQ: bonus.ValueHQ[index], MaxHQ: bonus.MaxHQ[index] };
      potions.push({
        id: row.row_id,
        name: names(row.fields),
        stat,
        itemLevel: row.fields["LevelItem@as(raw)"],
        status,
        duration,
        // a high-quality potion: its bonus, and a recast a tenth shorter than the sheet's
        percent: param.ValueHQ,
        max: param.MaxHQ,
        recast: Math.round(row.fields.Cooldowns * 0.9),
      });
    }
  }
  return potions.sort((a, b) => a.stat.localeCompare(b.stat) || b.itemLevel - a.itemLevel);
}

async function save(name, data) {
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, name), JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(`wrote ${name}`);
}

const wanted = process.argv.slice(2).map((j) => j.toUpperCase());
const unknown = wanted.filter((j) => !JOBS[j]);
if (unknown.length) {
  console.error(`Not in jobs.mjs: ${unknown.join(", ")}`);
  process.exit(1);
}

const [cnActions, cnStatuses] = await Promise.all([chineseNames("Action"), chineseNames("Status")]);
for (const job of wanted.length ? wanted : Object.keys(JOBS)) {
  const data = await readJob(job, cnActions, cnStatuses);
  await save(`${job}.json`, data);
}
await save("partyStatuses.json", await readStatuses(PARTY_STATUSES, cnStatuses));
await save("potions.json", await readPotions());
// of every job on disk, not only the ones read now: the clean-up would delete the others' icons
if (!(await syncIcons())) {
  process.exitCode = 1;
}
