// the project has no @types/node: what this spec uses of Node, declared in this module only
export {};
declare const __dirname: string;
declare function require(id: string): any;
const fs = require("fs");
const path = require("path");

// The global styles hold only the ng-zorro components of the shell (zorro-shell-components.less);
// pages and dialogs load the others (zorro-pages-components.less). A component missing from
// both lists, or used by the shell but listed for pages only, shows unstyled.

const SRC = path.resolve(__dirname, "..");
const ZORRO = path.resolve(SRC, "../node_modules/ng-zorro-antd");

const listed = (file: string): string[] =>
  [...(fs.readFileSync(path.join(__dirname, file), "utf8") as string).matchAll(/ng-zorro-antd\/([a-z-]+)\/style\/entry\.less/g)]
    .map((m) => m[1]);

const hasStyles = (entry: string) => fs.existsSync(path.join(ZORRO, entry, "style", "entry.less"));

/** The ng-zorro entry points a file imports at run time, those with styles of their own. */
const zorroImports = (source: string): string[] =>
  [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']ng-zorro-antd\/([a-z-]+)["']/gm)]
    .map((m) => m[1])
    .filter(hasStyles);

/**
 * The files main.ts loads: with `lazy`, also what loads on demand (import()); without, only
 * what loads before any page or dialog.
 */
const appFiles = (lazy: boolean): string[] => {
  const seen = new Set<string>();
  const resolve = (from: string, spec: string): string | undefined => {
    const base = spec.startsWith("src/") ? path.join(SRC, spec.slice(4)) : path.resolve(path.dirname(from), spec);
    return [base + ".ts", path.join(base, "index.ts")].find((f) => fs.existsSync(f));
  };
  const imports = lazy
    ? /(?:^(?:import|export)\s+(?!type\b)[^;]*?from\s+|\bimport\()["']([^"']+)["']/gm
    : /^(?:import|export)\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm;
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source: string = fs.readFileSync(file, "utf8");
    for (const m of source.matchAll(imports)) {
      const spec = m[1];
      if (spec.startsWith(".") || spec.startsWith("src/")) {
        const target = resolve(file, spec);
        if (target) visit(target);
      }
    }
  };
  visit(path.join(SRC, "main.ts"));
  return [...seen];
};

describe("ng-zorro styles", () => {
  const shell = listed("zorro-shell-components.less");
  const pages = listed("zorro-pages-components.less");

  it("lists entry points that have styles, each once", () => {
    for (const entry of [...shell, ...pages]) {
      expect(hasStyles(entry)).toBe(true);
    }
    expect(new Set([...shell, ...pages]).size).toBe(shell.length + pages.length);
  });

  it("lists every component the app loads", () => {
    const files = appFiles(true);
    // the walk must follow import(), or this test proves little
    expect(files.some((f) => f.endsWith("fightline.component.ts"))).toBe(true);
    expect(files.some((f) => f.endsWith("loginDialog.component.ts"))).toBe(true);

    const missing = new Set<string>();
    for (const file of files) {
      for (const entry of zorroImports(fs.readFileSync(file, "utf8"))) {
        if (!shell.includes(entry) && !pages.includes(entry)) {
          missing.add(`${entry} (${path.relative(SRC, file)})`);
        }
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("has the components of the shell in the global styles", () => {
    const files = appFiles(false);
    // the walk must reach the shell, or this test proves nothing
    expect(files.some((f) => f.endsWith(path.join("toolbar", "toolbar.component.ts")))).toBe(true);
    expect(files.some((f) => f.endsWith(path.join("home", "home.component.ts")))).toBe(true);
    // and must stop at what loads on demand
    expect(files.some((f) => f.endsWith("fightline.component.ts"))).toBe(false);
    expect(files.some((f) => f.endsWith("loginDialog.component.ts"))).toBe(false);

    const missing = new Set<string>();
    for (const file of files.filter((f) => f.endsWith(".component.ts"))) {
      for (const entry of zorroImports(fs.readFileSync(file, "utf8"))) {
        if (!shell.includes(entry)) {
          missing.add(`${entry} (${path.relative(SRC, file)})`);
        }
      }
    }
    expect([...missing]).toEqual([]);
  });
});
