// Lookups for planning a job of the rotation planner: what a model needs and the job's data
// file does not hold. Everything is read from XIVAPI v2 (the game's own data), the Chinese
// tooltips from the data of the Chinese client.
//
//   node tools/rotation-data/lookup.mjs actions <JOB>         the job's data file, an action a block, with tooltips
//   node tools/rotation-data/lookup.mjs traits <JOB>          the job's traits and what each changes
//   node tools/rotation-data/lookup.mjs status "<Name>" ...   Status rows by English name: id, stacks, text
//   node tools/rotation-data/lookup.mjs names <actionId> ...  an action's tooltip in de, fr, ja and cn (for the name of a gauge)
//   node tools/rotation-data/lookup.mjs job <JOB> ...         the job's modifiers of Strength and Dexterity
//   node tools/rotation-data/lookup.mjs weapon "<category>"   delay and damage of the newest weapons ("Lancer's Arm")
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://v2.xivapi.com/api";
const CN = "https://raw.githubusercontent.com/thewakingsands/ffxiv-datamining-cn/master";
const here = path.dirname(fileURLToPath(import.meta.url));
const data = path.resolve(here, "../../src/core/Rotation/data");

async function get(url, params) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, { headers: { "User-Agent": "rotation-data" } });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${url}`);
  }
  return response.json();
}

const flat = (text) => (text || "").replace(/\s+/g, " ").trim();

async function actions(job) {
  const file = JSON.parse(await readFile(path.join(data, `${job}.json`), "utf8"));
  for (const a of file.actions) {
    if (a.role) {
      console.log(`role ${a.id} ${a.name.en} | recast ${a.recast} charges ${a.charges}`);
      continue;
    }
    // "swap": the game shows it in the place of another action; "keeps": it leaves a combo as it is
    const marks = `${a.preservesCombo ? " keeps" : ""}${a.player ? "" : " swap"}`;
    console.log(`${a.id} ${a.name.en} | L${a.level} ${a.kind} recast ${a.recast} cast ${a.cast}${a.mp ? ` mp ${a.mp}` : ""} group ${a.group}/${a.group2} charges ${a.charges} combo< ${a.comboFrom}${marks}`);
    console.log(`     ${a.description.replace(/\n+/g, " / ")}`);
  }
}

async function traits(job) {
  const found = await get(`${API}/search`, { sheets: "Trait", query: `+ClassJobCategory.${job}=true`, fields: "Name,Level", transient: "Description", limit: "100" });
  for (const row of (found.results || []).sort((a, b) => a.fields.Level - b.fields.Level)) {
    if (row.fields.Name) {
      console.log(`${row.row_id}\tL${row.fields.Level}\t${row.fields.Name}\t${flat(row.transient?.Description)}`);
    }
  }
}

async function status(names) {
  for (const name of names) {
    const found = await get(`${API}/search`, { sheets: "Status", query: `+Name="${name}"`, fields: "Name,MaxStacks,Description", limit: "20" });
    if (!found.results?.length) {
      console.log(`-- no Status row is named "${name}": a gauge of the job, most likely`);
    }
    // several rows can share a name: the text tells the job's from the PvP one
    for (const row of found.results || []) {
      console.log(`${row.row_id}\t${row.fields.Name}\tstacks ${row.fields.MaxStacks}\t${flat(row.fields.Description)}`);
    }
  }
}

async function names(ids) {
  const text = await (await fetch(`${CN}/ActionTransient.csv`)).text();
  const chinese = new Map();
  for (const match of text.matchAll(/^(\d+),"((?:[^"]|"")*)"/gm)) {
    chinese.set(Number(match[1]), match[2].replace(/<[^>]*>/g, ""));
  }
  for (const id of ids.map(Number)) {
    const row = await get(`${API}/sheet/Action/${id}`, { fields: "Name", transient: "Description@lang(de),Description@lang(fr),Description@lang(ja)" });
    console.log(`== ${id} ${row.fields.Name}`);
    for (const lang of ["de", "fr", "ja"]) {
      console.log(`${lang} ${flat(row.transient[`Description@lang(${lang})`])}`);
    }
    console.log(`cn ${flat(chinese.get(id))}`);
  }
}

async function job(jobs) {
  const sheet = await get(`${API}/sheet/ClassJob`, { fields: "Abbreviation,ModifierStrength,ModifierDexterity,ModifierIntelligence,ModifierMind", limit: "60" });
  for (const row of sheet.rows) {
    const f = row.fields;
    if (jobs.includes(f.Abbreviation)) {
      console.log(`${f.Abbreviation}\tStrength ${f.ModifierStrength}\tDexterity ${f.ModifierDexterity}\tIntelligence ${f.ModifierIntelligence}\tMind ${f.ModifierMind}`);
    }
  }
}

async function weapon(category) {
  const found = await get(`${API}/search`, { sheets: "Item", query: `+LevelItem>=790 +ItemUICategory.Name="${category}"`, fields: "Name,Delayms,DamagePhys,DamageMag,LevelItem@as(raw)", limit: "5" });
  for (const row of found.results || []) {
    const f = row.fields;
    console.log(`${f.Name}\titem level ${f["LevelItem@as(raw)"]}\tdelay ${f.Delayms / 1000}\tphysical ${f.DamagePhys}\tmagical ${f.DamageMag}`);
  }
}

const [what, ...rest] = process.argv.slice(2);
const run = { actions: () => actions(rest[0]), traits: () => traits(rest[0]), status: () => status(rest), names: () => names(rest), job: () => job(rest), weapon: () => weapon(rest[0]) }[what];
if (!run || !rest.length) {
  console.error("Usage: lookup.mjs actions|traits <JOB> | status <Name>... | names <actionId>... | job <JOB>... | weapon <category>");
  process.exit(1);
}
await run();
