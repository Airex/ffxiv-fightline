import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { CheckFiles, run } from "./cli";

/* The check as Node runs it: cli.ts with this computer's network, disk and clock. See README.md. */

const files: CheckFiles = {
  where: (file) => path.resolve(file),

  read: async (file) => {
    try {
      return await readFile(file, "utf8");
    } catch {
      return null;
    }
  },

  write: async (file, text) => {
    await mkdir(path.dirname(file), { recursive: true });
    const partial = file + ".part";
    await writeFile(partial, text, "utf8");
    await rename(partial, file);
  },
};

export function main(argv: readonly string[]): Promise<number> {
  return run(argv, console, {
    files,
    fetch: (url, init) => fetch(url, init),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => new Date(),
  });
}
