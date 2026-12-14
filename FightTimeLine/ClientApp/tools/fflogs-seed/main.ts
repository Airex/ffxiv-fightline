import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { run, SeedFiles } from "./cli";

/* The script as Node runs it: the commands of cli.ts with the files on this disk. See README.md. */

const fileOf = (out: string, game: string, ref: number): string => path.join(out, game, `${ref}.json`);

const files: SeedFiles = {
  where: (out) => path.resolve(out),

  has: async (out, game, ref) => {
    try {
      await stat(fileOf(out, game, ref));
      return true;
    } catch {
      return false;
    }
  },

  write: async (out, game, ref, seed) => {
    const file = fileOf(out, game, ref);
    await mkdir(path.dirname(file), { recursive: true });
    const partial = file + ".part";
    await writeFile(partial, JSON.stringify(seed, null, 2) + "\n", "utf8");
    await rename(partial, file);
  },

  read: async (out, game) => {
    const dir = path.join(out, game);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      return null;
    }
    const found: { name: string; value: unknown }[] = [];
    for (const name of names.filter((n) => n.endsWith(".json"))) {
      let value: unknown;
      try {
        value = JSON.parse(await readFile(path.join(dir, name), "utf8"));
      } catch {
        value = undefined;
      }
      found.push({ name, value });
    }
    return found;
  },
};

export function main(argv: readonly string[]): Promise<number> {
  return run(argv, process.env, console, { files, uuid: randomUUID });
}
