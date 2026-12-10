import { MitigationsResult } from "../../core/Defensives/types";
import {
  canCopyImage,
  copyImage,
  imageFileName,
  isMitigated,
  keptInImage,
  pageBackground,
  renderPng,
  rowsForImage,
} from "./tableImage";

jest.mock("html-to-image", () => ({
  toBlob: jest.fn(),
}));

const htmlToImage = jest.requireMock("html-to-image") as { toBlob: jest.Mock };

const result = (...m: { mitigation: number; shield: number }[]): MitigationsResult =>
  ({
    mitigations: m.map((x, i) => ({ id: "j" + i, ...x })),
    warnings: [],
  }) as unknown as MitigationsResult;

describe("isMitigated", () => {
  it("is true when anyone hit has mitigation or a shield", () => {
    expect(isMitigated(result({ mitigation: 0, shield: 0 }, { mitigation: 0.1, shield: 0 }))).toBe(true);
    expect(isMitigated(result({ mitigation: 0, shield: 0.2 }))).toBe(true);
  });

  it("is false when nobody has any, or nobody is hit", () => {
    expect(isMitigated(result({ mitigation: 0, shield: 0 }))).toBe(false);
    expect(isMitigated(result())).toBe(false);
    expect(isMitigated(undefined)).toBe(false);
  });
});

describe("rowsForImage", () => {
  const rows = [
    { name: "a", attack: { id: "a1" } },
    { name: "b", attack: { id: "a2" } },
    { name: "phase" },
  ];
  const byAttack = new Map<string, MitigationsResult>([
    ["a1", result({ mitigation: 0.2, shield: 0 })],
    ["a2", result({ mitigation: 0, shield: 0 })],
  ]);

  it("keeps every row unless asked", () => {
    const lookup = jest.fn();
    expect(rowsForImage(rows, false, lookup)).toBe(rows);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("leaves out attacks nobody mitigates, and keeps rows that are not attacks", () => {
    expect(rowsForImage(rows, true, (id) => byAttack.get(id)).map((r) => r.name)).toEqual([
      "a",
      "phase",
    ]);
  });

  it("leaves out an attack whose mitigation is not known", () => {
    expect(rowsForImage([{ attack: { id: "x" } }], true, () => undefined)).toEqual([]);
  });
});

describe("imageFileName", () => {
  it("is the title as a PNG", () => {
    expect(imageFileName("M4S week 2")).toBe("M4S week 2.png");
  });

  it("is plan.png without a title, and safe for any system", () => {
    expect(imageFileName("")).toBe("plan.png");
    expect(imageFileName(null)).toBe("plan.png");
    expect(imageFileName("P1/P2: <final>?")).toBe("P1 P2 final.png");
  });
});

describe("keptInImage", () => {
  const el = (cls: string) => {
    const e = document.createElement("button");
    e.className = cls;
    return e;
  };

  it("leaves out what the table has for editing it", () => {
    for (const cls of ["tv-row-menu", "tv-cell-add", "tv-job-remove", "tv-legend-hint", "ant-table-filter-trigger"]) {
      expect(keptInImage(el("x " + cls))).toBe(false);
    }
  });

  it("keeps everything else, text too", () => {
    expect(keptInImage(el("tv-cell"))).toBe(true);
    expect(keptInImage(document.createTextNode("Raidwide"))).toBe(true);
  });
});

describe("pageBackground", () => {
  afterEach(() => (document.body.innerHTML = ""));

  it("is the first colour behind the element", () => {
    const outer = document.createElement("div");
    outer.style.backgroundColor = "rgb(20, 20, 20)";
    const inner = document.createElement("div");
    outer.appendChild(inner);
    document.body.appendChild(outer);
    expect(pageBackground(inner)).toBe("rgb(20, 20, 20)");
  });

  it("is white when nothing has one", () => {
    const e = document.createElement("div");
    document.body.appendChild(e);
    expect(pageBackground(e)).toBe("#ffffff");
  });
});

describe("renderPng", () => {
  beforeEach(() => htmlToImage.toBlob.mockReset());

  it("draws the element with the library, leaving out the editing controls", async () => {
    const png = new Blob(["x"], { type: "image/png" });
    htmlToImage.toBlob.mockResolvedValue(png);
    const e = document.createElement("div");
    document.body.appendChild(e);

    await expect(renderPng(e)).resolves.toBe(png);

    const [node, options] = htmlToImage.toBlob.mock.calls[0];
    expect(node).toBe(e);
    expect(options.filter).toBe(keptInImage);
    expect(options.backgroundColor).toBe("#ffffff");
    e.remove();
  });

  it("fails when the library makes nothing", async () => {
    htmlToImage.toBlob.mockResolvedValue(null);
    await expect(renderPng(document.createElement("div"))).rejects.toThrow();
  });
});

describe("the clipboard", () => {
  const original = { item: (window as any).ClipboardItem, clipboard: navigator.clipboard };

  afterEach(() => {
    (window as any).ClipboardItem = original.item;
    Object.defineProperty(navigator, "clipboard", { value: original.clipboard, configurable: true });
  });

  it("cannot take a picture without ClipboardItem", () => {
    (window as any).ClipboardItem = undefined;
    expect(canCopyImage()).toBe(false);
  });

  it("is written to at once, with the picture still being made", async () => {
    const items: any[] = [];
    (window as any).ClipboardItem = class {
      constructor(public data: Record<string, Promise<Blob>>) {
        items.push(this);
      }
    };
    const write = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { write }, configurable: true });
    expect(canCopyImage()).toBe(true);

    const png = new Promise<Blob>(() => {});
    await copyImage(png);
    expect(write).toHaveBeenCalledTimes(1);
    expect(items[0].data["image/png"]).toBe(png);
  });
});

// the project has no @types/node: what this spec uses of Node
declare const __dirname: string;
declare function require(id: string): any;

describe("the library that draws the picture", () => {
  it("is loaded only when a picture is made, never with a page", () => {
    const fs = require("fs");
    const path = require("path");
    const src = path.resolve(__dirname, "../..");
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "assets") walk(file);
        } else if (/\.ts$/.test(entry.name) && !/\.spec\.ts$/.test(entry.name)) {
          const text: string = fs.readFileSync(file, "utf8");
          if (/^\s*(import|export)\s+(?!type\b)[^;]*?from\s+["']html-to-image["']/m.test(text)) {
            found.push(path.relative(src, file));
          }
        }
      }
    };
    walk(src);
    expect(found).toEqual([]);
  });
});
