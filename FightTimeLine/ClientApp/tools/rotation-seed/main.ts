import { run } from "./cli";

/* The script as Node runs it: the commands of cli.ts with this computer's environment. See README.md. */

export function main(argv: readonly string[]): Promise<number> {
  return run(argv, process.env, console, {});
}
