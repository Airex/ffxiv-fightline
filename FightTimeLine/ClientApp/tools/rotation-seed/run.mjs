// Runs the script: main.ts and the app's own code it builds the rotations with (src/core, src/pages/rotation)
// are bundled with esbuild, the bundler of the Angular build, into a temporary file, and that file is run.
// Usage: node tools/rotation-seed/run.mjs <list|publish> [options]   (see README.md)
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = await mkdtemp(path.join(tmpdir(), "rotation-seed-"));
const outfile = path.join(dir, "main.cjs");

try {
  await build({
    entryPoints: [path.join(here, "main.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    tsconfig: path.join(here, "tsconfig.json"),
    logLevel: "warning",
  });
  const { main } = createRequire(import.meta.url)(outfile);
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await rm(dir, { recursive: true, force: true });
}
