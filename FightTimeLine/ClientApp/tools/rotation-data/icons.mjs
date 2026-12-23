// Keeps the game's status icons the rotation planner draws in src/assets/images/statuses, as
// <six-digit icon id>.webp: the site serves its own copies and never asks XIVAPI for them.
//
// Which icons: those of every status in src/core/Rotation/data (all jobs, and the party's buffs).
// A status that stacks has an icon for each count, with the number drawn in it: its id is that of
// the first plus the count less one.
//
// Usage: node tools/rotation-data/icons.mjs      (run.mjs calls it too, after the data)
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://v2.xivapi.com/api";
const here = path.dirname(fileURLToPath(import.meta.url));
const data = path.resolve(here, "../../src/core/Rotation/data");
const out = path.resolve(here, "../../src/assets/images/statuses");
/** Requests at a time, at most: XIVAPI is a free service. */
const AT_ONCE = 6;

const sixDigits = (id) => String(id).padStart(6, "0");
const fileOf = (id) => `${sixDigits(id)}.webp`;

/** The ids of every icon a status of the data files needs, ascending. */
async function neededIcons() {
  const ids = new Set();
  for (const file of (await readdir(data)).filter((f) => f.endsWith(".json") && f !== "potions.json")) {
    const content = JSON.parse(await readFile(path.join(data, file), "utf8"));
    for (const status of Array.isArray(content) ? content : content.statuses) {
      if (!status.icon) {
        throw new Error(`${file}: status ${status.id} has no icon. Run "npm run rotation:data" first.`);
      }
      for (let count = 0; count < Math.max(1, status.maxStacks); count++) {
        ids.add(status.icon + count);
      }
    }
  }
  return [...ids].sort((a, b) => a - b);
}

async function download(id) {
  // the game keeps its icons in folders of a thousand
  const folder = sixDigits(Math.floor(id / 1000) * 1000);
  const query = new URLSearchParams({ path: `ui/icon/${folder}/${sixDigits(id)}_hr1.tex`, format: "webp" });
  const response = await fetch(`${API}/asset?${query}`, { headers: { "User-Agent": "rotation-data" } });
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  const type = response.headers.get("content-type") || "";
  if (type.split(";")[0].trim() !== "image/webp") {
    throw new Error(`not a WebP image but "${type}"`);
  }
  return Buffer.from(await response.arrayBuffer());
}

/**
 * Downloads every icon and brings the folder in line: writes what is new or changed, deletes what
 * no status needs any more. False when a download failed: then nothing is deleted.
 */
export async function syncIcons() {
  const needed = await neededIcons();
  await mkdir(out, { recursive: true });
  const before = new Set((await readdir(out)).filter((f) => /^\d{6}\.webp$/.test(f)));
  const done = { added: [], changed: [], removed: [], unchanged: [] };
  const failed = [];

  const waiting = needed.slice();
  const worker = async () => {
    for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
      const file = fileOf(id);
      try {
        const bytes = await download(id);
        const old = before.has(file) ? await readFile(path.join(out, file)) : null;
        if (old && old.equals(bytes)) {
          done.unchanged.push(file);
          continue;
        }
        await writeFile(path.join(out, file), bytes);
        (old ? done.changed : done.added).push(file);
      } catch (error) {
        failed.push(`${file}: ${error.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));

  if (!failed.length) {
    const wanted = new Set(needed.map(fileOf));
    for (const file of [...before].filter((f) => !wanted.has(f))) {
      await unlink(path.join(out, file));
      done.removed.push(file);
    }
  }

  console.log(`status icons: ${needed.length} needed`);
  for (const [what, files] of Object.entries(done)) {
    console.log(`  ${what} ${files.length}${files.length ? `: ${files.sort().join(", ")}` : ""}`);
  }
  if (failed.length) {
    console.error(`  failed ${failed.length}, so nothing was deleted:\n    ${failed.sort().join("\n    ")}`);
  }
  return !failed.length;
}

// run by itself, not imported by run.mjs
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!(await syncIcons())) {
    process.exitCode = 1;
  }
}
